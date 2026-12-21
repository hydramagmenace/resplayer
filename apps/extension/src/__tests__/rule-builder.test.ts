import { describe, expect, it } from "vitest";
import {
  applyJsonPatch,
  findValueInResponses,
  clearAutoTraceBuffer,
  recordResponseForAutoTrace,
  type AutoTraceMatch,
} from "@resplayer/shared";
import { buildRuleFromEdit, upsertRuleInSession } from "../shared/rule-builder";

describe("rule-builder from Smart Auto-Trace matches", () => {
  it("builds a JSON_PATCH rule for '$149.00' -> '$99.00' from Auto-Trace match", async () => {
    clearAutoTraceBuffer();
    await recordResponseForAutoTrace("http://localhost:4000/api/v1/demo/storefront", "GET", {
      status: 200,
      body: {
        storeName: "ShopExample",
        metrics: { revenue: "$149.00", revenueCents: 14900, orders: 42, status: "Pending" },
      },
    });

    const matches = findValueInResponses("$149.00");
    expect(matches.length).toBeGreaterThanOrEqual(1);

    const built = buildRuleFromEdit({
      sessionId: "sess_demo",
      originalText: "$149.00",
      newText: "$99.00",
      lockFullReplace: false,
      matches,
      domSelector: '[data-testid="metric-revenue"]',
    });

    expect(built.source).toBe("JSON_PATCH");
    expect(built.rule.mode).toBe("JSON_PATCH");
    expect(built.rule.originalPreview).toBe("$149.00");
    expect(built.rule.editedPreview).toBe("$99.00");
    expect(built.matchedPath).toBe("$.metrics.revenue");
    expect(built.rule.urlPattern).toBe("http://localhost:4000/api/v1/demo/storefront");

    const patched = applyJsonPatch(
      { metrics: { revenue: "$149.00", status: "Pending" } },
      built.rule.inlinePayload
    );
    expect(patched).toEqual({ metrics: { revenue: "$99.00", status: "Pending" } });
  });

  it("merges multiple JSON_PATCH edits on the same endpoint into one rule envelope", async () => {
    clearAutoTraceBuffer();
    await recordResponseForAutoTrace("http://localhost:4000/api/v1/demo/storefront", "GET", {
      status: 200,
      body: { metrics: { revenue: "$149.00", status: "Pending" } },
    });

    const first = buildRuleFromEdit({
      sessionId: "sess_demo",
      originalText: "$149.00",
      newText: "$99.00",
      lockFullReplace: false,
      matches: findValueInResponses("$149.00"),
      domSelector: '[data-testid="metric-revenue"]',
    });

    const second = buildRuleFromEdit({
      sessionId: "sess_demo",
      originalText: "Pending",
      newText: "Approved",
      lockFullReplace: false,
      matches: findValueInResponses("Pending"),
      domSelector: '[data-testid="metric-status"]',
      existingRules: [first.rule],
    });

    expect(second.mergedIntoExisting).toBe(true);
    expect(second.rule.id).toBe(first.rule.id);

    const patched = applyJsonPatch(
      { metrics: { revenue: "$149.00", status: "Pending" } },
      second.rule.inlinePayload
    );
    expect(patched).toEqual({ metrics: { revenue: "$99.00", status: "Approved" } });
  });

  it("builds a FULL_REPLACE rule when 'Keep even if this website updates' is checked", () => {
    const mockMatches: AutoTraceMatch[] = [
      {
        entry: {
          id: "t1",
          url: "http://localhost:4000/api/v1/demo/storefront",
          method: "GET",
          status: 200,
          timestamp: Date.now(),
          body: { metrics: { revenueCents: 14900, status: "Pending" } },
        },
        jsonPath: "$.metrics.revenueCents",
        matchedValue: 14900,
        matchKind: "currency",
        confidence: 0.88,
        suggestedPattern: "http://localhost:4000/api/v1/demo/storefront",
      },
    ];

    const built = buildRuleFromEdit({
      sessionId: "sess_demo",
      originalText: "$149.00",
      newText: "$99.00",
      lockFullReplace: true,
      matches: mockMatches,
      domSelector: '[data-testid="metric-revenue"]',
    });

    expect(built.source).toBe("FULL_REPLACE");
    expect(built.rule.mode).toBe("FULL_REPLACE");
    expect(built.rule.inlinePayload).toEqual({
      metrics: { revenueCents: 9900, status: "Pending" },
    });
  });

  it("falls back to safe DOM_PATCH when no Auto-Trace JSON match exists", () => {
    const built = buildRuleFromEdit({
      sessionId: "sess_demo",
      originalText: "Welcome back",
      newText: "Hello Client",
      lockFullReplace: false,
      matches: [],
      domSelector: "h1",
    });

    expect(built.source).toBe("DOM_PATCH");
    expect(built.rule.mode).toBe("DOM_PATCH");
    expect(built.rule.domPatch).toEqual({
      selector: "h1",
      action: "setText",
      text: "Hello Client",
      originalText: "Welcome back",
      matchOriginalText: true,
      fallbackTextAnchor: true,
    });

    const session = upsertRuleInSession(
      { enabled: true, livePreviewBypass: false, sessionId: "sess_demo", rules: [] },
      built.rule
    );
    expect(session.rules).toHaveLength(1);
    expect(session.version).toBe(2);
  });

  it("scopes DOM_PATCH rules by pageUrl pathname and avoids clobbering logged-out views sharing the same selector", () => {
    const loggedInRule = buildRuleFromEdit({
      sessionId: "sess_auth",
      originalText: "Welcome back, Alex",
      newText: "Welcome back, VIP",
      lockFullReplace: false,
      matches: [],
      domSelector: "h1",
      pageUrl: "http://localhost:3000/playground/?auth=required",
    });

    expect(loggedInRule.rule.urlPattern).toBe("http://localhost:3000/playground/*");
    expect(loggedInRule.rule.domPatch).toEqual({
      selector: "h1",
      action: "setText",
      text: "Welcome back, VIP",
      originalText: "Welcome back, Alex",
      pagePath: "/playground/",
      matchOriginalText: true,
      fallbackTextAnchor: true,
    });

    // Different original text on the exact same selector + pagePath creates a separate rule
    const loggedOutRule = buildRuleFromEdit({
      sessionId: "sess_auth",
      originalText: "Sign in to ShopExample",
      newText: "Sign in to Demo",
      lockFullReplace: false,
      matches: [],
      domSelector: "h1",
      pageUrl: "http://localhost:3000/playground/?auth=required",
      existingRules: [loggedInRule.rule],
    });

    expect(loggedOutRule.mergedIntoExisting).toBe(false);
    expect(loggedOutRule.rule.id).not.toBe(loggedInRule.rule.id);

    // Re-editing the same (selector + originalText + pagePath) merges cleanly
    const updatedLoggedIn = buildRuleFromEdit({
      sessionId: "sess_auth",
      originalText: "Welcome back, Alex",
      newText: "Welcome back, CEO",
      lockFullReplace: false,
      matches: [],
      domSelector: "h1",
      pageUrl: "http://localhost:3000/playground/?auth=required",
      existingRules: [loggedInRule.rule, loggedOutRule.rule],
    });

    expect(updatedLoggedIn.mergedIntoExisting).toBe(true);
    expect(updatedLoggedIn.rule.id).toBe(loggedInRule.rule.id);
    expect(updatedLoggedIn.rule.domPatch?.text).toBe("Welcome back, CEO");
  });

  it("stores per-field originalPreview, editedPreview, and domSelector on every JsonPathEdit", async () => {
    clearAutoTraceBuffer();
    await recordResponseForAutoTrace("http://localhost:4000/api/v1/demo/private-dashboard", "GET", {
      status: 200,
      body: {
        account: { name: "Alex", plan: "Starter", status: "Active" },
        metrics: { balance: "$12,450.00", balanceCents: 1245000 },
      },
    });

    const first = buildRuleFromEdit({
      sessionId: "sess_auth",
      originalText: "$12,450.00",
      newText: "$48,900.00",
      lockFullReplace: false,
      matches: findValueInResponses("$12,450.00"),
      domSelector: '[data-testid="private-balance"]',
      pageUrl: "http://localhost:3000/playground/?auth=required",
    });

    const second = buildRuleFromEdit({
      sessionId: "sess_auth",
      originalText: "Starter",
      newText: "Enterprise",
      lockFullReplace: false,
      matches: findValueInResponses("Starter"),
      domSelector: '[data-testid="private-plan"]',
      existingRules: [first.rule],
      pageUrl: "http://localhost:3000/playground/?auth=required",
    });

    expect(second.mergedIntoExisting).toBe(true);
    expect(second.rule.inlinePayload).toEqual({
      __resplayerPatch: "paths",
      edits: [
        {
          path: "$.metrics.balance",
          value: "$48,900.00",
          originalPreview: "$12,450.00",
          editedPreview: "$48,900.00",
          domSelector: '[data-testid="private-balance"]',
        },
        {
          path: "$.account.plan",
          value: "Enterprise",
          originalPreview: "Starter",
          editedPreview: "Enterprise",
          domSelector: '[data-testid="private-plan"]',
        },
      ],
    });
    expect(second.rule.editedPreview).toBe("Enterprise");
    expect(second.rule.domSelector).toBe('[data-testid="private-plan"]');
  });
});
