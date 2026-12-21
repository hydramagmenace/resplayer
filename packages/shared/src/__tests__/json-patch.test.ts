import { describe, expect, it } from "vitest";
import { applyJsonPatch, getAtJsonPath, parseJsonPath, setAtJsonPath } from "../json-patch";

describe("json-patch", () => {
  it("parses dot, bracket, quoted, and numeric JSON paths", () => {
    expect(parseJsonPath("$.metrics.revenue")).toEqual(["metrics", "revenue"]);
    expect(parseJsonPath("items[0].price")).toEqual(["items", 0, "price"]);
    expect(parseJsonPath('$["a.b"][2].name')).toEqual(["a.b", 2, "name"]);
  });

  it("reads and immutably updates nested objects and arrays", () => {
    const original = {
      metrics: { revenue: 14900, label: "Pending" },
      items: [{ id: 1, price: 149 }, { id: 2, price: 50 }],
    };

    expect(getAtJsonPath(original, "$.metrics.revenue")).toBe(14900);
    expect(getAtJsonPath(original, "$.items[1].price")).toBe(50);

    const updated = setAtJsonPath(original, "$.items[0].price", 99);
    expect(updated.items[0]?.price).toBe(99);
    expect(original.items[0]?.price).toBe(149);
    expect(updated.items[1]).toEqual(original.items[1]);
  });

  it("applies RFC 7396 JSON Merge Patch without mutating target", () => {
    const target = {
      a: "b",
      c: { d: "e", f: "g" },
      tags: ["one", "two"],
    };
    const patched = applyJsonPatch(target, {
      a: "z",
      c: { f: null, h: "new" },
      tags: ["only"],
    });

    expect(patched).toEqual({
      a: "z",
      c: { d: "e", h: "new" },
      tags: ["only"],
    });
    expect(target.a).toBe("b");
    expect(target.c.f).toBe("g");
  });

  it("applies RespLayer path patch envelopes", () => {
    const target = {
      metrics: { revenue: 149, status: "Pending" },
      items: [{ price: "$149.00" }],
    };
    const patched = applyJsonPatch(target, {
      __resplayerPatch: "paths",
      edits: [
        { path: "$.metrics.revenue", value: 99 },
        { path: "$.metrics.status", value: "Approved" },
        { path: "$.items[0].price", value: "$99.00" },
      ],
    });

    expect(patched).toEqual({
      metrics: { revenue: 99, status: "Approved" },
      items: [{ price: "$99.00" }],
    });
    expect(target.metrics.revenue).toBe(149);
  });

  it("blocks prototype pollution keys", () => {
    const target = { safe: true };
    const cleanMerge = applyJsonPatch(target, JSON.parse('{"__proto__":{"polluted":true},"constructor":{"bad":1},"safe":false}'));
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(cleanMerge).toEqual({ safe: false });

    expect(() => setAtJsonPath(target, "$.__proto__.polluted", true)).toThrow();
    expect(() => setAtJsonPath(target, "$.constructor.prototype.evil", true)).toThrow();
    expect(getAtJsonPath(target, "$.__proto__")).toBeUndefined();
  });
});
