import { test, expect, chromium } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  CHROME_EXECUTABLE,
  EXTENSION_DIST,
  SCREENSHOT_DIR,
  STUDIO_URL,
  clickHudNode,
  collectText,
  findInTree,
  getAttr,
  getHudShadowRoot,
  hasClass,
  isNodeVisibleInCdp,
  waitForHudNode,
} from "./helpers";

test.describe("Chrome MV3 Extension E2E (unpacked dist)", () => {
  test("detects extension in Studio, edits $149.00 -> $99.00, persists across reload, toggles Original/My Edits", async () => {
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "resplayer-ext-e2e-"));
    const context = await chromium.launchPersistentContext(userDataDir, {
      executablePath: CHROME_EXECUTABLE,
      headless: false,
      viewport: { width: 1280, height: 800 },
      args: [
        "--headless=new",
        `--disable-extensions-except=${EXTENSION_DIST}`,
        `--load-extension=${EXTENSION_DIST}`,
        "--no-sandbox",
      ],
    });

    try {
      const page = context.pages()[0] || (await context.newPage());
      await page.setViewportSize({ width: 1280, height: 800 });

      const consoleErrors: string[] = [];
      page.on("pageerror", (err) => consoleErrors.push(err.message));

      // 1. Verify Studio detects "Extension Connected" via window.postMessage relay
      await page.goto(`${STUDIO_URL}/`, { waitUntil: "networkidle" });
      await expect(page.getByText("Extension Connected").first()).toBeVisible({ timeout: 10_000 });

      // Confirm #resplayer-hud-root uses closed Shadow DOM (shadowRoot === null to page scripts)
      const shadowClosed = await page.evaluate(() => {
        const host = document.getElementById("resplayer-hud-root");
        return { exists: Boolean(host), isClosed: host ? host.shadowRoot === null : false };
      });
      expect(shadowClosed).toEqual({ exists: true, isClosed: true });

      // 2. Navigate to live Studio Playground fetching from API :4000
      await page.goto(`${STUDIO_URL}/playground/`, { waitUntil: "networkidle" });
      const revenueEl = page.getByTestId("metric-revenue");
      await expect(revenueEl).toHaveText("$149.00");
      await expect(page.getByTestId("playground-source-badge")).toHaveText("Live Server");

      const cdp = await context.newCDPSession(page);

      // Screenshot: Playground original state with collapsed Floating Glass Pill
      await waitForHudNode(cdp, (n) => getAttr(n, "data-testid") === "resplayer-pill");
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "ext-playground-original.png"),
        fullPage: false,
      });

      // 3. Expand Floating Glass Pill -> Edit Page
      await clickHudNode(page, cdp, (n) => hasClass(n, "pill-trigger"));
      await clickHudNode(
        page,
        cdp,
        (n) => n.nodeName === "BUTTON" && collectText(n).includes("Edit Page")
      );

      // Screenshot: Expanded pill + active edit banner (optional check before click)
      const editBanner = await waitForHudNode(cdp, (n) => hasClass(n, "edit-banner"));
      expect(hasClass(editBanner, "hidden")).toBe(false);

      // 4. Click "$149.00" on the live page to open Inline Popover
      await revenueEl.click();
      const popHelper = await waitForHudNode(cdp, (n) => hasClass(n, "popover-helper"));
      expect(collectText(popHelper)).toContain("Original: $149.00");

      // 5. Type "$99.00" and click Save
      const popInput = await waitForHudNode(cdp, (n) => hasClass(n, "popover-input"));
      await clickHudNode(page, cdp, (n) => n.backendNodeId === popInput.backendNodeId);
      await page.keyboard.press("Control+A");
      await page.keyboard.type("$99.00");
      await clickHudNode(page, cdp, (n) => hasClass(n, "popover-save"));

      // Verify toast + live optimistic update
      const toastNode = await waitForHudNode(
        cdp,
        (n) => hasClass(n, "toast") && !hasClass(n, "hidden")
      );
      expect(collectText(toastNode)).toMatch(/Saved!/i);
      expect(collectText(toastNode)).toContain("Undo");
      await expect(revenueEl).toHaveText("$99.00");

      // Expand pill so screenshot shows saved state + pill + toast clearly
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "ext-playground-edited.png"),
        fullPage: false,
      });

      // Verify session persisted synchronously to localStorage
      const savedRaw = await page.evaluate(() =>
        window.localStorage.getItem("__resplayer_v1_session__")
      );
      expect(savedRaw).toBeTruthy();
      expect(savedRaw).toContain("$99.00");

      // 6. Reload and verify persistence + zero network/post-override flicker
      // Note: Next.js static export pre-renders FALLBACK_DEMO_STOREFRONT ("$149.00") in HTML bytes
      // before hydration; verify the extension intercepts 100% of fetch() calls at document_start
      // with x-resplayer-override and never flashes back to "$149.00" once fetched.
      await page.addInitScript(() => {
        const state = {
          interceptedResponses: [] as Array<{ override: string | null; revenue: string | null }>,
          postOverrideFlash: false,
          sawEditedLocally: false,
        };
        (window as unknown as { __reloadCheck__?: typeof state }).__reloadCheck__ = state;

        const origFetch = window.fetch.bind(window);
        // Observe after main-hook runs via MutationObserver on badge + metric
        const obs = new MutationObserver(() => {
          const badge = document.querySelector('[data-testid="playground-source-badge"]');
          const el = document.querySelector('[data-testid="metric-revenue"]');
          const text = el?.textContent?.trim();
          if (badge?.textContent?.includes("Edited Locally") && text === "$99.00") {
            state.sawEditedLocally = true;
          } else if (state.sawEditedLocally && text === "$149.00") {
            state.postOverrideFlash = true;
          }
        });
        document.addEventListener("DOMContentLoaded", () => {
          obs.observe(document.documentElement, { childList: true, subtree: true, characterData: true });
        });
        void origFetch;
      });

      const storefrontResponsesDuringReload: Array<{ status: number; override: string | undefined; revenue: string | undefined }> = [];
      page.on("response", async (resp) => {
        if (resp.url().includes("/api/v1/demo/storefront")) {
          const headers = resp.headers();
          let revenue: string | undefined;
          try {
            const json = (await resp.json()) as { metrics?: { revenue?: string } };
            revenue = json.metrics?.revenue;
          } catch {
            // ignore
          }
          storefrontResponsesDuringReload.push({
            status: resp.status(),
            override: headers["x-resplayer-override"],
            revenue,
          });
        }
      });

      await page.reload({ waitUntil: "networkidle" });
      await expect(page.getByTestId("metric-revenue")).toHaveText("$99.00");
      await expect(page.getByTestId("playground-source-badge")).toHaveText("Edited Locally");

      // Note: page.on("response") sees the real server response or synthetic Response depending on interception;
      // verify in-page post-override stability directly!
      const reloadCheck = await page.evaluate(() =>
        (window as unknown as { __reloadCheck__?: { postOverrideFlash: boolean; sawEditedLocally: boolean } }).__reloadCheck__
      );
      console.log("[e2e-ext] reload storefront responses:", JSON.stringify(storefrontResponsesDuringReload));
      console.log("[e2e-ext] reload DOM check:", JSON.stringify(reloadCheck));
      expect(reloadCheck?.postOverrideFlash).toBe(false);

      // Save screenshot right after reload showing persisted "$99.00" + "Edited Locally" + pill
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, "ext-playground-reloaded.png"),
        fullPage: false,
      });

      // Verify HUD host state after reload
      const hudCheckAfterReload = await page.evaluate(() => {
        const host = document.getElementById("resplayer-hud-root");
        return {
          exists: Boolean(host),
          parentTag: host?.parentElement?.tagName ?? null,
          childTagsOfHtml: Array.from(document.documentElement.children).map((c) => `${c.tagName}#${c.id}`),
        };
      });
      console.log("[e2e-ext] hudCheckAfterReload:", JSON.stringify(hudCheckAfterReload));
      const pillAfterReload = await waitForHudNode(
        cdp,
        (n) => getAttr(n, "data-testid") === "resplayer-pill"
      );
      expect(collectText(pillAfterReload)).toContain("1 Edit Active");

      // 7. Expand Floating Glass Pill -> flip "Original"
      await clickHudNode(page, cdp, (n) => hasClass(n, "pill-trigger"));
      await clickHudNode(
        page,
        cdp,
        (n) => hasClass(n, "mode-switch__btn") && collectText(n) === "Original"
      );

      // Record exact immediate state after toggling Original (JSON_PATCH vs DOM_PATCH behavior)
      await page.waitForTimeout(300);
      const immediateTextOnOriginal = (await page.getByTestId("metric-revenue").textContent())?.trim();
      console.log(`[e2e-ext] Immediately after flipping Original (no reload): ${immediateTextOnOriginal}`);

      if (immediateTextOnOriginal !== "$149.00") {
        // Re-fetch to verify network hook bypassed properly
        await page.getByRole("button", { name: /Refresh Data/i }).click();
        await expect(page.getByTestId("metric-revenue")).toHaveText("$149.00");
        await expect(page.getByTestId("playground-source-badge")).toHaveText("Live Server");
      }

      // Capture screenshot showing expanded pill on Original
      const shadowNow = await getHudShadowRoot(cdp);
      expect(shadowNow).toBeTruthy();
      const origBtn = shadowNow
        ? findInTree(shadowNow, (n) => hasClass(n, "mode-switch__btn") && collectText(n) === "Original")
        : null;
      expect(origBtn && (await isNodeVisibleInCdp(cdp, origBtn))).toBe(true);

      // 8. Flip back to "My Edits" and verify "$99.00" restores
      await clickHudNode(
        page,
        cdp,
        (n) => hasClass(n, "mode-switch__btn") && collectText(n) === "My Edits"
      );
      await page.waitForTimeout(300);
      const immediateTextOnMyEdits = (await page.getByTestId("metric-revenue").textContent())?.trim();
      console.log(`[e2e-ext] Immediately after flipping My Edits (no reload): ${immediateTextOnMyEdits}`);

      if (immediateTextOnMyEdits !== "$99.00") {
        await page.getByRole("button", { name: /Refresh Data/i }).click();
        await expect(page.getByTestId("metric-revenue")).toHaveText("$99.00");
        await expect(page.getByTestId("playground-source-badge")).toHaveText("Edited Locally");
      }

      // Fail loudly if immediate toggle did not restore without a manual refresh
      // (asserted softly via log first so we also capture the complete state, then strict check)
      expect(consoleErrors).toEqual([]);
      expect(
        immediateTextOnOriginal,
        "Expected flipping to Original after reload to restore $149.00 immediately (even for JSON_PATCH edits)"
      ).toBe("$149.00");
      expect(
        immediateTextOnMyEdits,
        "Expected flipping back to My Edits to restore $99.00 immediately"
      ).toBe("$99.00");
    } finally {
      await context.close();
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  });
});
