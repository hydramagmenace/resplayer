import { deriveUrlPattern } from "./auto-trace";
import { redactSecrets } from "./redact";
import type { ActiveSessionSnapshot, OverrideMode, SerializedOverrideRule } from "./types";

export interface HarHeader {
  name: string;
  value: string;
}

export interface HarEntry {
  startedDateTime?: string;
  time?: number;
  request: {
    method: string;
    url: string;
    headers?: HarHeader[];
    postData?: {
      mimeType?: string;
      text?: string;
    };
  };
  response: {
    status: number;
    statusText?: string;
    headers?: HarHeader[];
    content: {
      size?: number;
      mimeType?: string;
      text?: string;
    };
  };
}

export interface HarDocument {
  log: {
    version: string;
    creator?: {
      name: string;
      version: string;
    };
    entries: HarEntry[];
  };
}

export interface ImportHarOptions {
  sessionId?: string;
  mode?: OverrideMode;
  redact?: boolean;
  includeNonJson?: boolean;
}

const IGNORED_HEADER_NAMES = new Set([
  "content-length",
  "content-encoding",
  "transfer-encoding",
  "connection",
  "host",
]);

const SENSITIVE_HEADER_NAMES = new Set([
  "authorization",
  "proxy-authorization",
  "cookie",
  "set-cookie",
  "x-api-key",
  "api-key",
  "x-auth-token",
]);

function headersArrayToRecord(
  headers: HarHeader[] | undefined,
  redact: boolean
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  for (const header of headers) {
    const name = header.name.toLowerCase();
    if (name.startsWith(":") || IGNORED_HEADER_NAMES.has(name)) continue;
    if (redact && SENSITIVE_HEADER_NAMES.has(name)) continue;
    out[name] = redact ? redactSecrets(header.value) : header.value;
  }
  return out;
}

function makeRuleLabel(method: string, url: string): string {
  try {
    const parsed = new URL(url);
    return `${method.toUpperCase()} ${parsed.pathname}`;
  } catch {
    return `${method.toUpperCase()} ${url}`;
  }
}

export function importHarToRules(
  har: HarDocument,
  options: ImportHarOptions = {}
): SerializedOverrideRule[] {
  const sessionId = options.sessionId ?? "local-import";
  const mode = options.mode ?? "FULL_REPLACE";
  const shouldRedact = options.redact ?? true;
  const includeNonJson = options.includeNonJson ?? false;
  const rules: SerializedOverrideRule[] = [];

  for (let i = 0; i < har.log.entries.length; i += 1) {
    const entry = har.log.entries[i];
    if (!entry) continue;

    const mimeType = (entry.response.content.mimeType ?? "").toLowerCase();
    const isJson = mimeType.includes("json");
    if (!includeNonJson && !isJson) {
      continue;
    }

    const rawText = entry.response.content.text;
    let payload: unknown = rawText ?? null;
    if (isJson && typeof rawText === "string") {
      try {
        payload = JSON.parse(rawText);
      } catch {
        payload = rawText;
      }
    }

    if (shouldRedact) {
      payload = redactSecrets(payload);
    }

    const headers = headersArrayToRecord(entry.response.headers, shouldRedact);
    const method = (entry.request.method || "GET").toUpperCase();
    const urlPattern = deriveUrlPattern(entry.request.url);

    rules.push({
      id: `har_rule_${i + 1}`,
      sessionId,
      name: makeRuleLabel(method, entry.request.url),
      originalPreview: null,
      editedPreview: `Status ${entry.response.status}`,
      enabled: true,
      priority: 100 + i,
      mode,
      matchType: "GLOB",
      urlPattern,
      httpMethod: method,
      graphqlOperation: null,
      statusCode: entry.response.status || 200,
      responseHeaders: Object.keys(headers).length > 0 ? headers : { "content-type": mimeType || "application/json" },
      inlinePayload: payload,
      payloadRef: null,
      latencyMs: 0,
      domSelector: null,
      domPatch: null,
      version: 1,
      updatedAt: entry.startedDateTime ?? new Date().toISOString(),
    });
  }

  return rules;
}

export function exportSessionToHar(session: ActiveSessionSnapshot): HarDocument {
  const baseOrigin = session.origin ?? "https://example.com";

  const entries: HarEntry[] = session.rules.map((rule) => {
    const rawUrl = rule.urlPattern.startsWith("http")
      ? rule.urlPattern.replace(/\*/g, "item")
      : `${baseOrigin}${rule.urlPattern.startsWith("/") ? "" : "/"}${rule.urlPattern.replace(/\*/g, "item")}`;

    const redactedHeaders = redactSecrets(rule.responseHeaders ?? { "content-type": "application/json" });
    const responseHeaders: HarHeader[] = Object.entries(redactedHeaders).map(([name, value]) => ({
      name,
      value: String(value),
    }));

    const payload = rule.inlinePayload !== undefined ? redactSecrets(rule.inlinePayload) : null;
    const text =
      payload === null
        ? ""
        : typeof payload === "string"
          ? payload
          : JSON.stringify(payload, null, 2);

    const contentType =
      responseHeaders.find((h) => h.name.toLowerCase() === "content-type")?.value ??
      "application/json";

    return {
      startedDateTime: rule.updatedAt ?? session.updatedAt ?? new Date().toISOString(),
      time: rule.latencyMs ?? 0,
      request: {
        method: rule.httpMethod === "ANY" ? "GET" : rule.httpMethod,
        url: rawUrl,
        headers: [],
      },
      response: {
        status: rule.statusCode ?? 200,
        statusText: "OK",
        headers: responseHeaders,
        content: {
          size: text.length,
          mimeType: contentType,
          text,
        },
      },
    };
  });

  return {
    log: {
      version: "1.2",
      creator: {
        name: "RespLayer",
        version: "0.1.0",
      },
      entries,
    },
  };
}
