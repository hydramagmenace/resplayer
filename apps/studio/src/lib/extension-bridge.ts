import type {
  ActiveSessionSnapshot,
  ExtensionBridgeMessage,
  SerializedOverrideRule,
  SharedSnapshotData,
} from "@resplayer/shared";

interface ChromeRuntimeLike {
  sendMessage: (
    extensionId: string,
    message: ExtensionBridgeMessage | { action: string; payload?: unknown },
    callback: (response: unknown) => void
  ) => void;
  lastError?: { message?: string };
}

interface WindowWithChrome extends Window {
  chrome?: {
    runtime?: ChromeRuntimeLike;
  };
}

export interface ExtensionPingResult {
  connected: boolean;
  channel: "chrome-runtime" | "post-message" | "none";
  version?: string;
  extensionId?: string;
}

export interface ExtensionOriginEntry {
  origin: string;
  snapshot: ActiveSessionSnapshot;
}

interface ExtensionAllStateResponse {
  origins?: Record<
    string,
    {
      origin: string;
      label?: string;
      faviconUrl?: string | null;
      activeSessionId: string;
      sessions: ActiveSessionSnapshot[];
    }
  >;
}

const DEFAULT_TIMEOUT_MS = 900;

function getChromeRuntime(): ChromeRuntimeLike | null {
  if (typeof window === "undefined") return null;
  const runtime = (window as WindowWithChrome).chrome?.runtime;
  return runtime && typeof runtime.sendMessage === "function" ? runtime : null;
}

function sendViaChromeRuntime(
  extensionId: string,
  message: ExtensionBridgeMessage | { action: string; payload?: unknown },
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<unknown> {
  const runtime = getChromeRuntime();
  if (!runtime || !extensionId.trim()) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);

    try {
      runtime.sendMessage(extensionId.trim(), message, (response) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        if (runtime.lastError) {
          resolve(null);
          return;
        }
        resolve(response ?? null);
      });
    } catch {
      if (!settled) {
        settled = true;
        window.clearTimeout(timer);
        resolve(null);
      }
    }
  });
}

function sendActionViaPostMessage(
  action: string,
  payload?: unknown,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<{ ok: boolean; data?: unknown; error?: string } | null> {
  if (typeof window === "undefined") return Promise.resolve(null);

  const requestId = `rl_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

  return new Promise((resolve) => {
    let settled = false;

    const cleanup = () => {
      window.clearTimeout(timer);
      window.removeEventListener("message", onMessage);
    };

    const onMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as
        | {
            source?: string;
            type?: string;
            requestId?: string;
            ok?: boolean;
            data?: unknown;
            payload?: unknown;
            error?: string;
          }
        | undefined;
      if (!data) return;
      const isResponse =
        data.type === "RESPLAYER_STUDIO_RESPONSE" ||
        data.source === "RESPLAYER_STUDIO_RESPONSE";
      if (!isResponse || data.requestId !== requestId) return;

      if (!settled) {
        settled = true;
        cleanup();
        resolve({
          ok: data.ok !== false,
          data: data.data ?? data.payload,
          error: data.error,
        });
      }
    };

    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        resolve(null);
      }
    }, timeoutMs);

    window.addEventListener("message", onMessage);
    window.postMessage(
      {
        source: "RESPLAYER_STUDIO_REQUEST",
        type: "RESPLAYER_STUDIO_REQUEST",
        requestId,
        action,
        payload,
      },
      window.location.origin
    );
  });
}

function pingViaPostMessage(timeoutMs = 700): Promise<ExtensionPingResult | null> {
  if (typeof window === "undefined") return Promise.resolve(null);

  return new Promise((resolve) => {
    let settled = false;
    const cleanup = () => {
      window.clearTimeout(timer);
      window.removeEventListener("message", onMessage);
    };

    const onMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as { type?: string; version?: string; extensionId?: string } | undefined;
      if (!data || data.type !== "RESPLAYER_PONG") return;
      if (!settled) {
        settled = true;
        cleanup();
        resolve({
          connected: true,
          channel: "post-message",
          version: data.version,
          extensionId: data.extensionId,
        });
      }
    };

    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        cleanup();
        resolve(null);
      }
    }, timeoutMs);

    window.addEventListener("message", onMessage);
    window.postMessage({ type: "RESPLAYER_PING" }, window.location.origin);
  });
}

export class ExtensionBridge {
  private extensionId: string;

  constructor(extensionId = "") {
    this.extensionId = extensionId || process.env.NEXT_PUBLIC_CHROME_EXTENSION_ID || "";
  }

  setExtensionId(nextId: string): void {
    this.extensionId = nextId.trim();
  }

  getExtensionId(): string {
    return this.extensionId;
  }

  private async sendAction(
    action: string,
    payload: unknown,
    fallbackMessage: ExtensionBridgeMessage,
    timeoutMs = DEFAULT_TIMEOUT_MS
  ): Promise<{
    channel: "chrome-runtime" | "post-message" | "none";
    data: unknown;
  }> {
    if (this.extensionId) {
      const runtimeRes = await sendViaChromeRuntime(this.extensionId, fallbackMessage, timeoutMs);
      if (runtimeRes !== null && runtimeRes !== undefined) {
        const obj = runtimeRes as { ok?: boolean; data?: unknown };
        return {
          channel: "chrome-runtime",
          data: obj && typeof obj === "object" && "data" in obj ? obj.data : runtimeRes,
        };
      }
    }

    const postRes = await sendActionViaPostMessage(action, payload, timeoutMs);
    if (postRes && postRes.ok) {
      return { channel: "post-message", data: postRes.data };
    }

    return { channel: "none", data: null };
  }

  async ping(timeoutMs = 700): Promise<ExtensionPingResult> {
    if (this.extensionId) {
      const runtimeRes = await sendViaChromeRuntime(this.extensionId, { type: "RESPLAYER_PING" }, timeoutMs);
      if (runtimeRes && typeof runtimeRes === "object") {
        const pong = runtimeRes as { type?: string; version?: string; extensionId?: string; ok?: boolean };
        if (pong.type === "RESPLAYER_PONG" || pong.ok === true) {
          return {
            connected: true,
            channel: "chrome-runtime",
            version: pong.version,
            extensionId: pong.extensionId || this.extensionId || undefined,
          };
        }
      }
    }

    const postPong = await pingViaPostMessage(timeoutMs);
    if (postPong) {
      return postPong;
    }

    const actionPing = await sendActionViaPostMessage("PING", undefined, timeoutMs);
    if (actionPing?.ok) {
      const payload = actionPing.data as { version?: string; extensionId?: string } | undefined;
      return {
        connected: true,
        channel: "post-message",
        version: payload?.version,
        extensionId: payload?.extensionId,
      };
    }

    return { connected: false, channel: "none" };
  }

  async listOrigins(): Promise<ExtensionOriginEntry[] | null> {
    const { channel, data } = await this.sendAction(
      "GET_ALL_STATE",
      undefined,
      { type: "RESPLAYER_LIST_ORIGINS" },
      1100
    );
    if (channel === "none" || !data || typeof data !== "object") return null;

    // Shape 1: { origins: Array<{ origin, snapshot }> } from RESPLAYER_LIST_ORIGINS
    const arrayShape = data as { origins?: ExtensionOriginEntry[] };
    if (Array.isArray(arrayShape.origins)) return arrayShape.origins;

    // Shape 2: { origins: Record<string, ExtensionOriginRecord> } from GET_ALL_STATE
    const stateShape = data as ExtensionAllStateResponse;
    if (stateShape.origins && typeof stateShape.origins === "object" && !Array.isArray(stateShape.origins)) {
      const entries: ExtensionOriginEntry[] = [];
      for (const [originKey, record] of Object.entries(stateShape.origins)) {
        const active =
          record.sessions.find((s) => s.sessionId === record.activeSessionId) ?? record.sessions[0];
        if (active) {
          entries.push({ origin: record.origin || originKey, snapshot: active });
        }
      }
      return entries;
    }

    return null;
  }

  async setSession(origin: string, snapshot: ActiveSessionSnapshot): Promise<boolean> {
    const { channel } = await this.sendAction(
      "SAVE_SESSION",
      { origin, session: snapshot },
      { type: "RESPLAYER_SET_SESSION", origin, snapshot }
    );
    return channel !== "none";
  }

  async toggleBypass(origin: string, livePreviewBypass: boolean): Promise<boolean> {
    const { channel } = await this.sendAction(
      "TOGGLE_BYPASS",
      { origin, livePreviewBypass },
      { type: "RESPLAYER_TOGGLE_BYPASS", origin, livePreviewBypass }
    );
    return channel !== "none";
  }

  async toggleRule(origin: string, ruleId: string, enabled: boolean): Promise<boolean> {
    const { channel } = await this.sendAction(
      "TOGGLE_RULE",
      { origin, ruleId, enabled },
      { type: "RESPLAYER_TOGGLE_RULE", origin, ruleId, enabled }
    );
    return channel !== "none";
  }

  async upsertRule(origin: string, rule: SerializedOverrideRule): Promise<boolean> {
    const { channel } = await this.sendAction(
      "UPSERT_RULE",
      { origin, rule },
      { type: "RESPLAYER_UPSERT_RULE", origin, rule }
    );
    return channel !== "none";
  }

  async deleteRule(origin: string, ruleId: string): Promise<boolean> {
    const { channel } = await this.sendAction(
      "DELETE_RULE",
      { origin, ruleId },
      { type: "RESPLAYER_DELETE_RULE", origin, ruleId }
    );
    return channel !== "none";
  }

  async importSnapshot(snapshot: SharedSnapshotData): Promise<boolean> {
    const { channel } = await this.sendAction(
      "IMPORT_SNAPSHOT",
      { snapshot, origin: snapshot.origin },
      { type: "RESPLAYER_IMPORT_SNAPSHOT", snapshot }
    );
    return channel !== "none";
  }
}

export const extensionBridge = new ExtensionBridge();
