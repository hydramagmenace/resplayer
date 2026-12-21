import { beforeEach, describe, expect, it } from "vitest";
import {
  clearAutoTraceBuffer,
  coerceEditedValue,
  deriveUrlPattern,
  findValueInResponses,
  getAutoTraceEntries,
  recordResponseForAutoTrace,
  setAutoTraceMaxEntries,
} from "../auto-trace";

describe("auto-trace", () => {
  beforeEach(() => {
    setAutoTraceMaxEntries(100);
    clearAutoTraceBuffer();
  });

  it("enforces ring buffer max entries and returns newest-first", async () => {
    setAutoTraceMaxEntries(3);
    for (let i = 1; i <= 5; i += 1) {
      await recordResponseForAutoTrace(
        `https://shop.example.com/api/item/${i}`,
        "GET",
        new Response(JSON.stringify({ id: i }), {
          headers: { "content-type": "application/json" },
        })
      );
    }
    const entries = getAutoTraceEntries();
    expect(entries).toHaveLength(3);
    expect((entries[0]?.body as { id: number }).id).toBe(5);
    expect((entries[2]?.body as { id: number }).id).toBe(3);
  });

  it("finds exact strings, currency numbers, cents, and substrings with confidence scoring", async () => {
    await recordResponseForAutoTrace(
      "https://shop.example.com/api/dashboard/summary?tab=overview",
      "GET",
      new Response(
        JSON.stringify({
          status: "Pending Approval",
          priceDollars: 149,
          priceString: "149.00",
          priceCents: 14900,
        }),
        { headers: { "content-type": "application/json" } }
      )
    );

    const exact = findValueInResponses("Pending Approval");
    expect(exact[0]?.jsonPath).toBe("$.status");
    expect(exact[0]?.matchKind).toBe("exact");
    expect(exact[0]?.confidence).toBe(1);
    expect(exact[0]?.suggestedPattern).toBe("https://shop.example.com/api/dashboard/summary*");

    const currency = findValueInResponses("$149.00");
    expect(currency.some((m) => m.jsonPath === "$.priceDollars" && m.matchKind === "currency")).toBe(true);
    expect(currency.some((m) => m.jsonPath === "$.priceString" && m.matchKind === "currency")).toBe(true);
    expect(currency.some((m) => m.jsonPath === "$.priceCents" && m.confidence === 0.88)).toBe(true);
    expect(currency[0]?.confidence).toBeGreaterThan(0.9);

    const substring = findValueInResponses("Pending");
    expect(substring[0]?.matchKind).toBe("substring");
    expect(substring[0]?.jsonPath).toBe("$.status");
  });

  it("ignores non-JSON responses gracefully", async () => {
    const res = await recordResponseForAutoTrace(
      "https://shop.example.com/page.html",
      "GET",
      new Response("<html><body>Hello</body></html>", {
        headers: { "content-type": "text/html" },
      })
    );
    expect(res).toBeNull();
    expect(getAutoTraceEntries()).toHaveLength(0);
  });

  it("derives stable URL patterns and coerces edited values", () => {
    expect(deriveUrlPattern("https://shop.example.com/api/orders/98421/details?foo=bar")).toBe(
      "https://shop.example.com/api/orders/*/details*"
    );
    expect(
      deriveUrlPattern("https://shop.example.com/api/users/550e8400-e29b-41d4-a716-446655440000")
    ).toBe("https://shop.example.com/api/users/*");

    expect(coerceEditedValue(149, "$99.00", "$149.00")).toBe(99);
    expect(coerceEditedValue(14900, "$99.00", "$149.00")).toBe(9900);
    expect(coerceEditedValue("149.00", "$99.00", "$149.00")).toBe("99.00");
    expect(coerceEditedValue(false, "true")).toBe(true);
    expect(coerceEditedValue("Pending", "Approved")).toBe("Approved");
  });
});
