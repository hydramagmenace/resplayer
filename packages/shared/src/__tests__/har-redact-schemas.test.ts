import { describe, expect, it } from "vitest";
import { exportSessionToHar, importHarToRules } from "../har";
import { redactSecrets } from "../redact";
import {
  activeSessionSnapshotSchema,
  createRuleSchema,
  registerSchema,
  syncDeltaRequestSchema,
} from "../schemas";

describe("redact, har, and schemas", () => {
  it("redacts sensitive headers, fields, Bearer tokens, JWTs, and API keys", () => {
    const jwt = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U";
    const input = {
      Authorization: "Bearer super-secret-value",
      Cookie: "sid=abc123",
      "Set-Cookie": "sid=xyz",
      "X-API-Key": "my-api-key",
      user: {
        email: "demo@resplayer.app",
        password: "Password123!",
        accessToken: "tok_abc",
        clientSecret: "sec_xyz",
      },
      note: `Contains ${jwt}, sk_live_51AbcDEF1234, ghp_1234567890abcdef`,
    };

    const redacted = redactSecrets(input);
    expect(redacted.Authorization).toBe("[REDACTED]");
    expect(redacted.Cookie).toBe("[REDACTED]");
    expect(redacted["Set-Cookie"]).toBe("[REDACTED]");
    expect(redacted["X-API-Key"]).toBe("[REDACTED]");
    expect(redacted.user.email).toBe("demo@resplayer.app");
    expect(redacted.user.password).toBe("[REDACTED]");
    expect(redacted.user.accessToken).toBe("[REDACTED]");
    expect(redacted.user.clientSecret).toBe("[REDACTED]");
    expect(redacted.note).not.toContain(jwt);
    expect(redacted.note).not.toContain("sk_live_");
    expect(redacted.note).not.toContain("ghp_");
    expect(redacted.note).toContain("[REDACTED_JWT]");
    expect(redacted.note).toContain("[REDACTED_SECRET]");
  });

  it("round-trips HAR import/export while stripping secret headers", () => {
    const har = {
      log: {
        version: "1.2",
        entries: [
          {
            request: {
              method: "GET",
              url: "https://shop.example.com/api/products/123",
            },
            response: {
              status: 200,
              headers: [
                { name: "Content-Type", value: "application/json" },
                { name: "Set-Cookie", value: "session=secret" },
              ],
              content: {
                mimeType: "application/json",
                text: JSON.stringify({ price: 149, apiKey: "secret-key" }),
              },
            },
          },
          {
            request: { method: "GET", url: "https://shop.example.com/logo.png" },
            response: {
              status: 200,
              content: { mimeType: "image/png", text: "binary" },
            },
          },
        ],
      },
    };

    const rules = importHarToRules(har, { sessionId: "s1" });
    expect(rules).toHaveLength(1);
    expect(rules[0]?.urlPattern).toBe("https://shop.example.com/api/products/*");
    expect(rules[0]?.responseHeaders).not.toHaveProperty("set-cookie");
    expect((rules[0]?.inlinePayload as Record<string, unknown>).apiKey).toBe("[REDACTED]");

    const exported = exportSessionToHar({
      enabled: true,
      livePreviewBypass: false,
      sessionId: "s1",
      origin: "https://shop.example.com",
      rules,
    });
    expect(exported.log.version).toBe("1.2");
    expect(exported.log.entries).toHaveLength(1);
    expect(exported.log.entries[0]?.response.status).toBe(200);
  });

  it("validates core Zod schemas", () => {
    expect(registerSchema.safeParse({ email: "demo@resplayer.app", password: "Password123!" }).success).toBe(true);
    expect(registerSchema.safeParse({ email: "bad", password: "short" }).success).toBe(false);
    expect(
      createRuleSchema.safeParse({
        name: "Price edit",
        urlPattern: "*/api/price",
        mode: "JSON_PATCH",
      }).success
    ).toBe(true);
    expect(
      syncDeltaRequestSchema.safeParse({
        cursor: null,
        sessions: [],
        rules: [],
      }).success
    ).toBe(true);
    expect(
      activeSessionSnapshotSchema.safeParse({
        enabled: true,
        livePreviewBypass: false,
        sessionId: "s1",
        rules: [],
      }).success
    ).toBe(true);
  });
});
