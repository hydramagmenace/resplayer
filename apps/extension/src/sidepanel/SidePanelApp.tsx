import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  CloudUpload,
  Copy,
  ExternalLink,
  Lock,
  MessageCircle,
  Moon,
  MousePointerClick,
  Plus,
  RefreshCw,
  Share2,
  Sun,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import {
  VOCABULARY,
  type ActiveSessionSnapshot,
  type AutoTraceEntry,
  type MatchType,
  type OverrideMode,
  type SerializedOverrideRule,
  type StorageDriver,
} from "@resplayer/shared";
import {
  countActiveEdits,
  DEFAULT_EXTENSION_SETTINGS,
  deriveFriendlySiteLabel,
  EXT_STATE_KEY,
  type BackgroundAction,
  type BackgroundResponse,
  type CloudSyncResult,
  type ExtensionOriginRecord,
  type ExtensionSettings,
  type OriginStatePayload,
  type RecentTracesData,
  type ShareLinkActionResult,
} from "../shared/types";

function sendBg<T = unknown>(
  action: BackgroundAction,
  payload?: unknown
): Promise<BackgroundResponse<T>> {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ action, payload }, (resp: BackgroundResponse<T>) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
        return;
      }
      resolve(resp ?? { ok: false, error: "Empty response" });
    });
  });
}

interface UndoItem {
  label: string;
  rule: SerializedOverrideRule;
}

export function SidePanelApp(): React.ReactElement {
  const [origin, setOrigin] = useState("");
  const [record, setRecord] = useState<ExtensionOriginRecord | null>(null);
  const [session, setSession] = useState<ActiveSessionSnapshot | null>(null);
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_EXTENSION_SETTINGS);
  const [tab, setTab] = useState<"edits" | "advanced">("edits");
  const [creatingView, setCreatingView] = useState(false);
  const [newViewName, setNewViewName] = useState("");
  const [undoItem, setUndoItem] = useState<UndoItem | null>(null);
  const [syncMessage, setSyncMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [includeSnapshot, setIncludeSnapshot] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [shareResult, setShareResult] = useState<(ShareLinkActionResult & { includeSnapshot: boolean }) | null>(null);

  // Advanced Mode state
  const [traces, setTraces] = useState<AutoTraceEntry[]>([]);
  const [advName, setAdvName] = useState("Custom API Edit");
  const [advPattern, setAdvPattern] = useState("/api/*");
  const [advMatchType, setAdvMatchType] = useState<MatchType>("GLOB");
  const [advMethod, setAdvMethod] = useState("GET");
  const [advMode, setAdvMode] = useState<OverrideMode>("FULL_REPLACE");
  const [advStatus, setAdvStatus] = useState("200");
  const [advLatency, setAdvLatency] = useState("0");
  const [advPayload, setAdvPayload] = useState('{\n  "example": true\n}');
  const [advError, setAdvError] = useState<string | null>(null);

  const loadState = useCallback(async () => {
    const res = await sendBg<OriginStatePayload>("GET_ORIGIN_STATE");
    if (res.ok && res.data) {
      setOrigin(res.data.origin);
      setRecord(res.data.originRecord);
      setSession(res.data.activeSession);
      setSettings(res.data.settings);
      document.documentElement.setAttribute("data-theme", res.data.settings.theme);
    }
  }, []);

  const loadTraces = useCallback(async () => {
    const res = await sendBg<RecentTracesData>("GET_RECENT_TRACES");
    if (res.ok && res.data) {
      setTraces(res.data.traces ?? []);
    }
  }, []);

  useEffect(() => {
    void loadState();

    const onStorageChange = (
      changes: Record<string, chrome.storage.StorageChange>,
      area: string
    ) => {
      if (area === "local" && changes[EXT_STATE_KEY]) {
        void loadState();
      }
    };
    const onTabActivated = () => {
      void loadState();
    };
    const onTabUpdated = (_tabId: number, info: chrome.tabs.TabChangeInfo) => {
      if (info.url || info.status === "complete") {
        void loadState();
      }
    };

    chrome.storage.onChanged.addListener(onStorageChange);
    chrome.tabs.onActivated.addListener(onTabActivated);
    chrome.tabs.onUpdated.addListener(onTabUpdated);
    return () => {
      chrome.storage.onChanged.removeListener(onStorageChange);
      chrome.tabs.onActivated.removeListener(onTabActivated);
      chrome.tabs.onUpdated.removeListener(onTabUpdated);
    };
  }, [loadState]);

  useEffect(() => {
    if (tab === "advanced" && settings.advancedMode) {
      void loadTraces();
    }
  }, [tab, settings.advancedMode, loadTraces]);

  const activeCount = countActiveEdits(session);
  const isBypass = Boolean(session?.livePreviewBypass);
  const siteLabel = record?.label || (origin ? deriveFriendlySiteLabel(origin) : "No site selected");

  const handleToggleBypass = async (livePreviewBypass: boolean) => {
    if (!origin) return;
    await sendBg("TOGGLE_BYPASS", { origin, livePreviewBypass });
    await loadState();
  };

  const handleToggleRule = async (ruleId: string, enabled: boolean) => {
    if (!origin) return;
    await sendBg("TOGGLE_RULE", { origin, ruleId, enabled });
    await loadState();
  };

  const handleDeleteRule = async (rule: SerializedOverrideRule) => {
    if (!origin) return;
    setUndoItem({ label: rule.name, rule });
    await sendBg("DELETE_RULE", { origin, ruleId: rule.id });
    await loadState();
  };

  const handleUndoDelete = async () => {
    if (!origin || !undoItem) return;
    await sendBg("UPSERT_RULE", { origin, rule: undoItem.rule });
    setUndoItem(null);
    await loadState();
  };

  const handleCreateView = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!origin || !newViewName.trim()) return;
    await sendBg("CREATE_VIEW", { origin, name: newViewName.trim() });
    setNewViewName("");
    setCreatingView(false);
    await loadState();
  };

  const handleSwitchView = async (sessionId: string) => {
    if (!origin) return;
    await sendBg("SWITCH_VIEW", { origin, sessionId });
    await loadState();
  };

  const handleStorageDriver = async (storageDriver: StorageDriver) => {
    if (!origin) return;
    await sendBg("SET_STORAGE_DRIVER", { origin, storageDriver });
    await loadState();
  };

  const handleToggleTheme = async () => {
    const next = settings.theme === "dark" ? "light" : "dark";
    await sendBg("SAVE_SETTINGS", { theme: next });
    await loadState();
  };

  const handleToggleAdvanced = async () => {
    const next = !settings.advancedMode;
    await sendBg("SAVE_SETTINGS", { advancedMode: next });
    if (!next) setTab("edits");
    await loadState();
  };

  const handleCloudSync = async () => {
    setSyncing(true);
    setSyncMessage(null);
    const res = await sendBg<CloudSyncResult>("SYNC_CLOUD");
    setSyncing(false);
    if (res.ok && res.data) {
      setSyncMessage({ tone: "ok", text: res.data.message });
    } else {
      setSyncMessage({ tone: "err", text: res.error ?? "Cloud sync failed." });
    }
  };

  const ensureShareLink = async (): Promise<ShareLinkActionResult | null> => {
    if (!origin) return null;
    if (shareResult && shareResult.includeSnapshot === includeSnapshot) {
      return shareResult;
    }
    setShareBusy(true);
    setShareStatus(null);
    let capturedHtml: string | undefined;
    let pageUrl: string | undefined;
    if (includeSnapshot) {
      const snap = await sendBg<{ html: string; pageUrl: string }>("CAPTURE_PAGE_SNAPSHOT");
      if (snap.ok && snap.data) {
        capturedHtml = snap.data.html;
        pageUrl = snap.data.pageUrl;
      }
    }
    const res = await sendBg<ShareLinkActionResult>("CREATE_SHARE_LINK", {
      origin,
      pageUrl,
      includeSnapshot,
      capturedHtml,
    });
    setShareBusy(false);
    if (!res.ok || !res.data) {
      setShareStatus(res.error || "Could not create share link.");
      return null;
    }
    setShareResult({ includeSnapshot, ...res.data });
    return res.data;
  };

  const handleCopyShareLink = async () => {
    const result = await ensureShareLink();
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.shareUrl);
      setShareStatus(
        result.mode === "hosted"
          ? result.hasCapturedHtml
            ? "Short link with snapshot copied."
            : "Short link copied."
          : "Self-contained offline link copied."
      );
    } catch {
      setShareStatus("Link ready below to copy.");
    }
  };

  const handleWhatsappShare = async () => {
    const result = await ensureShareLink();
    if (!result) return;
    window.open(result.whatsappUrl, "_blank", "noopener,noreferrer");
  };

  const handleSaveAdvancedRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!origin) return;
    setAdvError(null);
    let parsedPayload: unknown = undefined;
    if (advMode === "FULL_REPLACE" || advMode === "JSON_PATCH") {
      try {
        parsedPayload = JSON.parse(advPayload);
      } catch (err) {
        setAdvError(err instanceof Error ? err.message : "Invalid JSON payload");
        return;
      }
    }
    const statusCode = Number(advStatus) || 200;
    const latencyMs = Math.max(0, Number(advLatency) || 0);
    const rule: SerializedOverrideRule = {
      id: `rule_adv_${Date.now().toString(36)}`,
      sessionId: session?.sessionId ?? "default",
      name: advName.trim() || `API rule ${advPattern}`,
      originalPreview: "Live response",
      editedPreview: `${advMode} (${statusCode})`,
      enabled: true,
      priority: 100,
      mode: advMode,
      matchType: advMatchType,
      urlPattern: advPattern.trim() || "*",
      httpMethod: advMethod,
      statusCode,
      latencyMs,
      inlinePayload: parsedPayload,
      version: 1,
      updatedAt: new Date().toISOString(),
    };
    await sendBg("UPSERT_RULE", { origin, rule });
    await loadState();
    setTab("edits");
  };

  const selectTrace = (trace: AutoTraceEntry) => {
    try {
      const parsed = new URL(trace.url);
      setAdvPattern(`${parsed.pathname}${parsed.search ? "*" : ""}`);
    } catch {
      setAdvPattern(trace.url);
    }
    setAdvMethod(trace.method || "GET");
    setAdvStatus(String(trace.status || 200));
    setAdvPayload(JSON.stringify(trace.body, null, 2));
    setAdvName(`Override ${trace.method} ${trace.url.split("/").pop() || "API"}`);
  };

  const rules = session?.rules ?? [];
  const sessions = record?.sessions ?? (session ? [session] : []);

  return (
    <div className="sp-shell">
      <header className="sp-header">
        <div className="sp-brand">
          <div className="sp-logo" aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 32 32" fill="none">
              <rect width="32" height="32" rx="7" fill="#0B57D0" />
              <rect x="6.5" y="6.5" width="14" height="14" rx="3.2" fill="#FFFFFF" fillOpacity="0.42" />
              <rect x="10.7" y="10.7" width="15.6" height="15.6" rx="4" fill="#0B57D0" />
              <rect x="11.5" y="11.5" width="14" height="14" rx="3.2" fill="#FFFFFF" />
            </svg>
          </div>
          <div style={{ minWidth: 0 }}>
            <h1 className="sp-title">{siteLabel}</h1>
            <p className="sp-subtitle">{origin || "Open any webpage to start editing"}</p>
          </div>
        </div>
        <button
          type="button"
          className="sp-icon-btn"
          aria-label="Toggle color theme"
          onClick={() => void handleToggleTheme()}
        >
          {settings.theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </header>

      <section className="sp-section">
        <div className="sp-row">
          <span
            className={`rl-badge ${
              isBypass
                ? "rl-badge--original"
                : activeCount > 0
                  ? "rl-badge--edited"
                  : "rl-badge--neutral"
            }`}
          >
            <span className="rl-badge__dot" />
            {isBypass
              ? VOCABULARY.livePreviewBypass
              : activeCount > 0
                ? `${activeCount} ${activeCount === 1 ? "Edit" : "Edits"} Active`
                : "No edits active"}
          </span>
          <button
            type="button"
            className="rl-btn rl-btn--primary rl-btn--sm"
            disabled={!origin}
            onClick={() => void sendBg("TOGGLE_EDIT_MODE", { active: true })}
          >
            <MousePointerClick size={14} />
            {VOCABULARY.editPageCta}
          </button>
        </div>

        <div className="rl-mode-switch" role="group" aria-label="Preview mode" style={{ width: "100%" }}>
          <button
            type="button"
            className={`rl-mode-switch__option ${!isBypass ? "rl-mode-switch__option--active-edited" : ""}`}
            style={{ background: !isBypass ? "var(--bg-surface)" : "transparent", boxShadow: !isBypass ? "0 2px 6px rgba(15,23,42,0.1)" : "none" }}
            onClick={() => void handleToggleBypass(false)}
          >
            {VOCABULARY.activeMode}
          </button>
          <button
            type="button"
            className={`rl-mode-switch__option ${isBypass ? "rl-mode-switch__option--active-original" : ""}`}
            style={{ background: isBypass ? "var(--bg-surface)" : "transparent", boxShadow: isBypass ? "0 2px 6px rgba(15,23,42,0.1)" : "none" }}
            onClick={() => void handleToggleBypass(true)}
          >
            {VOCABULARY.livePreviewBypass}
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div className="sp-row">
            <label className="sp-label" htmlFor="sp-view-select">
              {VOCABULARY.session}
            </label>
            <button
              type="button"
              className="rl-btn rl-btn--ghost rl-btn--sm"
              disabled={!origin}
              onClick={() => setCreatingView((v) => !v)}
            >
              <Plus size={13} /> New View
            </button>
          </div>
          <select
            id="sp-view-select"
            className="sp-select"
            value={session?.sessionId ?? ""}
            disabled={!origin || sessions.length === 0}
            onChange={(e) => void handleSwitchView(e.target.value)}
          >
            {sessions.length === 0 ? (
              <option value="">My View</option>
            ) : (
              sessions.map((s) => (
                <option key={s.sessionId} value={s.sessionId}>
                  {s.sessionName || "Saved View"} ({s.rules.length})
                </option>
              ))
            )}
          </select>

          {creatingView && (
            <form onSubmit={(e) => void handleCreateView(e)} className="sp-row" style={{ marginTop: 4 }}>
              <input
                type="text"
                className="sp-input"
                placeholder="e.g. Client Presentation"
                value={newViewName}
                onChange={(e) => setNewViewName(e.target.value)}
                autoFocus
              />
              <button type="submit" className="rl-btn rl-btn--primary rl-btn--sm">
                Create
              </button>
            </form>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <label className="sp-label" htmlFor="sp-storage-select">
            Where edits are kept
          </label>
          <select
            id="sp-storage-select"
            className="sp-select"
            value={session?.storageDriver === "SESSION_STORAGE" ? "SESSION_STORAGE" : "LOCAL_STORAGE"}
            disabled={!origin}
            onChange={(e) => void handleStorageDriver(e.target.value as StorageDriver)}
          >
            <option value="LOCAL_STORAGE">{VOCABULARY.LOCAL_STORAGE}</option>
            <option value="SESSION_STORAGE">{VOCABULARY.SESSION_STORAGE}</option>
          </select>
        </div>
      </section>

      {settings.advancedMode && (
        <div className="sp-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "edits"}
            className={`sp-tab ${tab === "edits" ? "sp-tab--active" : ""}`}
            onClick={() => setTab("edits")}
          >
            My Edits
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "advanced"}
            className={`sp-tab ${tab === "advanced" ? "sp-tab--active" : ""}`}
            onClick={() => setTab("advanced")}
          >
            Advanced Mode
          </button>
        </div>
      )}

      {tab === "edits" ? (
        <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {undoItem && (
            <div className="sp-section sp-row" style={{ background: "var(--bg-subtle)", padding: "10px 12px" }}>
              <span style={{ fontSize: 12.5 }}>Removed edit</span>
              <div className="sp-row-wrap">
                <button
                  type="button"
                  className="rl-btn rl-btn--secondary rl-btn--sm"
                  onClick={() => void handleUndoDelete()}
                >
                  <Undo2 size={13} /> Undo
                </button>
                <button
                  type="button"
                  className="sp-icon-btn"
                  aria-label="Dismiss undo"
                  onClick={() => setUndoItem(null)}
                >
                  <X size={13} />
                </button>
              </div>
            </div>
          )}

          {rules.length === 0 ? (
            <div className="rl-empty" style={{ padding: "32px 16px" }}>
              <div className="rl-empty__icon">
                <MousePointerClick size={22} />
              </div>
              <h2 className="rl-empty__title">No edits on this page yet</h2>
              <p className="rl-empty__description" style={{ fontSize: 13 }}>
                Click <strong>Edit Page</strong> above, then click any text or number on the website
                to change it right in your browser.
              </p>
            </div>
          ) : (
            rules.map((rule) => (
              <article
                key={rule.id}
                className={`sp-edit-card ${!rule.enabled ? "sp-edit-card--paused" : ""}`}
              >
                <div className="sp-row">
                  <h3 className="sp-edit-name" title={rule.name}>
                    {rule.name}
                  </h3>
                  <div className="sp-row-wrap">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={rule.enabled}
                      aria-label={`Toggle ${rule.name}`}
                      className={`sp-switch ${rule.enabled ? "sp-switch--on" : ""}`}
                      onClick={() => void handleToggleRule(rule.id, !rule.enabled)}
                    >
                      <span className="sp-switch__thumb" />
                    </button>
                    <button
                      type="button"
                      className="sp-icon-btn sp-icon-btn--danger"
                      aria-label={`Reset and delete ${rule.name}`}
                      title={VOCABULARY.resetToOriginal}
                      onClick={() => void handleDeleteRule(rule)}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                {(rule.originalPreview || rule.editedPreview) && (
                  <div className="rl-chip">
                    <span className="rl-chip__before">{rule.originalPreview || "Original"}</span>
                    <span className="rl-chip__arrow" aria-hidden="true">
                      <ArrowRight size={12} />
                    </span>
                    <span className="rl-chip__after">{rule.editedPreview || "Edited"}</span>
                  </div>
                )}

                <div className="sp-row-wrap">
                  {rule.mode === "FULL_REPLACE" && (
                    <span className="rl-badge rl-badge--brand">
                      <Lock size={11} /> Locked
                    </span>
                  )}
                  {rule.mode === "DOM_PATCH" && (
                    <span className="rl-badge rl-badge--neutral">{VOCABULARY.DOM_PATCH}</span>
                  )}
                  {settings.advancedMode && (
                    <span className="sp-code" style={{ color: "var(--text-muted)" }}>
                      {rule.mode} · {rule.httpMethod} {rule.urlPattern}
                    </span>
                  )}
                </div>
              </article>
            ))
          )}
        </section>
      ) : (
        <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="sp-section">
            <div className="sp-row">
              <span className="sp-label">Recent Auto-Trace API calls</span>
              <button
                type="button"
                className="rl-btn rl-btn--ghost rl-btn--sm"
                onClick={() => void loadTraces()}
              >
                <RefreshCw size={12} /> Refresh
              </button>
            </div>
            {traces.length === 0 ? (
              <p className="sp-privacy-note">No JSON calls captured on this tab yet. Reload the page.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 160, overflowY: "auto" }}>
                {traces.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="sp-trace-item"
                    onClick={() => selectTrace(t)}
                  >
                    <span className="sp-trace-method">{t.method}</span>
                    <span className="sp-trace-url" title={t.url}>
                      {t.url}
                    </span>
                    <span className="sp-code" style={{ color: "var(--text-muted)" }}>
                      {t.status}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <form className="sp-section" onSubmit={(e) => void handleSaveAdvancedRule(e)}>
            <span className="sp-label">Create API Rule</span>
            <input
              className="sp-input"
              placeholder="Rule label"
              value={advName}
              onChange={(e) => setAdvName(e.target.value)}
            />
            <div className="sp-grid-2">
              <select
                className="sp-select"
                value={advMatchType}
                onChange={(e) => setAdvMatchType(e.target.value as MatchType)}
              >
                <option value="GLOB">GLOB</option>
                <option value="EXACT">EXACT</option>
                <option value="REGEX">REGEX</option>
                <option value="GRAPHQL_OPERATION">GRAPHQL_OPERATION</option>
              </select>
              <select
                className="sp-select"
                value={advMethod}
                onChange={(e) => setAdvMethod(e.target.value)}
              >
                <option value="ANY">ANY</option>
                <option value="GET">GET</option>
                <option value="POST">POST</option>
                <option value="PUT">PUT</option>
                <option value="PATCH">PATCH</option>
              </select>
            </div>
            <input
              className="sp-input sp-code"
              placeholder="URL pattern e.g. /api/v1/demo/*"
              value={advPattern}
              onChange={(e) => setAdvPattern(e.target.value)}
            />
            <div className="sp-grid-2">
              <select
                className="sp-select"
                value={advMode}
                onChange={(e) => setAdvMode(e.target.value as OverrideMode)}
              >
                <option value="FULL_REPLACE">FULL_REPLACE</option>
                <option value="JSON_PATCH">JSON_PATCH</option>
                <option value="PASS_THROUGH">PASS_THROUGH</option>
              </select>
              <div className="sp-grid-2">
                <input
                  className="sp-input sp-code"
                  type="number"
                  min={100}
                  max={599}
                  aria-label="HTTP status code"
                  value={advStatus}
                  onChange={(e) => setAdvStatus(e.target.value)}
                />
                <input
                  className="sp-input sp-code"
                  type="number"
                  min={0}
                  step={50}
                  aria-label="Latency ms"
                  placeholder="ms"
                  value={advLatency}
                  onChange={(e) => setAdvLatency(e.target.value)}
                />
              </div>
            </div>
            <textarea
              className="sp-textarea"
              value={advPayload}
              onChange={(e) => setAdvPayload(e.target.value)}
              aria-label="JSON payload"
            />
            {advError && <p className="sp-error">{advError}</p>}
            <button type="submit" className="rl-btn rl-btn--primary rl-btn--sm">
              Save Rule
            </button>
          </form>
        </section>
      )}

      <footer className="sp-footer">
        {syncMessage && (
          <p className={syncMessage.tone === "ok" ? "sp-success" : "sp-error"}>
            {syncMessage.text}
          </p>
        )}

        <div className="sp-row">
          <button
            type="button"
            className="rl-btn rl-btn--secondary rl-btn--sm"
            style={{ flex: 1 }}
            onClick={() => void sendBg("OPEN_STUDIO", { origin, sessionId: session?.sessionId })}
          >
            <ExternalLink size={14} /> Open Studio
          </button>
          <button
            type="button"
            data-testid="resplayer-share-btn"
            aria-expanded={shareOpen}
            className="rl-btn rl-btn--secondary rl-btn--sm"
            disabled={!origin}
            onClick={() => setShareOpen((v) => !v)}
          >
            <Share2 size={14} /> Share
          </button>
          <button
            type="button"
            className="rl-btn rl-btn--ghost rl-btn--sm"
            disabled={syncing}
            onClick={() => void handleCloudSync()}
          >
            <CloudUpload size={14} /> {syncing ? "Syncing…" : "Sync"}
          </button>
        </div>

        {shareOpen && (
          <div className="sp-section" data-testid="resplayer-share-popover" style={{ gap: 8, padding: 10 }}>
            <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12.5, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={includeSnapshot}
                onChange={(e) => {
                  setIncludeSnapshot(e.target.checked);
                  setShareResult(null);
                  setShareStatus(null);
                }}
                style={{ marginTop: 2, accentColor: "var(--brand-primary)" }}
              />
              <span>Include page snapshot (for logged-in pages)</span>
            </label>
            <p className="sp-privacy-note">
              Scripts and password values are stripped automatically.
            </p>
            {shareResult && shareResult.includeSnapshot === includeSnapshot && (
              <input
                type="text"
                readOnly
                className="sp-input"
                aria-label="Generated share link"
                value={shareResult.shareUrl}
              />
            )}
            {shareStatus && (
              <p className="sp-success" role="status" aria-live="polite">
                {shareStatus}
              </p>
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <button
                type="button"
                className="rl-btn rl-btn--primary rl-btn--sm"
                style={{ width: "100%" }}
                disabled={shareBusy}
                onClick={() => void handleCopyShareLink()}
              >
                <Copy size={13} /> {shareBusy ? "Creating..." : "Copy share link"}
              </button>
              <button
                type="button"
                className="rl-btn rl-btn--secondary rl-btn--sm"
                style={{ width: "100%" }}
                disabled={shareBusy}
                onClick={() => void handleWhatsappShare()}
              >
                <MessageCircle size={13} /> Share on WhatsApp
              </button>
            </div>
          </div>
        )}

        <div className="sp-row">
          <label
            htmlFor="sp-advanced-toggle"
            style={{ fontSize: 12.5, color: "var(--text-secondary)", cursor: "pointer" }}
          >
            {VOCABULARY.advancedModeLabel}
          </label>
          <button
            id="sp-advanced-toggle"
            type="button"
            role="switch"
            aria-checked={settings.advancedMode}
            aria-label={VOCABULARY.advancedModeLabel}
            className={`sp-switch ${settings.advancedMode ? "sp-switch--on" : ""}`}
            onClick={() => void handleToggleAdvanced()}
          >
            <span className="sp-switch__thumb" />
          </button>
        </div>

        <p className="sp-privacy-note">
          Sensitive headers and tokens are automatically stripped before any cloud sync.
        </p>
      </footer>
    </div>
  );
}
