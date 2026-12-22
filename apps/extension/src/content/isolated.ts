import {
  clearSyncSession,
  deleteLargePayload,
  estimatePayloadBytes,
  INLINE_THRESHOLD_BYTES,
  isJsonPathPatchEnvelope,
  readSyncSession,
  saveLargePayload,
  writeSyncSession,
  type ActiveSessionSnapshot,
  type AutoTraceMatch,
  type StorageDriver,
} from "@resplayer/shared";
import { mountHud, type HudController } from "../hud/hud";
import {
  applyOptimisticElementText,
  applyRulePreviewSwap,
  createDomPatchEngine,
  getPreviewSwapPairs,
  restoreOriginalDom,
  type ReconcileDomOptions,
} from "../shared/dom-patch";
import { syncOriginWithCloud, type StoredCloudAuth } from "../shared/cloud-sync";
import {
  buildRuleFromEdit,
  generateResilientSelector,
  removeRuleFromSession,
  toggleRuleInSession,
  upsertRuleInSession,
} from "../shared/rule-builder";
import {
  captureSanitizedPageSnapshot,
  createShareLink,
} from "../shared/share-link";
import {
  createDefaultSession,
  DEFAULT_API_URL,
  DEFAULT_STUDIO_URL,
  EXT_STATE_KEY,
  FROM_MAIN_EVENT,
  isAllowedStudioOrigin,
  STUDIO_REQUEST_TYPE,
  STUDIO_RESPONSE_TYPE,
  TO_MAIN_EVENT,
  type BackgroundAction,
  type BackgroundResponse,
  type ExtensionOriginRecord,
  type ExtensionStoreState,
  type MainHookRequestEnvelope,
  type MainHookRequestType,
  type MainHookResponseEnvelope,
  type OriginStatePayload,
  type ShareLinkActionResult,
} from "../shared/types";

const origin = window.location.origin;
const isTopFrame = window === window.top;

let currentSession: ActiveSessionSnapshot | null = readSyncSession();
let currentSessions: ActiveSessionSnapshot[] = currentSession ? [currentSession] : [];
let currentTheme: "light" | "dark" = "light";
let cloudAuth: StoredCloudAuth | null = null;
let cloudApiUrl: string = DEFAULT_API_URL;
let studioUrl: string = DEFAULT_STUDIO_URL;
let hud: HudController | null = null;

// Track pending requests to MAIN world hook
const pendingMainRequests = new Map<
  string,
  (resp: MainHookResponseEnvelope) => void
>();

window.addEventListener(FROM_MAIN_EVENT, (event: Event) => {
  const custom = event as CustomEvent<unknown>;
  let parsed: MainHookResponseEnvelope | null = null;
  if (typeof custom.detail === "string") {
    try {
      parsed = JSON.parse(custom.detail) as MainHookResponseEnvelope;
    } catch {
      return;
    }
  } else if (custom.detail && typeof custom.detail === "object") {
    parsed = custom.detail as MainHookResponseEnvelope;
  }
  if (!parsed?.requestId) return;
  const resolver = pendingMainRequests.get(parsed.requestId);
  if (resolver) {
    pendingMainRequests.delete(parsed.requestId);
    resolver(parsed);
  }
});

function callMainHook<T = unknown>(
  type: MainHookRequestType,
  payload?: unknown,
  timeoutMs = 500
): Promise<T | null> {
  return new Promise((resolve) => {
    const requestId = `req_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    const timer = setTimeout(() => {
      pendingMainRequests.delete(requestId);
      resolve(null);
    }, timeoutMs);

    pendingMainRequests.set(requestId, (resp) => {
      clearTimeout(timer);
      resolve(resp.ok ? ((resp.payload as T) ?? null) : null);
    });

    const envelope: MainHookRequestEnvelope = { requestId, type, payload };
    window.dispatchEvent(
      new CustomEvent(TO_MAIN_EVENT, { detail: JSON.stringify(envelope) })
    );
  });
}

function sendBackground<T = unknown>(
  action: BackgroundAction,
  payload?: unknown
): Promise<BackgroundResponse<T>> {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage({ action, payload }, (response: BackgroundResponse<T>) => {
        if (chrome.runtime.lastError) {
          resolve({ ok: false, error: chrome.runtime.lastError.message });
          return;
        }
        resolve(response ?? { ok: false, error: "Empty extension response" });
      });
    } catch (err) {
      resolve({ ok: false, error: err instanceof Error ? err.message : "Messaging failed" });
    }
  });
}

// Persist large payloads (>64 KB) into IndexedDB and keep compact snapshot in localStorage/sessionStorage
async function syncSessionToPageStorage(session: ActiveSessionSnapshot | null): Promise<void> {
  if (!session) {
    clearSyncSession();
    void callMainHook("UPDATE_SESSION", { session: null, persist: false });
    return;
  }

  const compactRules = await Promise.all(
    session.rules.map(async (rule) => {
      if (rule.inlinePayload !== undefined) {
        const size = estimatePayloadBytes(rule.inlinePayload);
        if (size > INLINE_THRESHOLD_BYTES) {
          await saveLargePayload(rule.id, rule.inlinePayload);
          return {
            ...rule,
            inlinePayload: undefined,
            payloadRef: rule.id,
          };
        }
      }
      return rule;
    })
  );

  const compactSession: ActiveSessionSnapshot = {
    ...session,
    origin,
    rules: compactRules,
  };

  writeSyncSession(compactSession, session.storageDriver ?? "LOCAL_STORAGE");
  void callMainHook("UPDATE_SESSION", { session: compactSession, persist: false });
}

const domEngine = createDomPatchEngine(document);

function applyLocalState(
  session: ActiveSessionSnapshot | null,
  sessions: ActiveSessionSnapshot[],
  theme?: "light" | "dark",
  domOptions?: ReconcileDomOptions
): void {
  currentSession = session;
  currentSessions = sessions;
  if (theme) currentTheme = theme;

  domEngine.updateSession(session, domOptions);
  hud?.update({
    activeSession: currentSession,
    sessions: currentSessions,
    theme: currentTheme,
    cloudSyncEmail: cloudAuth?.email ?? null,
  });
}

async function persistAndBroadcastSession(
  nextSession: ActiveSessionSnapshot,
  syncFullPayload = true
): Promise<void> {
  // 1. Synchronous localStorage/sessionStorage write first for zero-flicker instant reload
  const driver = nextSession.storageDriver ?? "LOCAL_STORAGE";
  const hasLarge = nextSession.rules.some(
    (r) => r.inlinePayload !== undefined && estimatePayloadBytes(r.inlinePayload) > INLINE_THRESHOLD_BYTES
  );
  if (!hasLarge) {
    writeSyncSession({ ...nextSession, origin }, driver);
  }
  if (syncFullPayload) {
    void syncSessionToPageStorage(nextSession);
  }

  // 2. Update local UI + DOM immediately
  const updatedList = currentSessions.some((s) => s.sessionId === nextSession.sessionId)
    ? currentSessions.map((s) => (s.sessionId === nextSession.sessionId ? nextSession : s))
    : [...currentSessions, nextSession];
  applyLocalState(nextSession, updatedList);

  // 3. Persist to chrome.storage.local via service worker
  await sendBackground("SAVE_SESSION", {
    origin,
    session: nextSession,
    faviconUrl:
      (document.querySelector('link[rel*="icon"]') as HTMLLinkElement | null)?.href ?? null,
  });
}

async function loadInitialState(): Promise<void> {
  const res = await sendBackground<OriginStatePayload>("GET_ORIGIN_STATE", { origin });
  if (!res.ok || !res.data) {
    return;
  }

  const record = res.data.originRecord;
  const activeSession = res.data.activeSession;
  const sessions = record?.sessions ?? (activeSession ? [activeSession] : []);
  currentTheme = res.data.settings.theme ?? "light";
  cloudApiUrl = res.data.settings.apiUrl || DEFAULT_API_URL;
  studioUrl = res.data.settings.studioUrl || DEFAULT_STUDIO_URL;
  cloudAuth =
    res.data.settings.accessToken && res.data.settings.userEmail
      ? {
          apiUrl: cloudApiUrl,
          email: res.data.settings.userEmail,
          accessToken: res.data.settings.accessToken,
          refreshToken: res.data.settings.refreshToken ?? null,
          lastSyncAt: res.data.settings.lastSyncAt ?? null,
        }
      : null;

  await syncSessionToPageStorage(activeSession);
  applyLocalState(activeSession, sessions, currentTheme);
}

// Keep tab in sync whenever Popup, Side Panel, Studio, or another tab updates chrome.storage.local
try {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !changes[EXT_STATE_KEY]) return;
    const nextStore = changes[EXT_STATE_KEY].newValue as ExtensionStoreState | undefined;
    if (!nextStore) return;

    const record: ExtensionOriginRecord | undefined = nextStore.origins?.[origin];
    const activeSession =
      record?.sessions.find((s) => s.sessionId === record.activeSessionId) ??
      record?.sessions[0] ??
      null;
    const sessions = record?.sessions ?? [];
    const nextTheme = nextStore.settings?.theme ?? currentTheme;
    cloudApiUrl = nextStore.settings?.apiUrl || DEFAULT_API_URL;
    studioUrl = nextStore.settings?.studioUrl || DEFAULT_STUDIO_URL;
    cloudAuth =
      nextStore.settings?.accessToken && nextStore.settings?.userEmail
        ? {
            apiUrl: cloudApiUrl,
            email: nextStore.settings.userEmail,
            accessToken: nextStore.settings.accessToken,
            refreshToken: nextStore.settings.refreshToken ?? null,
            lastSyncAt: nextStore.settings.lastSyncAt ?? null,
          }
        : null;

    void syncSessionToPageStorage(activeSession);
    applyLocalState(activeSession, sessions, nextTheme);
  });
} catch {
  // Ignore if chrome.storage unavailable in tests
}

// Handle direct commands from Popup / Side Panel / Service Worker
try {
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg !== "object") return false;
    const action = (msg as { action?: string }).action;

    if (action === "TOGGLE_EDIT_MODE") {
      hud?.setEditMode(Boolean((msg as { active?: boolean }).active));
      sendResponse({ ok: true });
      return false;
    }

    if (action === "GET_RECENT_TRACES") {
      void callMainHook<{ traces: unknown[] }>("GET_RECENT_TRACES", undefined, 800).then(
        (data) => {
          sendResponse({ ok: true, data: data ?? { traces: [] } });
        }
      );
      return true;
    }

    if (action === "CAPTURE_PAGE_SNAPSHOT") {
      try {
        const html = captureSanitizedPageSnapshot(document, window.location.href);
        sendResponse({ ok: true, data: { html, pageUrl: window.location.href } });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : "Could not capture page snapshot",
        });
      }
      return false;
    }

    if (action === "SESSION_UPDATED") {
      const payload = msg as {
        session: ActiveSessionSnapshot | null;
        sessions?: ActiveSessionSnapshot[];
        theme?: "light" | "dark";
      };
      void syncSessionToPageStorage(payload.session ?? null);
      applyLocalState(
        payload.session ?? null,
        payload.sessions ?? (payload.session ? [payload.session] : []),
        payload.theme
      );
      sendResponse({ ok: true });
      return false;
    }

    return false;
  });
} catch {
  // Ignore if runtime unavailable
}

// Relay window.postMessage from GitHub Pages / localhost Studio origins
if (isTopFrame && isAllowedStudioOrigin(origin)) {
  window.addEventListener("message", (event: MessageEvent) => {
    if (event.source !== window) return;
    if (!isAllowedStudioOrigin(event.origin)) return;

    const data = event.data as Record<string, unknown> | null;
    if (!data || typeof data !== "object") return;

    // Support simple RESPLAYER_PING handshake from @resplayer/shared ExtensionBridgeMessage
    if (data.type === "RESPLAYER_PING") {
      window.postMessage(
        {
          type: "RESPLAYER_PONG",
          version: "0.1.0",
          extensionId: chrome.runtime?.id,
        },
        event.origin
      );
      return;
    }

    if (data.type !== STUDIO_REQUEST_TYPE) return;
    const requestId = typeof data.requestId === "string" ? data.requestId : "";
    const action = typeof data.action === "string" ? (data.action as BackgroundAction) : null;
    if (!requestId || !action) return;

    void sendBackground(action, data.payload).then((resp) => {
      window.postMessage(
        {
          source: "resplayer-extension",
          type: STUDIO_RESPONSE_TYPE,
          requestId,
          ok: resp.ok,
          data: resp.data,
          error: resp.error,
        },
        event.origin
      );
    });
  });
}

function initHudWhenReady(): void {
  if (!isTopFrame) return;

  const mount = () => {
    if (hud) {
      hud.ensureMounted();
      return;
    }
    hud = mountHud(
      {
        onToggleBypass(livePreviewBypass) {
          const base = currentSession ?? createDefaultSession(origin);
          const next: ActiveSessionSnapshot = {
            ...base,
            enabled: true,
            livePreviewBypass,
            updatedAt: new Date().toISOString(),
          };
          if (livePreviewBypass) {
            domEngine.restore();
          }
          void persistAndBroadcastSession(next);
        },

        onSwitchView(sessionId) {
          const found = currentSessions.find((s) => s.sessionId === sessionId);
          if (!found) return;
          void sendBackground("SWITCH_VIEW", { origin, sessionId }).then(() => {
            void syncSessionToPageStorage(found);
            applyLocalState(found, currentSessions);
          });
        },

        onCreateView(name) {
          const created = createDefaultSession(origin, name);
          void persistAndBroadcastSession(created);
        },

        onOpenStudio() {
          void sendBackground("OPEN_STUDIO", {
            origin,
            sessionId: currentSession?.sessionId,
          });
        },

        async onFindAutoTrace(clickedText) {
          const res = await callMainHook<{ matches: AutoTraceMatch[] }>("FIND_VALUE", {
            clickedText,
          });
          return res?.matches ?? [];
        },

        async onSaveEdit({ element, originalText, newText, lockFullReplace, matches }) {
          const prevSession = currentSession
            ? (structuredClone(currentSession) as ActiveSessionSnapshot)
            : createDefaultSession(origin);

          const workingSession = currentSession
            ? (structuredClone(currentSession) as ActiveSessionSnapshot)
            : createDefaultSession(origin);

          const selector = generateResilientSelector(element);
          const built = buildRuleFromEdit({
            sessionId: workingSession.sessionId,
            originalText,
            newText,
            lockFullReplace,
            matches,
            domSelector: selector,
            existingRules: workingSession.rules,
            pageUrl: window.location.href,
          });

          const nextSession = upsertRuleInSession(workingSession, built.rule);
          nextSession.livePreviewBypass = false;

          // Optimistically update visible DOM element safely via textContent (never innerHTML)
          applyOptimisticElementText(element, newText);
          await persistAndBroadcastSession(nextSession);

          const undo = () => {
            // Restore element text immediately and revert session snapshot
            if (element.textContent !== originalText) {
              element.textContent = originalText;
            }
            void persistAndBroadcastSession(prevSession);
          };

          return { undo, source: built.source };
        },

        async onResetElement({ element, originalText }) {
          const prevSession = currentSession
            ? (structuredClone(currentSession) as ActiveSessionSnapshot)
            : null;
          const selector = generateResilientSelector(element);

          if (currentSession) {
            const currentText = (element.textContent ?? "").trim();
            const matchingRule = currentSession.rules.find(
              (r) =>
                r.domSelector === selector ||
                r.originalPreview?.trim() === originalText.trim() ||
                r.editedPreview?.trim() === currentText ||
                getPreviewSwapPairs(r).some(
                  (pair) =>
                    pair.selector === selector ||
                    pair.originalPreview.trim() === originalText.trim() ||
                    pair.editedPreview.trim() === currentText
                )
            );

            if (matchingRule) {
              let nextSession: ActiveSessionSnapshot;
              if (
                matchingRule.mode === "JSON_PATCH" &&
                isJsonPathPatchEnvelope(matchingRule.inlinePayload) &&
                matchingRule.inlinePayload.edits.length > 1
              ) {
                const remainingEdits = matchingRule.inlinePayload.edits.filter(
                  (edit) =>
                    edit.domSelector !== selector &&
                    edit.editedPreview?.trim() !== currentText &&
                    String(edit.value).trim() !== currentText
                );
                if (remainingEdits.length > 0) {
                  const last = remainingEdits[remainingEdits.length - 1]!;
                  nextSession = upsertRuleInSession(currentSession, {
                    ...matchingRule,
                    originalPreview: last.originalPreview ?? matchingRule.originalPreview,
                    editedPreview: last.editedPreview ?? matchingRule.editedPreview,
                    domSelector: last.domSelector ?? matchingRule.domSelector,
                    inlinePayload: {
                      __resplayerPatch: "paths",
                      edits: remainingEdits,
                    },
                    version: (matchingRule.version ?? 1) + 1,
                    updatedAt: new Date().toISOString(),
                  });
                } else {
                  nextSession = removeRuleFromSession(currentSession, matchingRule.id);
                  void deleteLargePayload(matchingRule.id);
                }
              } else {
                nextSession = removeRuleFromSession(currentSession, matchingRule.id);
                void deleteLargePayload(matchingRule.id);
              }
              await persistAndBroadcastSession(nextSession);
            }
          }

          restoreOriginalDom(document);
          if (element.textContent !== originalText) {
            element.textContent = originalText;
          }

          return {
            undo: () => {
              if (prevSession) {
                void persistAndBroadcastSession(prevSession);
              }
            },
          };
        },

        onToggleRule(ruleId, enabled) {
          if (!currentSession) return;
          const targetRule = currentSession.rules.find((r) => r.id === ruleId);
          if (!targetRule) return;
          const nextSession = toggleRuleInSession(currentSession, ruleId, enabled);
          if (!nextSession.livePreviewBypass) {
            applyRulePreviewSwap(document, targetRule, enabled);
          }
          void persistAndBroadcastSession(nextSession);
        },

        onDeleteRule(ruleId) {
          if (!currentSession) return;
          const prevSession = structuredClone(currentSession) as ActiveSessionSnapshot;
          const targetRule = currentSession.rules.find((r) => r.id === ruleId);
          const nextSession = removeRuleFromSession(currentSession, ruleId);
          void deleteLargePayload(ruleId);
          if (targetRule && !prevSession.livePreviewBypass) {
            applyRulePreviewSwap(document, targetRule, false);
          }
          void persistAndBroadcastSession(nextSession);
          return {
            undo: () => {
              if (targetRule && !prevSession.livePreviewBypass) {
                applyRulePreviewSwap(document, targetRule, targetRule.enabled);
              }
              void persistAndBroadcastSession(prevSession);
            },
          };
        },

        onSetStorageDriver(driver: StorageDriver) {
          const base = currentSession ?? createDefaultSession(origin);
          if (driver === "SESSION_STORAGE") {
            clearSyncSession("LOCAL_STORAGE");
          } else {
            clearSyncSession("SESSION_STORAGE");
          }
          const nextSession: ActiveSessionSnapshot = {
            ...base,
            storageDriver: driver,
            updatedAt: new Date().toISOString(),
          };
          void persistAndBroadcastSession(nextSession);
        },
        async onCloudSync(opts) {
          const outcome = await syncOriginWithCloud({
            apiUrl: opts?.apiUrl ?? cloudApiUrl,
            email: opts?.email,
            password: opts?.password,
            targetOrigin: origin,
            localSession: currentSession,
            localSessions: currentSessions,
            existingAuth: cloudAuth,
            deviceName: "RespLayer Extension HUD",
          });

          if (outcome.auth !== undefined) {
            cloudAuth = outcome.auth;
            if (outcome.auth) {
              cloudApiUrl = outcome.auth.apiUrl;
            }
            void sendBackground("SAVE_SETTINGS", {
              apiUrl: cloudApiUrl,
              accessToken: outcome.auth?.accessToken ?? null,
              refreshToken: outcome.auth?.refreshToken ?? null,
              userEmail: outcome.auth?.email ?? null,
              lastSyncAt: outcome.auth?.lastSyncAt ?? null,
            });
          }

          if (outcome.ok && outcome.activeSession && outcome.sessions) {
            await syncSessionToPageStorage(outcome.activeSession);
            applyLocalState(
              outcome.activeSession,
              outcome.sessions,
              currentTheme,
              { swapApiPreviewOnEnable: true }
            );
            await sendBackground("SAVE_SESSION", {
              origin,
              session: outcome.activeSession,
              faviconUrl:
                (document.querySelector('link[rel*="icon"]') as HTMLLinkElement | null)?.href ??
                null,
            });
          } else {
            hud?.update({
              activeSession: currentSession,
              sessions: currentSessions,
              theme: currentTheme,
              cloudSyncEmail: cloudAuth?.email ?? null,
            });
          }

          return {
            ok: outcome.ok,
            message: outcome.message,
            syncedEmail: outcome.syncedEmail,
          };
        },

        async onCreateShareLink({ includeSnapshot }) {
          const pageUrl = window.location.href;
          const capturedHtml = includeSnapshot
            ? captureSanitizedPageSnapshot(document, pageUrl)
            : undefined;
          const bgRes = await sendBackground<ShareLinkActionResult>("CREATE_SHARE_LINK", {
            origin,
            pageUrl,
            includeSnapshot,
            capturedHtml,
          });
          if (bgRes.ok && bgRes.data) {
            return bgRes.data;
          }
          return createShareLink({
            studioUrl,
            apiUrl: cloudApiUrl,
            pageUrl,
            origin,
            session: currentSession,
            includeSnapshot,
            capturedHtml,
          });
        },
      },
      {
        activeSession: currentSession,
        sessions: currentSessions,
        theme: currentTheme,
        cloudSyncEmail: cloudAuth?.email ?? null,
      }
    );
  };

  if (document.readyState !== "loading" && document.documentElement) {
    mount();
  } else {
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  }
  window.addEventListener("load", () => hud?.ensureMounted(), { once: true });
}

void loadInitialState();
initHudWhenReady();
