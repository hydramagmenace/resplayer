import { redactSecrets, type ActiveSessionSnapshot, type SerializedOverrideRule } from "@resplayer/shared";
import { removeRuleFromSession, upsertRuleInSession } from "../shared/rule-builder";
import { createShareLink } from "../shared/share-link";
import {
  countActiveEdits,
  countEnabledRules,
  createDefaultSession,
  DEFAULT_EXTENSION_SETTINGS,
  deriveFriendlySiteLabel,
  EXT_STATE_KEY,
  isAllowedStudioOrigin,
  type BackgroundRequest,
  type BackgroundResponse,
  type CloudSyncResult,
  type CreateShareLinkActionPayload,
  type CreateViewPayload,
  type DeleteRulePayload,
  type DeleteViewPayload,
  type ExtensionOriginRecord,
  type ExtensionSettings,
  type ExtensionStoreState,
  type ImportSnapshotPayload,
  type OpenStudioPayload,
  type SaveSessionPayload,
  type SetStorageDriverPayload,
  type SwitchViewPayload,
  type ToggleBypassPayload,
  type ToggleRulePayload,
  type UpsertRulePayload,
} from "../shared/types";

const AMBER_BADGE = "#D97706";
const EMERALD_BADGE = "#059669";

async function readStore(): Promise<ExtensionStoreState> {
  const result = await chrome.storage.local.get(EXT_STATE_KEY);
  const raw = result[EXT_STATE_KEY] as Partial<ExtensionStoreState> | undefined;
  return {
    origins: raw?.origins ?? {},
    settings: {
      ...DEFAULT_EXTENSION_SETTINGS,
      ...(raw?.settings ?? {}),
    },
  };
}

async function writeStore(state: ExtensionStoreState): Promise<void> {
  await chrome.storage.local.set({ [EXT_STATE_KEY]: state });
}

function getActiveSession(record: ExtensionOriginRecord | undefined): ActiveSessionSnapshot | null {
  if (!record || record.sessions.length === 0) return null;
  return (
    record.sessions.find((s) => s.sessionId === record.activeSessionId) ??
    record.sessions[0] ??
    null
  );
}

function ensureOriginRecord(
  store: ExtensionStoreState,
  origin: string,
  label?: string,
  faviconUrl?: string | null
): ExtensionOriginRecord {
  const existing = store.origins[origin];
  if (existing) {
    if (label) existing.label = label;
    if (faviconUrl !== undefined && faviconUrl !== null) {
      existing.faviconUrl = faviconUrl;
    }
    return existing;
  }

  const initialSession = createDefaultSession(origin, "My View");
  const created: ExtensionOriginRecord = {
    origin,
    label: label || deriveFriendlySiteLabel(origin),
    faviconUrl: faviconUrl ?? null,
    activeSessionId: initialSession.sessionId,
    sessions: [initialSession],
    updatedAt: new Date().toISOString(),
  };
  store.origins[origin] = created;
  return created;
}

function extractOrigin(url?: string): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

async function updateBadgeForTab(tabId: number, url?: string): Promise<void> {
  const origin = extractOrigin(url);
  if (!origin) {
    await chrome.action.setBadgeText({ tabId, text: "" });
    return;
  }

  const store = await readStore();
  const record = store.origins[origin];
  const active = getActiveSession(record);

  if (!active) {
    await chrome.action.setBadgeText({ tabId, text: "" });
    return;
  }

  const activeCount = countActiveEdits(active);
  const totalEnabled = countEnabledRules(active);

  if (activeCount > 0) {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: AMBER_BADGE });
    await chrome.action.setBadgeText({ tabId, text: activeCount > 99 ? "99+" : String(activeCount) });
    return;
  }

  if (active.livePreviewBypass && totalEnabled > 0) {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: EMERALD_BADGE });
    await chrome.action.setBadgeText({ tabId, text: "•" });
    return;
  }

  await chrome.action.setBadgeText({ tabId, text: "" });
}

async function refreshBadgesForOrigin(origin: string): Promise<void> {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (tab.id !== undefined && extractOrigin(tab.url) === origin) {
      await updateBadgeForTab(tab.id, tab.url);
    }
  }
}

async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return tab ?? null;
}

async function handleCloudSync(store: ExtensionStoreState): Promise<BackgroundResponse<CloudSyncResult>> {
  const { apiUrl, accessToken, syncCursor } = store.settings;
  if (!accessToken) {
    return {
      ok: false,
      error: "Sign in to your RespLayer account in Settings or Studio to sync across devices.",
    };
  }

  // Strictly redact secrets (Authorization, Cookie, Set-Cookie, X-API-Key, Bearer/JWT strings)
  // BEFORE any rule payload or header leaves the browser.
  const rulesToSync = Object.values(store.origins).flatMap((record) =>
    record.sessions.flatMap((session) =>
      session.rules.map((rule) => {
        const redactedHeaders = rule.responseHeaders ? redactSecrets(rule.responseHeaders) : null;
        const redactedPayload = rule.inlinePayload !== undefined ? redactSecrets(rule.inlinePayload) : undefined;
        return {
          id: rule.id,
          sessionId: rule.sessionId,
          name: rule.name,
          originalPreview: rule.originalPreview ?? null,
          editedPreview: rule.editedPreview ?? null,
          enabled: rule.enabled,
          priority: rule.priority,
          mode: rule.mode,
          matchType: rule.matchType,
          urlPattern: rule.urlPattern,
          httpMethod: rule.httpMethod,
          graphqlOperation: rule.graphqlOperation ?? null,
          statusCode: rule.statusCode,
          responseHeaders: redactedHeaders,
          payload: redactedPayload,
          latencyMs: rule.latencyMs ?? 0,
          domSelector: rule.domSelector ?? null,
          domPatch: rule.domPatch ?? null,
          version: rule.version ?? 1,
        };
      })
    )
  );

  try {
    const res = await fetch(`${apiUrl.replace(/\/$/, "")}/api/v1/sync/delta`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        cursor: syncCursor ?? null,
        rules: rulesToSync,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      return {
        ok: false,
        error: `Cloud sync failed (${res.status})${errBody ? `: ${errBody.slice(0, 120)}` : ""}`,
      };
    }

    const data = (await res.json()) as {
      cursor?: string;
      appliedSessions?: unknown[];
      appliedRules?: unknown[];
      conflicts?: unknown[];
    };

    const syncedAt = new Date().toISOString();
    store.settings.lastSyncAt = syncedAt;
    if (data.cursor) store.settings.syncCursor = data.cursor;
    await writeStore(store);

    return {
      ok: true,
      data: {
        syncedAt,
        appliedSessions: data.appliedSessions?.length ?? 0,
        appliedRules: data.appliedRules?.length ?? 0,
        conflicts: data.conflicts?.length ?? 0,
        message:
          (data.conflicts?.length ?? 0) > 0
            ? `Synced with ${data.conflicts?.length} conflict(s) to review.`
            : "All saved views synced securely.",
      },
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not reach RespLayer Cloud API.",
    };
  }
}

async function handleMessage(
  request: BackgroundRequest,
  sender: chrome.runtime.MessageSender
): Promise<BackgroundResponse> {
  const store = await readStore();
  const action = request.action;

  switch (action) {
    case "PING": {
      return {
        ok: true,
        data: {
          connected: true,
          version: chrome.runtime.getManifest().version,
          extensionId: chrome.runtime.id,
          studioUrl: store.settings.studioUrl,
        },
      };
    }

    case "GET_ALL_STATE": {
      const activeTab = await getActiveTab();
      return {
        ok: true,
        data: {
          origins: store.origins,
          settings: store.settings,
          activeOrigin: extractOrigin(activeTab?.url) ?? null,
        },
      };
    }

    case "GET_ORIGIN_STATE": {
      const payload = (request.payload ?? {}) as { origin?: string };
      const origin = payload.origin || extractOrigin(sender.tab?.url) || extractOrigin((await getActiveTab())?.url);
      if (!origin) {
        return {
          ok: true,
          data: { origin: "", originRecord: null, activeSession: null, settings: store.settings },
        };
      }
      const record = store.origins[origin] ?? null;
      return {
        ok: true,
        data: {
          origin,
          originRecord: record,
          activeSession: getActiveSession(record ?? undefined),
          settings: store.settings,
        },
      };
    }

    case "SAVE_SESSION": {
      const payload = request.payload as SaveSessionPayload;
      if (!payload?.origin || !payload.session) {
        return { ok: false, error: "origin and session are required" };
      }
      const record = ensureOriginRecord(
        store,
        payload.origin,
        payload.label,
        payload.faviconUrl
      );
      const idx = record.sessions.findIndex((s) => s.sessionId === payload.session.sessionId);
      const savedSession: ActiveSessionSnapshot = {
        ...payload.session,
        origin: payload.origin,
        updatedAt: new Date().toISOString(),
      };
      if (idx >= 0) {
        record.sessions[idx] = savedSession;
      } else {
        record.sessions.push(savedSession);
      }
      record.activeSessionId = savedSession.sessionId;
      record.updatedAt = new Date().toISOString();

      await writeStore(store);
      await refreshBadgesForOrigin(payload.origin);
      return { ok: true, data: { originRecord: record, activeSession: savedSession } };
    }

    case "DELETE_ORIGIN": {
      const payload = request.payload as { origin: string };
      if (!payload?.origin) return { ok: false, error: "origin required" };
      delete store.origins[payload.origin];
      await writeStore(store);
      await refreshBadgesForOrigin(payload.origin);
      return { ok: true, data: { deleted: payload.origin } };
    }

    case "TOGGLE_BYPASS": {
      const payload = request.payload as ToggleBypassPayload;
      if (!payload?.origin) return { ok: false, error: "origin required" };
      const record = ensureOriginRecord(store, payload.origin);
      const active = getActiveSession(record);
      if (!active) return { ok: false, error: "No active session" };
      active.livePreviewBypass = Boolean(payload.livePreviewBypass);
      active.updatedAt = new Date().toISOString();
      record.updatedAt = new Date().toISOString();
      await writeStore(store);
      await refreshBadgesForOrigin(payload.origin);
      return { ok: true, data: { activeSession: active, originRecord: record } };
    }

    case "UPSERT_RULE": {
      const payload = request.payload as UpsertRulePayload;
      if (!payload?.origin || !payload.rule) {
        return { ok: false, error: "origin and rule required" };
      }
      const record = ensureOriginRecord(store, payload.origin);
      const active = getActiveSession(record) ?? createDefaultSession(payload.origin);
      const updated = upsertRuleInSession(active, payload.rule);
      const idx = record.sessions.findIndex((s) => s.sessionId === active.sessionId);
      if (idx >= 0) record.sessions[idx] = updated;
      else record.sessions.push(updated);
      record.activeSessionId = updated.sessionId;
      record.updatedAt = new Date().toISOString();
      await writeStore(store);
      await refreshBadgesForOrigin(payload.origin);
      return { ok: true, data: { activeSession: updated, originRecord: record } };
    }

    case "DELETE_RULE": {
      const payload = request.payload as DeleteRulePayload;
      if (!payload?.origin || !payload.ruleId) {
        return { ok: false, error: "origin and ruleId required" };
      }
      const record = store.origins[payload.origin];
      const active = getActiveSession(record);
      if (!record || !active) return { ok: false, error: "Session not found" };
      const updated = removeRuleFromSession(active, payload.ruleId);
      const idx = record.sessions.findIndex((s) => s.sessionId === active.sessionId);
      if (idx >= 0) record.sessions[idx] = updated;
      record.updatedAt = new Date().toISOString();
      await writeStore(store);
      await refreshBadgesForOrigin(payload.origin);
      return { ok: true, data: { activeSession: updated, originRecord: record } };
    }

    case "TOGGLE_RULE": {
      const payload = request.payload as ToggleRulePayload;
      const record = store.origins[payload.origin];
      const active = getActiveSession(record);
      if (!record || !active) return { ok: false, error: "Session not found" };
      active.rules = active.rules.map((r) =>
        r.id === payload.ruleId
          ? { ...r, enabled: Boolean(payload.enabled), updatedAt: new Date().toISOString() }
          : r
      );
      active.version = (active.version ?? 1) + 1;
      active.updatedAt = new Date().toISOString();
      record.updatedAt = new Date().toISOString();
      await writeStore(store);
      await refreshBadgesForOrigin(payload.origin);
      return { ok: true, data: { activeSession: active, originRecord: record } };
    }

    case "CREATE_VIEW": {
      const payload = request.payload as CreateViewPayload;
      if (!payload?.origin || !payload.name?.trim()) {
        return { ok: false, error: "origin and view name required" };
      }
      const record = ensureOriginRecord(store, payload.origin);
      const next = createDefaultSession(payload.origin, payload.name.trim());
      record.sessions.push(next);
      record.activeSessionId = next.sessionId;
      record.updatedAt = new Date().toISOString();
      await writeStore(store);
      await refreshBadgesForOrigin(payload.origin);
      return { ok: true, data: { activeSession: next, originRecord: record } };
    }

    case "SWITCH_VIEW": {
      const payload = request.payload as SwitchViewPayload;
      const record = store.origins[payload.origin];
      if (!record) return { ok: false, error: "Origin not found" };
      const target = record.sessions.find((s) => s.sessionId === payload.sessionId);
      if (!target) return { ok: false, error: "Saved View not found" };
      record.activeSessionId = target.sessionId;
      record.updatedAt = new Date().toISOString();
      await writeStore(store);
      await refreshBadgesForOrigin(payload.origin);
      return { ok: true, data: { activeSession: target, originRecord: record } };
    }

    case "DELETE_VIEW": {
      const payload = request.payload as DeleteViewPayload;
      const record = store.origins[payload.origin];
      if (!record) return { ok: false, error: "Origin not found" };
      record.sessions = record.sessions.filter((s) => s.sessionId !== payload.sessionId);
      if (record.sessions.length === 0) {
        const fresh = createDefaultSession(payload.origin, "My View");
        record.sessions.push(fresh);
        record.activeSessionId = fresh.sessionId;
      } else if (record.activeSessionId === payload.sessionId) {
        record.activeSessionId = record.sessions[0]!.sessionId;
      }
      record.updatedAt = new Date().toISOString();
      await writeStore(store);
      await refreshBadgesForOrigin(payload.origin);
      return {
        ok: true,
        data: { activeSession: getActiveSession(record), originRecord: record },
      };
    }

    case "SET_STORAGE_DRIVER": {
      const payload = request.payload as SetStorageDriverPayload;
      const record = ensureOriginRecord(store, payload.origin);
      const active = getActiveSession(record);
      if (!active) return { ok: false, error: "No active session" };
      active.storageDriver = payload.storageDriver;
      active.updatedAt = new Date().toISOString();
      await writeStore(store);
      return { ok: true, data: { activeSession: active, originRecord: record } };
    }

    case "IMPORT_SNAPSHOT": {
      const payload = request.payload as ImportSnapshotPayload;
      const snap = payload?.snapshot;
      if (!snap || !Array.isArray(snap.frozenRules)) {
        return { ok: false, error: "Invalid snapshot data" };
      }
      const targetOrigin = payload.origin || snap.origin || extractOrigin(sender.tab?.url);
      if (!targetOrigin) {
        return { ok: false, error: "Target website origin missing" };
      }
      const record = ensureOriginRecord(store, targetOrigin, snap.originLabel ?? undefined);
      const imported = createDefaultSession(targetOrigin, snap.title || "Imported View");
      imported.rules = snap.frozenRules.map((rule: SerializedOverrideRule) => ({
        ...rule,
        sessionId: imported.sessionId,
      }));
      record.sessions.push(imported);
      record.activeSessionId = imported.sessionId;
      record.updatedAt = new Date().toISOString();
      await writeStore(store);
      await refreshBadgesForOrigin(targetOrigin);
      return { ok: true, data: { activeSession: imported, originRecord: record } };
    }

    case "SAVE_SETTINGS": {
      const patch = (request.payload ?? {}) as Partial<ExtensionSettings>;
      store.settings = { ...store.settings, ...patch };
      await writeStore(store);
      return { ok: true, data: { settings: store.settings } };
    }

    case "SYNC_CLOUD": {
      return handleCloudSync(store);
    }

    case "OPEN_STUDIO": {
      const payload = (request.payload ?? {}) as OpenStudioPayload;
      const base = store.settings.studioUrl.replace(/\/$/, "");
      let url = base;
      if (payload.path) {
        url = `${base}${payload.path.startsWith("/") ? payload.path : `/${payload.path}`}`;
      } else if (payload.origin) {
        const params = new URLSearchParams({ origin: payload.origin });
        if (payload.sessionId) params.set("view", payload.sessionId);
        url = `${base}/site/?${params.toString()}`;
      }
      await chrome.tabs.create({ url });
      return { ok: true, data: { url } };
    }

    case "OPEN_SIDEPANEL": {
      const tabId = sender.tab?.id ?? (await getActiveTab())?.id;
      if (tabId !== undefined && chrome.sidePanel?.open) {
        await chrome.sidePanel.open({ tabId });
        return { ok: true, data: { opened: true } };
      }
      return { ok: false, error: "Side panel is not available on this tab" };
    }

    case "TOGGLE_EDIT_MODE": {
      const tab = await getActiveTab();
      if (tab?.id === undefined) return { ok: false, error: "No active tab" };
      const active = Boolean((request.payload as { active?: boolean })?.active ?? true);
      await chrome.tabs.sendMessage(tab.id, { action: "TOGGLE_EDIT_MODE", active });
      return { ok: true, data: { active } };
    }

    case "GET_RECENT_TRACES": {
      const tab = await getActiveTab();
      if (tab?.id === undefined) return { ok: true, data: { traces: [] } };
      try {
        const resp = (await chrome.tabs.sendMessage(tab.id, {
          action: "GET_RECENT_TRACES",
        })) as BackgroundResponse;
        return resp ?? { ok: true, data: { traces: [] } };
      } catch {
        return { ok: true, data: { traces: [] } };
      }
    }

    case "CAPTURE_PAGE_SNAPSHOT": {
      const tab = await getActiveTab();
      if (tab?.id === undefined) {
        return { ok: false, error: "No active tab" };
      }
      try {
        const resp = (await chrome.tabs.sendMessage(tab.id, {
          action: "CAPTURE_PAGE_SNAPSHOT",
        })) as BackgroundResponse<{ html: string; pageUrl: string }>;
        return resp ?? { ok: false, error: "Could not capture page snapshot" };
      } catch {
        return { ok: false, error: "Could not access active tab" };
      }
    }

    case "CREATE_SHARE_LINK": {
      const payload = (request.payload ?? {}) as CreateShareLinkActionPayload;
      const activeTab = sender.tab ?? (await getActiveTab());
      const pageUrl =
        payload.pageUrl || activeTab?.url || payload.origin || "";
      const origin =
        payload.origin || extractOrigin(pageUrl) || extractOrigin(activeTab?.url) || "";
      if (!origin) {
        return { ok: false, error: "Open a regular website to share a link." };
      }
      const record = store.origins[origin];
      const active = getActiveSession(record);
      const result = await createShareLink({
        studioUrl: store.settings.studioUrl,
        apiUrl: store.settings.apiUrl,
        pageUrl: pageUrl || origin,
        origin,
        session: active,
        includeSnapshot: Boolean(payload.includeSnapshot),
        capturedHtml: payload.capturedHtml,
      });
      return { ok: true, data: result };
    }

    default:
      return { ok: false, error: `Unknown action: ${String(action)}` };
  }
}

// Internal messaging (content scripts, side panel, popup)
chrome.runtime.onMessage.addListener(
  (request: BackgroundRequest, sender, sendResponse) => {
    if (!request || typeof request !== "object" || !request.action) {
      return false;
    }
    void handleMessage(request, sender).then(sendResponse);
    return true;
  }
);

// External messaging from Studio origins matching externally_connectable
chrome.runtime.onMessageExternal?.addListener(
  (request: BackgroundRequest, sender, sendResponse) => {
    const senderOrigin = extractOrigin(sender.url ?? sender.origin);
    if (!senderOrigin || !isAllowedStudioOrigin(senderOrigin)) {
      sendResponse({ ok: false, error: "Unauthorized external origin" });
      return false;
    }
    if (!request || typeof request !== "object" || !request.action) {
      sendResponse({ ok: false, error: "Invalid request" });
      return false;
    }
    void handleMessage(request, sender).then(sendResponse);
    return true;
  }
);

// Keep toolbar action badge accurate on tab switch & navigation
chrome.tabs.onActivated.addListener(({ tabId }) => {
  void chrome.tabs.get(tabId).then(
    (tab) => updateBadgeForTab(tabId, tab.url),
    () => {}
  );
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url || changeInfo.status === "complete") {
    void updateBadgeForTab(tabId, changeInfo.url ?? tab.url);
  }
});

chrome.runtime.onInstalled.addListener(() => {
  void chrome.tabs.query({}).then((tabs) => {
    for (const tab of tabs) {
      if (tab.id !== undefined) {
        void updateBadgeForTab(tab.id, tab.url);
      }
    }
  });
});
