import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAutoTraceBuffer,
  clearLargePayloads,
  getAutoTraceEntries,
  saveLargePayload,
  type ActiveSessionSnapshot,
} from "@resplayer/shared";
import { installNetworkInterceptor, type InstalledInterceptor } from "../shared/interceptor";

class FakeXMLHttpRequest {
  static lastSentInstance: FakeXMLHttpRequest | null = null;
  static nextResponseStatus = 200;
  static nextResponseText = JSON.stringify({ revenue: "$149.00", status: "Pending" });
  static nextResponseHeaders = "content-type: application/json\r\nx-live: true";

  readyState = 0;
  status = 0;
  statusText = "";
  responseURL = "";
  responseText = "";
  response: unknown = "";
  responseType: XMLHttpRequestResponseType = "";
  withCredentials = false;
  timeout = 0;

  private listeners = new Map<string, Array<() => void>>();
  private headers = new Map<string, string>();
  method = "GET";
  url = "";
  aborted = false;

  addEventListener(type: string, cb: () => void): void {
    const arr = this.listeners.get(type) ?? [];
    arr.push(cb);
    this.listeners.set(type, arr);
  }

  dispatchEvent(ev: Event): boolean {
    const arr = this.listeners.get(ev.type) ?? [];
    for (const cb of arr) cb();
    return true;
  }

  open(method: string, url: string): void {
    this.method = method;
    this.url = url;
    this.readyState = 1;
  }

  setRequestHeader(name: string, value: string): void {
    this.headers.set(name.toLowerCase(), value);
  }

  getResponseHeader(name: string): string | null {
    const lower = name.toLowerCase();
    for (const line of FakeXMLHttpRequest.nextResponseHeaders.split(/\r?\n/)) {
      const idx = line.indexOf(":");
      if (idx > 0 && line.slice(0, idx).trim().toLowerCase() === lower) {
        return line.slice(idx + 1).trim();
      }
    }
    return null;
  }

  getAllResponseHeaders(): string {
    return FakeXMLHttpRequest.nextResponseHeaders;
  }

  abort(): void {
    this.aborted = true;
  }

  send(): void {
    FakeXMLHttpRequest.lastSentInstance = this;
    queueMicrotask(() => {
      if (this.aborted) return;
      this.readyState = 4;
      this.status = FakeXMLHttpRequest.nextResponseStatus;
      this.statusText = "OK";
      this.responseURL = this.url;
      this.responseText = FakeXMLHttpRequest.nextResponseText;
      this.response =
        this.responseType === "json"
          ? JSON.parse(FakeXMLHttpRequest.nextResponseText)
          : FakeXMLHttpRequest.nextResponseText;
      this.dispatchEvent(new Event("readystatechange"));
      this.dispatchEvent(new Event("load"));
      this.dispatchEvent(new Event("loadend"));
    });
  }
}

function makeSession(overrides: Partial<ActiveSessionSnapshot> = {}): ActiveSessionSnapshot {
  return {
    enabled: true,
    livePreviewBypass: false,
    sessionId: "sess_test",
    storageDriver: "LOCAL_STORAGE",
    rules: [],
    ...overrides,
  };
}

describe("main-hook network interceptor (fetch & XMLHttpRequest)", () => {
  let fakeWin: {
    fetch: typeof fetch;
    XMLHttpRequest: typeof FakeXMLHttpRequest;
  };
  let liveFetchSpy: ReturnType<typeof vi.fn>;
  let interceptor: InstalledInterceptor;

  beforeEach(() => {
    clearAutoTraceBuffer();
    liveFetchSpy = vi.fn(async () =>
      new Response(
        JSON.stringify({
          storeName: "ShopExample",
          metrics: { revenue: "$149.00", orders: 42, status: "Pending" },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );
    FakeXMLHttpRequest.nextResponseStatus = 200;
    FakeXMLHttpRequest.nextResponseText = JSON.stringify({
      metrics: { revenue: "$149.00", status: "Pending" },
    });
    FakeXMLHttpRequest.nextResponseHeaders = "content-type: application/json";
    FakeXMLHttpRequest.lastSentInstance = null;

    fakeWin = {
      fetch: liveFetchSpy as unknown as typeof fetch,
      XMLHttpRequest: FakeXMLHttpRequest,
    };

    interceptor = installNetworkInterceptor({
      targetWindow: fakeWin as unknown as Window & typeof globalThis,
    });
  });

  afterEach(async () => {
    interceptor.uninstall();
    await clearLargePayloads();
  });

  it("intercepts fetch with FULL_REPLACE without calling the live server", async () => {
    interceptor.setSession(
      makeSession({
        rules: [
          {
            id: "r_full",
            sessionId: "sess_test",
            name: "Lock storefront",
            enabled: true,
            priority: 10,
            mode: "FULL_REPLACE",
            matchType: "GLOB",
            urlPattern: "*/api/v1/demo/storefront",
            httpMethod: "GET",
            statusCode: 201,
            responseHeaders: { "x-custom": "yes" },
            inlinePayload: { metrics: { revenue: "$99.00" } },
            version: 1,
          },
        ],
      })
    );

    const res = await fakeWin.fetch("http://localhost:4000/api/v1/demo/storefront");
    expect(liveFetchSpy).not.toHaveBeenCalled();
    expect(res.status).toBe(201);
    expect(res.headers.get("x-resplayer-override")).toBe("LOCAL_FULL_REPLACE");
    expect(res.headers.get("x-custom")).toBe("yes");
    expect(await res.json()).toEqual({ metrics: { revenue: "$99.00" } });
  });

  it("intercepts fetch with JSON_PATCH, blends edited field, and records live Auto-Trace", async () => {
    interceptor.setSession(
      makeSession({
        rules: [
          {
            id: "r_patch",
            sessionId: "sess_test",
            name: "Swap revenue",
            enabled: true,
            priority: 10,
            mode: "JSON_PATCH",
            matchType: "GLOB",
            urlPattern: "*/api/v1/demo/storefront",
            httpMethod: "GET",
            statusCode: 200,
            inlinePayload: {
              __resplayerPatch: "paths",
              edits: [{ path: "$.metrics.revenue", value: "$99.00" }],
            },
            version: 1,
          },
        ],
      })
    );

    const res = await fakeWin.fetch("http://localhost:4000/api/v1/demo/storefront");
    expect(liveFetchSpy).toHaveBeenCalledTimes(1);
    expect(res.headers.get("x-resplayer-override")).toBe("LOCAL_JSON_PATCH");
    const data = await res.json();
    expect(data).toEqual({
      storeName: "ShopExample",
      metrics: { revenue: "$99.00", orders: 42, status: "Pending" },
    });

    await new Promise((r) => setTimeout(r, 15));
    const traces = getAutoTraceEntries();
    expect(traces.length).toBeGreaterThanOrEqual(1);
    expect(traces[0]?.url).toContain("/api/v1/demo/storefront");
  });

  it("respects livePreviewBypass ('Show Original') and PASS_THROUGH", async () => {
    interceptor.setSession(
      makeSession({
        livePreviewBypass: true,
        rules: [
          {
            id: "r_full",
            sessionId: "sess_test",
            name: "Ignored during bypass",
            enabled: true,
            priority: 10,
            mode: "FULL_REPLACE",
            matchType: "GLOB",
            urlPattern: "*",
            httpMethod: "ANY",
            statusCode: 200,
            inlinePayload: { metrics: { revenue: "$0.00" } },
            version: 1,
          },
        ],
      })
    );

    const res = await fakeWin.fetch("http://localhost:4000/api/v1/demo/storefront");
    expect(liveFetchSpy).toHaveBeenCalledTimes(1);
    expect(res.headers.get("x-resplayer-override")).toBeNull();
    const data = await res.json();
    expect(data.metrics.revenue).toBe("$149.00");
  });

  it("loads large overflow payload via @resplayer/shared loadLocalOverride", async () => {
    await saveLargePayload("r_overflow", { metrics: { revenue: "$500.00" } });
    interceptor.setSession(
      makeSession({
        rules: [
          {
            id: "r_overflow",
            sessionId: "sess_test",
            name: "Large override",
            enabled: true,
            priority: 10,
            mode: "FULL_REPLACE",
            matchType: "GLOB",
            urlPattern: "*/api/large",
            httpMethod: "GET",
            statusCode: 200,
            payloadRef: "r_overflow",
            version: 1,
          },
        ],
      })
    );

    const res = await fakeWin.fetch("http://localhost:4000/api/large");
    expect(await res.json()).toEqual({ metrics: { revenue: "$500.00" } });
  });

  it("applies latencyMs delay on FULL_REPLACE rules", async () => {
    interceptor.setSession(
      makeSession({
        rules: [
          {
            id: "r_slow",
            sessionId: "sess_test",
            name: "Slow mock",
            enabled: true,
            priority: 10,
            mode: "FULL_REPLACE",
            matchType: "GLOB",
            urlPattern: "*/api/slow",
            httpMethod: "GET",
            statusCode: 200,
            latencyMs: 50,
            inlinePayload: { ok: true },
            version: 1,
          },
        ],
      })
    );

    const start = Date.now();
    const res = await fakeWin.fetch("http://localhost:4000/api/slow");
    const elapsed = Date.now() - start;
    expect(elapsed).toBeGreaterThanOrEqual(40);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("handles 204 No Content without throwing Response body TypeError", async () => {
    interceptor.setSession(
      makeSession({
        rules: [
          {
            id: "r_204",
            sessionId: "sess_test",
            name: "No content",
            enabled: true,
            priority: 10,
            mode: "FULL_REPLACE",
            matchType: "GLOB",
            urlPattern: "*/api/empty",
            httpMethod: "DELETE",
            statusCode: 204,
            inlinePayload: "",
            version: 1,
          },
        ],
      })
    );

    const res = await fakeWin.fetch("http://localhost:4000/api/empty", { method: "DELETE" });
    expect(res.status).toBe(204);
    expect(res.headers.get("x-resplayer-override")).toBe("LOCAL_FULL_REPLACE");
  });

  it("intercepts XMLHttpRequest with FULL_REPLACE and sets x-resplayer-override header", async () => {
    interceptor.setSession(
      makeSession({
        rules: [
          {
            id: "r_xhr_full",
            sessionId: "sess_test",
            name: "XHR replace",
            enabled: true,
            priority: 10,
            mode: "FULL_REPLACE",
            matchType: "GLOB",
            urlPattern: "*/api/xhr",
            httpMethod: "GET",
            statusCode: 200,
            inlinePayload: { metrics: { revenue: "$77.00" } },
            version: 1,
          },
        ],
      })
    );

    const xhr = new fakeWin.XMLHttpRequest();
    const result = await new Promise<{ status: number; text: string; hdr: string | null }>((resolve) => {
      xhr.addEventListener("load", () => {
        resolve({
          status: xhr.status,
          text: xhr.responseText,
          hdr: xhr.getResponseHeader("x-resplayer-override"),
        });
      });
      xhr.open("GET", "http://localhost:4000/api/xhr");
      xhr.send();
    });

    expect(FakeXMLHttpRequest.lastSentInstance).toBeNull();
    expect(result.status).toBe(200);
    expect(result.hdr).toBe("LOCAL_FULL_REPLACE");
    expect(JSON.parse(result.text)).toEqual({ metrics: { revenue: "$77.00" } });
  });

  it("intercepts XMLHttpRequest with JSON_PATCH and blends live response", async () => {
    interceptor.setSession(
      makeSession({
        rules: [
          {
            id: "r_xhr_patch",
            sessionId: "sess_test",
            name: "XHR patch",
            enabled: true,
            priority: 10,
            mode: "JSON_PATCH",
            matchType: "GLOB",
            urlPattern: "*/api/xhr-patch",
            httpMethod: "GET",
            statusCode: 200,
            inlinePayload: {
              __resplayerPatch: "paths",
              edits: [{ path: "$.metrics.status", value: "Approved" }],
            },
            version: 1,
          },
        ],
      })
    );

    const xhr = new fakeWin.XMLHttpRequest();
    const result = await new Promise<{ text: string; hdr: string | null }>((resolve) => {
      xhr.addEventListener("load", () => {
        resolve({
          text: xhr.responseText,
          hdr: xhr.getResponseHeader("x-resplayer-override"),
        });
      });
      xhr.open("GET", "http://localhost:4000/api/xhr-patch");
      xhr.send();
    });

    expect(result.hdr).toBe("LOCAL_JSON_PATCH");
    expect(JSON.parse(result.text)).toEqual({
      metrics: { revenue: "$149.00", status: "Approved" },
    });
  });
});
