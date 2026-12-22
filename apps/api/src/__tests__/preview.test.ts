import dns from "node:dns";
import path from "node:path";
import { prisma } from "@resplayer/database";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as postDemoLogin } from "@/app/api/v1/demo/login/route";
import { GET as getDemoPrivateDashboard } from "@/app/api/v1/demo/private-dashboard/route";
import { GET as getDemoStorefront } from "@/app/api/v1/demo/storefront/route";
import {
  GET as getPreview,
  injectPreviewRuntime,
} from "@/app/api/v1/preview/route";
import { GET as getPreviewRuntime } from "@/app/api/v1/preview/runtime/route";
import { GET as getSnapshot } from "@/app/api/v1/snapshots/[shareToken]/route";
import { POST as postPublicSnapshot } from "@/app/api/v1/snapshots/public/route";
import {
  MAX_SNAPSHOT_HTML_BYTES,
  PUBLIC_SHARE_WORKSPACE_SLUG,
  sanitizeSnapshotHtml,
} from "@/lib/sanitize-snapshot";
import {
  PreviewFetchError,
  SsrfBlockedError,
  assertSafePublicUrl,
  isPrivateOrReservedIp,
  safeFetchPublic,
} from "@/lib/ssrf";
import { proxy, resetRateLimiter } from "@/proxy";

describe("Live Website Preview API & SSRF protection", () => {
  beforeEach(() => {
    resetRateLimiter();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    delete process.env.FORCE_RATE_LIMIT;
  });

  describe("isPrivateOrReservedIp", () => {
    it("blocks all private, loopback, link-local, CGNAT, multicast, and reserved IPv4 ranges", () => {
      const blocked = [
        "0.0.0.0",
        "0.1.2.3",
        "10.0.0.1",
        "10.255.255.254",
        "100.64.0.1",
        "100.127.255.254",
        "127.0.0.1",
        "127.255.255.254",
        "169.254.169.254",
        "172.16.0.1",
        "172.31.255.254",
        "192.0.0.1",
        "192.0.2.10",
        "192.168.0.1",
        "192.168.1.255",
        "198.18.0.1",
        "198.19.255.254",
        "224.0.0.1",
        "240.0.0.1",
        "255.255.255.255",
      ];
      for (const ip of blocked) {
        expect(isPrivateOrReservedIp(ip), `expected ${ip} blocked`).toBe(true);
      }
    });

    it("blocks IPv6 unspecified, loopback, ULA, link-local, multicast, and IPv4-mapped private addresses", () => {
      const blocked = [
        "::",
        "::1",
        "[::1]",
        "fc00::1",
        "fd12:3456::1",
        "fe80::1",
        "fe80::1%eth0",
        "ff02::1",
        "::ffff:127.0.0.1",
        "::ffff:10.0.0.1",
        "::ffff:169.254.169.254",
        "::ffff:192.168.1.1",
        "::ffff:7f00:1",
        "::127.0.0.1",
      ];
      for (const ip of blocked) {
        expect(isPrivateOrReservedIp(ip), `expected ${ip} blocked`).toBe(true);
      }
    });

    it("allows public IPv4, IPv6, and IPv4-mapped public addresses", () => {
      const allowed = [
        "93.184.216.34",
        "1.1.1.1",
        "8.8.8.8",
        "172.15.255.254",
        "172.32.0.1",
        "100.63.255.255",
        "100.128.0.1",
        "192.169.0.1",
        "2606:2800:220:1:248:1893:25c8:1946",
        "::ffff:93.184.216.34",
      ];
      for (const ip of allowed) {
        expect(isPrivateOrReservedIp(ip), `expected ${ip} allowed`).toBe(false);
      }
    });
  });

  describe("assertSafePublicUrl & GET /api/v1/preview SSRF blocking", () => {
    const blockedCases: Array<{
      url: string;
      status: number;
      code: "INVALID_URL" | "BLOCKED_PRIVATE_URL";
    }> = [
      {
        url: "http://127.0.0.1:4000/api/v1/health",
        status: 403,
        code: "BLOCKED_PRIVATE_URL",
      },
      { url: "http://localhost:3000/", status: 403, code: "BLOCKED_PRIVATE_URL" },
      {
        url: "http://sub.localhost/",
        status: 403,
        code: "BLOCKED_PRIVATE_URL",
      },
      {
        url: "http://service.local/",
        status: 403,
        code: "BLOCKED_PRIVATE_URL",
      },
      {
        url: "http://metadata.google.internal/",
        status: 403,
        code: "BLOCKED_PRIVATE_URL",
      },
      { url: "http://0.0.0.0/", status: 403, code: "BLOCKED_PRIVATE_URL" },
      {
        url: "http://169.254.169.254/latest/meta-data/",
        status: 403,
        code: "BLOCKED_PRIVATE_URL",
      },
      { url: "http://10.0.0.1/", status: 403, code: "BLOCKED_PRIVATE_URL" },
      { url: "http://192.168.1.1/", status: 403, code: "BLOCKED_PRIVATE_URL" },
      { url: "http://172.16.0.1/", status: 403, code: "BLOCKED_PRIVATE_URL" },
      { url: "http://[::1]/", status: 403, code: "BLOCKED_PRIVATE_URL" },
      {
        url: "http://[::ffff:127.0.0.1]/",
        status: 403,
        code: "BLOCKED_PRIVATE_URL",
      },
      {
        url: "http://2130706433/",
        status: 403,
        code: "BLOCKED_PRIVATE_URL",
      },
      {
        url: "http://user:pass@example.com/",
        status: 400,
        code: "INVALID_URL",
      },
      { url: "file:///etc/passwd", status: 400, code: "INVALID_URL" },
      { url: "javascript:alert(1)", status: 400, code: "INVALID_URL" },
    ];

    for (const testCase of blockedCases) {
      it(`rejects ${testCase.url} with ${testCase.status} ${testCase.code}`, async () => {
        await expect(assertSafePublicUrl(testCase.url)).rejects.toSatisfy(
          (err: unknown) =>
            err instanceof SsrfBlockedError &&
            err.code === testCase.code &&
            err.status === testCase.status
        );

        const res = await getPreview(
          new Request(
            `http://localhost:4000/api/v1/preview?url=${encodeURIComponent(testCase.url)}`
          )
        );
        expect(res.status).toBe(testCase.status);
        const json = await res.json();
        expect(json.error.code).toBe(testCase.code);
      });
    }

    it("blocks hostnames when ANY resolved DNS address is private", async () => {
      vi.spyOn(dns.promises, "lookup").mockResolvedValue([
        { address: "93.184.216.34", family: 4 },
        { address: "10.0.0.5", family: 4 },
      ] as never);

      await expect(
        assertSafePublicUrl("https://dual-homed.example.com/")
      ).rejects.toMatchObject({
        code: "BLOCKED_PRIVATE_URL",
        status: 403,
      });
    });

    it("returns 400 INVALID_URL when neither demo nor url param is provided", async () => {
      const res = await getPreview(
        new Request("http://localhost:4000/api/v1/preview")
      );
      expect(res.status).toBe(400);
      expect((await res.json()).error.code).toBe("INVALID_URL");
    });
  });

  describe("safeFetchPublic & HTML/asset proxy behavior", () => {
    it("blocks redirects to private IPs on subsequent hops", async () => {
      vi.spyOn(dns.promises, "lookup").mockResolvedValue([
        { address: "93.184.216.34", family: 4 },
      ] as never);

      const fetchMock = vi.fn().mockResolvedValueOnce(
        new Response(null, {
          status: 302,
          headers: { Location: "http://127.0.0.1:4000/api/v1/health" },
        })
      );
      vi.stubGlobal("fetch", fetchMock);

      await expect(
        safeFetchPublic("https://public.example.com/start")
      ).rejects.toMatchObject({
        code: "BLOCKED_PRIVATE_URL",
        status: 403,
      });

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const init = fetchMock.mock.calls[0]?.[1] as RequestInit;
      expect(init.method).toBe("GET");
      expect(init.redirect).toBe("manual");
      const reqHeaders = new Headers(init.headers);
      expect(reqHeaders.get("cookie")).toBeNull();
      expect(reqHeaders.get("authorization")).toBeNull();
    });

    it("enforces streaming byte cap with 413 RESPONSE_TOO_LARGE", async () => {
      vi.spyOn(dns.promises, "lookup").mockResolvedValue([
        { address: "93.184.216.34", family: 4 },
      ] as never);

      const bigStream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array(64));
          controller.enqueue(new Uint8Array(64));
          controller.close();
        },
      });
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValueOnce(
          new Response(bigStream, {
            status: 200,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          })
        )
      );

      await expect(
        safeFetchPublic("https://public.example.com/huge", { maxBytes: 100 })
      ).rejects.toSatisfy(
        (err: unknown) =>
          err instanceof PreviewFetchError &&
          err.status === 413 &&
          err.code === "RESPONSE_TOO_LARGE"
      );
    });

    it("maps upstream 403 to 502 UPSTREAM_FORBIDDEN", async () => {
      vi.spyOn(dns.promises, "lookup").mockResolvedValue([
        { address: "93.184.216.34", family: 4 },
      ] as never);

      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValueOnce(
          new Response("Forbidden", {
            status: 403,
            headers: { "Content-Type": "text/html" },
          })
        )
      );

      const res = await getPreview(
        new Request(
          "http://localhost:4000/api/v1/preview?url=https%3A%2F%2Fpublic.example.com%2Fprivate"
        )
      );
      expect(res.status).toBe(502);
      expect((await res.json()).error.code).toBe("UPSTREAM_FORBIDDEN");
    });

    it("maps upstream timeout errors to 504 UPSTREAM_TIMEOUT", async () => {
      vi.spyOn(dns.promises, "lookup").mockResolvedValue([
        { address: "93.184.216.34", family: 4 },
      ] as never);

      const timeoutErr = new DOMException("The operation timed out.", "TimeoutError");
      vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(timeoutErr));

      const res = await getPreview(
        new Request(
          "http://localhost:4000/api/v1/preview?url=https%3A%2F%2Fpublic.example.com%2Fslow"
        )
      );
      expect(res.status).toBe(504);
      expect((await res.json()).error.code).toBe("UPSTREAM_TIMEOUT");
    });

    it("strips blocking headers/meta tags and injects preview origin, runtime, and base href on HTML", async () => {
      vi.spyOn(dns.promises, "lookup").mockResolvedValue([
        { address: "93.184.216.34", family: 4 },
      ] as never);

      const upstreamHtml = `<!doctype html>
<html>
<head lang="en">
  <meta content="default-src 'self'" http-equiv="Content-Security-Policy">
  <meta http-equiv='X-Frame-Options' content='DENY'>
  <title>Example Site</title>
</head>
<body><h1>Hello Example</h1></body>
</html>`;

      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValueOnce(
          new Response(upstreamHtml, {
            status: 200,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Set-Cookie": "sid=secret; HttpOnly",
              "X-Frame-Options": "SAMEORIGIN",
              "Content-Security-Policy": "default-src 'none'",
              "Content-Security-Policy-Report-Only": "default-src 'none'",
              "Cross-Origin-Opener-Policy": "same-origin",
              "Cross-Origin-Embedder-Policy": "require-corp",
            },
          })
        )
      );

      const res = await getPreview(
        new Request(
          "http://localhost:4000/api/v1/preview?url=https%3A%2F%2Fpublic.example.com%2Fdocs%2Fintro"
        )
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("set-cookie")).toBeNull();
      expect(res.headers.get("x-frame-options")).toBeNull();
      expect(res.headers.get("content-security-policy")).toBeNull();
      expect(res.headers.get("content-security-policy-report-only")).toBeNull();
      expect(res.headers.get("cross-origin-opener-policy")).toBeNull();
      expect(res.headers.get("cross-origin-embedder-policy")).toBeNull();
      expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      expect(res.headers.get("referrer-policy")).toBe("no-referrer");
      expect(res.headers.get("x-resplayer-preview")).toBe("READ_ONLY_PROXY");

      const html = await res.text();
      expect(html).not.toMatch(/http-equiv=["']?Content-Security-Policy/i);
      expect(html).not.toMatch(/http-equiv=["']?X-Frame-Options/i);
      expect(html).toContain(
        'window.__RESPLAYER_PREVIEW_ORIGIN__="https://public.example.com"'
      );
      expect(html).toContain('window.__RESPLAYER_PREVIEW_PROXY_BASE__="/api/v1/preview"');
      expect(html).toContain('<script src="/api/v1/preview/runtime"></script>');
      expect(html).toContain('<base href="https://public.example.com/docs/">');
      expect(html.indexOf("/api/v1/preview/runtime")).toBeLessThan(
        html.indexOf("<base href=")
      );
    });

    it("prepends runtime snippet when HTML has no <head> tag", () => {
      const injected = injectPreviewRuntime(
        "<h1>Fragment</h1>",
        new URL("https://example.com/")
      );
      expect(injected).toContain(
        'window.__RESPLAYER_PREVIEW_ORIGIN__="https://example.com"'
      );
      expect(injected).toContain('<script src="/api/v1/preview/runtime"></script>');
      expect(injected).toContain('<base href="https://example.com/">');
      expect(injected).toContain("<h1>Fragment</h1>");
    });

    it("passes non-HTML JSON assets through cleanly without HTML injection", async () => {
      vi.spyOn(dns.promises, "lookup").mockResolvedValue([
        { address: "93.184.216.34", family: 4 },
      ] as never);

      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValueOnce(
          new Response(JSON.stringify({ ok: true, price: "$42.00" }), {
            status: 200,
            headers: {
              "Content-Type": "application/json; charset=utf-8",
              "Set-Cookie": "tracker=1",
            },
          })
        )
      );

      const res = await getPreview(
        new Request(
          "http://localhost:4000/api/v1/preview?url=https%3A%2F%2Fpublic.example.com%2Fdata.json"
        )
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("set-cookie")).toBeNull();
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
      const rawText = await res.text();
      expect(rawText).not.toContain("__RESPLAYER_PREVIEW_ORIGIN__");
      expect(JSON.parse(rawText)).toEqual({ ok: true, price: "$42.00" });
    });
  });

  describe("Built-in demo HTML pages & JSON presets", () => {
    it("serves storefront, analytics, and article demo pages with runtime injection and no frame blocking", async () => {
      const demos = [
        {
          preset: "storefront",
          expectedText: "ShopExample",
          expectedTestId: 'data-testid="metric-revenue"',
        },
        {
          preset: "analytics",
          expectedText: "Acme Analytics",
          expectedTestId: 'data-testid="metric-status"',
        },
        {
          preset: "article",
          expectedText: "Daily Signal",
          expectedTestId: 'data-testid="article-headline"',
        },
      ] as const;

      for (const demo of demos) {
        const res = await getPreview(
          new Request(`http://localhost:4000/api/v1/preview?demo=${demo.preset}`)
        );
        expect(res.status).toBe(200);
        expect(res.headers.get("content-type")).toContain("text/html");
        expect(res.headers.get("cache-control")).toContain("no-store");
        expect(res.headers.get("x-frame-options")).toBeNull();
        expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
        expect(res.headers.get("referrer-policy")).toBe("no-referrer");

        const html = await res.text();
        expect(html).toContain(
          `window.__RESPLAYER_PREVIEW_ORIGIN__="https://demo-${demo.preset}.resplayer.app"`
        );
        expect(html).toContain('window.__RESPLAYER_PREVIEW_PROXY_BASE__="/api/v1/preview"');
        expect(html).toContain('<script src="/api/v1/preview/runtime"></script>');
        expect(html).toContain(demo.expectedText);
        expect(html).toContain(demo.expectedTestId);
      }
    });

    it("rejects unknown demo presets with 400 INVALID_DEMO", async () => {
      const res = await getPreview(
        new Request("http://localhost:4000/api/v1/preview?demo=unknown")
      );
      expect(res.status).toBe(400);
      expect((await res.json()).error.code).toBe("INVALID_DEMO");
    });

    it("returns backwards-compatible storefront JSON plus analytics and article presets", async () => {
      const defaultRes = await getDemoStorefront();
      expect(defaultRes.status).toBe(200);
      const defaultJson = await defaultRes.json();
      expect(defaultJson.storeName).toBe("ShopExample");
      expect(defaultJson.metrics).toEqual({
        revenue: "$149.00",
        revenueCents: 14900,
        orders: 42,
        status: "Pending",
      });
      expect(Array.isArray(defaultJson.items)).toBe(true);

      const analyticsRes = await getDemoStorefront(
        new Request(
          "http://localhost:4000/api/v1/demo/storefront?preset=analytics"
        )
      );
      expect(analyticsRes.status).toBe(200);
      const analyticsJson = await analyticsRes.json();
      expect(analyticsJson.companyName).toBe("Acme Analytics");
      expect(analyticsJson.metrics).toEqual({
        revenue: "$84,200",
        activeUsers: "1,240",
        growth: "+24%",
        status: "On Track",
      });
      expect(Array.isArray(analyticsJson.recentMetrics)).toBe(true);

      const articleRes = await getDemoStorefront(
        new Request(
          "http://localhost:4000/api/v1/demo/storefront?preset=article"
        )
      );
      expect(articleRes.status).toBe(200);
      const articleJson = await articleRes.json();
      expect(articleJson.publication).toBe("Daily Signal");
      expect(articleJson.headline).toBe(
        "Small Teams Ship Faster With Clear Tools"
      );
      expect(articleJson.author).toBe("Elena Brooks");
      expect(articleJson.readTime).toBe("4 min read");
      expect(articleJson.cta).toBe("Subscribe Free");
      expect(Array.isArray(articleJson.keyPoints)).toBe(true);
    });
  });

  describe("Stateless demo login & private dashboard endpoints", () => {
    it("returns 401 UNAUTHORIZED for private-dashboard without token", async () => {
      const res = await getDemoPrivateDashboard(
        new Request("http://localhost:4000/api/v1/demo/private-dashboard")
      );
      expect(res.status).toBe(401);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual({
        error: {
          code: "UNAUTHORIZED",
          message: "Sign in required.",
        },
      });
    });

    it("returns 401 UNAUTHORIZED for private-dashboard with wrong token", async () => {
      const res = await getDemoPrivateDashboard(
        new Request("http://localhost:4000/api/v1/demo/private-dashboard", {
          headers: { Authorization: "Bearer wrong_token_123" },
        })
      );
      expect(res.status).toBe(401);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect((await res.json()).error.code).toBe("UNAUTHORIZED");
    });

    it("returns 400 VALIDATION_ERROR for demo login with empty email", async () => {
      for (const body of [{}, { email: "" }, { email: "   " }]) {
        const res = await postDemoLogin(
          new Request("http://localhost:4000/api/v1/demo/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          })
        );
        expect(res.status).toBe(400);
        expect(res.headers.get("cache-control")).toBe("no-store");
        expect((await res.json()).error.code).toBe("VALIDATION_ERROR");
      }
    });

    it("returns 200 with demo_session_alex_2026 for valid demo login", async () => {
      const res = await postDemoLogin(
        new Request("http://localhost:4000/api/v1/demo/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: "  alex@shopexample.com  ",
            password: "demo-password",
          }),
        })
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual({
        token: "demo_session_alex_2026",
        user: {
          name: "Alex",
          email: "alex@shopexample.com",
        },
      });
    });

    it("returns 200 with authenticated dashboard data for valid Bearer token", async () => {
      const res = await getDemoPrivateDashboard(
        new Request("http://localhost:4000/api/v1/demo/private-dashboard", {
          headers: { Authorization: "Bearer demo_session_alex_2026" },
        })
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
      expect(await res.json()).toEqual({
        account: { name: "Alex", plan: "Starter", status: "Active" },
        metrics: {
          balance: "$12,450.00",
          balanceCents: 1245000,
          monthlySpend: "$1,280.00",
          seats: 5,
        },
        billing: {
          nextInvoiceDate: "Jan 15, 2027",
          cardLast4: "4242",
          billingEmail: "alex@shopexample.com",
        },
      });
    });

    it("allows Authorization header on CORS preflight for demo endpoints", () => {
      const prevDevOrigins = process.env.ALLOWED_DEV_ORIGINS;
      const prevPagesOrigin = process.env.GITHUB_PAGES_ORIGIN;
      process.env.ALLOWED_DEV_ORIGINS = "http://localhost:3000";
      process.env.GITHUB_PAGES_ORIGIN = "https://example.github.io";
      try {
        for (const origin of [
          "http://localhost:3000",
          "https://example.github.io",
        ]) {
          const res = proxy(
            new NextRequest(
              "http://localhost:4000/api/v1/demo/private-dashboard",
              {
                method: "OPTIONS",
                headers: {
                  Origin: origin,
                  "Access-Control-Request-Method": "GET",
                  "Access-Control-Request-Headers": "Authorization",
                },
              }
            )
          );
          expect(res.status).toBe(204);
          expect(res.headers.get("access-control-allow-origin")).toBe(origin);
          expect(res.headers.get("access-control-allow-headers")).toContain(
            "Authorization"
          );
        }
      } finally {
        if (prevDevOrigins === undefined) {
          delete process.env.ALLOWED_DEV_ORIGINS;
        } else {
          process.env.ALLOWED_DEV_ORIGINS = prevDevOrigins;
        }
        if (prevPagesOrigin === undefined) {
          delete process.env.GITHUB_PAGES_ORIGIN;
        } else {
          process.env.GITHUB_PAGES_ORIGIN = prevPagesOrigin;
        }
      }
    });
  });

  describe("GET /api/v1/preview/runtime", () => {
    it("serves resplayer.user.js as JavaScript containing preview bridge commands", async () => {
      const res = await getPreviewRuntime();
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("application/javascript");
      expect(res.headers.get("cache-control")).toBe("no-cache");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");

      const script = await res.text();
      expect(script.length).toBeGreaterThan(1000);
      expect(script).toContain("RESPLAYER_PREVIEW_CMD");
    });

    it("resolves resplayer.user.js when launched from a sibling directory like e2e/", async () => {
      const siblingCwd = path.resolve(process.cwd(), "../../e2e");
      vi.spyOn(process, "cwd").mockReturnValue(siblingCwd);

      const res = await getPreviewRuntime();
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("application/javascript");
      const script = await res.text();
      expect(script).toContain("RESPLAYER_PREVIEW_CMD");
    });
  });

  describe("proxy.ts preview rate limiting & framing headers", () => {
    it("rate-limits GET /api/v1/preview when FORCE_RATE_LIMIT=1 and never blocks iframe embedding", () => {
      process.env.FORCE_RATE_LIMIT = "1";

      for (let i = 0; i < 60; i++) {
        const res = proxy(
          new NextRequest("http://localhost:4000/api/v1/preview?demo=storefront", {
            headers: { "x-forwarded-for": "203.0.113.42" },
          })
        );
        expect(res.status).not.toBe(429);
        expect(res.headers.get("x-frame-options")).toBeNull();
        expect(res.headers.get("content-security-policy")).toBeNull();
      }

      const limited = proxy(
        new NextRequest("http://localhost:4000/api/v1/preview?demo=storefront", {
          headers: { "x-forwarded-for": "203.0.113.42" },
        })
      );
      expect(limited.status).toBe(429);
      expect(limited.headers.get("retry-after")).toBeTruthy();
    });

    it("rate-limits POST /api/v1/snapshots/public when FORCE_RATE_LIMIT=1", () => {
      process.env.FORCE_RATE_LIMIT = "1";

      for (let i = 0; i < 20; i++) {
        const res = proxy(
          new NextRequest("http://localhost:4000/api/v1/snapshots/public", {
            method: "POST",
            headers: { "x-forwarded-for": "203.0.113.77" },
          })
        );
        expect(res.status).not.toBe(429);
      }

      const limited = proxy(
        new NextRequest("http://localhost:4000/api/v1/snapshots/public", {
          method: "POST",
          headers: { "x-forwarded-for": "203.0.113.77" },
        })
      );
      expect(limited.status).toBe(429);
      expect(limited.headers.get("retry-after")).toBeTruthy();
    });
  });

  describe("Public share snapshots & HTML sanitization", () => {
    const createdTokens: string[] = [];

    afterAll(async () => {
      if (createdTokens.length > 0) {
        await prisma.sharedSnapshot.deleteMany({
          where: { shareToken: { in: createdTokens } },
        });
      }
      await prisma.workspace.deleteMany({
        where: { slug: PUBLIC_SHARE_WORKSPACE_SLUG },
      });
    });

    it("sanitizeSnapshotHtml strips scripts, frames, handlers, dangerous URLs, password values, and secrets while keeping CSS/layout", () => {
      const dirty = `<!doctype html>
<html>
<head>
  <style>.balance { color: #0B57D0; font-weight: 700; }</style>
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'">
  <meta http-equiv='X-Frame-Options' content='DENY'>
  <base href="https://evil.example/">
  <script>window.__HACKED__ = true;</script>
  <scr<script></script>ipt>alert(1)</script>
</head>
<body onload="evil()">
  <div class="balance" onclick="alert(1)" onmouseover='alert(2)' onfocus=alert(3) data-safe="ok">$12,450.00</div>
  <img/onerror=alert(4) src="https://example.com/logo.png">
  <a href="javascript:alert(5)">Bad Link</a>
  <a href="&#106;avascript:alert(6)">Encoded Bad Link</a>
  <form action="vbscript:msgbox(1)">
    <button formaction="javascript:alert(7)">Submit</button>
    <input type="password" name="pw" value="SuperSecret123!" />
    <input type="text" name="email" value="alex@example.com" />
  </form>
  <iframe src="https://evil.example/frame"></iframe>
  <object data="evil.swf"></object>
  <embed src="evil.swf">
  <p>Token: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghij_1234567890</p>
  <p>Key: sk_live_1234567890abcdef</p>
</body>
</html>`;

      const clean = sanitizeSnapshotHtml(dirty);
      expect(clean).not.toMatch(/<script/i);
      expect(clean).not.toMatch(/<iframe/i);
      expect(clean).not.toMatch(/<object/i);
      expect(clean).not.toMatch(/<embed/i);
      expect(clean).not.toMatch(/<base/i);
      expect(clean).not.toMatch(/http-equiv=["']?Content-Security-Policy/i);
      expect(clean).not.toMatch(/http-equiv=["']?X-Frame-Options/i);
      expect(clean).not.toMatch(/\bonload=/i);
      expect(clean).not.toMatch(/\bonclick=/i);
      expect(clean).not.toMatch(/\bonmouseover=/i);
      expect(clean).not.toMatch(/\bonfocus=/i);
      expect(clean).not.toMatch(/\bonerror=/i);
      expect(clean).not.toMatch(/javascript:/i);
      expect(clean).not.toMatch(/vbscript:/i);
      expect(clean).not.toContain("SuperSecret123!");
      expect(clean).not.toContain("sk_live_1234567890abcdef");
      expect(clean).not.toContain("eyJhbGciOiJIUzI1NiJ9");
      expect(clean).toContain("<style>.balance { color: #0B57D0; font-weight: 700; }</style>");
      expect(clean).toContain('data-safe="ok"');
      expect(clean).toContain("$12,450.00");
      expect(clean).toContain('value=""');
      expect(clean).toContain('value="alex@example.com"');
      expect(clean).toContain("[REDACTED]");
      expect(clean).toContain("[REDACTED_SECRET]");
      expect(Buffer.byteLength(clean, "utf8")).toBeLessThanOrEqual(MAX_SNAPSHOT_HTML_BYTES);
    });

    it("POST /api/v1/snapshots/public validates input and enforces 450 KB cap", async () => {
      const emptyRes = await postPublicSnapshot(
        new Request("http://localhost:4000/api/v1/snapshots/public", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ targetUrl: "https://dashboard.example.com" }),
        })
      );
      expect(emptyRes.status).toBe(400);

      const badUrlRes = await postPublicSnapshot(
        new Request("http://localhost:4000/api/v1/snapshots/public", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetUrl: "javascript:alert(1)",
            rules: [{ editedPreview: "$48,900.00" }],
          }),
        })
      );
      expect(badUrlRes.status).toBe(400);

      const hugeRes = await postPublicSnapshot(
        new Request("http://localhost:4000/api/v1/snapshots/public", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetUrl: "https://dashboard.example.com",
            capturedHtml: `<div>${"a".repeat(MAX_SNAPSHOT_HTML_BYTES + 10)}</div>`,
          }),
        })
      );
      expect(hugeRes.status).toBe(400);
    });

    it("creates sanitized snapshot, omits capturedHtml from GET metadata, and injects __RESPLAYER_INITIAL_EDITS__ safely in preview", async () => {
      const createRes = await postPublicSnapshot(
        new Request("http://localhost:4000/api/v1/snapshots/public", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: "Q4 Client View",
            targetUrl: "https://app.example.com/reports/q4",
            sessionName: "Client Q4",
            rules: [
              {
                id: "rule_bal",
                name: "Balance edit",
                originalPreview: "$12,450.00",
                editedPreview: "$48,900.00</script>\u2028\u2029",
                mode: "DOM_PATCH",
                domSelector: "#balance",
                responseHeaders: { Authorization: "Bearer secret_token_value" },
                inlinePayload: { apiKey: "sk_live_secret123" },
              },
            ],
            capturedHtml: `<!doctype html><html><head><style>#balance{color:#0B57D0}</style><script>window.bad=1;</script></head><body><h1 id="balance" onclick="alert(1)">$12,450.00</h1><input type="password" value="pw123"></body></html>`,
          }),
        })
      );
      expect(createRes.status).toBe(201);
      const created = (await createRes.json()) as {
        shareToken: string;
        expiresAt: string;
        hasCapturedHtml: boolean;
      };
      createdTokens.push(created.shareToken);
      expect(created.shareToken).toMatch(/^[A-Za-z0-9_-]{12,16}$/);
      expect(created.hasCapturedHtml).toBe(true);
      expect(new Date(created.expiresAt).getTime()).toBeGreaterThan(Date.now());

      // GET /api/v1/snapshots/:shareToken omits capturedHtml and redacts rule secrets
      const metaRes = await getSnapshot(
        new Request(`http://localhost:4000/api/v1/snapshots/${created.shareToken}`),
        { params: Promise.resolve({ shareToken: created.shareToken }) }
      );
      expect(metaRes.status).toBe(200);
      const metaRaw = await metaRes.text();
      expect(metaRaw).not.toContain("capturedHtml");
      expect(metaRaw).not.toContain("secret_token_value");
      expect(metaRaw).not.toContain("sk_live_secret123");
      const metaJson = JSON.parse(metaRaw);
      expect(metaJson.snapshot.shareMeta).toMatchObject({
        format: "resplayer_web_share_v2",
        targetUrl: "https://app.example.com/reports/q4",
        targetOrigin: "https://app.example.com",
        sessionName: "Client Q4",
        hasCapturedHtml: true,
      });
      expect(metaJson.snapshot.frozenRules[0].responseHeaders.Authorization).toBe("[REDACTED]");
      expect(metaJson.snapshot.frozenRules[0].inlinePayload.apiKey).toBe("[REDACTED]");

      // GET /api/v1/preview?snapshot=<shareToken>
      const previewRes = await getPreview(
        new Request(
          `http://localhost:4000/api/v1/preview?snapshot=${encodeURIComponent(created.shareToken)}`
        )
      );
      expect(previewRes.status).toBe(200);
      expect(previewRes.headers.get("x-robots-tag")).toBe("noindex, nofollow");
      expect(previewRes.headers.get("referrer-policy")).toBe("no-referrer");
      expect(previewRes.headers.get("x-resplayer-preview")).toBe("SNAPSHOT_SHARE");
      const html = await previewRes.text();
      expect(html).toContain(
        `window.__RESPLAYER_SHARE_TOKEN__="${created.shareToken}"`
      );
      expect(html).toContain("window.__RESPLAYER_INITIAL_EDITS__=");
      expect(html).toContain(
        'window.__RESPLAYER_PREVIEW_ORIGIN__="https://app.example.com"'
      );
      expect(html).toContain('window.__RESPLAYER_PREVIEW_PROXY_BASE__="/api/v1/preview"');
      // Script breakout characters escaped safely
      expect(html).toContain("$48,900.00\\u003c/script>\\u2028\\u2029");
      expect(html).not.toContain("window.bad=1");
      expect(html).not.toContain("onclick=");
      expect(html).not.toContain("pw123");
      expect(html).toContain('<base href="https://app.example.com/reports/">');
      expect(html.indexOf("__RESPLAYER_INITIAL_EDITS__")).toBeLessThan(
        html.indexOf("/api/v1/preview/runtime")
      );
      expect(html.indexOf("/api/v1/preview/runtime")).toBeLessThan(
        html.indexOf("<base href=")
      );
    });

    it("supports live-proxy fallback without capturedHtml and demo snapshots preserving __RESPLAYER_DEMO_API_URL__", async () => {
      // Demo snapshot without capturedHtml
      const demoRes = await postPublicSnapshot(
        new Request("http://localhost:4000/api/v1/snapshots/public", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetUrl: "https://demo-storefront.resplayer.app/",
            rules: [
              {
                originalPreview: "$149.00",
                editedPreview: "$99.00",
                domSelector: '[data-testid="metric-revenue"]',
              },
            ],
          }),
        })
      );
      const { shareToken: demoToken } = (await demoRes.json()) as { shareToken: string };
      createdTokens.push(demoToken);

      const demoPreview = await getPreview(
        new Request(`http://localhost:4000/api/v1/preview?snapshot=${demoToken}`)
      );
      expect(demoPreview.status).toBe(200);
      expect(demoPreview.headers.get("x-resplayer-preview")).toBe("SNAPSHOT_SHARE");
      const demoHtml = await demoPreview.text();
      expect(demoHtml).toContain("window.__RESPLAYER_DEMO_API_URL__=");
      expect(demoHtml).toContain("window.__RESPLAYER_INITIAL_EDITS__=");
      expect(demoHtml.indexOf("__RESPLAYER_INITIAL_EDITS__")).toBeLessThan(
        demoHtml.indexOf("/api/v1/preview/runtime")
      );

      // Remote URL snapshot without capturedHtml
      vi.spyOn(dns.promises, "lookup").mockResolvedValue([
        { address: "93.184.216.34", family: 4 },
      ] as never);
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValueOnce(
          new Response("<!doctype html><html><head></head><body><h1>Remote</h1></body></html>", {
            status: 200,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          })
        )
      );

      const remoteRes = await postPublicSnapshot(
        new Request("http://localhost:4000/api/v1/snapshots/public", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetUrl: "https://public.example.com/pricing",
            rules: [{ originalPreview: "$10", editedPreview: "$20", domSelector: "h1" }],
          }),
        })
      );
      const { shareToken: remoteToken } = (await remoteRes.json()) as { shareToken: string };
      createdTokens.push(remoteToken);

      const remotePreview = await getPreview(
        new Request(`http://localhost:4000/api/v1/preview?snapshot=${remoteToken}`)
      );
      expect(remotePreview.status).toBe(200);
      const remoteHtml = await remotePreview.text();
      expect(remoteHtml).toContain(`window.__RESPLAYER_SHARE_TOKEN__="${remoteToken}"`);
      expect(remoteHtml).toContain("window.__RESPLAYER_INITIAL_EDITS__=");
      expect(remoteHtml).toContain("<h1>Remote</h1>");
    });

    it("returns 404 NOT_FOUND for missing snapshot and 410 SNAPSHOT_EXPIRED for expired snapshot", async () => {
      const missingRes = await getPreview(
        new Request("http://localhost:4000/api/v1/preview?snapshot=doesnotexist123")
      );
      expect(missingRes.status).toBe(404);
      expect((await missingRes.json()).error.code).toBe("NOT_FOUND");

      const createRes = await postPublicSnapshot(
        new Request("http://localhost:4000/api/v1/snapshots/public", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetUrl: "https://expired.example.com/",
            capturedHtml: "<div>Expired</div>",
          }),
        })
      );
      const { shareToken } = (await createRes.json()) as { shareToken: string };
      createdTokens.push(shareToken);
      await prisma.sharedSnapshot.update({
        where: { shareToken },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });

      const expiredRes = await getPreview(
        new Request(`http://localhost:4000/api/v1/preview?snapshot=${shareToken}`)
      );
      expect(expiredRes.status).toBe(410);
      expect((await expiredRes.json()).error.code).toBe("SNAPSHOT_EXPIRED");
    });
  });
});
