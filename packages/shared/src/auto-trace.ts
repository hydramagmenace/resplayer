import { formatJsonPath } from "./json-patch";
import { extractGraphqlOperation } from "./matcher";
import type { AutoTraceEntry, AutoTraceMatch, AutoTraceMatchKind } from "./types";

const DEFAULT_MAX_ENTRIES = 100;
const MAX_TRAVERSAL_DEPTH = 12;
const MAX_JSON_BODY_BYTES = 1_000_000;

let maxBufferEntries = DEFAULT_MAX_ENTRIES;
let nextEntryId = 1;
const ringBuffer: AutoTraceEntry[] = [];

const CURRENCY_REGEX = /^([+-]?)\s*([$€£¥₹])\s*([\d,]+(?:\.\d+)?)\s*$/;
const SUFFIX_CURRENCY_REGEX = /^([+-]?)\s*([\d,]+(?:\.\d+)?)\s*([$€£¥₹])\s*$/;
const PLAIN_NUMBER_REGEX = /^([+-]?)\s*([\d,]+(?:\.\d+)?)(%?)$/;

const UUID_SEGMENT_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NUMERIC_SEGMENT_RE = /^\d+$/;
const LONG_HEX_OR_ID_RE = /^(?:[0-9a-f]{16,}|[A-Za-z0-9_-]{24,})$/i;

export interface ParsedDisplayNumber {
  value: number;
  hasCurrency: boolean;
  hasPercent: boolean;
  decimalPlaces: number;
}

function parseDisplayedNumber(text: string): ParsedDisplayNumber | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  let sign = "";
  let digits = "";
  let hasCurrency = false;
  let hasPercent = false;

  const currencyMatch = trimmed.match(CURRENCY_REGEX);
  if (currencyMatch) {
    sign = currencyMatch[1] ?? "";
    digits = currencyMatch[3] ?? "";
    hasCurrency = true;
  } else {
    const suffixMatch = trimmed.match(SUFFIX_CURRENCY_REGEX);
    if (suffixMatch) {
      sign = suffixMatch[1] ?? "";
      digits = suffixMatch[2] ?? "";
      hasCurrency = true;
    } else {
      const plainMatch = trimmed.match(PLAIN_NUMBER_REGEX);
      if (!plainMatch) return null;
      sign = plainMatch[1] ?? "";
      digits = plainMatch[2] ?? "";
      hasPercent = plainMatch[3] === "%";
    }
  }

  const normalized = `${sign}${digits.replace(/,/g, "")}`;
  const value = Number(normalized);
  if (!Number.isFinite(value)) return null;

  const decimalIndex = digits.indexOf(".");
  const decimalPlaces = decimalIndex === -1 ? 0 : digits.length - decimalIndex - 1;

  return { value, hasCurrency, hasPercent, decimalPlaces };
}

function pushEntry(entry: AutoTraceEntry): AutoTraceEntry {
  ringBuffer.push(entry);
  while (ringBuffer.length > maxBufferEntries) {
    ringBuffer.shift();
  }
  return entry;
}

export function setAutoTraceMaxEntries(maxEntries: number): void {
  maxBufferEntries = Math.max(1, Math.floor(maxEntries));
  while (ringBuffer.length > maxBufferEntries) {
    ringBuffer.shift();
  }
}

export function clearAutoTraceBuffer(): void {
  ringBuffer.length = 0;
}

/** Returns buffered entries ordered newest-first. */
export function getAutoTraceEntries(): AutoTraceEntry[] {
  return ringBuffer.slice().reverse();
}

export interface AutoTraceResponseLike {
  status?: number;
  headers?: Headers | Record<string, string>;
  body?: unknown;
  json?: () => Promise<unknown>;
  text?: () => Promise<string>;
}

function getHeader(
  headers: Headers | Record<string, string> | undefined,
  name: string
): string {
  if (!headers) return "";
  if (typeof Headers !== "undefined" && headers instanceof Headers) {
    return headers.get(name) ?? "";
  }
  const lower = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === lower) {
      return value;
    }
  }
  return "";
}

/**
 * Records a response into the in-memory Auto-Trace ring buffer.
 * Safe to invoke fire-and-forget inside fetch/XHR interceptors.
 */
export async function recordResponseForAutoTrace(
  url: string,
  method: string,
  response: Response | AutoTraceResponseLike,
  bodyText?: string
): Promise<AutoTraceEntry | null> {
  try {
    const status = typeof response.status === "number" ? response.status : 200;
    const graphqlOperation = extractGraphqlOperation(url, bodyText);
    let parsedBody: unknown = undefined;

    if ("body" in response && response.body !== undefined && typeof response.text !== "function") {
      parsedBody = response.body;
    } else {
      const contentType = getHeader(response.headers, "content-type").toLowerCase();
      if (contentType && !contentType.includes("json") && !contentType.includes("text/plain")) {
        return null;
      }

      if (typeof response.text === "function") {
        const rawText = await response.text();
        if (!rawText || rawText.length > MAX_JSON_BODY_BYTES) {
          return null;
        }
        const trimmed = rawText.trim();
        if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
          return null;
        }
        parsedBody = JSON.parse(trimmed);
      } else if (typeof response.json === "function") {
        parsedBody = await response.json();
      } else {
        return null;
      }
    }

    if (parsedBody === null || parsedBody === undefined || typeof parsedBody !== "object") {
      return null;
    }

    return pushEntry({
      id: `trace_${nextEntryId++}`,
      url,
      method: (method || "GET").toUpperCase(),
      status,
      timestamp: Date.now(),
      graphqlOperation,
      body: parsedBody,
    });
  } catch {
    return null;
  }
}

export function deriveUrlPattern(url: string): string {
  const isRelative = url.startsWith("/");
  try {
    const parsed = new URL(url, "http://resplayer.local");
    const segments = parsed.pathname.split("/").map((segment) => {
      if (!segment) return segment;
      if (
        NUMERIC_SEGMENT_RE.test(segment) ||
        UUID_SEGMENT_RE.test(segment) ||
        LONG_HEX_OR_ID_RE.test(segment)
      ) {
        return "*";
      }
      return segment;
    });
    const path = segments.join("/") || "/";
    const suffix = parsed.search ? "*" : "";
    return isRelative ? `${path}${suffix}` : `${parsed.origin}${path}${suffix}`;
  } catch {
    return url;
  }
}

function scoreCandidate(
  candidate: unknown,
  clickedTrimmed: string,
  clickedLower: string,
  parsedClick: ParsedDisplayNumber | null
): { matchKind: AutoTraceMatchKind; confidence: number } | null {
  if (candidate === null || candidate === undefined) {
    return null;
  }

  if (typeof candidate === "string") {
    const trimmed = candidate.trim();
    if (!trimmed) return null;

    if (trimmed === clickedTrimmed) {
      return { matchKind: "exact", confidence: 1.0 };
    }

    if (parsedClick) {
      const parsedCandidate = parseDisplayedNumber(trimmed);
      if (parsedCandidate) {
        if (Math.abs(parsedCandidate.value - parsedClick.value) < 1e-6) {
          return {
            matchKind: parsedClick.hasCurrency ? "currency" : "numeric",
            confidence: parsedClick.hasCurrency ? 0.96 : 0.92,
          };
        }
        if (
          parsedClick.hasCurrency &&
          parsedCandidate.decimalPlaces === 0 &&
          Math.round(parsedClick.value * 100) === parsedCandidate.value
        ) {
          return { matchKind: "currency", confidence: 0.88 };
        }
      }
    }

    if (trimmed.toLowerCase() === clickedLower) {
      return { matchKind: "exact", confidence: 0.85 };
    }

    if (clickedTrimmed.length >= 3 && trimmed.length >= 3) {
      const candidateLower = trimmed.toLowerCase();
      if (candidateLower.includes(clickedLower) || clickedLower.includes(candidateLower)) {
        const minLen = Math.min(candidateLower.length, clickedLower.length);
        const maxLen = Math.max(candidateLower.length, clickedLower.length);
        const ratio = minLen / maxLen;
        return {
          matchKind: "substring",
          confidence: Number((0.5 + ratio * 0.25).toFixed(3)),
        };
      }
    }

    return null;
  }

  if (typeof candidate === "number" && Number.isFinite(candidate)) {
    if (!parsedClick) return null;

    if (Math.abs(candidate - parsedClick.value) < 1e-6) {
      return {
        matchKind: parsedClick.hasCurrency ? "currency" : "numeric",
        confidence: parsedClick.hasCurrency ? 0.96 : 0.92,
      };
    }

    if (
      (parsedClick.hasCurrency || parsedClick.decimalPlaces === 2) &&
      Number.isInteger(candidate) &&
      Math.round(parsedClick.value * 100) === candidate
    ) {
      return { matchKind: "currency", confidence: 0.88 };
    }

    return null;
  }

  if (typeof candidate === "boolean") {
    if (String(candidate) === clickedLower) {
      return { matchKind: "exact", confidence: 0.9 };
    }
    return null;
  }

  return null;
}

export interface FindValueOptions {
  minConfidence?: number;
  maxResults?: number;
}

export function findValueInResponses(
  clickedText: string,
  options: FindValueOptions = {}
): AutoTraceMatch[] {
  const clickedTrimmed = clickedText.trim();
  if (!clickedTrimmed) {
    return [];
  }

  const minConfidence = options.minConfidence ?? 0.5;
  const maxResults = options.maxResults ?? 20;
  const clickedLower = clickedTrimmed.toLowerCase();
  const parsedClick = parseDisplayedNumber(clickedTrimmed);

  const matches: AutoTraceMatch[] = [];
  const entries = getAutoTraceEntries();

  for (const entry of entries) {
    const suggestedPattern = deriveUrlPattern(entry.url);
    const seen = new WeakSet<object>();

    const walk = (node: unknown, path: Array<string | number>, depth: number): void => {
      if (depth > MAX_TRAVERSAL_DEPTH || node === null || node === undefined) {
        return;
      }

      if (typeof node === "object") {
        if (seen.has(node)) return;
        seen.add(node);

        if (Array.isArray(node)) {
          for (let i = 0; i < node.length; i += 1) {
            walk(node[i], [...path, i], depth + 1);
          }
          return;
        }

        for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
          walk(value, [...path, key], depth + 1);
        }
        return;
      }

      const scored = scoreCandidate(node, clickedTrimmed, clickedLower, parsedClick);
      if (scored && scored.confidence >= minConfidence) {
        matches.push({
          entry,
          jsonPath: formatJsonPath(path),
          matchedValue: node,
          matchKind: scored.matchKind,
          confidence: scored.confidence,
          suggestedPattern,
        });
      }
    };

    walk(entry.body, [], 0);
  }

  matches.sort((a, b) => b.confidence - a.confidence || b.entry.timestamp - a.entry.timestamp);
  return matches.slice(0, maxResults);
}

/**
 * Coerces a user-typed replacement string back into the underlying JSON value type
 * (e.g. "$149.00" -> 14900 cents or 149 dollars, "true" -> true).
 */
export function coerceEditedValue(
  originalValue: unknown,
  newText: string,
  displayedOriginalText?: string
): unknown {
  const trimmed = newText.trim();

  if (typeof originalValue === "number") {
    const parsedNew = parseDisplayedNumber(trimmed);
    if (!parsedNew) {
      return newText;
    }

    if (displayedOriginalText) {
      const parsedDisplayed = parseDisplayedNumber(displayedOriginalText);
      if (
        parsedDisplayed &&
        Number.isInteger(originalValue) &&
        Math.abs(parsedDisplayed.value - originalValue) >= 1e-6 &&
        Math.round(parsedDisplayed.value * 100) === originalValue
      ) {
        return Math.round(parsedNew.value * 100);
      }
    }

    return parsedNew.value;
  }

  if (typeof originalValue === "boolean") {
    const lower = trimmed.toLowerCase();
    if (lower === "true" || lower === "yes" || lower === "on" || lower === "1") return true;
    if (lower === "false" || lower === "no" || lower === "off" || lower === "0") return false;
    return originalValue;
  }

  if (typeof originalValue === "string") {
    const parsedOrigVal = parseDisplayedNumber(originalValue);
    const parsedNewVal = parseDisplayedNumber(trimmed);
    if (parsedOrigVal && !parsedOrigVal.hasCurrency && parsedNewVal?.hasCurrency) {
      const decimals =
        parsedOrigVal.decimalPlaces > 0 ? parsedOrigVal.decimalPlaces : parsedNewVal.decimalPlaces;
      return parsedNewVal.value.toFixed(decimals);
    }
    return newText;
  }

  return newText;
}
