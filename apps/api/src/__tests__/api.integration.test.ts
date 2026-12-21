import { prisma } from "@resplayer/database";
import { NextRequest } from "next/server";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import { GET as getMe } from "@/app/api/v1/auth/me/route";
import { POST as login } from "@/app/api/v1/auth/login/route";
import { POST as logout } from "@/app/api/v1/auth/logout/route";
import { POST as refresh } from "@/app/api/v1/auth/refresh/route";
import { POST as register } from "@/app/api/v1/auth/register/route";
import { GET as getDemoStorefront } from "@/app/api/v1/demo/storefront/route";
import { GET as getHealth } from "@/app/api/v1/health/route";
import {
  DELETE as deleteOrigin,
  GET as getOrigin,
  PATCH as patchOrigin,
} from "@/app/api/v1/origins/[originId]/route";
import { GET as listOriginSessions } from "@/app/api/v1/origins/[originId]/sessions/route";
import {
  GET as listOrigins,
  POST as createOrigin,
} from "@/app/api/v1/origins/route";
import {
  DELETE as deleteRule,
  GET as getRule,
  PATCH as patchRule,
} from "@/app/api/v1/rules/[ruleId]/route";
import { POST as rollbackRule } from "@/app/api/v1/rules/[ruleId]/rollback/[version]/route";
import {
  DELETE as deleteSession,
  GET as getSession,
  PATCH as patchSession,
} from "@/app/api/v1/sessions/[sessionId]/route";
import { POST as createRule } from "@/app/api/v1/sessions/[sessionId]/rules/route";
import { POST as shareSession } from "@/app/api/v1/sessions/[sessionId]/share/route";
import { POST as createSession } from "@/app/api/v1/sessions/route";
import { GET as getSnapshot } from "@/app/api/v1/snapshots/[shareToken]/route";
import { POST as syncDelta } from "@/app/api/v1/sync/delta/route";
import { hashRefreshToken } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import { proxy, resetRateLimiter } from "@/proxy";

function jsonRequest(
  url: string,
  method: string,
  body?: unknown,
  token?: string
): Request {
  const headers = new Headers();
  if (body !== undefined) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  return new Request(url, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function resetTestDatabase() {
  const dbUrl = process.env.DATABASE_URL ?? "";
  if (!dbUrl.includes("resplayer_test") && !dbUrl.includes("_test")) {
    throw new Error(
      `Refusing to wipe non-test database: DATABASE_URL=${dbUrl}`
    );
  }
  await prisma.sharedSnapshot.deleteMany();
  await prisma.ruleRevision.deleteMany();
  await prisma.overrideRule.deleteMany();
  await prisma.overrideSession.deleteMany();
  await prisma.targetOrigin.deleteMany();
  await prisma.workspaceMember.deleteMany();
  await prisma.workspace.deleteMany();
  await prisma.refreshToken.deleteMany();
  await prisma.user.deleteMany();
}

async function registerTestUser(email: string, displayName: string) {
  const res = await register(
    jsonRequest("http://localhost:4000/api/v1/auth/register", "POST", {
      email,
      password: "StrongPassword123!",
      displayName,
    })
  );
  expect(res.status).toBe(201);
  return (await res.json()) as {
    user: { id: string; email: string; displayName: string };
    workspace: { id: string; name: string; slug: string; role: string };
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    tokenType: string;
  };
}

const FAKE_JWT =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IlRlc3QifQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";

describe("RespLayer API integration tests", () => {
  beforeAll(async () => {
    await resetTestDatabase();
  });

  beforeEach(async () => {
    await resetTestDatabase();
    resetRateLimiter();
  });

  afterEach(() => {
    delete process.env.FORCE_RATE_LIMIT;
  });

  afterAll(async () => {
    await resetTestDatabase();
    await prisma.$disconnect();
  });

  describe("Health & demo storefront", () => {
    it("returns ok with connected database from GET /api/v1/health", async () => {
      const res = await getHealth();
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.status).toBe("ok");
      expect(data.service).toBe("@resplayer/api");
      expect(data.database).toBe("connected");
    });

    it("returns live demo storefront JSON with no-store cache headers", async () => {
      const res = await getDemoStorefront();
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toContain("no-store");

      const data = await res.json();
      expect(data.storeName).toBe("ShopExample");
      expect(data.metrics).toEqual({
        revenue: "$149.00",
        revenueCents: 14900,
        orders: 42,
        status: "Pending",
      });
      expect(Array.isArray(data.items)).toBe(true);
      expect(data.items.length).toBeGreaterThanOrEqual(3);
    });
  });

  describe("Password hashing & auth lifecycle", () => {
    it("hashes and verifies passwords in scrypt:<saltHex>:<hashHex> format", async () => {
      const hash = await hashPassword("DemoPass123!");
      expect(hash).toMatch(/^scrypt:[0-9a-f]{32}:[0-9a-f]{128}$/);
      expect(await verifyPassword("DemoPass123!", hash)).toBe(true);
      expect(await verifyPassword("WrongPass!", hash)).toBe(false);
      expect(await verifyPassword("DemoPass123!", "invalid-hash")).toBe(false);
    });

    it("registers a user with personal workspace + OWNER role and handles login/me", async () => {
      const registered = await registerTestUser("alice@example.com", "Alice");
      expect(registered.user.email).toBe("alice@example.com");
      expect("passwordHash" in registered.user).toBe(false);
      expect(registered.workspace.role).toBe("OWNER");
      expect(registered.tokenType).toBe("Bearer");
      expect(registered.expiresIn).toBe(900);

      // Duplicate register returns 409
      const dupRes = await register(
        jsonRequest("http://localhost:4000/api/v1/auth/register", "POST", {
          email: "ALICE@example.com",
          password: "StrongPassword123!",
        })
      );
      expect(dupRes.status).toBe(409);

      // Wrong password returns 401
      const badLogin = await login(
        jsonRequest("http://localhost:4000/api/v1/auth/login", "POST", {
          email: "alice@example.com",
          password: "WrongPassword123!",
        })
      );
      expect(badLogin.status).toBe(401);

      // Valid login returns tokens & workspaces
      const loginRes = await login(
        jsonRequest("http://localhost:4000/api/v1/auth/login", "POST", {
          email: "alice@example.com",
          password: "StrongPassword123!",
          deviceName: "Vitest Chrome",
        })
      );
      expect(loginRes.status).toBe(200);
      const loginData = await loginRes.json();
      expect(loginData.user.email).toBe("alice@example.com");
      expect("passwordHash" in loginData.user).toBe(false);
      expect(loginData.workspaces).toHaveLength(1);

      // /me rejects missing token
      const unauthMe = await getMe(
        jsonRequest("http://localhost:4000/api/v1/auth/me", "GET")
      );
      expect(unauthMe.status).toBe(401);

      // /me succeeds with valid Bearer token
      const meRes = await getMe(
        jsonRequest(
          "http://localhost:4000/api/v1/auth/me",
          "GET",
          undefined,
          loginData.accessToken
        )
      );
      expect(meRes.status).toBe(200);
      const meData = await meRes.json();
      expect(meData.user.id).toBe(registered.user.id);
      expect("passwordHash" in meData.user).toBe(false);
      expect(meData.workspaces[0].role).toBe("OWNER");
    });

    it("rotates refresh tokens, detects reuse revoking ALL user tokens, and supports logout", async () => {
      const alice = await registerTestUser("rotate@example.com", "Rotate");

      // Confirm token is stored SHA-256 hashed, never plaintext
      const dbToken = await prisma.refreshToken.findUnique({
        where: { tokenHash: hashRefreshToken(alice.refreshToken) },
      });
      expect(dbToken).not.toBeNull();
      expect(dbToken?.tokenHash).not.toBe(alice.refreshToken);

      // Also login on a second device so we have two active tokens
      const device2Res = await login(
        jsonRequest("http://localhost:4000/api/v1/auth/login", "POST", {
          email: "rotate@example.com",
          password: "StrongPassword123!",
          deviceName: "Device 2",
        })
      );
      const device2 = await device2Res.json();

      // Rotate device 1 token
      const refresh1Res = await refresh(
        jsonRequest("http://localhost:4000/api/v1/auth/refresh", "POST", {
          refreshToken: alice.refreshToken,
        })
      );
      expect(refresh1Res.status).toBe(200);
      const refresh1 = await refresh1Res.json();
      expect(refresh1.refreshToken).not.toBe(alice.refreshToken);

      // Replay old revoked token -> 401 REFRESH_TOKEN_REUSED and revokes ALL tokens
      const replayRes = await refresh(
        jsonRequest("http://localhost:4000/api/v1/auth/refresh", "POST", {
          refreshToken: alice.refreshToken,
        })
      );
      expect(replayRes.status).toBe(401);
      const replayData = await replayRes.json();
      expect(replayData.error.code).toBe("REFRESH_TOKEN_REUSED");

      // Both the newly rotated token AND device 2 token must now be revoked!
      const checkNewRes = await refresh(
        jsonRequest("http://localhost:4000/api/v1/auth/refresh", "POST", {
          refreshToken: refresh1.refreshToken,
        })
      );
      expect(checkNewRes.status).toBe(401);

      const checkDevice2Res = await refresh(
        jsonRequest("http://localhost:4000/api/v1/auth/refresh", "POST", {
          refreshToken: device2.refreshToken,
        })
      );
      expect(checkDevice2Res.status).toBe(401);

      // Fresh login + logout revokes the token
      const device3Res = await login(
        jsonRequest("http://localhost:4000/api/v1/auth/login", "POST", {
          email: "rotate@example.com",
          password: "StrongPassword123!",
        })
      );
      const device3 = await device3Res.json();

      const logoutRes = await logout(
        jsonRequest("http://localhost:4000/api/v1/auth/logout", "POST", {
          refreshToken: device3.refreshToken,
        })
      );
      expect(logoutRes.status).toBe(200);

      const postLogoutRefresh = await refresh(
        jsonRequest("http://localhost:4000/api/v1/auth/refresh", "POST", {
          refreshToken: device3.refreshToken,
        })
      );
      expect(postLogoutRefresh.status).toBe(401);
    });
  });

  describe("CRUD, RuleRevision history, rollback & secret redaction", () => {
    it("supports full CRUD, v1 -> v2 -> rollback v1 -> v3 revisions, and redacts secrets", async () => {
      const alice = await registerTestUser("crud@example.com", "Crud");

      // Create Origin
      const createOriginRes = await createOrigin(
        jsonRequest(
          "http://localhost:4000/api/v1/origins",
          "POST",
          {
            origin: "https://shop.example.com/some/path",
            label: "My Online Store",
          },
          alice.accessToken
        )
      );
      expect(createOriginRes.status).toBe(201);
      const { origin } = await createOriginRes.json();
      expect(origin.origin).toBe("https://shop.example.com");

      // List Origins
      const listOriginsRes = await listOrigins(
        jsonRequest(
          "http://localhost:4000/api/v1/origins",
          "GET",
          undefined,
          alice.accessToken
        )
      );
      expect(listOriginsRes.status).toBe(200);
      expect((await listOriginsRes.json()).origins).toHaveLength(1);

      // Patch Origin
      const patchOriginRes = await patchOrigin(
        jsonRequest(
          `http://localhost:4000/api/v1/origins/${origin.id}`,
          "PATCH",
          { label: "Shop Demo" },
          alice.accessToken
        ),
        { params: Promise.resolve({ originId: origin.id }) }
      );
      expect(patchOriginRes.status).toBe(200);
      expect((await patchOriginRes.json()).origin.label).toBe("Shop Demo");

      // Create Session
      const createSessionRes = await createSession(
        jsonRequest(
          "http://localhost:4000/api/v1/sessions",
          "POST",
          { originId: origin.id, name: "Client Demo" },
          alice.accessToken
        )
      );
      expect(createSessionRes.status).toBe(201);
      const { session } = await createSessionRes.json();
      expect(session.version).toBe(1);

      // Patch Session (with version bump + stale version conflict check)
      const patchSessionRes = await patchSession(
        jsonRequest(
          `http://localhost:4000/api/v1/sessions/${session.id}`,
          "PATCH",
          { livePreviewBypass: true, expectedVersion: 1 },
          alice.accessToken
        ),
        { params: Promise.resolve({ sessionId: session.id }) }
      );
      expect(patchSessionRes.status).toBe(200);
      const patchedSession = (await patchSessionRes.json()).session;
      expect(patchedSession.version).toBe(2);
      expect(patchedSession.livePreviewBypass).toBe(true);

      const staleSessionPatch = await patchSession(
        jsonRequest(
          `http://localhost:4000/api/v1/sessions/${session.id}`,
          "PATCH",
          { livePreviewBypass: false, expectedVersion: 1 },
          alice.accessToken
        ),
        { params: Promise.resolve({ sessionId: session.id }) }
      );
      expect(staleSessionPatch.status).toBe(409);
      expect((await staleSessionPatch.json()).serverState.version).toBe(2);

      // Create Rule v1 containing sensitive headers & payload secrets
      const createRuleRes = await createRule(
        jsonRequest(
          `http://localhost:4000/api/v1/sessions/${session.id}/rules`,
          "POST",
          {
            name: "Revenue Boost",
            originalPreview: "$149.00",
            editedPreview: "$999.00",
            mode: "JSON_PATCH",
            matchType: "GLOB",
            urlPattern: "**/api/v1/demo/storefront",
            httpMethod: "GET",
            statusCode: 200,
            responseHeaders: {
              "content-type": "application/json",
              Authorization: "Bearer super-secret-bearer-token",
              Cookie: "session=abc123",
              "Set-Cookie": "sid=xyz789",
              "X-API-Key": "sk_live_1234567890abcdef",
            },
            payload: {
              metrics: { revenue: "$999.00", revenueCents: 99900 },
              note: `Upstream sent Bearer my-token and jwt ${FAKE_JWT}`,
              apiToken: "ghp_superSecretToken12345",
              nested: { password: "my-password", ok: "keep-me" },
            },
          },
          alice.accessToken
        ),
        { params: Promise.resolve({ sessionId: session.id }) }
      );
      expect(createRuleRes.status).toBe(201);
      const created = await createRuleRes.json();
      const ruleId = created.rule.id as string;
      expect(created.rule.version).toBe(1);
      expect(created.revision.versionNumber).toBe(1);

      // Verify secret redaction in stored rule & revision
      const storedHeaders = created.rule.responseHeaders as Record<string, string>;
      expect(storedHeaders["content-type"]).toBe("application/json");
      expect(storedHeaders.Authorization).toBe("[REDACTED]");
      expect(storedHeaders.Cookie).toBe("[REDACTED]");
      expect(storedHeaders["Set-Cookie"]).toBe("[REDACTED]");
      expect(storedHeaders["X-API-Key"]).toBe("[REDACTED]");
      const storedPayload = created.rule.payload as Record<string, unknown>;
      expect(storedPayload.apiToken).toBe("[REDACTED]");
      expect((storedPayload.nested as Record<string, string>).password).toBe(
        "[REDACTED]"
      );
      expect((storedPayload.nested as Record<string, string>).ok).toBe(
        "keep-me"
      );
      expect(String(storedPayload.note)).not.toContain("my-token");
      expect(String(storedPayload.note)).not.toContain(FAKE_JWT);
      expect(String(storedPayload.note)).toContain("Bearer [REDACTED]");
      expect(String(storedPayload.note)).toContain("[REDACTED_JWT]");

      // Update Rule -> v2
      const patchRuleRes = await patchRule(
        jsonRequest(
          `http://localhost:4000/api/v1/rules/${ruleId}`,
          "PATCH",
          {
            name: "Revenue Boost v2",
            editedPreview: "$2,500.00",
            payload: { metrics: { revenue: "$2,500.00", revenueCents: 250000 } },
            changeNote: "Raised revenue for deck",
          },
          alice.accessToken
        ),
        { params: Promise.resolve({ ruleId }) }
      );
      expect(patchRuleRes.status).toBe(200);
      const patchedRule = await patchRuleRes.json();
      expect(patchedRule.rule.version).toBe(2);
      expect(patchedRule.revision.versionNumber).toBe(2);

      // Rollback to v1 -> creates v3 preserving history
      const badVersionRes = await rollbackRule(
        jsonRequest(
          `http://localhost:4000/api/v1/rules/${ruleId}/rollback/not-a-number`,
          "POST",
          undefined,
          alice.accessToken
        ),
        { params: Promise.resolve({ ruleId, version: "not-a-number" }) }
      );
      expect(badVersionRes.status).toBe(400);

      const rollbackRes = await rollbackRule(
        jsonRequest(
          `http://localhost:4000/api/v1/rules/${ruleId}/rollback/1`,
          "POST",
          undefined,
          alice.accessToken
        ),
        { params: Promise.resolve({ ruleId, version: "1" }) }
      );
      expect(rollbackRes.status).toBe(200);
      const rolled = await rollbackRes.json();
      expect(rolled.rolledBackFromVersion).toBe(1);
      expect(rolled.rule.version).toBe(3);
      expect(rolled.rule.name).toBe("Revenue Boost");
      expect(rolled.rule.editedPreview).toBe("$999.00");
      expect(rolled.rule.payload.metrics.revenue).toBe("$999.00");
      expect(rolled.revision.versionNumber).toBe(3);

      // GET rule includes all 3 revisions (desc)
      const getRuleRes = await getRule(
        jsonRequest(
          `http://localhost:4000/api/v1/rules/${ruleId}`,
          "GET",
          undefined,
          alice.accessToken
        ),
        { params: Promise.resolve({ ruleId }) }
      );
      expect(getRuleRes.status).toBe(200);
      const fullRule = (await getRuleRes.json()).rule;
      expect(fullRule.revisions.map((r: { versionNumber: number }) => r.versionNumber)).toEqual([
        3, 2, 1,
      ]);

      // List sessions under origin
      const originSessionsRes = await listOriginSessions(
        jsonRequest(
          `http://localhost:4000/api/v1/origins/${origin.id}/sessions`,
          "GET",
          undefined,
          alice.accessToken
        ),
        { params: Promise.resolve({ originId: origin.id }) }
      );
      expect(originSessionsRes.status).toBe(200);
      const originSessions = await originSessionsRes.json();
      expect(originSessions.sessions).toHaveLength(1);
      expect(originSessions.sessions[0].rules).toHaveLength(1);

      // Delete rule, session, and origin
      expect(
        (
          await deleteRule(
            jsonRequest(
              `http://localhost:4000/api/v1/rules/${ruleId}`,
              "DELETE",
              undefined,
              alice.accessToken
            ),
            { params: Promise.resolve({ ruleId }) }
          )
        ).status
      ).toBe(200);

      expect(
        (
          await deleteSession(
            jsonRequest(
              `http://localhost:4000/api/v1/sessions/${session.id}`,
              "DELETE",
              undefined,
              alice.accessToken
            ),
            { params: Promise.resolve({ sessionId: session.id }) }
          )
        ).status
      ).toBe(200);

      expect(
        (
          await deleteOrigin(
            jsonRequest(
              `http://localhost:4000/api/v1/origins/${origin.id}`,
              "DELETE",
              undefined,
              alice.accessToken
            ),
            { params: Promise.resolve({ originId: origin.id }) }
          )
        ).status
      ).toBe(200);
    });
  });

  describe("RBAC cross-user isolation", () => {
    it("isolates User B from User A resources and enforces VIEWER read-only access", async () => {
      const alice = await registerTestUser("owner@example.com", "Alice");
      const bob = await registerTestUser("other@example.com", "Bob");

      const originRes = await createOrigin(
        jsonRequest(
          "http://localhost:4000/api/v1/origins",
          "POST",
          { origin: "https://private.example.com", label: "Private" },
          alice.accessToken
        )
      );
      const { origin } = await originRes.json();

      const sessionRes = await createSession(
        jsonRequest(
          "http://localhost:4000/api/v1/sessions",
          "POST",
          { originId: origin.id, name: "Secret View" },
          alice.accessToken
        )
      );
      const { session } = await sessionRes.json();

      const ruleRes = await createRule(
        jsonRequest(
          `http://localhost:4000/api/v1/sessions/${session.id}/rules`,
          "POST",
          {
            name: "Private Rule",
            urlPattern: "**/secret",
            payload: { secret: "x" },
          },
          alice.accessToken
        ),
        { params: Promise.resolve({ sessionId: session.id }) }
      );
      const { rule } = await ruleRes.json();

      // Bob has zero access -> 403 everywhere
      expect(
        (
          await getOrigin(
            jsonRequest(
              `http://localhost:4000/api/v1/origins/${origin.id}`,
              "GET",
              undefined,
              bob.accessToken
            ),
            { params: Promise.resolve({ originId: origin.id }) }
          )
        ).status
      ).toBe(403);

      expect(
        (
          await patchOrigin(
            jsonRequest(
              `http://localhost:4000/api/v1/origins/${origin.id}`,
              "PATCH",
              { label: "Hacked" },
              bob.accessToken
            ),
            { params: Promise.resolve({ originId: origin.id }) }
          )
        ).status
      ).toBe(403);

      expect(
        (
          await deleteOrigin(
            jsonRequest(
              `http://localhost:4000/api/v1/origins/${origin.id}`,
              "DELETE",
              undefined,
              bob.accessToken
            ),
            { params: Promise.resolve({ originId: origin.id }) }
          )
        ).status
      ).toBe(403);

      expect(
        (
          await listOriginSessions(
            jsonRequest(
              `http://localhost:4000/api/v1/origins/${origin.id}/sessions`,
              "GET",
              undefined,
              bob.accessToken
            ),
            { params: Promise.resolve({ originId: origin.id }) }
          )
        ).status
      ).toBe(403);

      expect(
        (
          await createSession(
            jsonRequest(
              "http://localhost:4000/api/v1/sessions",
              "POST",
              { originId: origin.id, name: "Intrusion" },
              bob.accessToken
            )
          )
        ).status
      ).toBe(403);

      expect(
        (
          await getSession(
            jsonRequest(
              `http://localhost:4000/api/v1/sessions/${session.id}`,
              "GET",
              undefined,
              bob.accessToken
            ),
            { params: Promise.resolve({ sessionId: session.id }) }
          )
        ).status
      ).toBe(403);

      expect(
        (
          await shareSession(
            jsonRequest(
              `http://localhost:4000/api/v1/sessions/${session.id}/share`,
              "POST",
              { title: "Leaked" },
              bob.accessToken
            ),
            { params: Promise.resolve({ sessionId: session.id }) }
          )
        ).status
      ).toBe(403);

      expect(
        (
          await getRule(
            jsonRequest(
              `http://localhost:4000/api/v1/rules/${rule.id}`,
              "GET",
              undefined,
              bob.accessToken
            ),
            { params: Promise.resolve({ ruleId: rule.id }) }
          )
        ).status
      ).toBe(403);

      expect(
        (
          await patchRule(
            jsonRequest(
              `http://localhost:4000/api/v1/rules/${rule.id}`,
              "PATCH",
              { name: "Hijacked" },
              bob.accessToken
            ),
            { params: Promise.resolve({ ruleId: rule.id }) }
          )
        ).status
      ).toBe(403);

      expect(
        (
          await rollbackRule(
            jsonRequest(
              `http://localhost:4000/api/v1/rules/${rule.id}/rollback/1`,
              "POST",
              undefined,
              bob.accessToken
            ),
            { params: Promise.resolve({ ruleId: rule.id, version: "1" }) }
          )
        ).status
      ).toBe(403);

      // Sync targeting Alice's rule -> 403
      expect(
        (
          await syncDelta(
            jsonRequest(
              "http://localhost:4000/api/v1/sync/delta",
              "POST",
              {
                rules: [
                  {
                    id: rule.id,
                    sessionId: session.id,
                    name: "Hijack",
                    enabled: true,
                    priority: 10,
                    mode: "JSON_PATCH",
                    matchType: "GLOB",
                    urlPattern: "**/secret",
                    httpMethod: "GET",
                    statusCode: 200,
                    version: 1,
                  },
                ],
              },
              bob.accessToken
            )
          )
        ).status
      ).toBe(403);

      // Bob's origins list is empty
      const bobOriginsRes = await listOrigins(
        jsonRequest(
          "http://localhost:4000/api/v1/origins",
          "GET",
          undefined,
          bob.accessToken
        )
      );
      expect((await bobOriginsRes.json()).origins).toHaveLength(0);

      // Grant Bob VIEWER role on Alice's workspace: GET works, writes stay 403
      await prisma.workspaceMember.create({
        data: {
          workspaceId: alice.workspace.id,
          userId: bob.user.id,
          role: "VIEWER",
        },
      });

      expect(
        (
          await getOrigin(
            jsonRequest(
              `http://localhost:4000/api/v1/origins/${origin.id}`,
              "GET",
              undefined,
              bob.accessToken
            ),
            { params: Promise.resolve({ originId: origin.id }) }
          )
        ).status
      ).toBe(200);

      expect(
        (
          await patchSession(
            jsonRequest(
              `http://localhost:4000/api/v1/sessions/${session.id}`,
              "PATCH",
              { isEnabled: false },
              bob.accessToken
            ),
            { params: Promise.resolve({ sessionId: session.id }) }
          )
        ).status
      ).toBe(403);
    });
  });

  describe("Delta sync with optimistic locking & SharedSnapshots", () => {
    it("syncs new session/rule with secret redaction and returns 409 + serverState on conflict", async () => {
      const alice = await registerTestUser("sync@example.com", "Sync");
      const originRes = await createOrigin(
        jsonRequest(
          "http://localhost:4000/api/v1/origins",
          "POST",
          { origin: "https://sync.example.com" },
          alice.accessToken
        )
      );
      const { origin } = await originRes.json();

      // Create session + rule in one delta sync call
      const sync1Res = await syncDelta(
        jsonRequest(
          "http://localhost:4000/api/v1/sync/delta",
          "POST",
          {
            sessions: [
              {
                id: "sync-sess-1",
                originId: origin.id,
                name: "Offline Session",
                isEnabled: true,
                livePreviewBypass: false,
                storageDriver: "LOCAL_STORAGE",
                version: 0,
              },
            ],
            rules: [
              {
                id: "sync-rule-1",
                sessionId: "sync-sess-1",
                name: "Synced Edit",
                enabled: true,
                priority: 50,
                mode: "JSON_PATCH",
                matchType: "GLOB",
                urlPattern: "**/api/orders",
                httpMethod: "GET",
                statusCode: 200,
                responseHeaders: {
                  Authorization: "Bearer top-secret",
                  "x-custom": "ok",
                },
                payload: {
                  total: "$250.00",
                  clientSecret: "sk_live_shouldBeRedacted",
                },
                version: 0,
              },
            ],
          },
          alice.accessToken
        )
      );
      expect(sync1Res.status).toBe(200);
      const sync1 = await sync1Res.json();
      expect(sync1.conflicts).toHaveLength(0);
      expect(sync1.appliedSessions).toHaveLength(1);
      expect(sync1.appliedRules).toHaveLength(1);
      expect(sync1.appliedRules[0].responseHeaders.Authorization).toBe(
        "[REDACTED]"
      );
      expect(sync1.appliedRules[0].responseHeaders["x-custom"]).toBe("ok");
      expect(sync1.appliedRules[0].payload.clientSecret).toBe("[REDACTED]");

      // Server updates rule to v2
      const v2Res = await patchRule(
        jsonRequest(
          "http://localhost:4000/api/v1/rules/sync-rule-1",
          "PATCH",
          { name: "Server Winner v2" },
          alice.accessToken
        ),
        { params: Promise.resolve({ ruleId: "sync-rule-1" }) }
      );
      expect(v2Res.status).toBe(200);

      // Client sends stale v1 update -> 409 Conflict with serverState
      const conflictRes = await syncDelta(
        jsonRequest(
          "http://localhost:4000/api/v1/sync/delta",
          "POST",
          {
            cursor: sync1.cursor,
            rules: [
              {
                id: "sync-rule-1",
                sessionId: "sync-sess-1",
                name: "Stale Client Edit",
                enabled: true,
                priority: 50,
                mode: "JSON_PATCH",
                matchType: "GLOB",
                urlPattern: "**/api/orders",
                httpMethod: "GET",
                statusCode: 200,
                version: 1,
              },
            ],
          },
          alice.accessToken
        )
      );
      expect(conflictRes.status).toBe(409);
      const conflict = await conflictRes.json();
      expect(conflict.conflicts).toHaveLength(1);
      expect(conflict.conflicts[0].entity).toBe("rule");
      expect(conflict.conflicts[0].clientVersion).toBe(1);
      expect(conflict.conflicts[0].serverVersion).toBe(2);
      expect(conflict.conflicts[0].serverRecord.name).toBe("Server Winner v2");
      expect(conflict.serverState.rules).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            id: "sync-rule-1",
            name: "Server Winner v2",
            version: 2,
          }),
        ])
      );

      // Share session publicly (redacted)
      const shareRes = await shareSession(
        jsonRequest(
          "http://localhost:4000/api/v1/sessions/sync-sess-1/share",
          "POST",
          { title: "Public Demo Copy" },
          alice.accessToken
        ),
        { params: Promise.resolve({ sessionId: "sync-sess-1" }) }
      );
      expect(shareRes.status).toBe(201);
      const shared = await shareRes.json();
      expect(shared.snapshot.frozenRules[0].inlinePayload.clientSecret).toBe(
        "[REDACTED]"
      );
      expect(
        shared.snapshot.frozenRules[0].responseHeaders.Authorization
      ).toBe("[REDACTED]");

      // Public fetch without auth header -> 200
      const publicRes = await getSnapshot(
        jsonRequest(
          `http://localhost:4000/api/v1/snapshots/${shared.snapshot.shareToken}`,
          "GET"
        ),
        { params: Promise.resolve({ shareToken: shared.snapshot.shareToken }) }
      );
      expect(publicRes.status).toBe(200);
      const publicData = await publicRes.json();
      expect(publicData.snapshot.title).toBe("Public Demo Copy");
      expect(publicData.snapshot.origin).toBe("https://sync.example.com");

      // Missing shareToken -> 404
      const missingRes = await getSnapshot(
        jsonRequest(
          "http://localhost:4000/api/v1/snapshots/does-not-exist",
          "GET"
        ),
        { params: Promise.resolve({ shareToken: "does-not-exist" }) }
      );
      expect(missingRes.status).toBe(404);

      // Expired snapshot -> 410
      const expiredShareRes = await shareSession(
        jsonRequest(
          "http://localhost:4000/api/v1/sessions/sync-sess-1/share",
          "POST",
          {
            title: "Already Expired",
            expiresAt: "2020-01-01T00:00:00.000Z",
          },
          alice.accessToken
        ),
        { params: Promise.resolve({ sessionId: "sync-sess-1" }) }
      );
      expect(expiredShareRes.status).toBe(201);
      const expiredToken = (await expiredShareRes.json()).snapshot.shareToken;

      const expiredRes = await getSnapshot(
        jsonRequest(
          `http://localhost:4000/api/v1/snapshots/${expiredToken}`,
          "GET"
        ),
        { params: Promise.resolve({ shareToken: expiredToken }) }
      );
      expect(expiredRes.status).toBe(410);
    });
  });

  describe("Proxy CORS & auth rate limiter", () => {
    it("allows configured origins + dev chrome-extension://* on preflight and normal requests", () => {
      const allowedOrigins = [
        "https://example.github.io",
        "https://studio.resplayer.app",
        "chrome-extension://abcdefghijklmnopabcdefghijklmnop",
        "chrome-extension://devlocalext12345",
        "http://localhost:3000",
      ];

      for (const origin of allowedOrigins) {
        const preflight = new NextRequest(
          "http://localhost:4000/api/v1/origins",
          {
            method: "OPTIONS",
            headers: { Origin: origin },
          }
        );
        const preRes = proxy(preflight);
        expect(preRes.status).toBe(204);
        expect(preRes.headers.get("access-control-allow-origin")).toBe(origin);
        expect(preRes.headers.get("access-control-allow-methods")).toBe(
          "GET,POST,PATCH,DELETE,OPTIONS"
        );
        expect(preRes.headers.get("access-control-allow-headers")).toBe(
          "Authorization, Content-Type, X-Client-Version"
        );
        expect(preRes.headers.get("vary")).toBe("Origin");

        const getReq = new NextRequest(
          "http://localhost:4000/api/v1/demo/storefront",
          {
            method: "GET",
            headers: { Origin: origin },
          }
        );
        const getRes = proxy(getReq);
        expect(getRes.status).toBe(200);
        expect(getRes.headers.get("access-control-allow-origin")).toBe(origin);
        expect(getRes.headers.get("vary")).toBe("Origin");
      }

      // Disallowed origin omits Access-Control-Allow-Origin
      const evilReq = new NextRequest("http://localhost:4000/api/v1/origins", {
        method: "OPTIONS",
        headers: { Origin: "https://evil.example.net" },
      });
      const evilRes = proxy(evilReq);
      expect(evilRes.status).toBe(204);
      expect(evilRes.headers.get("access-control-allow-origin")).toBeNull();
      expect(evilRes.headers.get("vary")).toBe("Origin");
    });

    it("rate limits /api/v1/auth/* when enabled", async () => {
      process.env.FORCE_RATE_LIMIT = "1";
      let lastStatus = 200;
      let retryAfter: string | null = null;
      for (let i = 0; i < 31; i += 1) {
        const req = new NextRequest("http://localhost:4000/api/v1/auth/login", {
          method: "POST",
          headers: {
            "x-forwarded-for": "203.0.113.10",
            Origin: "http://localhost:3000",
          },
        });
        const res = proxy(req);
        lastStatus = res.status;
        if (lastStatus === 429) {
          retryAfter = res.headers.get("retry-after");
          expect(res.headers.get("access-control-allow-origin")).toBe(
            "http://localhost:3000"
          );
          const body = await res.json();
          expect(body.error.code).toBe("RATE_LIMITED");
          break;
        }
      }
      expect(lastStatus).toBe(429);
      expect(Number(retryAfter)).toBeGreaterThanOrEqual(1);
    });
  });
});
