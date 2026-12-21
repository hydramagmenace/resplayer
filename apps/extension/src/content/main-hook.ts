import {
  clearAutoTraceBuffer,
  findValueInResponses,
  getAutoTraceEntries,
  writeSyncSession,
  type ActiveSessionSnapshot,
  type FindValueOptions,
} from "@resplayer/shared";
import { installNetworkInterceptor } from "../shared/interceptor";
import {
  FROM_MAIN_EVENT,
  TO_MAIN_EVENT,
  type MainHookRequestEnvelope,
  type MainHookResponseEnvelope,
} from "../shared/types";

declare global {
  interface Window {
    __resplayerHookInstalled__?: boolean;
  }
}

function parseDetail(raw: unknown): MainHookRequestEnvelope | null {
  if (!raw) return null;
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) as MainHookRequestEnvelope;
    } catch {
      return null;
    }
  }
  if (typeof raw === "object") {
    return raw as MainHookRequestEnvelope;
  }
  return null;
}

function respond(envelope: MainHookResponseEnvelope): void {
  try {
    // JSON string detail guarantees cross-world safety in both Chrome & Firefox MV3
    window.dispatchEvent(
      new CustomEvent(FROM_MAIN_EVENT, {
        detail: JSON.stringify(envelope),
      })
    );
  } catch {
    // Safe no-op
  }
}

function bootstrapMainHook(): void {
  if (typeof window === "undefined" || window.__resplayerHookInstalled__) {
    return;
  }
  window.__resplayerHookInstalled__ = true;

  // Synchronously patch fetch and XMLHttpRequest at document_start
  const interceptor = installNetworkInterceptor({ targetWindow: window });

  window.addEventListener(TO_MAIN_EVENT, (event: Event) => {
    const customEvent = event as CustomEvent<unknown>;
    const req = parseDetail(customEvent.detail);
    if (!req || !req.requestId || !req.type) return;

    try {
      switch (req.type) {
        case "FIND_VALUE": {
          const payload = (req.payload ?? {}) as {
            clickedText?: string;
            options?: FindValueOptions;
          };
          const matches = findValueInResponses(payload.clickedText ?? "", payload.options);
          respond({
            requestId: req.requestId,
            type: req.type,
            ok: true,
            payload: { matches },
          });
          break;
        }

        case "GET_RECENT_TRACES": {
          const traces = getAutoTraceEntries();
          respond({
            requestId: req.requestId,
            type: req.type,
            ok: true,
            payload: { traces },
          });
          break;
        }

        case "UPDATE_SESSION": {
          const payload = (req.payload ?? {}) as {
            session: ActiveSessionSnapshot | null;
            persist?: boolean;
          };
          interceptor.setSession(payload.session ?? null);
          if (payload.persist && payload.session) {
            writeSyncSession(payload.session, payload.session.storageDriver);
          }
          respond({
            requestId: req.requestId,
            type: req.type,
            ok: true,
            payload: { updated: true },
          });
          break;
        }

        case "CLEAR_TRACES": {
          clearAutoTraceBuffer();
          respond({
            requestId: req.requestId,
            type: req.type,
            ok: true,
            payload: { cleared: true },
          });
          break;
        }

        case "PING_HOOK": {
          respond({
            requestId: req.requestId,
            type: req.type,
            ok: true,
            payload: { installed: true },
          });
          break;
        }

        default: {
          respond({
            requestId: req.requestId,
            type: req.type,
            ok: false,
            error: `Unsupported hook request: ${String(req.type)}`,
          });
        }
      }
    } catch (err) {
      respond({
        requestId: req.requestId,
        type: req.type,
        ok: false,
        error: err instanceof Error ? err.message : "Hook command failed",
      });
    }
  });
}

bootstrapMainHook();
