import {
  applyJsonPatch,
  loadLocalOverride,
  matchRule,
  readSyncSession,
  recordResponseForAutoTrace,
  type ActiveSessionSnapshot,
  type SerializedOverrideRule,
} from "@resplayer/shared";

const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

export interface InterceptorOptions {
  getSession?: () => ActiveSessionSnapshot | null;
  targetWindow?: Window & typeof globalThis;
  previewOrigin?: string | null;
  previewProxyBase?: string | null;
}

export interface ResolvedPreviewRequest {
  logicalUrl: string;
  networkUrl: string;
  proxied: boolean;
  blockedReadOnly: boolean;
}

const SENSITIVE_PROXY_HEADERS = new Set(["cookie", "authorization", "proxy-authorization"]);

function safeParseUrl(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

function safeOrigin(raw: string): string | null {
  const parsed = safeParseUrl(raw);
  if (!parsed || (parsed.protocol !== "http:" && parsed.protocol !== "https:")) {
    return null;
  }
  return parsed.origin;
}

function safeResolveUrl(raw: string, base: string): string {
  try {
    return new URL(raw, base).href;
  } catch {
    return raw;
  }
}

/**
 * Resolves a fetch/XHR URL when running inside the read-only `/api/v1/preview` iframe.
 * Rewrites same-target-origin GET requests through `${proxyBase}?url=...` while keeping
 * `logicalUrl` intact for rule matching and Auto-Trace. Never proxies non-GET or `/api/v1/`.
 */
export function resolvePreviewRequest(params: {
  rawUrl: string;
  method: string;
  previewOrigin?: string | null;
  previewProxyBase?: string | null;
  currentOrigin?: string;
  baseUri?: string;
}): ResolvedPreviewRequest {
  const { rawUrl, method, previewOrigin, previewProxyBase } = params;
  const upperMethod = (method || "GET").toUpperCase();
  const normalizedPreviewOrigin = previewOrigin ? safeOrigin(previewOrigin) : null;

  if (!normalizedPreviewOrigin || !previewProxyBase) {
    return {
      logicalUrl: rawUrl,
      networkUrl: rawUrl,
      proxied: false,
      blockedReadOnly: false,
    };
  }

  if (/^(data|blob|javascript|about|mailto|tel|chrome-extension|moz-extension):/i.test(rawUrl)) {
    return {
      logicalUrl: rawUrl,
      networkUrl: rawUrl,
      proxied: false,
      blockedReadOnly: false,
    };
  }

  const currentOrigin = params.currentOrigin ? safeOrigin(params.currentOrigin) : null;
  const proxyBaseAbs = currentOrigin
    ? safeResolveUrl(previewProxyBase, currentOrigin)
    : previewProxyBase;
  const proxyBaseUrl = safeParseUrl(proxyBaseAbs);

  // Relative `/api/v1/...` always targets RespLayer's own API (never `<base href="...">`).
  const isRelativeApiPath = /^\/api\/v1(\/|$|\?)/.test(rawUrl);

  let logicalUrl = rawUrl;
  if (isRelativeApiPath && currentOrigin) {
    logicalUrl = safeResolveUrl(rawUrl, currentOrigin);
  } else {
    const parsedAbsolute = safeParseUrl(rawUrl);
    if (parsedAbsolute) {
      logicalUrl = parsedAbsolute.href;
    } else if (rawUrl.startsWith("//")) {
      const proto = safeParseUrl(normalizedPreviewOrigin)?.protocol ?? "https:";
      logicalUrl = safeResolveUrl(`${proto}${rawUrl}`, normalizedPreviewOrigin);
    } else {
      const baseOrigin = params.baseUri ? safeOrigin(params.baseUri) : null;
      const effectiveBase =
        baseOrigin === normalizedPreviewOrigin && params.baseUri
          ? params.baseUri
          : normalizedPreviewOrigin !== currentOrigin
            ? `${normalizedPreviewOrigin}/`
            : params.baseUri || `${currentOrigin || normalizedPreviewOrigin}/`;
      logicalUrl = safeResolveUrl(rawUrl, effectiveBase);
    }
  }

  const parsedLogical = safeParseUrl(logicalUrl);
  if (!parsedLogical || (parsedLogical.protocol !== "http:" && parsedLogical.protocol !== "https:")) {
    return {
      logicalUrl,
      networkUrl: rawUrl,
      proxied: false,
      blockedReadOnly: false,
    };
  }

  if (
    currentOrigin &&
    parsedLogical.origin === currentOrigin &&
    parsedLogical.pathname.startsWith("/api/v1/")
  ) {
    return {
      logicalUrl: parsedLogical.href,
      networkUrl: rawUrl,
      proxied: false,
      blockedReadOnly: false,
    };
  }

  if (
    proxyBaseUrl &&
    parsedLogical.origin === proxyBaseUrl.origin &&
    parsedLogical.pathname === proxyBaseUrl.pathname
  ) {
    return {
      logicalUrl: parsedLogical.href,
      networkUrl: rawUrl,
      proxied: false,
      blockedReadOnly: false,
    };
  }

  if (parsedLogical.origin !== normalizedPreviewOrigin) {
    return {
      logicalUrl: parsedLogical.href,
      networkUrl: rawUrl,
      proxied: false,
      blockedReadOnly: false,
    };
  }

  if (upperMethod !== "GET") {
    return {
      logicalUrl: parsedLogical.href,
      networkUrl: rawUrl,
      proxied: false,
      blockedReadOnly: true,
    };
  }

  const sep = proxyBaseAbs.includes("?") ? "&" : "?";
  const networkUrl = `${proxyBaseAbs}${sep}url=${encodeURIComponent(parsedLogical.href)}`;
  return {
    logicalUrl: parsedLogical.href,
    networkUrl,
    proxied: true,
    blockedReadOnly: false,
  };
}

function buildProxiedFetchInit(input: RequestInfo | URL, init?: RequestInit): RequestInit {
  const headers = new Headers();
  const copyHeaders = (src: HeadersInit | undefined) => {
    if (!src) return;
    new Headers(src).forEach((value, key) => {
      if (!SENSITIVE_PROXY_HEADERS.has(key.toLowerCase())) {
        headers.set(key, value);
      }
    });
  };
  if (typeof Request !== "undefined" && input instanceof Request) {
    copyHeaders(input.headers);
  }
  copyHeaders(init?.headers);

  return {
    method: "GET",
    headers,
    signal:
      init?.signal ??
      (typeof Request !== "undefined" && input instanceof Request ? input.signal : undefined),
    cache: init?.cache,
    credentials: "omit",
  };
}

function createReadOnlyBlockResponse(): Response {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "x-resplayer-preview": "READ_ONLY_BLOCKED",
  });
  return new Response(
    JSON.stringify({
      error: "PREVIEW_READ_ONLY",
      message: "Preview mode is read-only — non-GET requests are blocked.",
    }),
    { status: 403, statusText: "Forbidden", headers }
  );
}

export interface InstalledInterceptor {
  setSession(session: ActiveSessionSnapshot | null): void;
  getSession(): ActiveSessionSnapshot | null;
  uninstall(): void;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeHeaders(input: Record<string, string> | null | undefined): Headers {
  const headers = new Headers();
  if (input) {
    for (const [k, v] of Object.entries(input)) {
      if (k && v !== undefined && v !== null) {
        headers.set(k, String(v));
      }
    }
  }
  return headers;
}

function serializePayload(payload: unknown): string {
  if (payload === undefined || payload === null) return "";
  return typeof payload === "string" ? payload : JSON.stringify(payload);
}

function formatRawHeaders(headers: Headers): string {
  const lines: string[] = [];
  headers.forEach((value, key) => {
    lines.push(`${key}: ${value}`);
  });
  return lines.join("\r\n");
}

function extractBodyText(body: unknown): string | undefined {
  if (typeof body === "string") return body;
  return undefined;
}

function resolveFetchUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (typeof URL !== "undefined" && input instanceof URL) return input.href;
  if (typeof Request !== "undefined" && input instanceof Request) return input.url;
  return String((input as { url?: string })?.url ?? input);
}

function resolveFetchMethod(input: RequestInfo | URL, init?: RequestInit): string {
  if (init?.method) return init.method.toUpperCase();
  if (typeof Request !== "undefined" && input instanceof Request && input.method) {
    return input.method.toUpperCase();
  }
  return "GET";
}

function needsGraphqlBodyCheck(session: ActiveSessionSnapshot | null, url: string, method: string): boolean {
  if (method === "GET" || method === "HEAD") return false;
  if (/graphql/i.test(url)) return true;
  if (!session) return false;
  return session.rules.some((r) => r.enabled && r.matchType === "GRAPHQL_OPERATION");
}

function safeCloneResponseForTrace(url: string, method: string, res: Response, bodyText?: string): void {
  try {
    if (typeof res.clone === "function") {
      void recordResponseForAutoTrace(url, method, res.clone(), bodyText);
    }
  } catch {
    // Never interrupt page fetch flow if cloning fails
  }
}

interface XhrMeta {
  method: string;
  url: string;
  networkUrl: string;
  proxied: boolean;
  blockedReadOnly: boolean;
  async: boolean;
  headers: Record<string, string>;
  aborted: boolean;
  backingXhr?: XMLHttpRequest;
  overrideHeaders?: Headers;
  timerId?: ReturnType<typeof setTimeout>;
}

function dispatchXhrLifecycle(xhr: XMLHttpRequest, type: "readystatechange" | "load" | "loadend" | "error"): void {
  try {
    if (typeof Event === "function" && typeof xhr.dispatchEvent === "function") {
      xhr.dispatchEvent(new Event(type));
    }
  } catch {
    // Fallback for lightweight test mocks
    const handler = (xhr as unknown as Record<string, unknown>)[`on${type}`];
    if (typeof handler === "function") {
      (handler as () => void).call(xhr);
    }
  }
}

function defineXhrProperty(xhr: XMLHttpRequest, key: string, value: unknown): void {
  try {
    Object.defineProperty(xhr, key, {
      configurable: true,
      enumerable: true,
      get: () => value,
    });
  } catch {
    // Ignore non-configurable mock properties
  }
}

function applyXhrResponseOverride(
  xhr: XMLHttpRequest,
  meta: XhrMeta,
  status: number,
  statusText: string,
  responseText: string,
  headers: Headers,
  overrideHeaderValue: "LOCAL_FULL_REPLACE" | "LOCAL_JSON_PATCH"
): void {
  headers.set("x-resplayer-override", overrideHeaderValue);
  headers.delete("content-length");
  headers.delete("content-encoding");
  meta.overrideHeaders = headers;

  let responseValue: unknown = responseText;
  if (xhr.responseType === "json") {
    try {
      responseValue = JSON.parse(responseText);
    } catch {
      responseValue = null;
    }
  }

  defineXhrProperty(xhr, "readyState", 4);
  defineXhrProperty(xhr, "status", status);
  defineXhrProperty(xhr, "statusText", statusText);
  defineXhrProperty(xhr, "responseURL", meta.url);
  defineXhrProperty(xhr, "responseText", responseText);
  defineXhrProperty(xhr, "response", responseValue);

  dispatchXhrLifecycle(xhr, "readystatechange");
  dispatchXhrLifecycle(xhr, "load");
  dispatchXhrLifecycle(xhr, "loadend");
}

function applyXhrReadOnlyBlock(xhr: XMLHttpRequest, meta: XhrMeta): void {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "x-resplayer-preview": "READ_ONLY_BLOCKED",
  });
  meta.overrideHeaders = headers;

  const responseText = JSON.stringify({
    error: "PREVIEW_READ_ONLY",
    message: "Preview mode is read-only — non-GET requests are blocked.",
  });
  const responseValue =
    xhr.responseType === "json"
      ? {
          error: "PREVIEW_READ_ONLY",
          message: "Preview mode is read-only — non-GET requests are blocked.",
        }
      : responseText;

  defineXhrProperty(xhr, "readyState", 4);
  defineXhrProperty(xhr, "status", 403);
  defineXhrProperty(xhr, "statusText", "Forbidden");
  defineXhrProperty(xhr, "responseURL", meta.url);
  defineXhrProperty(xhr, "responseText", responseText);
  defineXhrProperty(xhr, "response", responseValue);

  dispatchXhrLifecycle(xhr, "readystatechange");
  dispatchXhrLifecycle(xhr, "load");
  dispatchXhrLifecycle(xhr, "loadend");
}

function parseRawHeadersString(raw: string): Headers {
  const headers = new Headers();
  if (!raw) return headers;
  for (const line of raw.split(/\r?\n/)) {
    const idx = line.indexOf(":");
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();
    if (key) headers.set(key, val);
  }
  return headers;
}

/**
 * Installs synchronous fetch + XMLHttpRequest interception on `targetWindow`.
 * Returns an uninstall handle for clean unit testing.
 */
export function installNetworkInterceptor(options: InterceptorOptions = {}): InstalledInterceptor {
  const win = options.targetWindow ?? (window as Window & typeof globalThis);
  const previewOrigin = options.previewOrigin ?? null;
  const previewProxyBase = options.previewProxyBase ?? null;
  let memorySession: ActiveSessionSnapshot | null = null;
  let hasExplicitMemorySession = false;

  const resolveForWindow = (rawUrl: string, method: string): ResolvedPreviewRequest =>
    resolvePreviewRequest({
      rawUrl,
      method,
      previewOrigin,
      previewProxyBase,
      currentOrigin: win.location?.origin,
      baseUri: win.document?.baseURI || win.location?.href,
    });

  const getSession = (): ActiveSessionSnapshot | null => {
    if (options.getSession) return options.getSession();
    const stored = readSyncSession();
    if (stored) return stored;
    return hasExplicitMemorySession ? memorySession : null;
  };

  const setSession = (session: ActiveSessionSnapshot | null) => {
    memorySession = session;
    hasExplicitMemorySession = true;
  };

  // --- 1. Patch window.fetch ---
  const nativeFetch = typeof win.fetch === "function" ? win.fetch.bind(win) : null;

  async function patchedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    if (!nativeFetch) {
      throw new Error("Native fetch is not available");
    }

    const rawUrl = resolveFetchUrl(input);
    const method = resolveFetchMethod(input, init);
    const resolved = resolveForWindow(rawUrl, method);
    const url = resolved.logicalUrl;
    const session = getSession();

    const executeLiveFetch = (): Promise<Response> => {
      if (resolved.blockedReadOnly) {
        return Promise.resolve(createReadOnlyBlockResponse());
      }
      if (resolved.proxied) {
        return nativeFetch(resolved.networkUrl, buildProxiedFetchInit(input, init));
      }
      return nativeFetch(input, init);
    };

    let bodyText = extractBodyText(init?.body);
    if (
      bodyText === undefined &&
      typeof Request !== "undefined" &&
      input instanceof Request &&
      needsGraphqlBodyCheck(session, url, method)
    ) {
      try {
        bodyText = await input.clone().text();
      } catch {
        bodyText = undefined;
      }
    }

    // Bypass when session disabled or "Show Original" toggled on
    if (!session || !session.enabled || session.livePreviewBypass) {
      const liveRes = await executeLiveFetch();
      if (!resolved.blockedReadOnly) {
        safeCloneResponseForTrace(url, method, liveRes, bodyText);
      }
      return liveRes;
    }

    const matched = matchRule(session.rules, { url, method, bodyText });
    if (
      !matched ||
      !matched.enabled ||
      matched.mode === "PASS_THROUGH" ||
      matched.mode === "DOM_PATCH"
    ) {
      const liveRes = await executeLiveFetch();
      if (!resolved.blockedReadOnly) {
        safeCloneResponseForTrace(url, method, liveRes, bodyText);
      }
      return liveRes;
    }

    if (matched.mode === "FULL_REPLACE") {
      if (matched.latencyMs && matched.latencyMs > 0) {
        await sleep(matched.latencyMs);
      }
      const localPayload = await loadLocalOverride(matched.id, matched.inlinePayload);
      const headers = normalizeHeaders(matched.responseHeaders);
      if (!headers.has("content-type")) {
        headers.set("content-type", "application/json; charset=utf-8");
      }
      headers.delete("content-length");
      headers.delete("content-encoding");
      headers.set("x-resplayer-override", "LOCAL_FULL_REPLACE");

      const status = matched.statusCode ?? 200;
      const serialized = NULL_BODY_STATUSES.has(status) ? null : serializePayload(localPayload);
      const response = new Response(serialized, { status, headers });

      // Record served JSON so re-editing a locked value still maps cleanly via Auto-Trace
      if (serialized !== null && typeof localPayload === "object" && localPayload !== null) {
        void recordResponseForAutoTrace(url, method, { status, headers, body: localPayload }, bodyText);
      }
      return response;
    }

    if (matched.mode === "JSON_PATCH") {
      if (resolved.blockedReadOnly) {
        return createReadOnlyBlockResponse();
      }
      if (matched.latencyMs && matched.latencyMs > 0) {
        await sleep(matched.latencyMs);
      }
      const liveRes = await executeLiveFetch();
      safeCloneResponseForTrace(url, method, liveRes, bodyText);
      try {
        const liveJson = await liveRes.clone().json();
        const patchData = await loadLocalOverride(matched.id, matched.inlinePayload);
        const patchedJson = applyJsonPatch(liveJson, patchData);

        const headers = new Headers(liveRes.headers);
        headers.set("content-type", "application/json; charset=utf-8");
        headers.set("x-resplayer-override", "LOCAL_JSON_PATCH");
        headers.delete("content-length");
        headers.delete("content-encoding");

        const status = matched.statusCode ?? liveRes.status;
        const serialized = NULL_BODY_STATUSES.has(status) ? null : JSON.stringify(patchedJson);
        return new Response(serialized, {
          status,
          statusText: liveRes.statusText,
          headers,
        });
      } catch {
        return liveRes;
      }
    }

    return executeLiveFetch();
  }

  if (nativeFetch) {
    win.fetch = patchedFetch;
  }

  // --- 2. Patch window.XMLHttpRequest ---
  const NativeXhr = win.XMLHttpRequest;
  const xhrMetaMap = new WeakMap<XMLHttpRequest, XhrMeta>();
  const origOpen = NativeXhr?.prototype?.open;
  const origSend = NativeXhr?.prototype?.send;
  const origSetHeader = NativeXhr?.prototype?.setRequestHeader;
  const origGetHeader = NativeXhr?.prototype?.getResponseHeader;
  const origGetAllHeaders = NativeXhr?.prototype?.getAllResponseHeaders;
  const origAbort = NativeXhr?.prototype?.abort;

  if (NativeXhr && origOpen && origSend) {
    NativeXhr.prototype.open = function patchedOpen(
      this: XMLHttpRequest,
      method: string,
      url: string | URL,
      async?: boolean,
      username?: string | null,
      password?: string | null
    ): void {
      const urlStr = typeof url === "string" ? url : url.href;
      const upperMethod = (method || "GET").toUpperCase();
      const resolved = resolveForWindow(urlStr, upperMethod);
      xhrMetaMap.set(this, {
        method: upperMethod,
        url: resolved.logicalUrl,
        networkUrl: resolved.networkUrl,
        proxied: resolved.proxied,
        blockedReadOnly: resolved.blockedReadOnly,
        async: async !== false,
        headers: {},
        aborted: false,
      });
      return origOpen.call(
        this,
        method,
        resolved.proxied ? resolved.networkUrl : urlStr,
        async ?? true,
        username,
        password
      );
    };

    if (origSetHeader) {
      NativeXhr.prototype.setRequestHeader = function patchedSetRequestHeader(
        this: XMLHttpRequest,
        name: string,
        value: string
      ): void {
        const meta = xhrMetaMap.get(this);
        if (meta?.proxied && SENSITIVE_PROXY_HEADERS.has(name.toLowerCase())) {
          return;
        }
        if (meta) {
          meta.headers[name] = value;
        }
        return origSetHeader.call(this, name, value);
      };
    }

    if (origGetHeader) {
      NativeXhr.prototype.getResponseHeader = function patchedGetResponseHeader(
        this: XMLHttpRequest,
        name: string
      ): string | null {
        const meta = xhrMetaMap.get(this);
        if (meta?.overrideHeaders) {
          return meta.overrideHeaders.get(name);
        }
        return origGetHeader.call(this, name);
      };
    }

    if (origGetAllHeaders) {
      NativeXhr.prototype.getAllResponseHeaders = function patchedGetAllResponseHeaders(
        this: XMLHttpRequest
      ): string {
        const meta = xhrMetaMap.get(this);
        if (meta?.overrideHeaders) {
          return formatRawHeaders(meta.overrideHeaders);
        }
        return origGetAllHeaders.call(this);
      };
    }

    if (origAbort) {
      NativeXhr.prototype.abort = function patchedAbort(this: XMLHttpRequest): void {
        const meta = xhrMetaMap.get(this);
        if (meta) {
          meta.aborted = true;
          if (meta.timerId) {
            clearTimeout(meta.timerId);
            meta.timerId = undefined;
          }
          if (meta.backingXhr) {
            origAbort.call(meta.backingXhr);
            meta.backingXhr = undefined;
          }
        }
        return origAbort.call(this);
      };
    }

    NativeXhr.prototype.send = function patchedSend(
      this: XMLHttpRequest,
      body?: Document | XMLHttpRequestBodyInit | null
    ): void {
      const xhr = this;
      const meta = xhrMetaMap.get(xhr);
      if (!meta) {
        return origSend.call(xhr, body);
      }

      const bodyText = extractBodyText(body);
      const session = getSession();

      const matched: SerializedOverrideRule | null =
        session && session.enabled && !session.livePreviewBypass
          ? matchRule(session.rules, { url: meta.url, method: meta.method, bodyText })
          : null;

      if (
        !matched ||
        !matched.enabled ||
        matched.mode === "PASS_THROUGH" ||
        matched.mode === "DOM_PATCH"
      ) {
        if (meta.blockedReadOnly) {
          applyXhrReadOnlyBlock(xhr, meta);
          return;
        }
        if (meta.proxied) {
          try {
            xhr.withCredentials = false;
          } catch {
            // Ignore read-only mock properties
          }
        }
        // Observe completion to feed Smart Auto-Trace ring buffer
        const onLoad = () => {
          try {
            if (xhr.responseType === "json" && xhr.response && typeof xhr.response === "object") {
              void recordResponseForAutoTrace(
                meta.url,
                meta.method,
                { status: xhr.status, body: xhr.response },
                bodyText
              );
            } else if (xhr.responseType === "" || xhr.responseType === "text") {
              const raw = xhr.responseText;
              const ct = origGetHeader ? origGetHeader.call(xhr, "content-type") ?? "" : "";
              if (raw && (ct.includes("json") || raw.trim().startsWith("{") || raw.trim().startsWith("["))) {
                void recordResponseForAutoTrace(
                  meta.url,
                  meta.method,
                  {
                    status: xhr.status,
                    headers: ct ? { "content-type": ct } : undefined,
                    text: async () => raw,
                  },
                  bodyText
                );
              }
            }
          } catch {
            // Safe no-op
          }
        };
        if (typeof xhr.addEventListener === "function") {
          xhr.addEventListener("load", onLoad, { once: true });
        }
        return origSend.call(xhr, body);
      }

      if (matched.mode === "FULL_REPLACE") {
        // Sync XHR fast-path when inline payload is immediately available
        if (!meta.async && matched.inlinePayload !== undefined) {
          const headers = normalizeHeaders(matched.responseHeaders);
          if (!headers.has("content-type")) {
            headers.set("content-type", "application/json; charset=utf-8");
          }
          const serialized = serializePayload(matched.inlinePayload);
          if (typeof matched.inlinePayload === "object" && matched.inlinePayload !== null) {
            void recordResponseForAutoTrace(
              meta.url,
              meta.method,
              { status: matched.statusCode ?? 200, headers, body: matched.inlinePayload },
              bodyText
            );
          }
          applyXhrResponseOverride(
            xhr,
            meta,
            matched.statusCode ?? 200,
            "",
            serialized,
            headers,
            "LOCAL_FULL_REPLACE"
          );
          return;
        }

        const runFullReplace = () => {
          void loadLocalOverride(matched.id, matched.inlinePayload).then((localPayload) => {
            if (meta.aborted) return;
            const headers = normalizeHeaders(matched.responseHeaders);
            if (!headers.has("content-type")) {
              headers.set("content-type", "application/json; charset=utf-8");
            }
            const serialized = serializePayload(localPayload);
            if (typeof localPayload === "object" && localPayload !== null) {
              void recordResponseForAutoTrace(
                meta.url,
                meta.method,
                { status: matched.statusCode ?? 200, headers, body: localPayload },
                bodyText
              );
            }
            applyXhrResponseOverride(
              xhr,
              meta,
              matched.statusCode ?? 200,
              "",
              serialized,
              headers,
              "LOCAL_FULL_REPLACE"
            );
          });
        };

        if (matched.latencyMs && matched.latencyMs > 0) {
          meta.timerId = setTimeout(runFullReplace, matched.latencyMs);
        } else {
          runFullReplace();
        }
        return;
      }

      if (matched.mode === "JSON_PATCH") {
        if (meta.blockedReadOnly) {
          applyXhrReadOnlyBlock(xhr, meta);
          return;
        }
        const executeBackingXhr = () => {
          if (meta.aborted) return;
          const backing = new NativeXhr();
          meta.backingXhr = backing;
          origOpen.call(backing, meta.method, meta.proxied ? meta.networkUrl : meta.url, true);
          backing.withCredentials = meta.proxied ? false : xhr.withCredentials;
          backing.timeout = xhr.timeout;

          if (origSetHeader) {
            for (const [k, v] of Object.entries(meta.headers)) {
              if (meta.proxied && SENSITIVE_PROXY_HEADERS.has(k.toLowerCase())) {
                continue;
              }
              try {
                origSetHeader.call(backing, k, v);
              } catch {
                // Skip forbidden headers
              }
            }
          }

          backing.addEventListener("load", () => {
            if (meta.aborted) return;
            const rawHeaders = origGetAllHeaders ? origGetAllHeaders.call(backing) : "";
            const headers = parseRawHeadersString(rawHeaders);
            const rawText = backing.responseText;

            void (async () => {
              try {
                const liveJson = JSON.parse(rawText);
                void recordResponseForAutoTrace(
                  meta.url,
                  meta.method,
                  { status: backing.status, headers, body: liveJson },
                  bodyText
                );
                const patchData = await loadLocalOverride(matched.id, matched.inlinePayload);
                const patchedJson = applyJsonPatch(liveJson, patchData);
                if (!headers.has("content-type")) {
                  headers.set("content-type", "application/json; charset=utf-8");
                }
                applyXhrResponseOverride(
                  xhr,
                  meta,
                  matched.statusCode ?? backing.status,
                  backing.statusText,
                  JSON.stringify(patchedJson),
                  headers,
                  "LOCAL_JSON_PATCH"
                );
              } catch {
                // Fallback: return live unpatched payload
                if (!meta.aborted) {
                  applyXhrResponseOverride(
                    xhr,
                    meta,
                    backing.status,
                    backing.statusText,
                    rawText,
                    headers,
                    "LOCAL_JSON_PATCH"
                  );
                }
              }
            })();
          });

          backing.addEventListener("error", () => {
            if (!meta.aborted) {
              defineXhrProperty(xhr, "readyState", 4);
              defineXhrProperty(xhr, "status", 0);
              dispatchXhrLifecycle(xhr, "readystatechange");
              dispatchXhrLifecycle(xhr, "error");
              dispatchXhrLifecycle(xhr, "loadend");
            }
          });

          origSend.call(backing, body);
        };

        if (matched.latencyMs && matched.latencyMs > 0) {
          meta.timerId = setTimeout(executeBackingXhr, matched.latencyMs);
        } else {
          executeBackingXhr();
        }
        return;
      }

      return origSend.call(xhr, body);
    };
  }

  return {
    setSession,
    getSession,
    uninstall() {
      if (nativeFetch && win.fetch === patchedFetch) {
        win.fetch = nativeFetch;
      }
      if (NativeXhr) {
        if (origOpen) NativeXhr.prototype.open = origOpen;
        if (origSend) NativeXhr.prototype.send = origSend;
        if (origSetHeader) NativeXhr.prototype.setRequestHeader = origSetHeader;
        if (origGetHeader) NativeXhr.prototype.getResponseHeader = origGetHeader;
        if (origGetAllHeaders) NativeXhr.prototype.getAllResponseHeaders = origGetAllHeaders;
        if (origAbort) NativeXhr.prototype.abort = origAbort;
      }
    },
  };
}
