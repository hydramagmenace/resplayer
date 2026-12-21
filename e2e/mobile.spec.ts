import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import path from "node:path";
import {
  REPO_ROOT,
  STUDIO_URL,
  collectText,
  findInTree,
  getAttr,
  getHudNodeBox,
  getHudShadowRoot,
  hasClass,
  tapHudNode,
  waitForHudNode,
} from "./helpers";

const MOBILE_SCREENSHOT_DIR =
  "/home/elvin/.gemini/antigravity-cli/brain/9c4f95dd-6a75-4480-a7ac-06f62986c650";
const USERSCRIPT_PATH = path.join(REPO_ROOT, "apps/extension/release/resplayer.user.js");

const IPHONE_VIEWPORT = { width: 390, height: 844 };
const PIXEL_VIEWPORT = { width: 412, height: 915 };

function encodeSampleShare(): string {
  const payload = {
    v: 1,
    title: "Mobile Share Preview",
    origin: "https://shop.example.com",
    originLabel: "ShopExample",
    createdAt: new Date().toISOString(),
    frozenRules: [
      {
        id: "r1",
        sessionId: "s1",
        name: "Updated Price",
        originalPreview: "$149.00",
        editedPreview: "$99.00",
        enabled: true,
        priority: 100,
        mode: "JSON_PATCH",
        matchType: "GLOB",
        urlPattern: "*/api/v1/demo/storefront*",
        httpMethod: "ANY",
        statusCode: 200,
        latencyMs: 0,
        version: 1,
      },
    ],
  };
  const b64 = Buffer.from(JSON.stringify(payload), "utf8").toString("base64");
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const ALL_ROUTES = [
  { name: "Home", path: "/" },
  { name: "Live Editor", path: "/open/?demo=storefront" },
  { name: "Site", path: `/site/?origin=${encodeURIComponent("https://shop.example.com")}` },
  { name: "Share", path: `/share/#data=${encodeSampleShare()}` },
  { name: "Settings", path: "/settings/" },
  { name: "Playground", path: "/playground/" },
  { name: "Mobile", path: "/mobile/" },
];

test.describe("Mobile PWA & Assets", () => {
  test("serves valid manifest, service worker, icons, /mobile/ hub, userscript, Firefox zip, and bookmarklet", async ({
    request,
  }) => {
    // Manifest
    const manifestRes = await request.get(`${STUDIO_URL}/manifest.webmanifest`);
    expect(manifestRes.status()).toBe(200);
    const manifest = (await manifestRes.json()) as {
      name?: string;
      short_name?: string;
      display?: string;
      icons?: Array<{ src: string; sizes: string; type?: string }>;
    };
    expect(manifest.display).toBe("standalone");
    expect(manifest.name).toBeTruthy();
    expect(manifest.icons?.some((i) => i.sizes === "192x192")).toBe(true);
    expect(manifest.icons?.some((i) => i.sizes === "512x512")).toBe(true);

    // Service worker
    const swRes = await request.get(`${STUDIO_URL}/sw.js`);
    expect(swRes.status()).toBe(200);
    expect((await swRes.text()).length).toBeGreaterThan(100);

    // Icons
    for (const iconPath of [
      "/icons/icon-192.png",
      "/icons/icon-512.png",
      "/icons/apple-touch-icon.png",
    ]) {
      const iconRes = await request.get(`${STUDIO_URL}${iconPath}`);
      expect(iconRes.status(), iconPath).toBe(200);
      expect(iconRes.headers()["content-type"]).toContain("image/png");
      expect((await iconRes.body()).length).toBeGreaterThan(500);
    }

    // /mobile/ hub
    const mobileRes = await request.get(`${STUDIO_URL}/mobile/`);
    expect(mobileRes.status()).toBe(200);
    expect(await mobileRes.text()).toContain("Start editing in seconds on any device.");

    // Userscript
    const userJsRes = await request.get(`${STUDIO_URL}/mobile/resplayer.user.js`);
    expect(userJsRes.status()).toBe(200);
    const userJs = await userJsRes.text();
    expect(userJs).toContain("// ==UserScript==");
    expect(userJs).toContain("@run-at document-start");

    // Firefox Android MV3 zip
    const zipRes = await request.get(`${STUDIO_URL}/mobile/resplayer-firefox-mv3.zip`);
    expect(zipRes.status()).toBe(200);
    const zipBuf = await zipRes.body();
    expect(zipBuf.length).toBeGreaterThan(10_000);
    expect(zipBuf.subarray(0, 2).toString("ascii")).toBe("PK");

    // Bookmarklet
    const bmRes = await request.get(`${STUDIO_URL}/mobile/resplayer-bookmarklet.txt`);
    expect(bmRes.status()).toBe(200);
    const bm = (await bmRes.text()).trim();
    expect(bm.startsWith("javascript:")).toBe(true);
    expect(bm.length).toBeLessThan(35_000);
  });
});

for (const device of [
  { name: "iPhone 14 (390x844)", viewport: IPHONE_VIEWPORT },
  { name: "Pixel 7 (412x915)", viewport: PIXEL_VIEWPORT },
]) {
  test.describe(`Mobile Layout & Bottom Nav — ${device.name}`, () => {
    test.use({ viewport: device.viewport, hasTouch: true });

    test("has zero horizontal overflow on all 6 routes and working bottom navigation", async ({
      page,
    }) => {
      const pageErrors: string[] = [];
      page.on("pageerror", (err) => pageErrors.push(err.message));

      for (const route of ALL_ROUTES) {
        await page.goto(`${STUDIO_URL}${route.path}`, { waitUntil: "networkidle" });
        await page.waitForTimeout(150);

        const metrics = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(
          metrics.scrollWidth,
          `Horizontal overflow on ${route.name} (${device.name}): ${metrics.scrollWidth} > ${metrics.innerWidth}`
        ).toBeLessThanOrEqual(metrics.innerWidth + 1);

        const bottomNav = page.getByRole("navigation", { name: "Mobile navigation" });
        await expect(bottomNav).toBeVisible();
        const navBox = await bottomNav.boundingBox();
        expect(navBox).not.toBeNull();
        if (navBox) {
          expect(navBox.x).toBeGreaterThanOrEqual(-1);
          expect(navBox.x + navBox.width).toBeLessThanOrEqual(device.viewport.width + 1);
          expect(navBox.height).toBeGreaterThanOrEqual(44);
        }

        if (device.viewport.width === 390 && route.path === "/") {
          await page.screenshot({
            path: path.join(MOBILE_SCREENSHOT_DIR, "mobile-studio-home-light.png"),
            fullPage: false,
          });
        }
      }

      // Tap bottom nav buttons to navigate cleanly
      await page.goto(`${STUDIO_URL}/`, { waitUntil: "networkidle" });
      const bottomNav = page.getByRole("navigation", { name: "Mobile navigation" });

      await bottomNav.getByRole("link", { name: "Live Editor" }).tap();
      await page.waitForURL(/\/open\//);
      await expect(page.getByTestId("live-preview-frame")).toBeVisible();

      await bottomNav.getByRole("link", { name: "Get App" }).tap();
      await page.waitForURL(/\/mobile\/$/);
      await expect(
        page.getByRole("heading", { name: /Start editing in seconds on any device/i })
      ).toBeVisible();

      await bottomNav.getByRole("link", { name: "Settings" }).tap();
      await page.waitForURL(/\/settings\/$/);
      await expect(
        page.getByRole("switch", { name: "Enable Advanced Developer Mode" })
      ).toBeVisible();

      await bottomNav.getByRole("link", { name: "Home" }).tap();
      await page.waitForURL(/localhost:3000\/$/);
      await expect(page.getByTestId("sandbox-metric-revenue")).toBeVisible();

      // Verify /playground/ remains directly accessible with zero mobile overflow
      await page.goto(`${STUDIO_URL}/playground/`, { waitUntil: "networkidle" });
      await expect(page.getByTestId("metric-revenue")).toBeVisible();

      expect(pageErrors).toEqual([]);
    });
  });
}

test.describe("Mobile Interactive Sandbox (390x844 touch)", () => {
  test.use({ viewport: IPHONE_VIEWPORT, hasTouch: true });

  test("opens bottom-sheet popover inside viewport, saves $99.00, persists across reload, flips Original", async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto(`${STUDIO_URL}/`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Edit Page" }).tap();
    await page.getByTestId("sandbox-metric-revenue").tap();

    const sheet = page.getByTestId("sandbox-mobile-sheet");
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(300);

    const box = await sheet.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      expect(box.x).toBeGreaterThanOrEqual(-1);
      expect(box.y).toBeGreaterThanOrEqual(-1);
      expect(box.x + box.width).toBeLessThanOrEqual(IPHONE_VIEWPORT.width + 1);
      expect(box.y + box.height).toBeLessThanOrEqual(IPHONE_VIEWPORT.height + 1);
    }

    await page.screenshot({
      path: path.join(MOBILE_SCREENSHOT_DIR, "mobile-sandbox-bottom-sheet.png"),
      fullPage: false,
    });

    await sheet.getByLabel("New value").fill("$99.00");
    await sheet.getByRole("button", { name: "Save" }).tap();

    await expect(page.getByTestId("sandbox-metric-revenue")).toHaveText("$99.00");
    await expect(page.getByTestId("sandbox-pill-label")).toHaveText("1 Edit Active");

    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByTestId("sandbox-metric-revenue")).toHaveText("$99.00");

    await page.getByRole("button", { name: "Original", exact: true }).first().tap();
    await expect(page.getByTestId("sandbox-metric-revenue")).toHaveText("$149.00");

    await page.getByRole("button", { name: "My Edits", exact: true }).first().tap();
    await expect(page.getByTestId("sandbox-metric-revenue")).toHaveText("$99.00");

    expect(pageErrors).toEqual([]);
  });
});

test.describe("Real resplayer.user.js document-start Mobile E2E (390x844 touch)", () => {
  test("edits /playground/ via bottom sheet, persists reload with zero #418 warnings, manages edits in mobile drawer", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: IPHONE_VIEWPORT,
      hasTouch: true,
    });

    try {
      await context.addInitScript({ path: USERSCRIPT_PATH });
      const page = await context.newPage();

      const pageErrors: string[] = [];
      const hydrationWarnings: string[] = [];
      page.on("pageerror", (err) => pageErrors.push(err.message));
      page.on("console", (msg) => {
        const text = msg.text();
        if (/#418|hydrat/i.test(text) && (msg.type() === "error" || msg.type() === "warning")) {
          hydrationWarnings.push(`[${msg.type()}] ${text}`);
        }
      });

      await page.goto(`${STUDIO_URL}/playground/`, { waitUntil: "networkidle" });
      const revenueEl = page.getByTestId("metric-revenue");
      await expect(revenueEl).toHaveText("$149.00");
      await expect(page.getByTestId("playground-source-badge")).toHaveText("Live Server");

      // Confirm closed Shadow DOM mount
      const shadowClosed = await page.evaluate(() => {
        const host = document.getElementById("resplayer-hud-root");
        return { exists: Boolean(host), isClosed: host ? host.shadowRoot === null : false };
      });
      expect(shadowClosed).toEqual({ exists: true, isClosed: true });

      const cdp = await context.newCDPSession(page);

      // Tap Floating Glass Pill to expand and verify it fits inside 390px width
      await tapHudNode(page, cdp, (n) => hasClass(n, "pill-trigger"));
      const expandedPill = await waitForHudNode(
        cdp,
        (n) => getAttr(n, "data-testid") === "resplayer-pill" && hasClass(n, "resplayer-glass-pill--expanded")
      );
      await page.waitForTimeout(200);
      const pillBox = await getHudNodeBox(cdp, expandedPill);
      expect(pillBox).not.toBeNull();
      if (pillBox) {
        expect(pillBox.left).toBeGreaterThanOrEqual(-1);
        expect(pillBox.right).toBeLessThanOrEqual(IPHONE_VIEWPORT.width + 1);
        expect(pillBox.bottom).toBeLessThanOrEqual(IPHONE_VIEWPORT.height + 1);
      }

      // Tap "Edit Page"
      await tapHudNode(
        page,
        cdp,
        (n) => n.nodeName === "BUTTON" && collectText(n).includes("Edit Page")
      );
      const editBanner = await waitForHudNode(cdp, (n) => hasClass(n, "edit-banner"));
      expect(hasClass(editBanner, "hidden")).toBe(false);

      // Tap $149.00 to open Mobile Bottom Sheet popover
      await revenueEl.tap();
      const popNode = await waitForHudNode(
        cdp,
        (n) => getAttr(n, "data-testid") === "resplayer-edit-popover" && !hasClass(n, "hidden")
      );
      await page.waitForTimeout(260);
      const popBox = await getHudNodeBox(cdp, popNode);
      expect(popBox).not.toBeNull();
      if (popBox) {
        expect(popBox.left).toBeGreaterThanOrEqual(-1);
        expect(popBox.top).toBeGreaterThanOrEqual(-1);
        expect(popBox.right).toBeLessThanOrEqual(IPHONE_VIEWPORT.width + 1);
        expect(popBox.bottom).toBeLessThanOrEqual(IPHONE_VIEWPORT.height + 1);
      }

      const popHelper = await waitForHudNode(cdp, (n) => hasClass(n, "popover-helper"));
      expect(collectText(popHelper)).toContain("Original: $149.00");

      // Enter $99.00
      const popInput = await waitForHudNode(cdp, (n) => hasClass(n, "popover-input"));
      await tapHudNode(page, cdp, (n) => n.backendNodeId === popInput.backendNodeId);
      await page.keyboard.press("Control+A");
      await page.keyboard.type("$99.00");

      await page.screenshot({
        path: path.join(MOBILE_SCREENSHOT_DIR, "mobile-playground-userscript-sheet.png"),
        fullPage: false,
      });

      // Save
      await tapHudNode(page, cdp, (n) => hasClass(n, "popover-save"));
      const toastNode = await waitForHudNode(
        cdp,
        (n) => hasClass(n, "toast") && !hasClass(n, "hidden")
      );
      expect(collectText(toastNode)).toMatch(/Saved!/i);
      await expect(revenueEl).toHaveText("$99.00");

      // Verify localStorage session sync
      const savedRaw = await page.evaluate(() =>
        window.localStorage.getItem("__resplayer_v1_session__")
      );
      expect(savedRaw).toBeTruthy();
      expect(savedRaw).toContain("$99.00");

      // Reload & confirm persistence with ZERO pageerror / React #418 warnings
      await page.reload({ waitUntil: "networkidle" });
      await expect(page.getByTestId("metric-revenue")).toHaveText("$99.00");
      await expect(page.getByTestId("playground-source-badge")).toHaveText("Edited Locally");

      // Open Pill -> Edits -> In-Page Mobile "My Edits" Drawer
      await tapHudNode(page, cdp, (n) => hasClass(n, "pill-trigger"));
      await tapHudNode(page, cdp, (n) => getAttr(n, "data-testid") === "resplayer-edits-btn");

      const drawer = await waitForHudNode(
        cdp,
        (n) => getAttr(n, "data-testid") === "resplayer-edits-drawer" && !hasClass(n, "hidden")
      );
      await page.waitForTimeout(260);

      const drawerBox = await getHudNodeBox(cdp, drawer);
      expect(drawerBox).not.toBeNull();
      if (drawerBox) {
        expect(drawerBox.left).toBeGreaterThanOrEqual(-1);
        expect(drawerBox.top).toBeGreaterThanOrEqual(-1);
        expect(drawerBox.right).toBeLessThanOrEqual(IPHONE_VIEWPORT.width + 1);
        expect(drawerBox.bottom).toBeLessThanOrEqual(IPHONE_VIEWPORT.height + 1);
      }

      const shadow = await getHudShadowRoot(cdp);
      expect(shadow).toBeTruthy();
      const beforeBox = shadow ? findInTree(shadow, (n) => hasClass(n, "edit-diff__box--before")) : null;
      const afterBox = shadow ? findInTree(shadow, (n) => hasClass(n, "edit-diff__box--after")) : null;
      expect(beforeBox && collectText(beforeBox)).toContain("$149.00");
      expect(afterBox && collectText(afterBox)).toContain("$99.00");

      await page.screenshot({
        path: path.join(MOBILE_SCREENSHOT_DIR, "mobile-playground-my-edits-drawer.png"),
        fullPage: false,
      });

      // Toggle Original -> $149.00 immediately
      await tapHudNode(
        page,
        cdp,
        (n) => hasClass(n, "drawer-toggle-btn") && collectText(n) === "Original"
      );
      await expect(page.getByTestId("metric-revenue")).toHaveText("$149.00");

      // Toggle My Edits -> $99.00 immediately
      await tapHudNode(
        page,
        cdp,
        (n) => hasClass(n, "drawer-toggle-btn") && collectText(n) === "My Edits"
      );
      await expect(page.getByTestId("metric-revenue")).toHaveText("$99.00");

      expect(pageErrors).toEqual([]);
      expect(hydrationWarnings).toEqual([]);
    } finally {
      await context.close();
    }
  });
});

test.describe("Mobile /mobile/ Hub & WCAG 2.1 AA Accessibility (390x844)", () => {
  test.use({ viewport: IPHONE_VIEWPORT, hasTouch: true });

  test("switches single-row OS tabs, expands Developer & Manual Downloads, and copies bookmarklet cleanly", async ({
    context,
    page,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], {
      origin: STUDIO_URL,
    });

    await page.goto(`${STUDIO_URL}/mobile/`, { waitUntil: "networkidle" });

    // Primary zero-install hero card
    await expect(
      page.getByRole("heading", { name: /Start Editing Right Now — No Install Needed/i })
    ).toBeVisible();
    await expect(page.getByRole("link", { name: /Open Any Website Now/i })).toHaveAttribute(
      "href",
      /\/open\/$/
    );

    // Confirm all 3 OS tabs sit on ONE single row at 390px
    const iosTab = page.getByRole("tab", { name: "iPhone", exact: true });
    const androidTab = page.getByRole("tab", { name: "Android", exact: true });
    const desktopTab = page.getByRole("tab", { name: "Desktop", exact: true });
    const [iosBox, androidBox, desktopBox] = await Promise.all([
      iosTab.boundingBox(),
      androidTab.boundingBox(),
      desktopTab.boundingBox(),
    ]);
    expect(iosBox && androidBox && desktopBox).toBeTruthy();
    if (iosBox && androidBox && desktopBox) {
      expect(Math.abs(iosBox.y - androidBox.y)).toBeLessThanOrEqual(2);
      expect(Math.abs(iosBox.y - desktopBox.y)).toBeLessThanOrEqual(2);
      expect(iosBox.height).toBeGreaterThanOrEqual(44);
      expect(desktopBox.x + desktopBox.width).toBeLessThanOrEqual(IPHONE_VIEWPORT.width + 1);
    }

    // iPhone tab: 2-button zero-jargon flow
    await iosTab.tap();
    await expect(page.getByRole("link", { name: /Get Free Safari Helper/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /Tap to Enable RespLayer/i })).toHaveAttribute(
      "href",
      /\/mobile\/resplayer\.user\.js$/
    );

    await page.screenshot({
      path: path.join(MOBILE_SCREENSHOT_DIR, "mobile-setup-hub-light.png"),
      fullPage: false,
    });

    // Android tab: 1-Tap Quick Editor bookmarklet + Firefox Add-on
    await androidTab.tap();
    await expect(page.getByRole("link", { name: /Download Firefox Add-on/i })).toHaveAttribute(
      "href",
      /\/mobile\/resplayer-firefox-mv3\.zip$/
    );
    await page.getByRole("button", { name: "1-Tap Quick Editor" }).tap();
    await expect(page.getByRole("button", { name: "Copied!" })).toBeVisible({ timeout: 10_000 });
    const quickBm = await page.evaluate(() => navigator.clipboard.readText());
    expect(quickBm.trim().startsWith("javascript:")).toBe(true);

    // Desktop tab
    await desktopTab.tap();
    await expect(page.getByRole("button", { name: /Copy Path/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /Try Sample Playground/i })).toHaveAttribute(
      "href",
      /\/playground\/$/
    );

    // Developer & Manual Downloads disclosure is collapsed by default
    const details = page.locator("details", { hasText: "Developer & Manual Downloads" });
    await expect(details).not.toHaveAttribute("open", "");
    await details.locator("summary").tap();
    await expect(details).toHaveAttribute("open", "");

    await expect(details.getByRole("link", { name: "resplayer.user.js" })).toHaveAttribute(
      "href",
      /\/mobile\/resplayer\.user\.js$/
    );
    await expect(
      details.getByRole("link", { name: "resplayer-firefox-mv3.zip" })
    ).toHaveAttribute("href", /\/mobile\/resplayer-firefox-mv3\.zip$/);

    // Clear clipboard before re-verifying manual bookmarklet copy button (shares copied state with Android tab)
    await page.evaluate(() => navigator.clipboard.writeText(""));
    await details.getByRole("button", { name: /Copy Mobile Bookmarklet|Bookmarklet Copied!/i }).tap();
    await expect(details.getByRole("button", { name: "Bookmarklet Copied!" })).toBeVisible({
      timeout: 10_000,
    });
    const clipboardText = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboardText.trim().startsWith("javascript:")).toBe(true);
  });

  for (const theme of ["light", "dark"] as const) {
    for (const route of [
      { name: "Home", path: "/" },
      { name: "Mobile", path: "/mobile/" },
    ]) {
      test(`Axe-Core WCAG 2.1 AA on ${route.name} (${theme}, 390x844) has 0 critical/serious violations`, async ({
        page,
      }) => {
        await page.addInitScript((t) => {
          window.localStorage.setItem(
            "resplayer_studio_state_v1",
            JSON.stringify({ theme: t, advancedMode: false, storageDriver: "LOCAL_STORAGE" })
          );
          document.documentElement.setAttribute("data-theme", t);
        }, theme);

        await page.goto(`${STUDIO_URL}${route.path}`, { waitUntil: "networkidle" });
        await page.evaluate((t) => {
          document.documentElement.setAttribute("data-theme", t);
        }, theme);
        await page.waitForTimeout(250);

        if (theme === "dark" && route.path === "/mobile/") {
          await page.getByRole("tab", { name: "iPhone", exact: true }).tap();
          await page.waitForTimeout(200);
          await page.screenshot({
            path: path.join(MOBILE_SCREENSHOT_DIR, "mobile-setup-hub-dark.png"),
            fullPage: false,
          });
        }

        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();

        const severe = results.violations.filter(
          (v) => v.impact === "critical" || v.impact === "serious"
        );
        if (results.violations.length > 0) {
          console.log(
            `[axe-mobile:${theme}:${route.name}]`,
            JSON.stringify(
              results.violations.map((v) => ({
                id: v.id,
                impact: v.impact,
                help: v.help,
                nodes: v.nodes.length,
              }))
            )
          );
        }

        expect(severe, `Severe mobile a11y violations on ${route.name} (${theme})`).toEqual([]);
      });
    }
  }
});
