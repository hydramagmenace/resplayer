import {
  redactSecrets,
  type ActiveSessionSnapshot,
  type SerializedOverrideRule,
} from "@resplayer/shared";

export const MAX_CAPTURED_SNAPSHOT_BYTES = 400 * 1024;
const SHARE_REQUEST_TIMEOUT_MS = 4500;

const STRIP_TAGS = ["script", "noscript", "iframe", "object", "embed", "base"];
const BLOCKED_META_HTTP_EQUIV = new Set([
  "content-security-policy",
  "content-security-policy-report-only",
  "x-frame-options",
]);
const URL_ATTRS = ["href", "src", "action", "formaction", "xlink:href"];

export interface CreateShareLinkParams {
  studioUrl: string;
  apiUrl: string;
  pageUrl: string;
  origin: string;
  session: ActiveSessionSnapshot | null;
  includeSnapshot?: boolean;
  capturedHtml?: string;
  fetchImpl?: typeof fetch;
}

export interface CreateShareLinkResult {
  shareUrl: string;
  whatsappUrl: string;
  mode: "hosted" | "encoded";
  hasCapturedHtml: boolean;
  shareToken?: string;
  expiresAt?: string;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  if (typeof btoa === "function") {
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }
  return Buffer.from(bytes)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

function redactShareRule(rule: Partial<SerializedOverrideRule>): Partial<SerializedOverrideRule> {
  return redactSecrets({
    ...rule,
    responseHeaders: rule.responseHeaders ? redactSecrets(rule.responseHeaders) : null,
    inlinePayload: rule.inlinePayload !== undefined ? redactSecrets(rule.inlinePayload) : undefined,
  });
}

/**
 * Encodes edits in the exact `{ v: 1, sessionName, rules }` base64url envelope
 * decoded by Studio `/open/#edits=...`.
 */
export function encodeEditsBase64Url(envelope: {
  sessionName?: string;
  rules: Array<Partial<SerializedOverrideRule>>;
}): string {
  const payload = {
    v: 1 as const,
    ...(envelope.sessionName ? { sessionName: String(envelope.sessionName) } : {}),
    rules: envelope.rules.map(redactShareRule),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  return bytesToBase64Url(bytes);
}

export function buildWhatsappShareUrl(shareUrl: string, siteLabel?: string): string {
  const label = siteLabel?.trim() || "this page";
  const text = `View my edited preview of ${label}: ${shareUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

function deriveHostLabel(pageUrl: string, origin: string): string {
  try {
    return new URL(pageUrl || origin).hostname.replace(/^www\./i, "") || origin;
  } catch {
    return origin || "this page";
  }
}

function isDangerousScheme(raw: string): boolean {
  const collapsed = raw.replace(/[\u0000-\u0020]+/g, "").toLowerCase();
  return collapsed.startsWith("javascript:") || collapsed.startsWith("vbscript:");
}

function resolveSnapshotUrl(raw: string, baseUrl: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return trimmed;
  if (isDangerousScheme(trimmed)) return "";
  if (
    trimmed.startsWith("#") ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("blob:") ||
    trimmed.startsWith("mailto:") ||
    trimmed.startsWith("tel:")
  ) {
    return trimmed;
  }
  try {
    return new URL(trimmed, baseUrl).toString();
  } catch {
    return trimmed;
  }
}

function sanitizeAndCapHtml(html: string): string {
  let out = html;
  if (!/^<!doctype\s+html>/i.test(out.trimStart())) {
    out = `<!doctype html>\n${out}`;
  }
  if (utf8ByteLength(out) <= MAX_CAPTURED_SNAPSHOT_BYTES) {
    return out;
  }
  // Drop HTML comments first
  out = out.replace(/<!--[\s\S]*?-->/g, "");
  if (utf8ByteLength(out) <= MAX_CAPTURED_SNAPSHOT_BYTES) {
    return out;
  }
  // Strip oversized inline data URIs to preserve layout HTML/CSS
  out = out.replace(/data:[^"'\s>]{32768,}/gi, "");
  if (utf8ByteLength(out) <= MAX_CAPTURED_SNAPSHOT_BYTES) {
    return out;
  }
  // Hard UTF-8 safe cap at <= 400 KB
  const bytes = new TextEncoder().encode(out);
  let end = MAX_CAPTURED_SNAPSHOT_BYTES;
  while (end > 0 && (bytes[end]! & 0xc0) === 0x80) {
    end -= 1;
  }
  let truncated = new TextDecoder("utf-8", { fatal: false }).decode(bytes.subarray(0, end));
  const lastOpen = truncated.lastIndexOf("<");
  const lastClose = truncated.lastIndexOf(">");
  if (lastOpen > lastClose) {
    truncated = truncated.slice(0, lastOpen);
  }
  return truncated;
}

/**
 * Clones the current document without mutating it, removes `#resplayer-hud-root`,
 * strips active scripts/frames/objects/embeds/CSP meta tags and inline `on*` handlers,
 * blanks password input values, resolves relative `href`/`src` URLs against `pageUrl`,
 * preserves `<style>` tags and CSS links, and caps output at <= 400 KB UTF-8.
 */
export function captureSanitizedPageSnapshot(doc: Document, pageUrl: string): string {
  const root = doc.documentElement;
  if (!root || typeof root.cloneNode !== "function") {
    return "";
  }

  const clone = root.cloneNode(true) as Element;

  // Remove RespLayer HUD shadow host
  clone.querySelector?.("#resplayer-hud-root")?.remove?.();
  const hudNodes = clone.querySelectorAll?.("#resplayer-hud-root");
  if (hudNodes) {
    for (let i = 0; i < hudNodes.length; i += 1) {
      hudNodes[i]?.remove?.();
    }
  }

  // Strip active/unsafe elements
  for (const tag of STRIP_TAGS) {
    const els = clone.querySelectorAll?.(tag);
    if (!els) continue;
    for (let i = els.length - 1; i >= 0; i -= 1) {
      els[i]?.remove?.();
    }
  }

  // Strip CSP/XFO meta tags
  const metas = clone.querySelectorAll?.("meta");
  if (metas) {
    for (let i = metas.length - 1; i >= 0; i -= 1) {
      const meta = metas[i];
      if (!meta) continue;
      const equiv = (meta.getAttribute("http-equiv") ?? "").trim().toLowerCase();
      if (BLOCKED_META_HTTP_EQUIV.has(equiv)) {
        meta.remove();
      }
    }
  }

  // Sanitize attributes on cloned root + all descendants
  const visitList: Element[] = [clone];
  const all = clone.querySelectorAll?.("*");
  if (all) {
    for (let i = 0; i < all.length; i += 1) {
      const node = all[i];
      if (node) visitList.push(node);
    }
  }

  for (const node of visitList) {
    const attrs = Array.from(node.attributes ?? []);
    const tag = (node.tagName ?? "").toUpperCase();
    const isPasswordInput =
      tag === "INPUT" && (node.getAttribute("type") ?? "").trim().toLowerCase() === "password";

    for (const attr of attrs) {
      const lower = attr.name.toLowerCase();
      if (/^on[a-z]+$/i.test(lower)) {
        node.removeAttribute(attr.name);
        continue;
      }
      if (isPasswordInput && lower === "value") {
        node.setAttribute("value", "");
        continue;
      }
      if (URL_ATTRS.includes(lower)) {
        const resolved = resolveSnapshotUrl(attr.value, pageUrl);
        if (resolved !== attr.value) {
          node.setAttribute(attr.name, resolved);
        }
      }
    }

    // Also clear live password DOM property if present on the cloned element
    if (isPasswordInput) {
      const pw = node as unknown as { value?: string; setAttribute: (k: string, v: string) => void };
      if ("value" in pw) {
        try {
          pw.value = "";
        } catch {
          // Ignore readonly value
        }
      }
      pw.setAttribute("value", "");
    }
  }

  const serialized = clone.outerHTML ?? "";
  return sanitizeAndCapHtml(serialized);
}

/**
 * Creates a clean laptop-to-phone share link and WhatsApp share URL.
 * Prefers hosted short link (`POST /api/v1/snapshots/public`) and falls back
 * seamlessly to self-contained base64url `#edits=...` if the API is unreachable.
 */
export async function createShareLink(
  params: CreateShareLinkParams
): Promise<CreateShareLinkResult> {
  const studioUrl = (params.studioUrl || "http://localhost:3000").replace(/\/+$/, "");
  const apiUrl = (params.apiUrl || "http://localhost:4000").replace(/\/+$/, "");
  const pageUrl = params.pageUrl || params.origin;
  const hostLabel = deriveHostLabel(pageUrl, params.origin);
  const sessionName = params.session?.sessionName?.trim() || "Shared View";
  const safeRules = (params.session?.rules ?? [])
    .filter((r) => r.mode !== "PASS_THROUGH")
    .map(redactShareRule);
  const includeHtml = Boolean(
    params.includeSnapshot &&
      typeof params.capturedHtml === "string" &&
      params.capturedHtml.trim().length > 0
  );
  const capturedHtml = includeHtml ? sanitizeAndCapHtml(params.capturedHtml!) : undefined;

  const fetchFn = params.fetchImpl ?? (typeof fetch === "function" ? fetch : undefined);

  if (fetchFn && (safeRules.length > 0 || capturedHtml)) {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => controller.abort(), SHARE_REQUEST_TIMEOUT_MS)
      : null;
    try {
      const res = await fetchFn(`${apiUrl}/api/v1/snapshots/public`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: `${sessionName} (${hostLabel})`.slice(0, 160),
          targetUrl: pageUrl,
          targetOrigin: params.origin,
          sessionName,
          rules: safeRules,
          ...(capturedHtml ? { capturedHtml } : {}),
        }),
        ...(controller ? { signal: controller.signal } : {}),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          shareToken?: string;
          expiresAt?: string;
          hasCapturedHtml?: boolean;
        };
        if (typeof data.shareToken === "string" && data.shareToken.trim()) {
          const shareToken = data.shareToken.trim();
          const shareUrl = `${studioUrl}/open/?s=${encodeURIComponent(shareToken)}&client=1`;
          return {
            shareUrl,
            whatsappUrl: buildWhatsappShareUrl(shareUrl, hostLabel),
            mode: "hosted",
            hasCapturedHtml: Boolean(data.hasCapturedHtml),
            shareToken,
            expiresAt: data.expiresAt,
          };
        }
      }
    } catch {
      // Fall through cleanly to offline self-contained link
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  const encoded = encodeEditsBase64Url({
    sessionName,
    rules: safeRules,
  });
  const shareUrl = `${studioUrl}/open/?url=${encodeURIComponent(pageUrl)}&client=1#edits=${encoded}`;
  return {
    shareUrl,
    whatsappUrl: buildWhatsappShareUrl(shareUrl, hostLabel),
    mode: "encoded",
    hasCapturedHtml: false,
  };
}
