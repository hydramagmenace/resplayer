import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const ALLOWED_METHODS = "GET,POST,PATCH,DELETE,OPTIONS";
const ALLOWED_HEADERS = "Authorization, Content-Type, X-Client-Version";
const PREFLIGHT_MAX_AGE = "86400";

const AUTH_RATE_LIMIT_WINDOW_MS = 60_000;
const AUTH_RATE_LIMIT_MAX_REQUESTS = 30;
const PREVIEW_RATE_LIMIT_WINDOW_MS = 60_000;
const PREVIEW_RATE_LIMIT_MAX_REQUESTS = 60;
const PUBLIC_SHARE_RATE_LIMIT_WINDOW_MS = 60_000;
const PUBLIC_SHARE_RATE_LIMIT_MAX_REQUESTS = 20;
const MAX_RATE_LIMIT_BUCKETS = 5_000;

const DEV_CHROME_EXTENSION_ORIGIN_RE = /^chrome-extension:\/\/[a-z0-9_-]{1,64}$/i;

const authRequestBuckets = new Map<string, number[]>();
const previewRequestBuckets = new Map<string, number[]>();
const publicShareRequestBuckets = new Map<string, number[]>();

function normalizeOrigin(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed;
  }
}

function getAllowedOrigins(): Set<string> {
  const allowed = new Set<string>();

  const githubPages = normalizeOrigin(process.env.GITHUB_PAGES_ORIGIN);
  if (githubPages) allowed.add(githubPages);

  const customStudio = normalizeOrigin(process.env.CUSTOM_STUDIO_ORIGIN);
  if (customStudio) allowed.add(customStudio);

  const extId = process.env.CHROME_EXTENSION_ID?.trim();
  if (extId) {
    allowed.add(`chrome-extension://${extId}`);
  }

  const devOrigins = process.env.ALLOWED_DEV_ORIGINS ?? "";
  for (const part of devOrigins.split(",")) {
    const normalized = normalizeOrigin(part);
    if (normalized) allowed.add(normalized);
  }

  return allowed;
}

export function isOriginAllowed(origin: string): boolean {
  if (!origin) return false;
  if (process.env.CORS_ALLOW_ANY_ORIGIN === "true") {
    try {
      const parsed = new URL(origin);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return true;
      }
    } catch {
      return false;
    }
  }
  const allowed = getAllowedOrigins();
  if (allowed.has(origin)) {
    return true;
  }
  if (
    process.env.NODE_ENV !== "production" &&
    DEV_CHROME_EXTENSION_ORIGIN_RE.test(origin)
  ) {
    return true;
  }
  return false;
}

export function applyCorsHeaders(
  headers: Headers,
  origin: string,
  isPreflight: boolean
): void {
  const allowed = isOriginAllowed(origin);
  if (allowed) {
    headers.set("Access-Control-Allow-Origin", origin);
  } else {
    headers.delete("Access-Control-Allow-Origin");
  }
  headers.set("Vary", "Origin");
  headers.set("Access-Control-Allow-Methods", ALLOWED_METHODS);
  headers.set("Access-Control-Allow-Headers", ALLOWED_HEADERS);
  if (isPreflight) {
    headers.set("Access-Control-Max-Age", PREFLIGHT_MAX_AGE);
  }
}

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

function checkRateLimit(
  request: NextRequest,
  buckets: Map<string, number[]>,
  windowMs: number,
  maxRequests: number
): {
  limited: boolean;
  retryAfterSeconds: number;
} {
  if (
    process.env.NODE_ENV === "test" &&
    process.env.FORCE_RATE_LIMIT !== "1"
  ) {
    return { limited: false, retryAfterSeconds: 0 };
  }

  const now = Date.now();
  const windowStart = now - windowMs;
  const key = getClientIp(request);

  if (buckets.size > MAX_RATE_LIMIT_BUCKETS) {
    for (const [bucketKey, timestamps] of buckets.entries()) {
      const fresh = timestamps.filter((ts) => ts > windowStart);
      if (fresh.length === 0) {
        buckets.delete(bucketKey);
      } else {
        buckets.set(bucketKey, fresh);
      }
    }
  }

  const existing = buckets.get(key) ?? [];
  const active = existing.filter((ts) => ts > windowStart);

  if (active.length >= maxRequests) {
    const oldest = active[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldest + windowMs - now) / 1000)
    );
    buckets.set(key, active);
    return { limited: true, retryAfterSeconds };
  }

  active.push(now);
  buckets.set(key, active);
  return { limited: false, retryAfterSeconds: 0 };
}

export function resetRateLimiter(): void {
  authRequestBuckets.clear();
  previewRequestBuckets.clear();
  publicShareRequestBuckets.clear();
}

export function proxy(request: NextRequest): NextResponse {
  const origin = request.headers.get("origin") ?? "";

  if (request.method === "OPTIONS") {
    const headers = new Headers();
    applyCorsHeaders(headers, origin, true);
    return new NextResponse(null, { status: 204, headers });
  }

  if (request.nextUrl.pathname.startsWith("/api/v1/auth/")) {
    const rateLimit = checkRateLimit(
      request,
      authRequestBuckets,
      AUTH_RATE_LIMIT_WINDOW_MS,
      AUTH_RATE_LIMIT_MAX_REQUESTS
    );
    if (rateLimit.limited) {
      const response = NextResponse.json(
        {
          error: {
            code: "RATE_LIMITED",
            message: "Too many authentication requests. Please try again later.",
          },
        },
        { status: 429 }
      );
      response.headers.set("Retry-After", String(rateLimit.retryAfterSeconds));
      applyCorsHeaders(response.headers, origin, false);
      return response;
    }
  }

  if (
    request.method === "GET" &&
    request.nextUrl.pathname === "/api/v1/preview"
  ) {
    const rateLimit = checkRateLimit(
      request,
      previewRequestBuckets,
      PREVIEW_RATE_LIMIT_WINDOW_MS,
      PREVIEW_RATE_LIMIT_MAX_REQUESTS
    );
    if (rateLimit.limited) {
      const response = NextResponse.json(
        {
          error: {
            code: "RATE_LIMITED",
            message: "Too many preview requests. Please wait a moment and try again.",
          },
        },
        { status: 429 }
      );
      response.headers.set("Retry-After", String(rateLimit.retryAfterSeconds));
      applyCorsHeaders(response.headers, origin, false);
      return response;
    }
  }

  if (
    request.method === "POST" &&
    request.nextUrl.pathname === "/api/v1/snapshots/public"
  ) {
    const rateLimit = checkRateLimit(
      request,
      publicShareRequestBuckets,
      PUBLIC_SHARE_RATE_LIMIT_WINDOW_MS,
      PUBLIC_SHARE_RATE_LIMIT_MAX_REQUESTS
    );
    if (rateLimit.limited) {
      const response = NextResponse.json(
        {
          error: {
            code: "RATE_LIMITED",
            message: "Too many share links created. Please wait a moment and try again.",
          },
        },
        { status: 429 }
      );
      response.headers.set("Retry-After", String(rateLimit.retryAfterSeconds));
      applyCorsHeaders(response.headers, origin, false);
      return response;
    }
  }

  const response = NextResponse.next();
  applyCorsHeaders(response.headers, origin, false);
  return response;
}

export const config = {
  matcher: "/api/:path*",
};
