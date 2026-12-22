import type { SerializedOverrideRule } from "@resplayer/shared";

export const PUBLIC_SHARE_FORMAT = "resplayer_web_share_v2" as const;
export const PUBLIC_SHARE_WORKSPACE_SLUG = "__resplayer_public_shares__";
export const PUBLIC_SHARE_WORKSPACE_NAME = "Public Shares";
export const PUBLIC_SHARE_SESSION_NAME = "__public_share_bucket__";
export const PUBLIC_SHARE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
export const MAX_SNAPSHOT_HTML_BYTES = 450 * 1024;
export const MAX_SNAPSHOT_RULES = 100;

export interface StoredPublicShareV2 {
  format: typeof PUBLIC_SHARE_FORMAT;
  targetUrl: string;
  targetOrigin: string;
  sessionName: string;
  rules: SerializedOverrideRule[];
  capturedHtml?: string;
}

export interface ParsedSharePayload {
  format: typeof PUBLIC_SHARE_FORMAT | "legacy";
  targetUrl: string;
  targetOrigin: string;
  sessionName: string;
  rules: SerializedOverrideRule[];
  capturedHtml: string | null;
}

const SCRIPT_BLOCK_RE = /<script\b[^>]*>[\s\S]*?<\/script\s*>/gi;
const SCRIPT_TAG_RE = /<\/?script\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
const IFRAME_BLOCK_RE = /<iframe\b[^>]*>[\s\S]*?<\/iframe\s*>/gi;
const IFRAME_TAG_RE = /<\/?iframe\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
const OBJECT_BLOCK_RE = /<object\b[^>]*>[\s\S]*?<\/object\s*>/gi;
const OBJECT_TAG_RE = /<\/?object\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
const EMBED_BLOCK_RE = /<embed\b[^>]*>[\s\S]*?<\/embed\s*>/gi;
const EMBED_TAG_RE = /<\/?embed\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
const BASE_TAG_RE = /<\/?base\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi;

const HTML_OPEN_TAG_RE = /<([a-zA-Z][\w:-]*)((?:\s+|\/)(?:[^>"']|"[^"]*"|'[^']*')*)?\/?>/g;

const BLOCKED_META_HTTP_EQUIV = new Set([
  "content-security-policy",
  "content-security-policy-report-only",
  "x-frame-options",
]);

const URL_ATTRS = new Set(["href", "src", "action", "formaction", "xlink:href"]);

const ATTR_RE =
  /(\s+|\/)([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

const BEARER_TOKEN_RE = /\b(Bearer)\s+[A-Za-z0-9\-._~+/]{12,}=*/gi;
const JWT_TOKEN_RE =
  /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const API_KEY_PREFIX_RE =
  /\b(?:sk_live_[A-Za-z0-9]+|sk_test_[A-Za-z0-9]+|ghp_[A-Za-z0-9]+|gho_[A-Za-z0-9]+|github_pat_[A-Za-z0-9_]+|AKIA[0-9A-Z]{16})\b/g;

function decodeBasicEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (_m, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&#([0-9]+);?/g, (_m, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&colon;/gi, ":")
    .replace(/&tab;/gi, "\t")
    .replace(/&newline;/gi, "\n")
    .replace(/&amp;/gi, "&");
}

function isDangerousUrl(rawValue: string): boolean {
  const decoded = decodeBasicEntities(rawValue);
  // Strip ASCII whitespace and control characters that browsers ignore inside schemes
  const collapsed = decoded.replace(/[\u0000-\u0020]+/g, "").toLowerCase();
  return collapsed.startsWith("javascript:") || collapsed.startsWith("vbscript:");
}

function stripPatternLoop(input: string, patterns: RegExp[]): string {
  let current = input;
  for (let pass = 0; pass < 4; pass++) {
    let next = current;
    for (const pattern of patterns) {
      next = next.replace(pattern, "");
    }
    if (next === current) break;
    current = next;
  }
  return current;
}

function sanitizeTagAttributes(tagName: string, rawAttrs: string): string {
  const lowerTag = tagName.toLowerCase();
  let isBlockedMeta = false;
  let isPasswordInput = false;

  const trimmedAttrs = rawAttrs.replace(/\s*\/\s*$/, "");

  if (lowerTag === "meta") {
    ATTR_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = ATTR_RE.exec(trimmedAttrs)) !== null) {
      const attrName = (m[2] ?? "").toLowerCase();
      if (attrName === "http-equiv") {
        const val = (m[3] ?? m[4] ?? m[5] ?? "").trim().toLowerCase();
        if (BLOCKED_META_HTTP_EQUIV.has(val)) {
          isBlockedMeta = true;
          break;
        }
      }
    }
    if (isBlockedMeta) {
      return "";
    }
  }

  if (lowerTag === "input") {
    ATTR_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = ATTR_RE.exec(trimmedAttrs)) !== null) {
      const attrName = (m[2] ?? "").toLowerCase();
      if (attrName === "type") {
        const val = (m[3] ?? m[4] ?? m[5] ?? "").trim().toLowerCase();
        if (val === "password") {
          isPasswordInput = true;
          break;
        }
      }
    }
  }

  const rebuilt = trimmedAttrs.replace(
    ATTR_RE,
    (fullMatch, sep: string, attrName: string, dqVal?: string, sqVal?: string, uqVal?: string) => {
      const lowerAttr = attrName.toLowerCase();

      // Strip all inline event handlers (onclick, onerror, onload, etc.)
      if (/^on[a-z]+$/i.test(lowerAttr)) {
        return "";
      }

      const hasValue = dqVal !== undefined || sqVal !== undefined || uqVal !== undefined;
      if (!hasValue) {
        return fullMatch;
      }

      const rawVal = dqVal ?? sqVal ?? uqVal ?? "";

      // Neutralize javascript: and vbscript: URLs
      if (URL_ATTRS.has(lowerAttr) && isDangerousUrl(rawVal)) {
        return `${sep}${attrName}=""`;
      }

      // Blank value on password inputs
      if (isPasswordInput && lowerAttr === "value") {
        return `${sep}${attrName}=""`;
      }

      return fullMatch;
    }
  );

  return `<${tagName}${rebuilt}>`;
}

function truncateUtf8Safe(input: string, maxBytes: number): string {
  const buf = Buffer.from(input, "utf8");
  if (buf.byteLength <= maxBytes) {
    return input;
  }

  let end = maxBytes;
  // Walk back while at a UTF-8 continuation byte (0b10xxxxxx)
  while (end > 0 && (buf[end]! & 0xc0) === 0x80) {
    end -= 1;
  }
  if (end < maxBytes && end > 0) {
    // Check if the character starting at `end` fits within `maxBytes`
    const lead = buf[end]!;
    const seqLen =
      (lead & 0xe0) === 0xc0
        ? 2
        : (lead & 0xf0) === 0xe0
          ? 3
          : (lead & 0xf8) === 0xf0
            ? 4
            : 1;
    if (end + seqLen <= maxBytes) {
      end += seqLen;
    }
  }

  let truncated = buf.subarray(0, end).toString("utf8");
  // Trim trailing incomplete HTML tag if truncation fell inside one
  const lastOpen = truncated.lastIndexOf("<");
  const lastClose = truncated.lastIndexOf(">");
  if (lastOpen > lastClose) {
    truncated = truncated.slice(0, lastOpen);
  }
  return truncated;
}

/**
 * Sanitizes a captured HTML snapshot for safe preview rendering inside `/api/v1/preview?snapshot=`:
 * strips active scripts/frames/objects/embeds, CSP/XFO meta tags, inline event handlers,
 * `javascript:`/`vbscript:` URLs, password input values, and secret-shaped tokens without
 * altering CSS or visual layout. Caps output at 450 KB UTF-8.
 */
export function sanitizeSnapshotHtml(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== "string") return "";

  let cleaned = stripPatternLoop(rawHtml, [
    SCRIPT_BLOCK_RE,
    SCRIPT_TAG_RE,
    IFRAME_BLOCK_RE,
    IFRAME_TAG_RE,
    OBJECT_BLOCK_RE,
    OBJECT_TAG_RE,
    EMBED_BLOCK_RE,
    EMBED_TAG_RE,
    BASE_TAG_RE,
  ]);

  cleaned = cleaned.replace(HTML_OPEN_TAG_RE, (fullMatch, tagName: string, rawAttrs?: string) => {
    if (!rawAttrs) {
      return fullMatch;
    }
    const sanitized = sanitizeTagAttributes(tagName, rawAttrs);
    if (!sanitized) return "";
    if (/\/>$/.test(fullMatch)) {
      return `${sanitized.slice(0, -1)} />`;
    }
    return sanitized;
  });

  // Redact secret-shaped tokens safely without mangling CSS or HTML structure
  cleaned = cleaned
    .replace(BEARER_TOKEN_RE, "$1 [REDACTED]")
    .replace(JWT_TOKEN_RE, "[REDACTED_JWT]")
    .replace(API_KEY_PREFIX_RE, "[REDACTED_SECRET]");

  // Catch any unclosed script/iframe/object/embed tags left behind
  const lowerCheck = cleaned.toLowerCase();
  if (
    lowerCheck.includes("<script") ||
    lowerCheck.includes("<iframe") ||
    lowerCheck.includes("<object") ||
    lowerCheck.includes("<embed")
  ) {
    cleaned = stripPatternLoop(cleaned, [
      SCRIPT_BLOCK_RE,
      SCRIPT_TAG_RE,
      IFRAME_BLOCK_RE,
      IFRAME_TAG_RE,
      OBJECT_BLOCK_RE,
      OBJECT_TAG_RE,
      EMBED_BLOCK_RE,
      EMBED_TAG_RE,
    ]);
  }

  return truncateUtf8Safe(cleaned, MAX_SNAPSHOT_HTML_BYTES);
}

export function isStoredPublicShareV2(value: unknown): value is StoredPublicShareV2 {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return obj.format === PUBLIC_SHARE_FORMAT && typeof obj.targetUrl === "string";
}

export function parseStoredSnapshotPayload(
  frozenRules: unknown,
  fallbackOrigin: string,
  fallbackTitle: string
): ParsedSharePayload {
  if (isStoredPublicShareV2(frozenRules)) {
    let targetOrigin = frozenRules.targetOrigin;
    try {
      targetOrigin = new URL(targetOrigin || frozenRules.targetUrl).origin;
    } catch {
      targetOrigin = fallbackOrigin;
    }
    const rules = Array.isArray(frozenRules.rules) ? frozenRules.rules : [];
    const capturedHtml =
      typeof frozenRules.capturedHtml === "string" && frozenRules.capturedHtml.trim().length > 0
        ? frozenRules.capturedHtml
        : null;
    return {
      format: PUBLIC_SHARE_FORMAT,
      targetUrl: frozenRules.targetUrl,
      targetOrigin,
      sessionName: frozenRules.sessionName || fallbackTitle || "Shared View",
      rules,
      capturedHtml,
    };
  }

  const rules = Array.isArray(frozenRules)
    ? (frozenRules as SerializedOverrideRule[])
    : [];
  return {
    format: "legacy",
    targetUrl: fallbackOrigin,
    targetOrigin: fallbackOrigin,
    sessionName: fallbackTitle || "Shared View",
    rules,
    capturedHtml: null,
  };
}
