"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  BarChart3,
  Check,
  ExternalLink,
  FlaskConical,
  Globe,
  ListChecks,
  MousePointerClick,
  Newspaper,
  RotateCw,
  Share2,
  ShoppingBag,
  Smartphone,
  X,
} from "lucide-react";
import type { SerializedOverrideRule } from "@resplayer/shared";
import { Button } from "@resplayer/ui";
import { getApiBaseUrl, getBasePath } from "@/lib/api-client";
import {
  decodePreviewEdits,
  encodePreviewEdits,
  normalizeWebPreviewUrl,
} from "@/lib/share-codec";
import { useStudio } from "@/lib/store";

type DemoPreset = "storefront" | "analytics" | "article";

interface PreviewStateMessage {
  type: "RESPLAYER_PREVIEW_STATE";
  targetOrigin?: string;
  editCount?: number;
  livePreviewBypass?: boolean;
  editMode?: boolean;
  sessionName?: string;
  rules?: Array<Partial<SerializedOverrideRule>>;
}

interface PreviewErrorState {
  code: string;
  headline: string;
  message: string;
}

const DEMO_OPTIONS: Array<{
  id: DemoPreset;
  label: string;
  fullLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "storefront", label: "Store", fullLabel: "Online Store", icon: ShoppingBag },
  { id: "analytics", label: "Analytics", fullLabel: "Analytics Dashboard", icon: BarChart3 },
  { id: "article", label: "Article", fullLabel: "News Article", icon: Newspaper },
];

function parseDemoPreset(value: string | null): DemoPreset | null {
  if (value === "storefront" || value === "analytics" || value === "article") {
    return value;
  }
  return null;
}

function getExpectedOrigin(urlString: string): string | null {
  try {
    return new URL(urlString).origin;
  } catch {
    return null;
  }
}

async function copyToClipboard(text: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const helper = document.createElement("textarea");
  helper.value = text;
  helper.setAttribute("readonly", "");
  helper.style.position = "fixed";
  helper.style.opacity = "0";
  document.body.appendChild(helper);
  helper.select();
  const ok = document.execCommand("copy");
  document.body.removeChild(helper);
  if (!ok) {
    throw new Error("Could not copy to clipboard");
  }
}

function describePreviewError(code: string, serverMessage?: string): PreviewErrorState {
  const defaultHeadline = "This website needs your personal login or blocks web previews";
  if (code === "BLOCKED_PRIVATE_URL") {
    return {
      code,
      headline: defaultHeadline,
      message:
        "Private or local addresses cannot be opened through the web preview. Use the Browser Helper on your device, or try a demo site instead.",
    };
  }
  if (code === "INVALID_URL") {
    return {
      code,
      headline: "That website link could not be opened",
      message:
        serverMessage ||
        "Double-check that the address starts with https:// or try one of our instant demo websites below.",
    };
  }
  if (code === "RESPONSE_TOO_LARGE") {
    return {
      code,
      headline: defaultHeadline,
      message:
        "This page is too large for an instant web preview. Open it directly with the Browser Helper instead.",
    };
  }
  if (code === "UPSTREAM_TIMEOUT") {
    return {
      code,
      headline: defaultHeadline,
      message:
        "The website took too long to reply for a web preview. Try again in a moment, or edit it directly with the Browser Helper.",
    };
  }
  if (code === "UNREACHABLE") {
    return {
      code,
      headline: defaultHeadline,
      message:
        "We could not reach the web preview service right now. You can try the Browser Helper, open the demo store, or try our interactive sandbox on Home.",
    };
  }
  return {
    code,
    headline: defaultHeadline,
    message:
      "Some sites ask you to sign in or prevent web previews. For those pages, our free Browser Helper edits them privately right in your browser.",
  };
}

function extractEditsHash(): string {
  if (typeof window === "undefined") return "";
  const hash = window.location.hash || "";
  const idx = hash.indexOf("edits=");
  if (idx < 0) return "";
  return hash.slice(idx + 6).split("&")[0] || "";
}

function normalizePreviewRules(
  originUrl: string,
  rules: Array<Partial<SerializedOverrideRule>>
): SerializedOverrideRule[] {
  const now = new Date().toISOString();
  return rules.map((rule, index) => ({
    id: rule.id || `preview_rule_${index}_${Date.now().toString(36)}`,
    sessionId: rule.sessionId || "preview_session",
    name:
      rule.name?.trim() ||
      (rule.editedPreview ? `Changed to ${rule.editedPreview}` : "Saved Edit"),
    originalPreview: rule.originalPreview ?? null,
    editedPreview: rule.editedPreview ?? null,
    enabled: rule.enabled !== false,
    priority: typeof rule.priority === "number" ? rule.priority : 100,
    mode: rule.mode || "JSON_PATCH",
    matchType: rule.matchType || "GLOB",
    urlPattern: rule.urlPattern || `${originUrl}/*`,
    httpMethod: rule.httpMethod || "GET",
    graphqlOperation: rule.graphqlOperation ?? null,
    statusCode: typeof rule.statusCode === "number" ? rule.statusCode : 200,
    responseHeaders: rule.responseHeaders ?? null,
    inlinePayload: rule.inlinePayload,
    payloadRef: rule.payloadRef ?? null,
    latencyMs: typeof rule.latencyMs === "number" ? rule.latencyMs : 0,
    domSelector: rule.domSelector ?? null,
    domPatch: rule.domPatch ?? null,
    version: typeof rule.version === "number" ? rule.version : 1,
    updatedAt: rule.updatedAt || now,
  }));
}

function OpenLiveEditorContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { hydrated, showToast, syncOriginFromPreview } = useStudio();

  const rawUrlParam = searchParams.get("url")?.trim() || "";
  const demoParam = parseDemoPreset(searchParams.get("demo"));
  const activeDemo: DemoPreset | null = rawUrlParam ? null : demoParam || "storefront";

  const apiBase = useMemo(() => getApiBaseUrl(), []);
  const apiOrigin = useMemo(() => getExpectedOrigin(apiBase), [apiBase]);

  const normalizedExternal = useMemo(() => {
    if (!rawUrlParam) return null;
    return normalizeWebPreviewUrl(rawUrlParam);
  }, [rawUrlParam]);

  const realExternalUrl = useMemo(() => {
    if (!rawUrlParam || !normalizedExternal || "error" in normalizedExternal) return null;
    return normalizedExternal.url;
  }, [normalizedExternal, rawUrlParam]);

  const iframeSrc = useMemo(() => {
    if (rawUrlParam) {
      if (!normalizedExternal || "error" in normalizedExternal) return null;
      return `${apiBase}/api/v1/preview?url=${encodeURIComponent(normalizedExternal.url)}`;
    }
    return `${apiBase}/api/v1/preview?demo=${activeDemo || "storefront"}`;
  }, [activeDemo, apiBase, normalizedExternal, rawUrlParam]);

  const [urlInput, setUrlInput] = useState(rawUrlParam);
  const [urlInputError, setUrlInputError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [editMode, setEditMode] = useState(false);
  const [livePreviewBypass, setLivePreviewBypass] = useState(false);
  const [editCount, setEditCount] = useState(0);
  const [sessionName, setSessionName] = useState<string | undefined>(undefined);
  const [targetOrigin, setTargetOrigin] = useState<string | undefined>(undefined);
  const [rules, setRules] = useState<Array<Partial<SerializedOverrideRule>>>([]);

  const [hasConnectedState, setHasConnectedState] = useState(false);
  const [demoSlowBanner, setDemoSlowBanner] = useState(false);
  const [externalError, setExternalError] = useState<PreviewErrorState | null>(null);
  const [externalChecking, setExternalChecking] = useState(false);
  const [justShared, setJustShared] = useState(false);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const importedHashRef = useRef<string>("");
  const currentHashRef = useRef<string>("");
  const shareTimerRef = useRef<number | null>(null);
  const hasSyncedInitialRef = useRef<boolean>(false);
  const lastSyncedSignatureRef = useRef<string>("");

  useEffect(() => {
    setUrlInput(rawUrlParam);
    setUrlInputError(null);
  }, [rawUrlParam]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    currentHashRef.current = extractEditsHash();
    const onHashChange = () => {
      currentHashRef.current = extractEditsHash();
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [iframeSrc]);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current) {
        window.clearTimeout(shareTimerRef.current);
      }
    };
  }, []);

  const sendCommand = useCallback(
    (
      command:
        | "GET_STATE"
        | "SET_EDIT_MODE"
        | "TOGGLE_BYPASS"
        | "OPEN_DRAWER"
        | "IMPORT_EDITS"
        | "RESET_ALL",
      payload?: Record<string, unknown>
    ) => {
      const target = iframeRef.current?.contentWindow;
      if (!target) return;
      target.postMessage(
        { type: "RESPLAYER_PREVIEW_CMD", command, payload },
        apiOrigin || "*"
      );
    },
    [apiOrigin]
  );

  // Reset per-load state when switching URL or demo
  useEffect(() => {
    setHasConnectedState(false);
    setDemoSlowBanner(false);
    setEditMode(false);
    setLivePreviewBypass(false);
    setEditCount(0);
    setRules([]);
    setSessionName(undefined);
    setTargetOrigin(undefined);
    hasSyncedInitialRef.current = false;
    lastSyncedSignatureRef.current = "";

    if (rawUrlParam && normalizedExternal && "error" in normalizedExternal) {
      setExternalError(describePreviewError("INVALID_URL", normalizedExternal.error));
      setExternalChecking(false);
      return;
    }

    if (!rawUrlParam || !iframeSrc) {
      setExternalError(null);
      setExternalChecking(false);
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setExternalError(null);
    setExternalChecking(true);

    (async () => {
      try {
        const res = await fetch(iframeSrc, {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });
        if (cancelled) return;
        if (res.ok) {
          controller.abort();
          setExternalError(null);
          setExternalChecking(false);
          return;
        }
        let code = res.status === 403 ? "BLOCKED_PRIVATE_URL" : "UPSTREAM_ERROR";
        let msg: string | undefined;
        try {
          const json = (await res.json()) as { error?: { code?: string; message?: string } };
          if (json?.error?.code) code = json.error.code;
          if (json?.error?.message) msg = json.error.message;
        } catch {
          // Ignore non-JSON error body
        }
        if (!cancelled) {
          setExternalError(describePreviewError(code, msg));
          setExternalChecking(false);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof DOMException && err.name === "AbortError") {
          setExternalChecking(false);
          return;
        }
        setExternalError(describePreviewError("UNREACHABLE"));
        setExternalChecking(false);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [iframeSrc, normalizedExternal, rawUrlParam]);

  useEffect(() => {
    if (rawUrlParam || externalError || hasConnectedState) {
      setDemoSlowBanner(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setDemoSlowBanner(true);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [externalError, hasConnectedState, rawUrlParam, reloadNonce]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!event.data || typeof event.data !== "object") return;
      const msg = event.data as Partial<PreviewStateMessage>;
      if (msg.type !== "RESPLAYER_PREVIEW_STATE") return;
      if (apiOrigin && event.origin !== apiOrigin) return;
      if (iframeRef.current?.contentWindow && event.source !== iframeRef.current.contentWindow) {
        return;
      }

      setHasConnectedState(true);
      setDemoSlowBanner(false);
      setEditCount(typeof msg.editCount === "number" ? msg.editCount : 0);
      setLivePreviewBypass(Boolean(msg.livePreviewBypass));
      setEditMode(Boolean(msg.editMode));
      setSessionName(typeof msg.sessionName === "string" ? msg.sessionName : undefined);
      setTargetOrigin(typeof msg.targetOrigin === "string" ? msg.targetOrigin : undefined);
      setRules(Array.isArray(msg.rules) ? msg.rules : []);

      const pendingHash = currentHashRef.current || extractEditsHash();
      if (pendingHash && importedHashRef.current !== pendingHash) {
        currentHashRef.current = pendingHash;
        importedHashRef.current = pendingHash;
        const decoded = decodePreviewEdits(pendingHash);
        if (decoded && decoded.rules.length > 0) {
          sendCommand("IMPORT_EDITS", {
            rules: decoded.rules,
            sessionName: decoded.sessionName || "Shared Edits",
            merge: false,
          });
          showToast({
            message: `Loaded ${decoded.rules.length} shared ${
              decoded.rules.length === 1 ? "edit" : "edits"
            }!`,
          });
        }
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [apiOrigin, sendCommand, showToast]);

  useEffect(() => {
    if (!hydrated || !hasConnectedState || !targetOrigin) return;
    if (rules.length === 0 && !hasSyncedInitialRef.current) return;

    const normalizedRules = normalizePreviewRules(targetOrigin, rules);
    const signature = JSON.stringify({
      targetOrigin,
      sessionName: sessionName || "",
      livePreviewBypass,
      rules: normalizedRules,
    });
    if (signature === lastSyncedSignatureRef.current) return;

    lastSyncedSignatureRef.current = signature;
    hasSyncedInitialRef.current = true;
    syncOriginFromPreview({
      originUrl: targetOrigin,
      rules: normalizedRules,
      sessionName,
      livePreviewBypass,
    });
  }, [
    hasConnectedState,
    hydrated,
    livePreviewBypass,
    rules,
    sessionName,
    syncOriginFromPreview,
    targetOrigin,
  ]);

  const handleOpenSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const result = normalizeWebPreviewUrl(urlInput);
    if ("error" in result) {
      setUrlInputError(result.error);
      return;
    }
    setUrlInputError(null);
    router.push(`/open/?url=${encodeURIComponent(result.url)}`);
  };

  const handleSelectDemo = (preset: DemoPreset) => {
    setUrlInputError(null);
    router.push(`/open/?demo=${preset}`);
  };

  const handleToggleEditMode = () => {
    const next = !editMode;
    setEditMode(next);
    sendCommand("SET_EDIT_MODE", { active: next });
  };

  const handleSetBypass = (bypass: boolean) => {
    setLivePreviewBypass(bypass);
    sendCommand("TOGGLE_BYPASS", { livePreviewBypass: bypass });
  };

  const handleOpenDrawer = () => {
    sendCommand("OPEN_DRAWER", { open: true });
  };

  const handleReload = () => {
    setHasConnectedState(false);
    setDemoSlowBanner(false);
    setReloadNonce((n) => n + 1);
  };

  const handleShare = async () => {
    const basePath = getBasePath();
    const query = rawUrlParam
      ? `url=${encodeURIComponent(
          normalizedExternal && "url" in normalizedExternal ? normalizedExternal.url : rawUrlParam
        )}`
      : `demo=${activeDemo || "storefront"}`;

    let shareUrl = `${window.location.origin}${basePath}/open/?${query}`;
    if (rules.length > 0) {
      const encoded = encodePreviewEdits({
        sessionName: sessionName || "Shared Edits",
        rules,
      });
      shareUrl = `${shareUrl}#edits=${encoded}`;
    }

    try {
      await copyToClipboard(shareUrl);
      setJustShared(true);
      if (shareTimerRef.current) window.clearTimeout(shareTimerRef.current);
      shareTimerRef.current = window.setTimeout(() => setJustShared(false), 2000);
      showToast({
        message: rules.length > 0 ? "Share link copied!" : "Page link copied!",
      });
    } catch {
      showToast({ message: "Could not copy link right now. Please try again." });
    }
  };

  const activeModeLabel = livePreviewBypass ? "Original" : "My Edits";
  const showingIframe = Boolean(iframeSrc) && !externalError && !externalChecking;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Ultra-Slim Browser-Grade Toolbar (52px on desktop, clean stacked rows on mobile) */}
      <div
        className="shrink-0 border-b px-3 py-2 lg:flex lg:min-h-[52px] lg:items-center lg:px-4 lg:py-0"
        style={{
          background: "var(--bg-surface)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center gap-2 lg:flex-nowrap lg:gap-2.5">
          {/* Integrated Address Pill with Inline Reload */}
          <form
            onSubmit={handleOpenSubmit}
            className="order-1 flex w-full min-w-0 items-center gap-1 rounded-full border pl-3 pr-1 transition-shadow focus-within:ring-2 lg:w-auto lg:flex-1"
            style={{
              background: "var(--bg-canvas)",
              borderColor: "var(--border-hairline)",
              ["--tw-ring-color" as string]: "var(--brand-glow)",
            }}
          >
            <Globe
              className="h-3.5 w-3.5 shrink-0"
              style={{ color: "var(--text-secondary)" }}
              aria-hidden="true"
            />
            <input
              type="text"
              inputMode="url"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                if (urlInputError) setUrlInputError(null);
              }}
              placeholder={activeDemo ? `demo:${activeDemo} or paste URL` : "Paste website URL"}
              aria-label="Website URL"
              className="min-h-[42px] w-full min-w-0 border-0 bg-transparent px-1.5 text-base outline-none lg:min-h-[34px] lg:text-[13px]"
              style={{ color: "var(--text-primary)" }}
            />
            <button
              type="button"
              data-testid="open-reload-btn"
              onClick={handleReload}
              aria-label="Reload preview"
              title="Reload preview"
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent transition-colors hover:bg-[var(--bg-subtle)] lg:h-7 lg:w-7"
              style={{ color: "var(--text-secondary)" }}
            >
              <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="submit"
              className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center justify-center rounded-full border-0 px-3 text-xs font-semibold transition-colors lg:min-h-[28px] lg:px-2.5"
              style={{
                background: "var(--bg-subtle)",
                color: "var(--text-primary)",
              }}
            >
              Go
            </button>
          </form>

          {/* Demo Preset Switcher */}
          <div
            className="order-2 inline-flex shrink-0 items-center gap-0.5 rounded-lg border p-0.5"
            style={{
              background: "var(--bg-canvas)",
              borderColor: "var(--border-hairline)",
            }}
            role="group"
            aria-label="Quick live demos"
          >
            {DEMO_OPTIONS.map(({ id, label, fullLabel, icon: Icon }) => {
              const isActive = activeDemo === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelectDemo(id)}
                  aria-label={`Open ${fullLabel} demo`}
                  aria-pressed={isActive}
                  className="inline-flex min-h-[40px] shrink-0 cursor-pointer items-center gap-1 rounded-[6px] border-0 px-2.5 text-xs font-medium whitespace-nowrap transition-colors lg:min-h-[28px] lg:px-2"
                  style={{
                    background: isActive ? "var(--bg-surface)" : "transparent",
                    color: isActive ? "var(--text-primary)" : "var(--text-secondary)",
                    fontWeight: isActive ? 600 : 500,
                    boxShadow: isActive ? "0 1px 2px rgba(15,23,42,0.08)" : "none",
                  }}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {/* Primary Editor Controls */}
          <div className="order-4 flex w-full items-center justify-between gap-1.5 lg:order-3 lg:w-auto lg:justify-end">
            <button
              type="button"
              data-testid="open-edit-btn"
              aria-pressed={editMode}
              onClick={handleToggleEditMode}
              className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold whitespace-nowrap transition-colors lg:min-h-[34px] lg:px-3"
              style={{
                background: editMode ? "var(--btn-solid-hover)" : "var(--btn-solid)",
                borderColor: editMode ? "var(--btn-solid-hover)" : "var(--btn-solid)",
                color: "#FFFFFF",
              }}
            >
              <MousePointerClick className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{editMode ? "Editing" : "Edit Page"}</span>
            </button>

            <div
              role="group"
              aria-label="Switch between My Edits and Original"
              data-testid="open-mode-toggle"
              className="inline-grid min-h-[44px] shrink-0 grid-cols-2 items-center rounded-lg border p-0.5 lg:min-h-[34px]"
              style={{
                background: "var(--bg-subtle)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <button
                type="button"
                aria-pressed={!livePreviewBypass}
                onClick={() => handleSetBypass(false)}
                className="inline-flex min-h-[38px] cursor-pointer items-center justify-center rounded-[6px] border-0 px-2 text-xs font-semibold whitespace-nowrap transition-colors lg:min-h-[28px] lg:px-2.5"
                style={{
                  background: !livePreviewBypass ? "var(--state-edited-bg)" : "transparent",
                  color: !livePreviewBypass ? "var(--state-edited-text)" : "var(--text-secondary)",
                }}
              >
                My Edits
              </button>
              <button
                type="button"
                aria-pressed={livePreviewBypass}
                onClick={() => handleSetBypass(true)}
                className="inline-flex min-h-[38px] cursor-pointer items-center justify-center rounded-[6px] border-0 px-2 text-xs font-semibold whitespace-nowrap transition-colors lg:min-h-[28px] lg:px-2.5"
                style={{
                  background: livePreviewBypass ? "var(--state-original-bg)" : "transparent",
                  color: livePreviewBypass ? "var(--state-original-text)" : "var(--text-secondary)",
                }}
              >
                Original
              </button>
            </div>

            <button
              type="button"
              data-testid="open-drawer-btn"
              onClick={handleOpenDrawer}
              aria-label={`Open edits drawer (${editCount} edits)`}
              className="inline-flex min-h-[44px] shrink-0 cursor-pointer items-center justify-center gap-1 rounded-lg border px-2 text-xs font-semibold whitespace-nowrap transition-colors hover:bg-[var(--bg-subtle)] lg:min-h-[34px] lg:px-2.5"
              style={{
                background: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
                color: "var(--text-primary)",
              }}
            >
              <ListChecks className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Edits ({editCount})</span>
            </button>

            <span className="sr-only">
              Mode: {activeModeLabel}
              {targetOrigin ? `, site ${targetOrigin}` : ""}
            </span>
          </div>

          {/* Single DOM Share Button (mobile row 2 right, desktop end of toolbar) */}
          <button
            type="button"
            data-testid="open-share-btn"
            onClick={() => void handleShare()}
            aria-label="Share edited preview link"
            title="Share link"
            className="order-3 ml-auto inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold whitespace-nowrap transition-colors hover:bg-[var(--bg-subtle)] lg:order-4 lg:ml-0 lg:min-h-[34px] lg:min-w-0"
            style={{
              background: justShared ? "var(--state-original-bg)" : "var(--bg-surface)",
              borderColor: justShared ? "var(--state-original)" : "var(--border-hairline)",
              color: justShared ? "var(--state-original-text)" : "var(--text-primary)",
            }}
          >
            {justShared ? (
              <>
                <Check className="h-4 w-4 shrink-0 lg:h-3.5 lg:w-3.5" aria-hidden="true" />
                <span className="hidden lg:inline">Copied</span>
              </>
            ) : (
              <>
                <Share2 className="h-4 w-4 shrink-0 lg:h-3.5 lg:w-3.5" aria-hidden="true" />
                <span className="hidden lg:inline">Share</span>
              </>
            )}
          </button>

          {realExternalUrl ? (
            <a
              href={realExternalUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="open-site-directly-link"
              className="order-5 hidden min-h-[34px] shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold whitespace-nowrap transition-colors hover:underline lg:inline-flex"
              style={{
                color: "var(--text-brand-link)",
                textUnderlineOffset: "3px",
              }}
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Open Site Directly</span>
            </a>
          ) : null}

          {urlInputError ? (
            <p
              className="order-6 m-0 w-full text-xs font-medium lg:hidden"
              style={{ color: "var(--state-danger-text)" }}
              role="alert"
            >
              {urlInputError}
            </p>
          ) : null}
        </div>
      </div>

      {urlInputError ? (
        <div
          className="hidden shrink-0 border-b px-4 py-1.5 text-xs font-medium lg:block"
          style={{
            background: "var(--state-danger-bg)",
            borderColor: "var(--border-hairline)",
            color: "var(--state-danger-text)",
          }}
          role="alert"
        >
          <div className="mx-auto max-w-[1440px]">{urlInputError}</div>
        </div>
      ) : null}

      {/* Calm Inline Banner if Demo Preview API Isn't Responding */}
      {demoSlowBanner && !externalError ? (
        <div
          role="status"
          className="shrink-0 border-b px-4 py-2.5"
          style={{
            background: "var(--state-edited-bg)",
            borderColor: "var(--border-hairline)",
            color: "var(--state-edited-text)",
          }}
        >
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
            <div className="flex min-w-0 items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                The live preview server is still waking up or unavailable. You can try the interactive storefront on Home anytime.
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Link
                href="/"
                className="inline-flex min-h-[34px] items-center rounded-lg px-3 text-xs font-semibold"
                style={{
                  background: "var(--btn-solid)",
                  color: "#FFFFFF",
                  textDecoration: "none",
                }}
              >
                Open Home Sandbox
              </Link>
              <button
                type="button"
                onClick={() => setDemoSlowBanner(false)}
                aria-label="Dismiss preview notice"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border-0 bg-transparent hover:opacity-80"
                style={{ color: "var(--state-edited-text)" }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Main Preview Canvas / Recovery State */}
      <div className="relative flex min-h-0 flex-1 flex-col" style={{ background: "var(--bg-canvas)" }}>
        {externalError ? (
          <div className="flex flex-1 items-center justify-center p-5">
            <div className="rl-card w-full max-w-lg space-y-5 text-center">
              <div
                className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg"
                style={{ background: "var(--state-edited-bg)", color: "var(--state-edited-text)" }}
              >
                <AlertCircle className="h-5 w-5" aria-hidden="true" />
              </div>

              <div className="space-y-2">
                <h1
                  className="m-0 text-xl font-bold tracking-tight sm:text-2xl"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  {externalError.headline}
                </h1>
                <p className="m-0 text-sm leading-6" style={{ color: "var(--text-primary)" }}>
                  To keep your passwords private, websites you log into are edited directly inside your own browser, never through a web preview.
                </p>
                <p className="m-0 text-xs leading-5" style={{ color: "var(--text-secondary)" }}>
                  {externalError.message}
                </p>
              </div>

              <div className="flex flex-col justify-center gap-2.5 sm:flex-row sm:flex-wrap">
                <Link href="/mobile/" style={{ textDecoration: "none" }}>
                  <Button variant="primary" size="md" className="min-h-[44px] w-full sm:w-auto">
                    <Smartphone className="h-4 w-4" aria-hidden="true" />
                    Edit Logged-In Sites Safely
                  </Button>
                </Link>
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => handleSelectDemo("storefront")}
                  className="min-h-[44px]"
                >
                  <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                  Try Demo Store Instead
                </Button>
              </div>

              {realExternalUrl ? (
                <div>
                  <a
                    href={realExternalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="studio-link inline-flex items-center gap-1 text-xs font-semibold"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Open Site Directly</span>
                  </a>
                </div>
              ) : null}

              <div
                className="flex flex-wrap items-center justify-center gap-5 border-t pt-4 text-xs"
                style={{ borderColor: "var(--border-hairline)", color: "var(--text-secondary)" }}
              >
                <Link href="/" className="studio-link">
                  Try Home Sandbox
                </Link>
                <Link href="/playground/" className="studio-link inline-flex items-center gap-1">
                  <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                  Sample Playground
                </Link>
              </div>
            </div>
          </div>
        ) : externalChecking ? (
          <div className="flex flex-1 items-center justify-center p-6">
            <div className="flex items-center gap-2.5 text-sm font-medium" style={{ color: "var(--text-secondary)" }}>
              <RotateCw className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>Opening website preview...</span>
            </div>
          </div>
        ) : showingIframe && iframeSrc ? (
          <iframe
            key={`${iframeSrc}#${reloadNonce}`}
            ref={iframeRef}
            data-testid="live-preview-frame"
            title="Live website editor preview"
            src={iframeSrc}
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
            onLoad={() => {
              sendCommand("GET_STATE");
            }}
            className="w-full flex-1 border-0"
            style={{ background: "#FFFFFF" }}
          />
        ) : null}
      </div>
    </div>
  );
}

export default function OpenLiveEditorPage() {
  return (
    <Suspense
      fallback={
        <div
          className="flex flex-1 items-center justify-center p-8 text-sm"
          style={{ color: "var(--text-secondary)" }}
        >
          Loading live website editor...
        </div>
      }
    >
      <OpenLiveEditorContent />
    </Suspense>
  );
}
