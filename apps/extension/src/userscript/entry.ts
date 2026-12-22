import {
  deleteLargePayload,
  estimatePayloadBytes,
  findValueInResponses,
  INLINE_THRESHOLD_BYTES,
  isJsonPathPatchEnvelope,
  saveLargePayload,
  type ActiveSessionSnapshot,
  type StorageDriver,
} from "@resplayer/shared";
import { HUD_HOST_ID, mountHud, type HudController } from "../hud/hud";
import {
  applyOptimisticElementText,
  applyRulePreviewSwap,
  createDomPatchEngine,
  getPreviewSwapPairs,
  restoreOriginalDom,
  type ReconcileDomOptions,
} from "../shared/dom-patch";
import {
  readStoredCloudAuth,
  syncOriginWithCloud,
  writeStoredCloudAuth,
  type StoredCloudAuth,
} from "../shared/cloud-sync";
import { installNetworkInterceptor } from "../shared/interceptor";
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
import { createDefaultSession, DEFAULT_API_URL, DEFAULT_STUDIO_URL } from "../shared/types";
import {
  createOriginScopedStorage,
  createPreviewBridge,
  hydrateInitialShareEdits,
  markShareCleared,
  normalizeImportedRule,
  normalizePreviewOrigin,
  type InitialShareEdits,
  type PreviewImportPayload,
} from "./preview";

const THEME_STORAGE_KEY = "__resplayer_v1_theme__";

declare global {
  interface Window {
    __resplayer_userscript_loaded__?: boolean;
    __resplayerHookInstalled__?: boolean;
    __RESPLAYER_PREVIEW_ORIGIN__?: string;
    __RESPLAYER_PREVIEW_PROXY_BASE__?: string;
    __RESPLAYER_PREVIEW_PARENT_ORIGIN__?: string;
    __RESPLAYER_SHARE_TOKEN__?: string;
    __RESPLAYER_INITIAL_EDITS__?: InitialShareEdits;
  }
}

function safeGetLocal(key: string): string | null {
  try {
    return window.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function readPreferredTheme(): "light" | "dark" {
  const stored = safeGetLocal(THEME_STORAGE_KEY);
  if (stored === "dark" || stored === "light") return stored;
  try {
    if (window.matchMedia?.("(prefers-color-scheme: dark)").matches) {
      return "dark";
    }
  } catch {
    // Ignore
  }
  return "light";
}

function upsertViewInList(
  views: ActiveSessionSnapshot[],
  next: ActiveSessionSnapshot
): ActiveSessionSnapshot[] {
  const idx = views.findIndex((v) => v.sessionId === next.sessionId);
  if (idx >= 0) {
    return views.map((v, i) => (i === idx ? next : v));
  }
  return [...views, next];
}

function bootstrapUserscript(): void {
  if (typeof window === "undefined") return;
  if (window.__resplayer_userscript_loaded__) return;
  window.__resplayer_userscript_loaded__ = true;

  // Skip completely if the browser extension already installed its MAIN world hook
  if (window.__resplayerHookInstalled__) {
    return;
  }

  const previewOrigin = normalizePreviewOrigin(window.__RESPLAYER_PREVIEW_ORIGIN__);
  const isPreviewMode = previewOrigin !== null;
  const previewProxyBase =
    isPreviewMode &&
    typeof window.__RESPLAYER_PREVIEW_PROXY_BASE__ === "string" &&
    window.__RESPLAYER_PREVIEW_PROXY_BASE__.trim()
      ? window.__RESPLAYER_PREVIEW_PROXY_BASE__.trim()
      : null;
  const targetOrigin = previewOrigin ?? window.location.origin;
  const isTopFrame = window === window.top;
  const hasParentFrame = Boolean(window.parent && window.parent !== window);
  const enablePreviewBridge = isPreviewMode || hasParentFrame;

  const storage = createOriginScopedStorage(previewOrigin, window);

  // document-start localStorage-first hydration BEFORE installing hooks or running page scripts
  const shareToken =
    typeof window.__RESPLAYER_SHARE_TOKEN__ === "string" && window.__RESPLAYER_SHARE_TOKEN__.trim()
      ? window.__RESPLAYER_SHARE_TOKEN__.trim()
      : null;
  const initialEdits = window.__RESPLAYER_INITIAL_EDITS__ ?? null;
  const hydration = hydrateInitialShareEdits({
    win: window,
    storage,
    targetOrigin,
    shareToken,
    initialEdits,
  });
  const hasInitialSnapshotEdits = Boolean(
    !hydration.cleared &&
      initialEdits &&
      Array.isArray(initialEdits.rules) &&
      initialEdits.rules.length > 0
  );

  // Load persisted session + multi-view list immediately (isolated per targetOrigin in preview mode)
  let storedViews = storage.readViews();
  let currentSession: ActiveSessionSnapshot | null = hydration.session ?? storage.readSession();
  if (!currentSession && storedViews.length > 0 && !hydration.cleared) {
    currentSession = storedViews[0] ?? null;
    if (currentSession) {
      storage.writeSession(currentSession, currentSession.storageDriver ?? "LOCAL_STORAGE");
    }
  }
  if (currentSession) {
    storedViews = upsertViewInList(storedViews, currentSession);
  }

  let currentSessions: ActiveSessionSnapshot[] = storedViews;
  let storedCloudAuth: StoredCloudAuth | null = readStoredCloudAuth(targetOrigin);
  let cloudSyncEmail: string | null = storedCloudAuth?.email ?? null;
  const currentTheme: "light" | "dark" = readPreferredTheme();
  let editMode = false;
  let drawerOpen = false;
  let hud: HudController | null = null;
  let domEngine = document.documentElement ? createDomPatchEngine(document) : null;

  // Synchronously install fetch / XMLHttpRequest interceptor at document-start
  window.__resplayerHookInstalled__ = true;
  const interceptor = installNetworkInterceptor({
    targetWindow: window,
    getSession: () => currentSession ?? storage.readSession(),
    previewOrigin,
    previewProxyBase,
  });
  if (currentSession) {
    interceptor.setSession(currentSession);
  }

  const ensureDomEngine = () => {
    if (!domEngine && document.documentElement) {
      domEngine = createDomPatchEngine(document);
    }
    return domEngine;
  };

  async function compactAndPersist(
    nextSession: ActiveSessionSnapshot
  ): Promise<ActiveSessionSnapshot> {
    const driver = nextSession.storageDriver ?? "LOCAL_STORAGE";
    const compactRules = await Promise.all(
      nextSession.rules.map(async (rule) => {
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
      ...nextSession,
      origin: targetOrigin,
      storageDriver: driver,
      rules: compactRules,
    };

    if (driver === "SESSION_STORAGE") {
      storage.clearSession("LOCAL_STORAGE");
    }
    storage.writeSession(compactSession, driver);
    interceptor.setSession(compactSession);
    return compactSession;
  }

  let previewBridge: ReturnType<typeof createPreviewBridge> | null = null;

  function applyLocalState(
    session: ActiveSessionSnapshot | null,
    sessions: ActiveSessionSnapshot[],
    domOptions?: ReconcileDomOptions
  ): void {
    currentSession = session;
    currentSessions = sessions;
    interceptor.setSession(session);
    ensureDomEngine()?.updateSession(session, domOptions);
    hud?.update({
      activeSession: currentSession,
      sessions: currentSessions,
      theme: currentTheme,
      hideStudioButton: true,
      cloudSyncEmail,
    });
    if (enablePreviewBridge) {
      previewBridge?.emitState();
    }
  }

  async function persistAndApply(
    nextSession: ActiveSessionSnapshot,
    domOptions?: ReconcileDomOptions
  ): Promise<void> {
    const driver = nextSession.storageDriver ?? "LOCAL_STORAGE";
    const hasLarge = nextSession.rules.some(
      (r) =>
        r.inlinePayload !== undefined &&
        estimatePayloadBytes(r.inlinePayload) > INLINE_THRESHOLD_BYTES
    );

    // Sync write immediately for zero-flicker reload on standard-sized payloads
    if (!hasLarge) {
      if (driver === "SESSION_STORAGE") {
        storage.clearSession("LOCAL_STORAGE");
      }
      storage.writeSession({ ...nextSession, origin: targetOrigin, storageDriver: driver }, driver);
    }

    const updatedList = upsertViewInList(currentSessions, nextSession);
    storage.writeViews(updatedList);
    applyLocalState(nextSession, updatedList, domOptions);

    const compacted = await compactAndPersist(nextSession);
    const compactedList = upsertViewInList(currentSessions, compacted);
    storage.writeViews(compactedList);
    currentSession = compacted;
    currentSessions = compactedList;
  }

  function applyBypass(livePreviewBypass: boolean): void {
    const base = currentSession ?? createDefaultSession(targetOrigin);
    const next: ActiveSessionSnapshot = {
      ...base,
      enabled: true,
      livePreviewBypass,
      updatedAt: new Date().toISOString(),
    };
    if (livePreviewBypass) {
      ensureDomEngine()?.restore();
    }
    void persistAndApply(next);
  }

  async function importEdits(payload: PreviewImportPayload): Promise<void> {
    const base = currentSession ?? createDefaultSession(targetOrigin, payload.sessionName || "My View");
    let working: ActiveSessionSnapshot = {
      ...base,
      origin: targetOrigin,
      enabled: true,
      livePreviewBypass: false,
      sessionName:
        payload.sessionName && payload.sessionName.trim()
          ? payload.sessionName.trim()
          : base.sessionName || "My View",
      version: (base.version ?? 1) + 1,
      updatedAt: new Date().toISOString(),
      rules: payload.merge ? [...base.rules] : [],
    };

    payload.rules.forEach((rawRule, index) => {
      const normalized = normalizeImportedRule(rawRule, working.sessionId, index);
      if (payload.merge) {
        working = upsertRuleInSession(working, normalized);
      } else {
        working = {
          ...working,
          rules: [...working.rules, normalized],
        };
      }
    });

    working.livePreviewBypass = false;
    working.enabled = true;
    await persistAndApply(working, { swapApiPreviewOnEnable: true });
  }

  async function resetAllEdits(): Promise<void> {
    const prevRules = currentSession?.rules ?? [];
    for (const rule of prevRules) {
      if (rule.enabled && !currentSession?.livePreviewBypass) {
        applyRulePreviewSwap(document, rule, false);
      }
      void deleteLargePayload(rule.id);
    }
    ensureDomEngine()?.restore();
    restoreOriginalDom(document);

    const base = currentSession ?? createDefaultSession(targetOrigin);
    const cleared: ActiveSessionSnapshot = {
      ...base,
      origin: targetOrigin,
      enabled: true,
      livePreviewBypass: false,
      rules: [],
      version: (base.version ?? 1) + 1,
      updatedAt: new Date().toISOString(),
    };

    if (shareToken) {
      markShareCleared(shareToken, window);
      storage.clearSession();
      storage.writeViews([]);
      applyLocalState(cleared, []);
      return;
    }

    await persistAndApply(cleared);
  }

  if (enablePreviewBridge) {
    const parentOrigin =
      typeof window.__RESPLAYER_PREVIEW_PARENT_ORIGIN__ === "string" &&
      window.__RESPLAYER_PREVIEW_PARENT_ORIGIN__.trim()
        ? window.__RESPLAYER_PREVIEW_PARENT_ORIGIN__.trim()
        : "*";

    previewBridge = createPreviewBridge({
      getState: () => ({
        targetOrigin,
        session: currentSession,
        editMode,
        drawerOpen,
      }),
      setEditMode(active) {
        editMode = active;
        hud?.setEditMode(active);
      },
      setBypass(livePreviewBypass) {
        applyBypass(livePreviewBypass);
      },
      setDrawerOpen(open) {
        drawerOpen = open;
        hud?.setDrawerOpen(open);
      },
      importEdits,
      resetAll: resetAllEdits,
      postMessage(message, postTargetOrigin) {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage(message, postTargetOrigin);
        }
      },
      expectedSource: hasParentFrame ? window.parent : undefined,
      parentOrigin,
    });

    window.addEventListener("message", (event: MessageEvent) => {
      void previewBridge?.handleMessage(event.data, event.source);
    });
  }

  function mountWhenReady(): void {
    if (!isTopFrame && !isPreviewMode) return;

    const mount = () => {
      // Do not mount a duplicate HUD if browser extension already mounted #resplayer-hud-root
      if (hud) {
        hud.ensureMounted();
        return;
      }
      if (document.getElementById(HUD_HOST_ID)) {
        return;
      }

      // Apply initial DOM patches immediately. On shared snapshots (including captured HTML
      // pages with no API fetch), also activate JSON_PATCH/FULL_REPLACE preview swap pairs.
      // Regular SSR pages keep swapApiPreviewOnEnable false to avoid hydration mismatches.
      ensureDomEngine()?.updateSession(
        currentSession,
        hasInitialSnapshotEdits ? { swapApiPreviewOnEnable: true } : undefined
      );

      hud = mountHud(
        {
          onToggleBypass(livePreviewBypass) {
            applyBypass(livePreviewBypass);
          },

          onSwitchView(sessionId) {
            const found = currentSessions.find((s) => s.sessionId === sessionId);
            if (!found) return;
            storage.writeSession(found, found.storageDriver ?? "LOCAL_STORAGE");
            applyLocalState(found, currentSessions);
          },

          onCreateView(name) {
            const created = createDefaultSession(targetOrigin, name);
            void persistAndApply(created);
          },

          onOpenStudio() {
            const target = targetOrigin.includes("localhost:3000")
              ? targetOrigin
              : DEFAULT_STUDIO_URL;
            window.open(target, "_blank", "noopener,noreferrer");
          },

          async onFindAutoTrace(clickedText) {
            return findValueInResponses(clickedText);
          },

          async onSaveEdit({ element, originalText, newText, lockFullReplace, matches }) {
            const prevSession = currentSession
              ? (structuredClone(currentSession) as ActiveSessionSnapshot)
              : createDefaultSession(targetOrigin);

            const workingSession = currentSession
              ? (structuredClone(currentSession) as ActiveSessionSnapshot)
              : createDefaultSession(targetOrigin);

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

            applyOptimisticElementText(element, newText);
            await persistAndApply(nextSession);

            return {
              source: built.source,
              undo: () => {
                if (element.textContent !== originalText) {
                  element.textContent = originalText;
                }
                void persistAndApply(prevSession);
              },
            };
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
                await persistAndApply(nextSession);
              }
            }

            restoreOriginalDom(document);
            if (element.textContent !== originalText) {
              element.textContent = originalText;
            }

            return {
              undo: () => {
                if (prevSession) {
                  void persistAndApply(prevSession);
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
            void persistAndApply(nextSession);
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
            void persistAndApply(nextSession);
            return {
              undo: () => {
                if (targetRule && !prevSession.livePreviewBypass) {
                  applyRulePreviewSwap(document, targetRule, targetRule.enabled);
                }
                void persistAndApply(prevSession);
              },
            };
          },

          onSetStorageDriver(driver: StorageDriver) {
            const base = currentSession ?? createDefaultSession(targetOrigin);
            if (driver === "SESSION_STORAGE") {
              storage.clearSession("LOCAL_STORAGE");
            } else {
              storage.clearSession("SESSION_STORAGE");
            }
            const nextSession: ActiveSessionSnapshot = {
              ...base,
              storageDriver: driver,
              updatedAt: new Date().toISOString(),
            };
            void persistAndApply(nextSession);
          },

          async onCloudSync(opts) {
            const outcome = await syncOriginWithCloud({
              apiUrl: opts?.apiUrl,
              email: opts?.email,
              password: opts?.password,
              targetOrigin,
              localSession: currentSession,
              localSessions: currentSessions,
              existingAuth: storedCloudAuth,
              deviceName: "RespLayer In-Page Userscript",
            });

            if (outcome.auth !== undefined) {
              storedCloudAuth = outcome.auth;
              cloudSyncEmail = outcome.auth?.email ?? null;
              writeStoredCloudAuth(targetOrigin, storedCloudAuth);
            }

            if (outcome.ok && outcome.activeSession && outcome.sessions) {
              currentSessions = outcome.sessions;
              storage.writeViews(outcome.sessions);
              await persistAndApply(outcome.activeSession, { swapApiPreviewOnEnable: true });
            } else {
              hud?.update({
                activeSession: currentSession,
                sessions: currentSessions,
                theme: currentTheme,
                hideStudioButton: true,
                cloudSyncEmail,
              });
            }

            return {
              ok: outcome.ok,
              message: outcome.message,
              syncedEmail: outcome.syncedEmail,
            };
          },

          onEditModeChange(active) {
            editMode = active;
            previewBridge?.emitState();
          },

          onDrawerOpenChange(open) {
            drawerOpen = open;
            previewBridge?.emitState();
          },

          async onCreateShareLink({ includeSnapshot }) {
            const pageUrl =
              previewOrigin && initialEdits?.targetUrl
                ? initialEdits.targetUrl
                : previewOrigin
                  ? `${previewOrigin}/`
                  : window.location.href;
            const capturedHtml = includeSnapshot
              ? captureSanitizedPageSnapshot(document, pageUrl)
              : undefined;
            const apiUrl = previewProxyBase ? window.location.origin : DEFAULT_API_URL;
            return createShareLink({
              studioUrl: DEFAULT_STUDIO_URL,
              apiUrl,
              pageUrl,
              origin: targetOrigin,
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
          hideStudioButton: true,
          cloudSyncEmail,
        }
      );

      // Broadcast initial state on HUD mount so parent /open/ toolbar syncs immediately
      previewBridge?.emitState();
    };

    if (document.readyState !== "loading" && document.documentElement) {
      mount();
    } else {
      document.addEventListener("DOMContentLoaded", mount, { once: true });
    }
    window.addEventListener("load", () => hud?.ensureMounted(), { once: true });
  }

  mountWhenReady();
}

bootstrapUserscript();
