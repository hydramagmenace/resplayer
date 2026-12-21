import {
  test,
  expect,
  chromium,
  type BrowserContext,
  type CDPSession,
  type Frame,
  type Locator,
  type Page,
} from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  CHROME_EXECUTABLE,
  EXTENSION_DIST,
  REPO_ROOT,
  STUDIO_URL,
  clickHudNode,
  collectText,
  findInTree,
  getAttr,
  getHudShadowRoot,
  hasClass,
  tapHudNode,
  waitForHudNode,
  type CdpNode,
} from "./helpers";

const AUTH_SCREENSHOT_DIR =
  "/home/elvin/.gemini/antigravity-cli/brain/bbfcf66c-2f9e-4e30-8dfc-1bf8459595e8";
const USERSCRIPT_PATH = path.join(REPO_ROOT, "apps/extension/release/resplayer.user.js");
const IPHONE_VIEWPORT = { width: 390, height: 844 };
const DESKTOP_VIEWPORT = { width: 1280, height: 800 };

fs.mkdirSync(AUTH_SCREENSHOT_DIR, { recursive: true });

function trackRuntimeIssues(page: Page) {
  const pageErrors: string[] = [];
  const hydrationWarnings: string[] = [];

  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("console", (msg) => {
    const text = msg.text();
    if (/#418|hydrat/i.test(text) && (msg.type() === "error" || msg.type() === "warning")) {
      hydrationWarnings.push(`[${msg.type()}] ${text}`);
    }
  });

  return { pageErrors, hydrationWarnings };
}

async function ensureEditModeDesktop(page: Page, cdp: CDPSession): Promise<void> {
  const shadow = await getHudShadowRoot(cdp);
  const banner = shadow ? findInTree(shadow, (n) => hasClass(n, "edit-banner")) : null;
  if (banner && !hasClass(banner, "hidden")) return;

  // Ensure pill is expanded before clicking "Edit Page"
  const expanded = shadow
    ? findInTree(
        shadow,
        (n) =>
          getAttr(n, "data-testid") === "resplayer-pill" &&
          hasClass(n, "resplayer-glass-pill--expanded")
      )
    : null;
  if (!expanded) {
    await clickHudNode(page, cdp, (n) => hasClass(n, "pill-trigger"));
  }
  await clickHudNode(
    page,
    cdp,
    (n) => n.nodeName === "BUTTON" && collectText(n).includes("Edit Page")
  );
  const activeBanner = await waitForHudNode(
    cdp,
    (n) => hasClass(n, "edit-banner") && !hasClass(n, "hidden")
  );
  expect(hasClass(activeBanner, "hidden")).toBe(false);
}

async function editTargetDesktop(
  page: Page,
  cdp: CDPSession,
  target: Locator,
  expectedOriginal: string,
  newValue: string
): Promise<void> {
  await ensureEditModeDesktop(page, cdp);
  await target.click();

  const popHelper = await waitForHudNode(cdp, (n) => hasClass(n, "popover-helper"));
  expect(collectText(popHelper)).toContain(`Original: ${expectedOriginal}`);

  const popInput = await waitForHudNode(cdp, (n) => hasClass(n, "popover-input"));
  await clickHudNode(page, cdp, (n) => n.backendNodeId === popInput.backendNodeId);
  await page.keyboard.press("Control+A");
  await page.keyboard.type(newValue);
  await clickHudNode(page, cdp, (n) => hasClass(n, "popover-save"));

  await expect(target).toHaveText(newValue);
  // Wait briefly for toast/storage/popover settle before chaining another edit
  await page.waitForTimeout(150);
}

async function ensureEditModeMobile(page: Page, cdp: CDPSession): Promise<void> {
  const shadow = await getHudShadowRoot(cdp);
  const banner = shadow ? findInTree(shadow, (n) => hasClass(n, "edit-banner")) : null;
  if (banner && !hasClass(banner, "hidden")) return;

  const expanded = shadow
    ? findInTree(
        shadow,
        (n) =>
          getAttr(n, "data-testid") === "resplayer-pill" &&
          hasClass(n, "resplayer-glass-pill--expanded")
      )
    : null;
  if (!expanded) {
    await tapHudNode(page, cdp, (n) => hasClass(n, "pill-trigger"));
  }
  await tapHudNode(
    page,
    cdp,
    (n) => n.nodeName === "BUTTON" && collectText(n).includes("Edit Page")
  );
  const activeBanner = await waitForHudNode(
    cdp,
    (n) => hasClass(n, "edit-banner") && !hasClass(n, "hidden")
  );
  expect(hasClass(activeBanner, "hidden")).toBe(false);
}

async function editTargetMobile(
  page: Page,
  cdp: CDPSession,
  target: Locator,
  expectedOriginal: string,
  newValue: string
): Promise<void> {
  await ensureEditModeMobile(page, cdp);
  await target.tap();

  await waitForHudNode(
    cdp,
    (n) => getAttr(n, "data-testid") === "resplayer-edit-popover" && !hasClass(n, "hidden")
  );
  await page.waitForTimeout(200);

  const popHelper = await waitForHudNode(cdp, (n) => hasClass(n, "popover-helper"));
  expect(collectText(popHelper)).toContain(`Original: ${expectedOriginal}`);

  const popInput = await waitForHudNode(cdp, (n) => hasClass(n, "popover-input"));
  await tapHudNode(page, cdp, (n) => n.backendNodeId === popInput.backendNodeId);
  await page.keyboard.press("Control+A");
  await page.keyboard.type(newValue);
  await tapHudNode(page, cdp, (n) => hasClass(n, "popover-save"));

  await expect(target).toHaveText(newValue);
  await page.waitForTimeout(150);
}

interface CdpNodeWithDoc extends CdpNode {
  contentDocument?: CdpNodeWithDoc;
}

interface FrameBox {
  x: number;
  y: number;
  width: number;
  height: number;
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

async function clickIframeHudNode(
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
            await page.mouse.click(cx, cy);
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
    `Timed out clicking iframe HUD node: ${lastError instanceof Error ? lastError.message : "not found"}`
  );
}

test.describe("Logged-In Websites & Cross-Surface Sync E2E", () => {
  test("Test 1 — Desktop MV3 extension handles same-URL login, 3 edits (2 API + 1 DOM), reload, Original/My Edits toggle, sign-out safety, and re-login restore", async () => {
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "resplayer-auth-ext-e2e-"));
    const context = await chromium.launchPersistentContext(userDataDir, {
      executablePath: CHROME_EXECUTABLE,
      headless: false,
      viewport: DESKTOP_VIEWPORT,
      args: [
        "--headless=new",
        `--disable-extensions-except=${EXTENSION_DIST}`,
        `--load-extension=${EXTENSION_DIST}`,
        "--no-sandbox",
      ],
    });

    try {
      const page = context.pages()[0] || (await context.newPage());
      await page.setViewportSize(DESKTOP_VIEWPORT);
      const { pageErrors, hydrationWarnings } = trackRuntimeIssues(page);

      // 1. Visit same-URL logged-in demo while signed out
      await page.goto(`${STUDIO_URL}/playground/?auth=required`, { waitUntil: "networkidle" });
      await expect(page.getByTestId("demo-login-heading")).toHaveText("Sign in to ShopExample");

      // 2. Sign in — URL MUST stay /playground/?auth=required
      await page.getByTestId("demo-signin-btn").click();
      await expect(page.getByTestId("private-balance")).toHaveText("$12,450.00");
      await expect(page.getByTestId("private-plan")).toHaveText("Starter");
      await expect(page.getByTestId("private-greeting")).toHaveText("Welcome back, Alex");
      await expect(page.getByTestId("private-source-badge")).toHaveText("Live Server");
      expect(page.url()).toBe(`${STUDIO_URL}/playground/?auth=required`);

      const cdp = await context.newCDPSession(page);
      await waitForHudNode(cdp, (n) => getAttr(n, "data-testid") === "resplayer-pill");

      // 3. Edit 3 targets: 2 fields on the SAME private API endpoint + 1 static DOM heading
      await editTargetDesktop(
        page,
        cdp,
        page.getByTestId("private-balance"),
        "$12,450.00",
        "$48,900.00"
      );
      await editTargetDesktop(
        page,
        cdp,
        page.getByTestId("private-plan"),
        "Starter",
        "Enterprise"
      );
      await editTargetDesktop(
        page,
        cdp,
        page.getByTestId("private-greeting"),
        "Welcome back, Alex",
        "Welcome back, VIP"
      );

      await expect(page.getByTestId("private-balance")).toHaveText("$48,900.00");
      await expect(page.getByTestId("private-plan")).toHaveText("Enterprise");
      await expect(page.getByTestId("private-greeting")).toHaveText("Welcome back, VIP");

      await page.screenshot({
        path: path.join(AUTH_SCREENSHOT_DIR, "logged-in-desktop-edited.png"),
        fullPage: false,
      });

      // 4. Reload — ALL 3 edits persist directly with ZERO pageerror / React #418 warnings
      await page.reload({ waitUntil: "networkidle" });
      expect(page.url()).toBe(`${STUDIO_URL}/playground/?auth=required`);
      await expect(page.getByTestId("private-balance")).toHaveText("$48,900.00");
      await expect(page.getByTestId("private-plan")).toHaveText("Enterprise");
      await expect(page.getByTestId("private-greeting")).toHaveText("Welcome back, VIP");
      await expect(page.getByTestId("private-source-badge")).toHaveText("Edited Locally");

      // 5. Flip Original — ALL 3 originals return immediately without reload
      await clickHudNode(page, cdp, (n) => hasClass(n, "pill-trigger"));
      await clickHudNode(
        page,
        cdp,
        (n) => hasClass(n, "mode-switch__btn") && collectText(n) === "Original"
      );
      await expect(page.getByTestId("private-balance")).toHaveText("$12,450.00");
      await expect(page.getByTestId("private-plan")).toHaveText("Starter");
      await expect(page.getByTestId("private-greeting")).toHaveText("Welcome back, Alex");

      // 6. Flip My Edits — ALL 3 edits return immediately without reload
      await clickHudNode(
        page,
        cdp,
        (n) => hasClass(n, "mode-switch__btn") && collectText(n) === "My Edits"
      );
      await expect(page.getByTestId("private-balance")).toHaveText("$48,900.00");
      await expect(page.getByTestId("private-plan")).toHaveText("Enterprise");
      await expect(page.getByTestId("private-greeting")).toHaveText("Welcome back, VIP");

      // 7. Sign Out (SAME URL!) — login heading MUST stay 100% untouched
      await page.getByTestId("demo-signout-btn").click();
      expect(page.url()).toBe(`${STUDIO_URL}/playground/?auth=required`);
      await expect(page.getByTestId("demo-login-heading")).toHaveText("Sign in to ShopExample");
      await page.waitForTimeout(350);
      await expect(page.getByTestId("demo-login-heading")).toHaveText("Sign in to ShopExample");

      await page.screenshot({
        path: path.join(AUTH_SCREENSHOT_DIR, "logged-out-screen-untouched.png"),
        fullPage: false,
      });

      // 8. Sign Back In (SAME URL, NO reload!) — ALL 3 edits automatically reappear
      await page.getByTestId("demo-signin-btn").click();
      expect(page.url()).toBe(`${STUDIO_URL}/playground/?auth=required`);
      await expect(page.getByTestId("private-balance")).toHaveText("$48,900.00");
      await expect(page.getByTestId("private-plan")).toHaveText("Enterprise");
      await expect(page.getByTestId("private-greeting")).toHaveText("Welcome back, VIP");

      expect(pageErrors).toEqual([]);
      expect(hydrationWarnings).toEqual([]);
    } finally {
      await context.close();
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  });

  test("Test 2 — Mobile 390x844 touch (resplayer.user.js) same-URL logged-in edit, reload, sign-out safety, and re-login restore", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: IPHONE_VIEWPORT,
      hasTouch: true,
    });

    try {
      await context.addInitScript({ path: USERSCRIPT_PATH });
      const page = await context.newPage();
      const { pageErrors, hydrationWarnings } = trackRuntimeIssues(page);

      // 1. Open same-URL login page and sign in
      await page.goto(`${STUDIO_URL}/playground/?auth=required`, { waitUntil: "networkidle" });
      await expect(page.getByTestId("demo-login-heading")).toHaveText("Sign in to ShopExample");
      await page.getByTestId("demo-signin-btn").tap();

      expect(page.url()).toBe(`${STUDIO_URL}/playground/?auth=required`);
      await expect(page.getByTestId("private-balance")).toHaveText("$12,450.00");
      await expect(page.getByTestId("private-greeting")).toHaveText("Welcome back, Alex");

      const cdp = await context.newCDPSession(page);
      await waitForHudNode(cdp, (n) => getAttr(n, "data-testid") === "resplayer-pill");

      // 2. Edit balance (API) + greeting (static DOM) via mobile bottom sheet
      await editTargetMobile(
        page,
        cdp,
        page.getByTestId("private-balance"),
        "$12,450.00",
        "$48,900.00"
      );
      await editTargetMobile(
        page,
        cdp,
        page.getByTestId("private-greeting"),
        "Welcome back, Alex",
        "Welcome back, VIP"
      );

      await expect(page.getByTestId("private-balance")).toHaveText("$48,900.00");
      await expect(page.getByTestId("private-greeting")).toHaveText("Welcome back, VIP");

      await page.screenshot({
        path: path.join(AUTH_SCREENSHOT_DIR, "logged-in-mobile-edited.png"),
        fullPage: false,
      });

      // 3. Reload persists both edits cleanly with zero pageerror / #418 warnings
      await page.reload({ waitUntil: "networkidle" });
      expect(page.url()).toBe(`${STUDIO_URL}/playground/?auth=required`);
      await expect(page.getByTestId("private-balance")).toHaveText("$48,900.00");
      await expect(page.getByTestId("private-greeting")).toHaveText("Welcome back, VIP");
      await expect(page.getByTestId("private-source-badge")).toHaveText("Edited Locally");

      // 4. Sign out on same URL — login heading stays untouched
      await page.getByTestId("demo-signout-btn").tap();
      expect(page.url()).toBe(`${STUDIO_URL}/playground/?auth=required`);
      await expect(page.getByTestId("demo-login-heading")).toHaveText("Sign in to ShopExample");
      await page.waitForTimeout(350);
      await expect(page.getByTestId("demo-login-heading")).toHaveText("Sign in to ShopExample");

      // 5. Sign back in (NO reload!) — both edits restore automatically
      await page.getByTestId("demo-signin-btn").tap();
      expect(page.url()).toBe(`${STUDIO_URL}/playground/?auth=required`);
      await expect(page.getByTestId("private-balance")).toHaveText("$48,900.00");
      await expect(page.getByTestId("private-greeting")).toHaveText("Welcome back, VIP");

      expect(pageErrors).toEqual([]);
      expect(hydrationWarnings).toEqual([]);
    } finally {
      await context.close();
    }
  });

  test("Test 3 — Cross-surface sync from /open/?demo=storefront edit ($149.00 -> $77.00) into Studio Home", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: DESKTOP_VIEWPORT,
    });

    try {
      const page = await context.newPage();
      const { pageErrors, hydrationWarnings } = trackRuntimeIssues(page);

      // 1. Open Storefront live demo in /open/
      await page.goto(`${STUDIO_URL}/open/?demo=storefront`, { waitUntil: "networkidle" });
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

      const { cdp, scopedToFrame } = await getPreviewCdp(context, page, frame);

      // 2. Edit $149.00 -> $77.00 inside the live iframe HUD
      await clickIframeHudNode(page, cdp, frameBox, scopedToFrame, (n) => hasClass(n, "pill-trigger"));
      await clickIframeHudNode(
        page,
        cdp,
        frameBox,
        scopedToFrame,
        (n) => n.nodeName === "BUTTON" && collectText(n).includes("Edit Page")
      );
      await waitForIframeHudNode(cdp, (n) => hasClass(n, "edit-banner") && !hasClass(n, "hidden"));

      await revenueEl.click();
      await waitForIframeHudNode(
        cdp,
        (n) => getAttr(n, "data-testid") === "resplayer-edit-popover" && !hasClass(n, "hidden")
      );
      const popInput = await waitForIframeHudNode(cdp, (n) => hasClass(n, "popover-input"));
      await clickIframeHudNode(
        page,
        cdp,
        frameBox,
        scopedToFrame,
        (n) => n.backendNodeId === popInput.backendNodeId
      );
      await page.keyboard.press("Control+A");
      await page.keyboard.type("$77.00");
      await clickIframeHudNode(page, cdp, frameBox, scopedToFrame, (n) => hasClass(n, "popover-save"));

      // Confirm iframe edit and parent sync indicator
      await expect(revenueEl).toHaveText("$77.00");
      await expect(page.getByTestId("open-drawer-btn")).toContainText("Edits (1)");
      await page.waitForTimeout(250);

      // 3. Navigate to Studio Home -> verify synced Storefront origin and $77.00 appear
      await page.goto(`${STUDIO_URL}/`, { waitUntil: "networkidle" });
      await expect(page.getByRole("heading", { name: "My Edited Websites" })).toBeVisible();
      await expect(
        page.getByText(/demo-storefront\.resplayer\.app|Demo Storefront/i).first()
      ).toBeVisible();
      await expect(page.getByText("$77.00").first()).toBeVisible();

      expect(pageErrors).toEqual([]);
      expect(hydrationWarnings).toEqual([]);
    } finally {
      await context.close();
    }
  });
});
