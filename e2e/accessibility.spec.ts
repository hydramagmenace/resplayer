import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { STUDIO_URL } from "./helpers";

function encodeSampleShare(): string {
  const payload = {
    v: 1,
    title: "Accessible Share Preview",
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

const ROUTES = [
  { name: "Home", path: "/" },
  { name: "Open", path: "/open/?demo=storefront" },
  { name: "Site", path: `/site/?origin=${encodeURIComponent("https://shop.example.com")}` },
  { name: "Settings", path: "/settings/" },
  { name: "Mobile", path: "/mobile/" },
  { name: "Share", path: `/share/#data=${encodeSampleShare()}` },
  { name: "Playground", path: "/playground/" },
];

for (const theme of ["light", "dark"] as const) {
  test.describe(`Axe-Core WCAG 2.1 AA (${theme} mode)`, () => {
    for (const route of ROUTES) {
      test(`${route.name} has 0 critical/serious violations`, async ({ page }) => {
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

        const results = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();

        const severe = results.violations.filter(
          (v) => v.impact === "critical" || v.impact === "serious"
        );
        const summary = results.violations.map((v) => ({
          id: v.id,
          impact: v.impact,
          help: v.help,
          nodes: v.nodes.length,
        }));
        if (summary.length > 0) {
          console.log(`[axe:${theme}:${route.name}]`, JSON.stringify(summary));
        }

        expect(severe, `Severe a11y violations on ${route.name} (${theme})`).toEqual([]);
      });
    }
  });
}

test.describe("Keyboard navigation & prefers-reduced-motion", () => {
  test("navigates interactive controls via keyboard and closes popover with Escape", async ({
    page,
  }) => {
    await page.goto(`${STUDIO_URL}/`, { waitUntil: "networkidle" });

    // Tab through initial interactive header controls and confirm focus-visible stays on document
    await page.keyboard.press("Tab");
    const firstFocusedTag = await page.evaluate(() => document.activeElement?.tagName ?? "");
    expect(["A", "BUTTON", "INPUT"]).toContain(firstFocusedTag);

    // Open sandbox popover via Enter on focused button, cancel with Escape
    const revBtn = page.getByTestId("sandbox-metric-revenue");
    await revBtn.focus();
    await page.keyboard.press("Enter");
    const popover = page.getByRole("form", { name: /Edit/i });
    await expect(popover).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(popover).toHaveCount(0);
  });

  test("honors prefers-reduced-motion: reduce (<= 120ms transitions/animations)", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: "reduce",
    });
    try {
      const page = await context.newPage();
      await page.goto(`${STUDIO_URL}/`, { waitUntil: "networkidle" });

      const reduced = await page.evaluate(() => {
        const matches = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const durations: Array<{ tag: string; transition: string; animation: string }> = [];
        const nodes = Array.from(document.querySelectorAll("button, a, .rl-card, .resplayer-glass-pill")).slice(0, 20);
        for (const el of nodes) {
          const cs = window.getComputedStyle(el);
          durations.push({
            tag: el.tagName,
            transition: cs.transitionDuration,
            animation: cs.animationDuration,
          });
        }
        return { matches, durations };
      });

      expect(reduced.matches).toBe(true);
      const parseMaxSeconds = (val: string) =>
        Math.max(
          ...val
            .split(",")
            .map((part) => part.trim())
            .map((part) => {
              if (part.endsWith("ms")) return Number.parseFloat(part) / 1000;
              if (part.endsWith("s")) return Number.parseFloat(part);
              return 0;
            })
        );

      for (const d of reduced.durations) {
        expect(parseMaxSeconds(d.transition)).toBeLessThanOrEqual(0.125);
        expect(parseMaxSeconds(d.animation)).toBeLessThanOrEqual(0.125);
      }
    } finally {
      await context.close();
    }
  });
});
