import { parseDemoPreset, renderDemoHtml } from "@/lib/demo-pages";
import { handleRouteError, jsonError } from "@/lib/errors";
import {
  PreviewFetchError,
  SsrfBlockedError,
  safeFetchPublic,
} from "@/lib/ssrf";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const STRIPPED_RESPONSE_HEADERS = new Set([
  "set-cookie",
  "x-frame-options",
  "content-security-policy",
  "content-security-policy-report-only",
  "cross-origin-opener-policy",
  "cross-origin-embedder-policy",
  "cross-origin-resource-policy",
  "content-encoding",
  "content-length",
  "transfer-encoding",
  "connection",
  "keep-alive",
]);

const META_SECURITY_TAG_RE =
  /<meta\b[^>]*\bhttp-equiv\s*=\s*(?:"(?:content-security-policy|content-security-policy-report-only|x-frame-options)"|'(?:content-security-policy|content-security-policy-report-only|x-frame-options)'|(?:content-security-policy|content-security-policy-report-only|x-frame-options))[^>]*>/gi;

const HEAD_OPEN_TAG_RE = /<head(?:\s[^>]*)?>/i;

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

function resolveBaseHref(finalUrl: URL): string {
  const pathname = finalUrl.pathname || "/";
  const dirPath = pathname.endsWith("/")
    ? pathname
    : pathname.slice(0, pathname.lastIndexOf("/") + 1) || "/";
  return `${finalUrl.origin}${dirPath}`;
}

export function injectPreviewRuntime(html: string, finalUrl: URL): string {
  const sanitizedHtml = html.replace(META_SECURITY_TAG_RE, "");
  const baseHref = resolveBaseHref(finalUrl);

  // Place runtime script BEFORE <base> so /api/v1/preview/runtime executes against
  // the preview API origin before <base> takes effect for subsequent site assets.
  const injectedSnippet = [
    `<script>window.__RESPLAYER_PREVIEW_ORIGIN__=${safeJsonForScript(finalUrl.origin)};window.__RESPLAYER_PREVIEW_PROXY_BASE__="/api/v1/preview";</script>`,
    `<script src="/api/v1/preview/runtime"></script>`,
    `<base href="${escapeHtmlAttr(baseHref)}">`,
  ].join("");

  if (HEAD_OPEN_TAG_RE.test(sanitizedHtml)) {
    return sanitizedHtml.replace(
      HEAD_OPEN_TAG_RE,
      (match) => `${match}${injectedSnippet}`
    );
  }

  return `${injectedSnippet}${sanitizedHtml}`;
}

function isHtmlContentType(contentType: string): boolean {
  const mime = contentType.split(";", 1)[0]?.trim().toLowerCase() ?? "";
  return mime === "text/html" || mime === "application/xhtml+xml";
}

function decodeBodyText(bytes: Uint8Array, contentType: string): string {
  const charsetMatch = contentType.match(/charset\s*=\s*"?([^";\s]+)"?/i);
  const charset = charsetMatch?.[1]?.trim().toLowerCase() ?? "utf-8";
  try {
    return new TextDecoder(charset, { fatal: false }).decode(bytes);
  } catch {
    return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  }
}

function buildPreviewHeaders(
  upstreamHeaders: Headers | null,
  previewModeHeader: string
): Headers {
  const headers = new Headers();
  if (upstreamHeaders) {
    upstreamHeaders.forEach((value, key) => {
      if (!STRIPPED_RESPONSE_HEADERS.has(key.toLowerCase())) {
        headers.set(key, value);
      }
    });
  }
  headers.set("Cache-Control", "no-store");
  headers.set("X-Robots-Tag", "noindex, nofollow");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("X-Resplayer-Preview", previewModeHeader);
  return headers;
}

export async function GET(request: Request) {
  let searchParams: URLSearchParams;
  try {
    searchParams = new URL(request.url).searchParams;
  } catch {
    return jsonError(400, "INVALID_URL", "Invalid preview request URL.");
  }

  const demoParam = searchParams.get("demo");
  if (demoParam !== null) {
    const preset = parseDemoPreset(demoParam);
    if (!preset) {
      return jsonError(
        400,
        "INVALID_DEMO",
        "Unknown demo preset. Choose storefront, analytics, or article."
      );
    }

    const html = renderDemoHtml(preset);
    const headers = buildPreviewHeaders(null, "BUILTIN_DEMO");
    headers.set("Content-Type", "text/html; charset=utf-8");
    return new Response(html, { status: 200, headers });
  }

  const rawUrl = searchParams.get("url");
  if (!rawUrl) {
    return jsonError(
      400,
      "INVALID_URL",
      "Provide a ?url=https://... parameter or ?demo=storefront|analytics|article."
    );
  }

  try {
    const result = await safeFetchPublic(rawUrl);
    const headers = buildPreviewHeaders(result.headers, "READ_ONLY_PROXY");

    if (isHtmlContentType(result.contentType)) {
      const decoded = decodeBodyText(result.body, result.contentType);
      const rewritten = injectPreviewRuntime(decoded, result.finalUrl);
      headers.set("Content-Type", "text/html; charset=utf-8");
      return new Response(Buffer.from(rewritten, "utf-8"), {
        status: result.status,
        headers,
      });
    }

    headers.set("Content-Type", result.contentType);
    headers.set("X-Content-Type-Options", "nosniff");
    return new Response(Buffer.from(result.body), {
      status: result.status,
      headers,
    });
  } catch (error) {
    if (error instanceof SsrfBlockedError) {
      return jsonError(error.status, error.code, error.message);
    }
    if (error instanceof PreviewFetchError) {
      return jsonError(error.status, error.code, error.message);
    }
    return handleRouteError(error);
  }
}
