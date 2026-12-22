import { prisma } from "@resplayer/database";
import { redactSecrets, type SerializedOverrideRule } from "@resplayer/shared";
import { parseDemoPreset, renderDemoHtml, type DemoPreset } from "@/lib/demo-pages";
import { handleRouteError, jsonError } from "@/lib/errors";
import {
  parseStoredSnapshotPayload,
  sanitizeSnapshotHtml,
} from "@/lib/sanitize-snapshot";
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

const BASE_TAG_RE = /<\/?base\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
const HEAD_OPEN_TAG_RE = /<head(?:\s[^>]*)?>/i;
const DEMO_HOST_RE = /^demo-(storefront|analytics|article)\.resplayer\.app$/i;

export interface PreviewInitialEditsPayload {
  sessionName: string;
  targetOrigin: string;
  targetUrl: string;
  rules: SerializedOverrideRule[];
}

export interface InjectPreviewOptions {
  shareToken?: string;
  initialEdits?: PreviewInitialEditsPayload;
  omitBaseTag?: boolean;
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function safeJsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function resolveBaseHref(finalUrl: URL): string {
  const pathname = finalUrl.pathname || "/";
  const dirPath = pathname.endsWith("/")
    ? pathname
    : pathname.slice(0, pathname.lastIndexOf("/") + 1) || "/";
  return `${finalUrl.origin}${dirPath}`;
}

export function buildPreviewBootstrapSnippet(
  finalUrl: URL,
  options?: InjectPreviewOptions
): string {
  const parts: string[] = [
    `window.__RESPLAYER_PREVIEW_ORIGIN__=${safeJsonForScript(finalUrl.origin)};`,
    `window.__RESPLAYER_PREVIEW_PROXY_BASE__="/api/v1/preview";`,
  ];
  if (options?.shareToken) {
    parts.push(`window.__RESPLAYER_SHARE_TOKEN__=${safeJsonForScript(options.shareToken)};`);
  }
  if (options?.initialEdits) {
    parts.push(
      `window.__RESPLAYER_INITIAL_EDITS__=${safeJsonForScript(options.initialEdits)};`
    );
  }

  // Place runtime script BEFORE <base> so /api/v1/preview/runtime executes against
  // the preview API origin before <base> takes effect for subsequent site assets.
  const tags = [
    `<script>${parts.join("")}</script>`,
    `<script src="/api/v1/preview/runtime"></script>`,
  ];
  if (!options?.omitBaseTag) {
    tags.push(`<base href="${escapeHtmlAttr(resolveBaseHref(finalUrl))}">`);
  }
  return tags.join("");
}

export function injectPreviewRuntime(
  html: string,
  finalUrl: URL,
  options?: InjectPreviewOptions
): string {
  const sanitizedHtml = html
    .replace(META_SECURITY_TAG_RE, "")
    .replace(options?.omitBaseTag ? /$^/ : BASE_TAG_RE, "");

  const injectedSnippet = buildPreviewBootstrapSnippet(finalUrl, options);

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

  const snapshotParam = searchParams.get("snapshot")?.trim();
  if (snapshotParam) {
    try {
      const snapshot = await prisma.sharedSnapshot.findUnique({
        where: { shareToken: snapshotParam },
        include: {
          session: {
            include: {
              origin: true,
            },
          },
        },
      });

      if (!snapshot) {
        return jsonError(404, "NOT_FOUND", "Shared snapshot was not found.");
      }

      if (snapshot.expiresAt && snapshot.expiresAt.getTime() <= Date.now()) {
        return jsonError(
          410,
          "SNAPSHOT_EXPIRED",
          "This shared snapshot link has expired."
        );
      }

      const parsed = parseStoredSnapshotPayload(
        snapshot.frozenRules,
        snapshot.session.origin.origin,
        snapshot.title
      );
      const safeRules = redactSecrets(parsed.rules);

      let targetUrlObj: URL;
      try {
        targetUrlObj = new URL(parsed.targetUrl);
      } catch {
        targetUrlObj = new URL(snapshot.session.origin.origin);
      }

      const initialEdits: PreviewInitialEditsPayload = {
        sessionName: parsed.sessionName,
        targetOrigin: parsed.targetOrigin,
        targetUrl: targetUrlObj.toString(),
        rules: safeRules,
      };
      const injectOpts: InjectPreviewOptions = {
        shareToken: snapshot.shareToken,
        initialEdits,
      };

      if (parsed.capturedHtml) {
        const cleanHtml = sanitizeSnapshotHtml(parsed.capturedHtml);
        const rewritten = injectPreviewRuntime(cleanHtml, targetUrlObj, injectOpts);
        const headers = buildPreviewHeaders(null, "SNAPSHOT_SHARE");
        headers.set("Content-Type", "text/html; charset=utf-8");
        return new Response(Buffer.from(rewritten, "utf-8"), {
          status: 200,
          headers,
        });
      }

      const demoHostMatch = targetUrlObj.hostname.match(DEMO_HOST_RE);
      if (demoHostMatch) {
        const preset = demoHostMatch[1]!.toLowerCase() as DemoPreset;
        const baseDemoHtml = renderDemoHtml(preset);
        const shareInject = `<script>window.__RESPLAYER_SHARE_TOKEN__=${safeJsonForScript(
          snapshot.shareToken
        )};window.__RESPLAYER_INITIAL_EDITS__=${safeJsonForScript(initialEdits)};</script>`;
        // Inject initial edits right before the runtime script while preserving __RESPLAYER_DEMO_API_URL__
        const rewritten = baseDemoHtml.replace(
          /<script src="\/api\/v1\/preview\/runtime"><\/script>/i,
          `${shareInject}<script src="/api/v1/preview/runtime"></script>`
        );
        const headers = buildPreviewHeaders(null, "SNAPSHOT_SHARE");
        headers.set("Content-Type", "text/html; charset=utf-8");
        return new Response(Buffer.from(rewritten, "utf-8"), {
          status: 200,
          headers,
        });
      }

      const result = await safeFetchPublic(targetUrlObj.toString());
      const headers = buildPreviewHeaders(result.headers, "SNAPSHOT_SHARE");
      if (isHtmlContentType(result.contentType)) {
        const decoded = decodeBodyText(result.body, result.contentType);
        const rewritten = injectPreviewRuntime(decoded, result.finalUrl, injectOpts);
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
      "Provide a ?url=https://..., ?snapshot=<token>, or ?demo=storefront|analytics|article parameter."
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
