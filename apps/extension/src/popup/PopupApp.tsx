import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  Copy,
  ExternalLink,
  MessageCircle,
  Moon,
  MousePointerClick,
  PanelRight,
  Share2,
  Sun,
} from "lucide-react";
import { VOCABULARY, type ActiveSessionSnapshot } from "@resplayer/shared";
import {
  countActiveEdits,
  DEFAULT_EXTENSION_SETTINGS,
  deriveFriendlySiteLabel,
  type BackgroundAction,
  type BackgroundResponse,
  type ExtensionOriginRecord,
  type ExtensionSettings,
  type OriginStatePayload,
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

export function PopupApp(): React.ReactElement {
  const [origin, setOrigin] = useState("");
  const [record, setRecord] = useState<ExtensionOriginRecord | null>(null);
  const [session, setSession] = useState<ActiveSessionSnapshot | null>(null);
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_EXTENSION_SETTINGS);
  const [shareOpen, setShareOpen] = useState(false);
  const [includeSnapshot, setIncludeSnapshot] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [shareResult, setShareResult] = useState<(ShareLinkActionResult & { includeSnapshot: boolean }) | null>(null);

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

  useEffect(() => {
    void loadState();
  }, [loadState]);

  const activeCount = countActiveEdits(session);
  const isBypass = Boolean(session?.livePreviewBypass);
  const siteLabel = record?.label || (origin ? deriveFriendlySiteLabel(origin) : "RespLayer");
  const sessions = record?.sessions ?? (session ? [session] : []);
  const previewRules = (session?.rules ?? []).slice(0, 3);

  const handleEditPage = async () => {
    await sendBg("TOGGLE_EDIT_MODE", { active: true });
    window.close();
  };

  const handleToggleBypass = async (livePreviewBypass: boolean) => {
    if (!origin) return;
    await sendBg("TOGGLE_BYPASS", { origin, livePreviewBypass });
    await loadState();
  };

  const handleSwitchView = async (sessionId: string) => {
    if (!origin) return;
    await sendBg("SWITCH_VIEW", { origin, sessionId });
    await loadState();
  };

  const handleOpenSidePanel = async () => {
    await sendBg("OPEN_SIDEPANEL");
    window.close();
  };

  const handleOpenStudio = async () => {
    await sendBg("OPEN_STUDIO", { origin, sessionId: session?.sessionId });
    window.close();
  };

  const handleToggleTheme = async () => {
    const next = settings.theme === "dark" ? "light" : "dark";
    await sendBg("SAVE_SETTINGS", { theme: next });
    await loadState();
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

  return (
    <div className="pp-shell">
      <header className="pp-header">
        <div className="pp-brand">
          <div className="pp-logo" aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 32 32" fill="none">
              <rect width="32" height="32" rx="7" fill="#0B57D0" />
              <rect x="6.5" y="6.5" width="14" height="14" rx="3.2" fill="#FFFFFF" fillOpacity="0.42" />
              <rect x="10.7" y="10.7" width="15.6" height="15.6" rx="4" fill="#0B57D0" />
              <rect x="11.5" y="11.5" width="14" height="14" rx="3.2" fill="#FFFFFF" />
            </svg>
          </div>
          <div style={{ minWidth: 0 }}>
            <h1 className="pp-title">{siteLabel}</h1>
            <p className="pp-subtitle">{origin || "Browser-local edits, zero server changes"}</p>
          </div>
        </div>
        <button
          type="button"
          className="pp-icon-btn"
          aria-label="Toggle color theme"
          onClick={() => void handleToggleTheme()}
        >
          {settings.theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </header>

      <div className="pp-card">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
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
                : "No edits yet"}
          </span>
        </div>

        <button
          type="button"
          className="rl-btn rl-btn--primary"
          style={{ width: "100%" }}
          disabled={!origin}
          onClick={() => void handleEditPage()}
        >
          <MousePointerClick size={16} />
          {VOCABULARY.editPageCta}
        </button>

        <button
          type="button"
          data-testid="resplayer-share-btn"
          aria-expanded={shareOpen}
          className="rl-btn rl-btn--secondary rl-btn--sm"
          style={{ width: "100%" }}
          disabled={!origin}
          onClick={() => setShareOpen((v) => !v)}
        >
          <Share2 size={14} />
          Share
        </button>

        {shareOpen && (
          <div className="pp-share-panel" data-testid="resplayer-share-popover">
            <label className="pp-share-check">
              <input
                type="checkbox"
                checked={includeSnapshot}
                onChange={(e) => {
                  setIncludeSnapshot(e.target.checked);
                  setShareResult(null);
                  setShareStatus(null);
                }}
              />
              <span>Include page snapshot (for logged-in pages)</span>
            </label>
            <p className="pp-share-note">
              Scripts and password values are stripped automatically.
            </p>
            {shareResult && shareResult.includeSnapshot === includeSnapshot && (
              <input
                type="text"
                readOnly
                className="pp-select"
                aria-label="Generated share link"
                value={shareResult.shareUrl}
              />
            )}
            {shareStatus && (
              <p className="pp-share-status" role="status" aria-live="polite">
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

        {sessions.length > 0 && (
          <select
            className="pp-select"
            aria-label="Saved View"
            value={session?.sessionId ?? ""}
            onChange={(e) => void handleSwitchView(e.target.value)}
          >
            {sessions.map((s) => (
              <option key={s.sessionId} value={s.sessionId}>
                {s.sessionName || "Saved View"} ({s.rules.length})
              </option>
            ))}
          </select>
        )}

        {previewRules.length > 0 && (
          <div className="pp-list">
            {previewRules.map((rule) => (
              <div key={rule.id} className="rl-chip">
                <span className="rl-chip__before">{rule.originalPreview || "Original"}</span>
                <span className="rl-chip__arrow" aria-hidden="true">
                  <ArrowRight size={11} />
                </span>
                <span className="rl-chip__after">{rule.editedPreview || "Edited"}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <footer className="pp-footer">
        <button
          type="button"
          className="rl-btn rl-btn--secondary rl-btn--sm"
          onClick={() => void handleOpenSidePanel()}
        >
          <PanelRight size={14} /> Side Panel
        </button>
        <button
          type="button"
          className="rl-btn rl-btn--secondary rl-btn--sm"
          onClick={() => void handleOpenStudio()}
        >
          <ExternalLink size={14} /> Open Studio
        </button>
      </footer>
    </div>
  );
}
