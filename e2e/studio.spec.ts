import { test, expect } from "@playwright/test";
import path from "node:path";
import { API_URL, SCREENSHOT_DIR, STUDIO_URL } from "./helpers";

const FORBIDDEN_DEFAULT_JARGON = [
  "OverrideSession",
  "JSON_PATCH",
  "FULL_REPLACE",
  "localStorage",
  "Bypass Proxy",
  "HAR",
];

test.describe("Static Studio E2E against live API", () => {
  test("Home Hub 20-second sandbox edit, reload persistence, Show Original toggle, and websites grid", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    await page.goto(`${STUDIO_URL}/`, { waitUntil: "networkidle" });
    await expect(
      page.getByRole("heading", { name: /Edit any website on your phone or computer/i })
    ).toBeVisible();
    await expect(page.getByRole("heading", { name: "My Edited Websites" })).toBeVisible();
    await expect(page.getByText("ShopExample").first()).toBeVisible();

    // Plain-English vocabulary check on Home Hub
    const bodyText = await page.locator("body").innerText();
    for (const term of FORBIDDEN_DEFAULT_JARGON) {
      expect(bodyText, `Unexpected jargon "${term}" on Home Hub`).not.toContain(term);
    }

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "studio-home-light.png"),
      fullPage: false,
    });

    // 20-second Interactive Sandbox flow
    await page.getByRole("button", { name: "Edit Page" }).click();
    await page.getByTestId("sandbox-metric-revenue").click();

    const popover = page.getByRole("form", { name: /Edit/i });
    await expect(popover).toBeVisible();
    await expect(popover.getByText("Original: $149.00")).toBeVisible();
    await expect(popover.getByText("Keep even if this website updates")).toBeVisible();

    await popover.getByLabel("New value").fill("$99.00");
    await popover.getByRole("button", { name: "Save" }).click();

    await expect(page.getByTestId("sandbox-metric-revenue")).toHaveText("$99.00");
    await expect(page.getByTestId("sandbox-pill-label")).toHaveText("1 Edit Active");
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "studio-home-sandbox-edited.png"),
      fullPage: false,
    });

    // Reload persistence
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByTestId("sandbox-metric-revenue")).toHaveText("$99.00");
    await expect(page.getByTestId("sandbox-pill-label")).toHaveText("1 Edit Active");

    // Toggle Show Original -> My Edits
    await page.getByRole("button", { name: "Original", exact: true }).first().click();
    await expect(page.getByTestId("sandbox-metric-revenue")).toHaveText("$149.00");
    await expect(page.getByTestId("sandbox-pill-label")).toHaveText("Original");

    await page.getByRole("button", { name: "My Edits", exact: true }).first().click();
    await expect(page.getByTestId("sandbox-metric-revenue")).toHaveText("$99.00");
    await expect(page.getByTestId("sandbox-pill-label")).toHaveText("1 Edit Active");

    expect(errors).toEqual([]);
  });

  test("/site/ Before->After cards, Saved View switching, History/Undo drawer, and plain-English copy", async ({
    page,
  }) => {
    await page.goto(`${STUDIO_URL}/site/?origin=${encodeURIComponent("https://shop.example.com")}`, {
      waitUntil: "networkidle",
    });

    await expect(page.getByRole("heading", { name: "ShopExample" })).toBeVisible();
    await expect(page.getByText("Saved View:")).toBeVisible();

    // Plain-English vocabulary check in default mode
    const bodyText = await page.locator("body").innerText();
    for (const term of FORBIDDEN_DEFAULT_JARGON) {
      expect(bodyText, `Unexpected jargon "${term}" on /site/ default mode`).not.toContain(term);
    }

    // Advanced panel must NOT appear by default
    await expect(page.getByText(/Advanced Developer/i)).toHaveCount(0);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "studio-site-light.png"),
      fullPage: false,
    });

    // Switch Saved Views or create a new Saved View
    await page.getByRole("button", { name: "New View" }).click();
    await page.getByPlaceholder(/Client Presentation/i).fill("Q4 Board Review");
    await page.getByRole("button", { name: /Create View/i }).click();
    await expect(page.getByRole("heading", { name: "Q4 Board Review" })).toBeVisible();

    // Switch back to the first view (has seeded edits & revision history)
    const firstView = page.locator("button", { hasText: /Client|Presentation|Demo/i }).first();
    await firstView.click();

    // Open History drawer on first edit card and trigger rollback/restore if revisions exist
    const historyBtn = page.getByRole("button", { name: /History/i }).first();
    await expect(historyBtn).toBeVisible();
    await historyBtn.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByText(/Revision|Version|History/i).first()).toBeVisible();
    await page.keyboard.press("Escape");
  });

  test("/settings/ Advanced Mode OFF by default, toggle ON reveals Advanced panel on /site/", async ({
    page,
  }) => {
    await page.goto(`${STUDIO_URL}/settings/`, { waitUntil: "networkidle" });

    const advSwitch = page.getByRole("switch", { name: "Enable Advanced Developer Mode" });
    await expect(advSwitch).toBeVisible();
    await expect(advSwitch).toHaveAttribute("aria-checked", "false");

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "studio-settings-light.png"),
      fullPage: false,
    });

    // Confirm Soft Dark mode screenshot cleanly too
    await page.getByRole("button", { name: /^Soft Dark/i }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.goto(`${STUDIO_URL}/`, { waitUntil: "networkidle" });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "studio-home-dark.png"),
      fullPage: false,
    });

    // Switch back to Light and enable Advanced Mode
    await page.goto(`${STUDIO_URL}/settings/`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /^Warm Light/i }).click();
    await page.getByRole("switch", { name: "Enable Advanced Developer Mode" }).click();
    await expect(advSwitch).toHaveAttribute("aria-checked", "true");

    await page.goto(`${STUDIO_URL}/site/?origin=${encodeURIComponent("https://shop.example.com")}`, {
      waitUntil: "networkidle",
    });
    await expect(page.getByText(/URL Pattern/i).first()).toBeVisible();
    await expect(page.getByText(/Match Type/i).first()).toBeVisible();
  });

  test("Cloud Sign Up + Sync + Share a Copy -> /share/?token=... 1-click import", async ({
    page,
    browser,
    request,
  }) => {
    const email = `e2e-${Date.now()}@resplayer.app`;
    const password = "E2ePassword123!";

    // 1. Sign Up via Settings UI against live API on :4000
    await page.goto(`${STUDIO_URL}/settings/`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: "Create Free Account" }).click();
    await page.getByLabel("Your Name").fill("E2E Tester");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Create Account" }).click();

    await expect(page.getByText("Signed In")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText("E2E Tester")).toBeVisible();

    // Read real JWT token stored by Studio to seed a DB-backed origin/session/rule for sync testing
    const tokensRaw = await page.evaluate(() => window.localStorage.getItem("resplayer_studio_auth_v1"));
    expect(tokensRaw).toBeTruthy();
    const { accessToken } = JSON.parse(tokensRaw as string) as { accessToken: string };

    const authHeaders = {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    };

    const originRes = await request.post(`${API_URL}/api/v1/origins`, {
      headers: authHeaders,
      data: { origin: "https://e2e-shop.example.com", label: "E2E Cloud Store" },
    });
    expect(originRes.ok()).toBe(true);
    const originJson = (await originRes.json()) as { id?: string; origin?: { id: string } };
    const originId = originJson.id ?? originJson.origin?.id;
    expect(originId).toBeTruthy();

    const sessRes = await request.post(`${API_URL}/api/v1/sessions`, {
      headers: authHeaders,
      data: { originId, name: "Cloud Demo View", description: "Synced from Postgres" },
    });
    expect(sessRes.ok()).toBe(true);
    const sessJson = (await sessRes.json()) as { id?: string; session?: { id: string } };
    const sessionId = sessJson.id ?? sessJson.session?.id;
    expect(sessionId).toBeTruthy();

    const ruleRes = await request.post(`${API_URL}/api/v1/sessions/${sessionId}/rules`, {
      headers: authHeaders,
      data: {
        name: "Discounted Revenue",
        originalPreview: "$149.00",
        editedPreview: "$79.00",
        mode: "JSON_PATCH",
        matchType: "GLOB",
        urlPattern: "*/api/v1/demo/storefront*",
        payload: {
          __resplayerPatch: "paths",
          edits: [{ path: ["metrics", "revenue"], value: "$79.00" }],
        },
        responseHeaders: { Authorization: "Bearer secret-must-be-stripped" },
      },
    });
    expect(ruleRes.ok()).toBe(true);

    // 2. Click "Sync Now" in Settings UI and verify real DB origin syncs into Studio
    await page.getByRole("button", { name: "Sync Now" }).click();
    await expect(page.getByText(/Last synced/i)).toBeVisible();

    await page.goto(`${STUDIO_URL}/`, { waitUntil: "networkidle" });
    await expect(page.getByText("E2E Cloud Store")).toBeVisible();

    // 3. Open /site/ for the cloud-synced origin and create a hosted Share link
    await page.getByRole("link", { name: /E2E Cloud Store/i }).first().click();
    await expect(page.getByRole("heading", { name: "E2E Cloud Store" })).toBeVisible();
    await expect(page.getByText("Discounted Revenue")).toBeVisible();

    await page.getByRole("button", { name: "Share a Copy" }).click();
    const shareModal = page.getByRole("dialog");
    await expect(shareModal).toBeVisible();
    await shareModal.getByRole("button", { name: /Create|Generate/i }).click();

    const shareInput = shareModal.locator("input[readonly]");
    await expect(shareInput).toHaveValue(/\/share\/\?token=/, { timeout: 10_000 });
    const shareUrl = await shareInput.inputValue();
    expect(shareUrl).toContain("/share/?token=");

    // 4. Open /share/?token=... in a brand new unauthenticated browser context & 1-click import
    const freshContext = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    try {
      const sharePage = await freshContext.newPage();
      await sharePage.goto(shareUrl, { waitUntil: "networkidle" });

      await expect(sharePage.getByText(/Shared Copy · Read-Only Preview/i)).toBeVisible();
      await expect(sharePage.getByText("Hosted Link")).toBeVisible();
      await expect(sharePage.getByText("Discounted Revenue")).toBeVisible();
      await expect(sharePage.getByText("$149.00")).toBeVisible();
      await expect(sharePage.getByText("$79.00")).toBeVisible();

      await sharePage.screenshot({
        path: path.join(SCREENSHOT_DIR, "studio-share-light.png"),
        fullPage: false,
      });

      await sharePage.getByRole("button", { name: "Import to My Browser" }).click();
      await sharePage.waitForURL(/\/site\//);
      await expect(sharePage.getByText("Discounted Revenue")).toBeVisible();
      await expect(sharePage.getByText("$79.00")).toBeVisible();

      // Missing token shows friendly not-found empty state
      await sharePage.goto(`${STUDIO_URL}/share/?token=nonexistent-token-xyz`, {
        waitUntil: "networkidle",
      });
      await expect(sharePage.getByText(/couldn't find that shared copy/i)).toBeVisible();
    } finally {
      await freshContext.close();
    }
  });
});
