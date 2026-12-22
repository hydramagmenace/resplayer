import { test, expect, type BrowserContext, type CDPSession, type Frame, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import path from "node:path";
import {
  API_URL,
  STUDIO_URL,
  collectText,
  getAttr,
  hasClass,
  type CdpNode,
} from "./helpers";

const EXPERIENCE_SCREENSHOT_DIR =
  "/home/elvin/.gemini/antigravity-cli/brain/eaac7948-732c-4982-ba60-085e6974b640";
const IPHONE_VIEWPORT = { width: 390, height: 844 };
const DESKTOP_VIEWPORT = { width: 1280, height: 800 };

fs.mkdirSync(EXPERIENCE_SCREENSHOT_DIR, { recursive: true });

interface FrameBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

async function getPreviewFrame(page: Page, timeoutMs = 15_000): Promise<Frame> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const found = page.frames().find((f) => f.url().includes("/api/v1/preview"));
    if (found) return found;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for live preview iframe (${timeoutMs}ms)`);
}

async function getPreviewCdp(
  context: BrowserContext,
  page: Page,
  frame: Frame
): Promise<{ cdp: CDPSession; scopedToFrame: boolean }> {
  try {
    const frameCdp = await context.newCDPSession(frame);
    return { cdp: frameCdp, scopedToFrame: true };
  } catch {
    const pageCdp = await context.newCDPSession(page);
    return { cdp: pageCdp, scopedToFrame: false };
  }
}

interface CdpNodeWithDoc extends CdpNode {
  contentDocument?: CdpNodeWithDoc;
}

function findInTreeDeep(
  root: CdpNodeWithDoc,
  predicate: (node: CdpNodeWithDoc) => boolean
): CdpNodeWithDoc | null {
  if (predicate(root)) return root;
  if (root.contentDocument) {
    const found = findInTreeDeep(root.contentDocument, predicate);
    if (found) return found;
  }
  for (const child of (root.children ?? []) as CdpNodeWithDoc[]) {
    const found = findInTreeDeep(child, predicate);
    if (found) return found;
  }
  for (const sr of (root.shadowRoots ?? []) as CdpNodeWithDoc[]) {
    const found = findInTreeDeep(sr, predicate);
    if (found) return found;
  }
  return null;
}

async function getIframeShadowRoot(cdp: CDPSession): Promise<CdpNodeWithDoc | null> {
  const { root } = (await cdp.send("DOM.getDocument", {
    depth: -1,
    pierce: true,
  })) as { root: CdpNodeWithDoc };

  const host = findInTreeDeep(root, (n) => getAttr(n, "id") === "resplayer-hud-root");
  if (!host || !host.shadowRoots || host.shadowRoots.length === 0) return null;
  return host.shadowRoots[0] as CdpNodeWithDoc;
}

async function waitForIframeHudNode(
  cdp: CDPSession,
  predicate: (node: CdpNode) => boolean,
  timeoutMs = 12_000
): Promise<CdpNode> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const shadow = await getIframeShadowRoot(cdp);
    if (shadow) {
      const node = findInTreeDeep(shadow, predicate);
      if (node) return node;
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`Timed out waiting for iframe HUD node (${timeoutMs}ms)`);
}

async function getIframeHudBoxInFrame(
  cdp: CDPSession,
  node: CdpNode,
  frameBox: FrameBox,
  scopedToFrame: boolean
): Promise<{ left: number; top: number; right: number; bottom: number; width: number; height: number } | null> {
  try {
    const { model } = (await cdp.send("DOM.getBoxModel", {
      backendNodeId: node.backendNodeId,
    })) as { model: { border: number[]; width: number; height: number } };
    const xs = [model.border[0], model.border[2], model.border[4], model.border[6]];
    const ys = [model.border[1], model.border[3], model.border[5], model.border[7]];
    const rawLeft = Math.min(...xs);
    const rawRight = Math.max(...xs);
    const rawTop = Math.min(...ys);
    const rawBottom = Math.max(...ys);
    const offsetX = scopedToFrame ? 0 : frameBox.x;
    const offsetY = scopedToFrame ? 0 : frameBox.y;
    return {
      left: rawLeft - offsetX,
      top: rawTop - offsetY,
      right: rawRight - offsetX,
      bottom: rawBottom - offsetY,
      width: rawRight - rawLeft,
      height: rawBottom - rawTop,
    };
  } catch {
    return null;
  }
}

async function tapIframeHudNode(
  page: Page,
  cdp: CDPSession,
  frameBox: FrameBox,
  scopedToFrame: boolean,
  predicate: (node: CdpNode) => boolean,
  timeoutMs = 12_000
): Promise<CdpNode> {
  const start = Date.now();
  let lastError: unknown;
  while (Date.now() - start < timeoutMs) {
    try {
      const shadow = await getIframeShadowRoot(cdp);
      if (shadow) {
        const node = findInTreeDeep(shadow, predicate);
        if (node && !hasClass(node, "hidden")) {
          const { model } = (await cdp.send("DOM.getBoxModel", {
            backendNodeId: node.backendNodeId,
          })) as { model: { content: number[]; width: number; height: number } };
          if (model.width > 0 && model.height > 0) {
            const xs = [model.content[0], model.content[2], model.content[4], model.content[6]];
            const ys = [model.content[1], model.content[3], model.content[5], model.content[7]];
            const offsetX = scopedToFrame ? frameBox.x : 0;
            const offsetY = scopedToFrame ? frameBox.y : 0;
            const cx = offsetX + (Math.min(...xs) + Math.max(...xs)) / 2;
            const cy = offsetY + (Math.min(...ys) + Math.max(...ys)) / 2;
            await page.touchscreen.tap(cx, cy);
            return node;
          }
        }
      }
    } catch (err) {
      lastError = err;
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(
    `Timed out tapping iframe HUD node: ${lastError instanceof Error ? lastError.message : "not found"}`
  );
}

test.describe("Zero-Install Live Web Editor — Mobile (390x844 touch, NO extension/userscript)", () => {
  test("launches Online Store from Home, edits $149.00 -> $89.00 inside iframe HUD, persists reload, toggles Original, shares #edits= link", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: IPHONE_VIEWPORT,
      hasTouch: true,
    });
    await context.grantPermissions(["clipboard-read", "clipboard-write"], {
      origin: STUDIO_URL,
    });

    try {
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

      // 1. Open Home on 390x844 -> verify Instant Website Launcher + 3 demo buttons
      await page.goto(`${STUDIO_URL}/`, { waitUntil: "networkidle" });
      await expect(page.getByTestId("home-url-input")).toBeVisible();
      await expect(page.getByTestId("home-open-btn")).toBeVisible();
      const storeDemoLink = page.getByRole("link", { name: "Online Store" });
      await expect(storeDemoLink).toBeVisible();
      await expect(page.getByRole("link", { name: "Analytics Dashboard" })).toBeVisible();
      await expect(page.getByRole("link", { name: "News Article" })).toBeVisible();

      await page.screenshot({
        path: path.join(EXPERIENCE_SCREENSHOT_DIR, "home-mobile-launcher.png"),
        fullPage: false,
      });

      // 2. Tap Online Store -> arrives at /open/?demo=storefront
      await storeDemoLink.tap();
      await page.waitForURL(/\/open\/\?demo=storefront/);

      const iframeEl = page.getByTestId("live-preview-frame");
      await expect(iframeEl).toBeVisible();
      const frameLoc = page.frameLocator('[data-testid="live-preview-frame"]');
      const revenueEl = frameLoc.getByTestId("metric-revenue");
      await expect(revenueEl).toHaveText("$149.00");
      await expect(frameLoc.locator("body")).toHaveAttribute("data-demo-loaded", "true");

      const frame = await getPreviewFrame(page);
      const frameBox = await iframeEl.boundingBox();
      expect(frameBox).not.toBeNull();
      if (!frameBox) throw new Error("Missing iframe bounding box");

      // Confirm closed Shadow DOM inside iframe (NO extension/userscript injected by test!)
      const shadowClosed = await frame.evaluate(() => {
        const host = document.getElementById("resplayer-hud-root");
        return { exists: Boolean(host), isClosed: host ? host.shadowRoot === null : false };
      });
      expect(shadowClosed).toEqual({ exists: true, isClosed: true });

      const { cdp, scopedToFrame } = await getPreviewCdp(context, page, frame);

      // 3. Inside iframe HUD: expand Floating Glass Pill -> tap Edit Page
      await tapIframeHudNode(page, cdp, frameBox, scopedToFrame, (n) => hasClass(n, "pill-trigger"));
      await tapIframeHudNode(
        page,
        cdp,
        frameBox,
        scopedToFrame,
        (n) => n.nodeName === "BUTTON" && collectText(n).includes("Edit Page")
      );

      // Confirm edit banner is visible and compact on 1 line at 390px
      const editBanner = await waitForIframeHudNode(cdp, (n) => hasClass(n, "edit-banner"));
      expect(hasClass(editBanner, "hidden")).toBe(false);
      const bannerBox = await getIframeHudBoxInFrame(cdp, editBanner, frameBox, scopedToFrame);
      expect(bannerBox).not.toBeNull();
      if (bannerBox) {
        // Single-line compact banner housing a 44px touch-target Done button (~50px tall)
        expect(bannerBox.height).toBeLessThanOrEqual(64);
        expect(bannerBox.right).toBeLessThanOrEqual(frameBox.width + 2);
      }

      // 4. Tap "$149.00" -> Mobile Bottom Sheet opens inside viewport
      await revenueEl.tap();
      const popNode = await waitForIframeHudNode(
        cdp,
        (n) => getAttr(n, "data-testid") === "resplayer-edit-popover" && !hasClass(n, "hidden")
      );
      await page.waitForTimeout(260);
      const popBox = await getIframeHudBoxInFrame(cdp, popNode, frameBox, scopedToFrame);
      expect(popBox).not.toBeNull();
      if (popBox) {
        expect(popBox.left).toBeGreaterThanOrEqual(-1);
        expect(popBox.top).toBeGreaterThanOrEqual(-1);
        expect(popBox.right).toBeLessThanOrEqual(frameBox.width + 1);
        expect(popBox.bottom).toBeLessThanOrEqual(frameBox.height + 1);
      }

      // Edit to "$89.00" and tap Save
      const popInput = await waitForIframeHudNode(cdp, (n) => hasClass(n, "popover-input"));
      await tapIframeHudNode(
        page,
        cdp,
        frameBox,
        scopedToFrame,
        (n) => n.backendNodeId === popInput.backendNodeId
      );
      await page.keyboard.press("Control+A");
      await page.keyboard.type("$89.00");
      await tapIframeHudNode(page, cdp, frameBox, scopedToFrame, (n) => hasClass(n, "popover-save"));

      // Verify "$89.00" renders immediately and parent bar shows 1 edit
      await expect(revenueEl).toHaveText("$89.00");
      await expect(page.getByTestId("open-drawer-btn")).toContainText("Edits (1)");

      await page.screenshot({
        path: path.join(EXPERIENCE_SCREENSHOT_DIR, "open-mobile-edited.png"),
        fullPage: false,
      });

      // 5. Tap parent Reload button -> "$89.00" persists
      await page.getByTestId("open-reload-btn").tap();
      await expect(frameLoc.getByTestId("metric-revenue")).toHaveText("$89.00");
      await expect(frameLoc.locator("body")).toHaveAttribute("data-demo-loaded", "true");
      await expect(page.getByTestId("open-drawer-btn")).toContainText("Edits (1)");

      // 6. Full browser page.reload() -> "$89.00" persists automatically with ZERO extension
      await page.reload({ waitUntil: "networkidle" });
      await expect(frameLoc.getByTestId("metric-revenue")).toHaveText("$89.00");
      await expect(frameLoc.locator("body")).toHaveAttribute("data-demo-loaded", "true");
      await expect(page.getByTestId("open-drawer-btn")).toContainText("Edits (1)");

      // 7. Toggle Original <-> My Edits from parent /open/ bar
      const modeToggle = page.getByTestId("open-mode-toggle");
      await modeToggle.getByRole("button", { name: "Original", exact: true }).tap();
      await expect(frameLoc.getByTestId("metric-revenue")).toHaveText("$149.00");

      await modeToggle.getByRole("button", { name: "My Edits", exact: true }).tap();
      await expect(frameLoc.getByTestId("metric-revenue")).toHaveText("$89.00");

      // 8. Tap Share -> read copied /open/?demo=storefront#edits=... URL
      await page.getByTestId("open-share-btn").tap();
      await expect(page.getByText(/Share link copied!/i)).toBeVisible({ timeout: 10_000 });
      const shareUrl = await page.evaluate(() => navigator.clipboard.readText());
      expect(shareUrl).toContain("/open/?demo=storefront#edits=");
      await expect(page.getByTestId("open-share-popover")).toBeVisible();
      await expect(page.getByTestId("share-popover-whatsapp-link")).toHaveAttribute(
        "href",
        /^https:\/\/wa\.me\/\?text=/
      );

      // 9. Open share link in a brand-new clean mobile browser context -> "$89.00" immediately
      const cleanRecipientContext = await browser.newContext({
        viewport: IPHONE_VIEWPORT,
        hasTouch: true,
      });
      try {
        const recipientPage = await cleanRecipientContext.newPage();
        const recipientErrors: string[] = [];
        recipientPage.on("pageerror", (err) => recipientErrors.push(err.message));

        await recipientPage.goto(shareUrl, { waitUntil: "networkidle" });
        const recipientFrame = recipientPage.frameLocator('[data-testid="live-preview-frame"]');
        await expect(recipientFrame.getByTestId("metric-revenue")).toHaveText("$89.00", {
          timeout: 15_000,
        });
        await expect(recipientPage.getByTestId("open-drawer-btn")).toContainText("Edits (1)");
        expect(recipientErrors).toEqual([]);
      } finally {
        await cleanRecipientContext.close();
      }

      expect(pageErrors).toEqual([]);
      expect(hydrationWarnings).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test("switches to Analytics and News Article demos cleanly inside /open/", async ({ page }) => {
    await page.setViewportSize(IPHONE_VIEWPORT);
    await page.goto(`${STUDIO_URL}/open/?demo=analytics`, { waitUntil: "networkidle" });
    const frameLoc = page.frameLocator('[data-testid="live-preview-frame"]');
    await expect(frameLoc.getByTestId("metric-revenue")).toHaveText("$84,200");
    await expect(frameLoc.getByTestId("metric-users")).toHaveText("1,240");

    await page.getByRole("button", { name: /Open News Article demo/i }).click();
    await page.waitForURL(/\/open\/\?demo=article/);
    await expect(frameLoc.getByTestId("article-headline")).toHaveText(
      "Small Teams Ship Faster With Clear Tools"
    );
    await expect(frameLoc.getByTestId("article-author")).toHaveText("Elena Brooks");
  });
});

test.describe("Desktop Launcher, Live Editor & Screenshots (1280x800 & 390x844)", () => {
  test("captures Home desktop launcher, /open/ desktop editor, and redesigned /mobile/ wizard", async ({
    page,
  }) => {
    // Home desktop
    await page.setViewportSize(DESKTOP_VIEWPORT);
    await page.goto(`${STUDIO_URL}/`, { waitUntil: "networkidle" });
    await expect(page.getByTestId("home-url-input")).toBeVisible();
    await expect(page.getByRole("link", { name: "Online Store" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Analytics Dashboard" })).toBeVisible();
    await expect(page.getByRole("link", { name: "News Article" })).toBeVisible();
    await page.screenshot({
      path: path.join(EXPERIENCE_SCREENSHOT_DIR, "home-desktop-launcher.png"),
      fullPage: false,
    });

    // /open/ desktop live demo editor
    await page.goto(`${STUDIO_URL}/open/?demo=storefront`, { waitUntil: "networkidle" });
    const frameLoc = page.frameLocator('[data-testid="live-preview-frame"]');
    await expect(frameLoc.getByTestId("metric-revenue")).toHaveText("$149.00");
    await expect(frameLoc.locator("body")).toHaveAttribute("data-demo-loaded", "true");
    await page.waitForTimeout(250);
    await page.screenshot({
      path: path.join(EXPERIENCE_SCREENSHOT_DIR, "open-desktop-editor.png"),
      fullPage: false,
    });

    // Redesigned /mobile/ zero-jargon wizard on 390x844
    await page.setViewportSize(IPHONE_VIEWPORT);
    await page.goto(`${STUDIO_URL}/mobile/`, { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { name: /Edit pages right from your phone/i })
    ).toBeVisible();
    const iosBox = await page.getByRole("tab", { name: "iPhone", exact: true }).boundingBox();
    const androidBox = await page.getByRole("tab", { name: "Android", exact: true }).boundingBox();
    const desktopBox = await page.getByRole("tab", { name: "Desktop", exact: true }).boundingBox();
    expect(iosBox && androidBox && desktopBox).toBeTruthy();
    if (iosBox && androidBox && desktopBox) {
      expect(Math.abs(iosBox.y - androidBox.y)).toBeLessThanOrEqual(2);
      expect(Math.abs(iosBox.y - desktopBox.y)).toBeLessThanOrEqual(2);
    }
    await page.waitForTimeout(200);
    await page.screenshot({
      path: path.join(EXPERIENCE_SCREENSHOT_DIR, "mobile-guided-setup.png"),
      fullPage: false,
    });
  });
});

test.describe("Preview Proxy SSRF Protection & Calm Recovery UX", () => {
  test("blocks private and metadata URLs with HTTP 403 and shows calm recovery card on /open/", async ({
    request,
    page,
  }) => {
    const blockedUrls = [
      "http://127.0.0.1:4000/api/v1/health",
      "http://169.254.169.254/latest/meta-data/",
    ];

    for (const target of blockedUrls) {
      const res = await request.get(
        `${API_URL}/api/v1/preview?url=${encodeURIComponent(target)}`
      );
      expect(res.status(), `Expected 403 for ${target}`).toBe(403);
      const body = (await res.json()) as { error?: { code?: string } };
      expect(body.error?.code).toBe("BLOCKED_PRIVATE_URL");
    }

    // Verify /open/ displays calm recovery UI instead of raw error
    await page.setViewportSize(IPHONE_VIEWPORT);
    await page.goto(
      `${STUDIO_URL}/open/?url=${encodeURIComponent("http://127.0.0.1:4000/api/v1/health")}`,
      { waitUntil: "networkidle" }
    );
    await expect(
      page.getByRole("heading", {
        name: /This website needs your personal login or blocks web previews/i,
      })
    ).toBeVisible();
    await expect(page.getByRole("button", { name: /Try Demo Store Instead/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /Edit Logged-In Sites Safely/i })).toBeVisible();
  });
});

test.describe("Desktop Extension Download & WhatsApp Snapshot Share Flow", () => {
  test("exposes Download Chrome Extension in Header Install modal and /mobile/ Desktop tab with valid PK zip", async ({
    page,
    request,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await page.setViewportSize(DESKTOP_VIEWPORT);
    await page.goto(`${STUDIO_URL}/`, { waitUntil: "networkidle" });

    // Header Install modal
    await page.getByRole("button", { name: "Install extension" }).click();
    const modalBtn = page.getByTestId("download-chrome-ext-btn");
    await expect(modalBtn).toBeVisible();
    await expect(modalBtn).toContainText("Download Chrome Extension");
    const modalHref = await modalBtn.getAttribute("href");
    expect(modalHref).toBe("/mobile/resplayer-chrome-mv3.zip");

    // Verify zip endpoint serves HTTP 200 with PK zip magic bytes
    const zipRes = await request.get(`${STUDIO_URL}${modalHref}`);
    expect(zipRes.status()).toBe(200);
    const zipBuf = await zipRes.body();
    expect(zipBuf.length).toBeGreaterThan(1000);
    expect(zipBuf[0]).toBe(0x50); // 'P'
    expect(zipBuf[1]).toBe(0x4b); // 'K'

    // Check Axe on open Install modal
    const modalAxe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(
      modalAxe.violations.filter((v) => v.impact === "critical" || v.impact === "serious")
    ).toEqual([]);

    // Navigate to /mobile/ Desktop tab
    await page.getByRole("button", { name: "Got it" }).click();
    await page.goto(`${STUDIO_URL}/mobile/`, { waitUntil: "networkidle" });
    await page.getByRole("tab", { name: "Desktop", exact: true }).click();
    const mobileBtn = page.getByTestId("mobile-download-chrome-btn");
    await expect(mobileBtn).toBeVisible();
    await expect(mobileBtn).toContainText("Download Chrome Extension");
    await expect(mobileBtn).toHaveAttribute("href", "/mobile/resplayer-chrome-mv3.zip");

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test("opens hosted WhatsApp snapshot in clean mobile Client View with script stripping, localStorage persistence, Original toggle, and Clear saved edits", async ({
    browser,
    request,
  }) => {
    const createRes = await request.post(`${API_URL}/api/v1/snapshots/public`, {
      data: {
        title: "Q4 Client Dashboard",
        targetUrl: "https://dashboard.example.com/reports/q4",
        sessionName: "Client Q4",
        rules: [
          {
            id: "rule_dash_balance",
            name: "Update revenue balance",
            originalPreview: "$12,450.00",
            editedPreview: "$48,900.00",
            mode: "DOM_PATCH",
            domSelector: '[data-testid="dash-balance"]',
          },
        ],
        capturedHtml: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Q4 Dashboard</title>
    <style>
      body { font-family: system-ui, sans-serif; margin: 0; padding: 24px; background: #f8fafc; color: #0f172a; }
      .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px; }
      .label { font-size: 13px; color: #475569; margin: 0 0 8px; }
      .metric { font-size: 32px; font-weight: 700; margin: 0; color: #0b57d0; }
    </style>
    <script>window.__RESPLAYER_XSS_EXECUTED__ = true;</script>
  </head>
  <body>
    <main class="card" onclick="window.__RESPLAYER_XSS_EXECUTED__ = true;">
      <p class="label">Quarterly Revenue</p>
      <h1 class="metric" data-testid="dash-balance">$12,450.00</h1>
    </main>
  </body>
</html>`,
      },
    });
    expect(createRes.status()).toBe(201);
    const created = (await createRes.json()) as {
      shareToken: string;
      expiresAt: string;
      hasCapturedHtml: boolean;
    };
    expect(created.shareToken).toMatch(/^[A-Za-z0-9_-]{12,16}$/);
    expect(created.hasCapturedHtml).toBe(true);

    const context = await browser.newContext({
      viewport: IPHONE_VIEWPORT,
      hasTouch: true,
    });
    try {
      const page = await context.newPage();
      const pageErrors: string[] = [];
      const consoleErrors: string[] = [];
      page.on("pageerror", (err) => pageErrors.push(err.message));
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
      });

      await page.goto(
        `${STUDIO_URL}/open/?s=${encodeURIComponent(created.shareToken)}&client=1`,
        { waitUntil: "networkidle" }
      );

      // Clean Client View bar renders without full toolbar / overflow
      await expect(page.getByTestId("client-view-bar")).toBeVisible();
      await expect(page.getByTestId("client-view-title")).toContainText("Q4 Client Dashboard");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth + 1
      );
      expect(overflow).toBe(true);

      const frameLoc = page.frameLocator('[data-testid="live-preview-frame"]');
      const balanceEl = frameLoc.getByTestId("dash-balance");
      await expect(balanceEl).toHaveText("$48,900.00", { timeout: 15_000 });

      // Verify injected <script> and inline event handler were stripped
      const previewFrame = await getPreviewFrame(page);
      const xssFlag = await previewFrame.evaluate(
        () => Boolean((window as unknown as { __RESPLAYER_XSS_EXECUTED__?: boolean }).__RESPLAYER_XSS_EXECUTED__)
      );
      expect(xssFlag).toBe(false);

      // Check Axe-Core on Clean Client View
      const clientAxe = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(
        clientAxe.violations.filter((v) => v.impact === "critical" || v.impact === "serious")
      ).toEqual([]);

      // Full page.reload() -> $48,900.00 persists from localStorage-first hydration
      await page.reload({ waitUntil: "networkidle" });
      await expect(frameLoc.getByTestId("dash-balance")).toHaveText("$48,900.00", {
        timeout: 15_000,
      });

      // Toggle Original -> restores $12,450.00; toggle back -> restores $48,900.00
      const modeToggle = page.getByTestId("open-mode-toggle");
      await modeToggle.getByRole("button", { name: "Original", exact: true }).tap();
      await expect(frameLoc.getByTestId("dash-balance")).toHaveText("$12,450.00");

      await modeToggle.getByRole("button", { name: "Edited", exact: true }).tap();
      await expect(frameLoc.getByTestId("dash-balance")).toHaveText("$48,900.00");

      // Tap Clear saved edits -> restores $12,450.00 even after another reload
      await page.getByTestId("client-clear-edits-btn").tap();
      await expect(frameLoc.getByTestId("dash-balance")).toHaveText("$12,450.00");

      await page.reload({ waitUntil: "networkidle" });
      await expect(frameLoc.getByTestId("dash-balance")).toHaveText("$12,450.00", {
        timeout: 15_000,
      });

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });
});

const AUDIT_ROUTES = [
  { name: "Home", path: "/" },
  { name: "Open", path: "/open/?demo=storefront" },
  { name: "Mobile", path: "/mobile/" },
];

for (const vp of [
  { name: "390x844", viewport: IPHONE_VIEWPORT, hasTouch: true },
  { name: "1280x800", viewport: DESKTOP_VIEWPORT, hasTouch: false },
]) {
  for (const theme of ["light", "dark"] as const) {
    test.describe(`Zero Overflow & Axe-Core WCAG 2.1 AA — ${vp.name} (${theme})`, () => {
      test.use({ viewport: vp.viewport, hasTouch: vp.hasTouch });

      for (const route of AUDIT_ROUTES) {
        test(`${route.name} has zero horizontal overflow and 0 critical/serious Axe violations`, async ({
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

          const metrics = await page.evaluate(() => ({
            scrollWidth: document.documentElement.scrollWidth,
            innerWidth: window.innerWidth,
          }));
          expect(
            metrics.scrollWidth,
            `Horizontal overflow on ${route.name} (${vp.name}, ${theme}): ${metrics.scrollWidth} > ${metrics.innerWidth}`
          ).toBeLessThanOrEqual(metrics.innerWidth + 1);

          const results = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
            .analyze();

          const severe = results.violations.filter(
            (v) => v.impact === "critical" || v.impact === "serious"
          );
          if (results.violations.length > 0) {
            console.log(
              `[axe-exp:${vp.name}:${theme}:${route.name}]`,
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

          expect(
            severe,
            `Severe Axe violations on ${route.name} (${vp.name}, ${theme})`
          ).toEqual([]);
        });
      }
    });
  }
}
