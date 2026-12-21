import { describe, expect, it } from "vitest";
import { extractGraphqlOperation, matchRule, matchUrl } from "../matcher";
import type { SerializedOverrideRule } from "../types";

const baseRule: SerializedOverrideRule = {
  id: "r1",
  sessionId: "s1",
  name: "Test rule",
  enabled: true,
  priority: 100,
  mode: "JSON_PATCH",
  matchType: "GLOB",
  urlPattern: "https://shop.example.com/api/*",
  httpMethod: "ANY",
  statusCode: 200,
  version: 1,
};

describe("matcher", () => {
  it("matches EXACT URLs and relative paths", () => {
    expect(matchUrl("https://shop.example.com/api/summary", "https://shop.example.com/api/summary", "EXACT")).toBe(true);
    expect(matchUrl("https://shop.example.com/api/summary", "https://shop.example.com/api/summary?a=1", "EXACT")).toBe(false);
    expect(matchUrl("/api/summary", "https://shop.example.com/api/summary?tab=1", "EXACT")).toBe(true);
    expect(matchUrl("/api/summary?tab=1", "https://shop.example.com/api/summary?tab=1", "EXACT")).toBe(true);
    expect(matchUrl("/api/summary?tab=2", "https://shop.example.com/api/summary?tab=1", "EXACT")).toBe(false);
  });

  it("matches GLOB patterns and preserves literal query ?", () => {
    expect(matchUrl("https://shop.example.com/api/*", "https://shop.example.com/api/dashboard/summary", "GLOB")).toBe(true);
    expect(matchUrl("*/api/orders/*?status=paid", "https://shop.example.com/api/orders/42?status=paid", "GLOB")).toBe(true);
    expect(matchUrl("*/api/orders/*?status=paid", "https://shop.example.com/api/orders/42Xstatus=paid", "GLOB")).toBe(false);
    expect(matchUrl("/api/items/*", "https://shop.example.com/api/items/123", "GLOB")).toBe(true);
  });

  it("matches REGEX safely and rejects invalid regexes", () => {
    expect(matchUrl("^https://shop\\.example\\.com/api/v[0-9]+/price$", "https://shop.example.com/api/v2/price", "REGEX")).toBe(true);
    expect(matchUrl("[unclosed", "https://shop.example.com/api/v2/price", "REGEX")).toBe(false);
  });

  it("extracts GraphQL operation names from URL, JSON body, and raw query", () => {
    expect(extractGraphqlOperation("https://api.example.com/graphql?operationName=GetUser")).toBe("GetUser");
    expect(
      extractGraphqlOperation(
        "https://api.example.com/graphql",
        JSON.stringify({ operationName: "DashboardStats", query: "query DashboardStats { total }" })
      )
    ).toBe("DashboardStats");
    expect(
      extractGraphqlOperation(
        "https://api.example.com/graphql",
        JSON.stringify({ query: "mutation UpdatePrice($id: ID!) { updatePrice(id: $id) { id } }" })
      )
    ).toBe("UpdatePrice");
  });

  it("respects enabled, priority ascending, httpMethod, and GraphQL operation", () => {
    const rules: SerializedOverrideRule[] = [
      { ...baseRule, id: "disabled", enabled: false, priority: 1 },
      { ...baseRule, id: "low-priority", priority: 200 },
      { ...baseRule, id: "post-only", priority: 5, httpMethod: "POST" },
      { ...baseRule, id: "winner-get", priority: 10, httpMethod: "GET" },
      {
        ...baseRule,
        id: "gql",
        priority: 2,
        matchType: "GRAPHQL_OPERATION",
        urlPattern: "*/graphql",
        graphqlOperation: "GetSummary",
        httpMethod: "POST",
      },
    ];

    expect(matchRule(rules, { url: "https://shop.example.com/api/summary", method: "GET" })?.id).toBe("winner-get");
    expect(matchRule(rules, { url: "https://shop.example.com/api/summary", method: "POST" })?.id).toBe("post-only");
    expect(
      matchRule(rules, {
        url: "https://shop.example.com/graphql",
        method: "POST",
        bodyText: JSON.stringify({ operationName: "GetSummary", query: "query GetSummary { ok }" }),
      })?.id
    ).toBe("gql");
    expect(matchRule(rules, { url: "https://other.example.com/nope", method: "GET" })).toBeNull();
  });
});
