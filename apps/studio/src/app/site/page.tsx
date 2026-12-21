"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  History,
  Layers,
  Lock,
  Pencil,
  Plus,
  RotateCcw,
  Share2,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  BeforeAfterChip,
  Button,
  EmptyState,
  ModeSwitch,
  StatusBadge,
  ToggleSwitch,
  cardGridVariants,
  cardItemVariants,
} from "@resplayer/ui";
import { AdvancedRulePanel } from "@/components/AdvancedRulePanel";
import { Modal, SlideOverDrawer } from "@/components/Modal";
import { apiClient, getBasePath } from "@/lib/api-client";
import { encodePortableShare } from "@/lib/share-codec";
import { useStudio } from "@/lib/store";
import {
  extractOriginHostname,
  getMonogram,
  normalizeOriginUrl,
  type StudioRule,
} from "@/lib/types";

function SitePageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const {
    origins,
    advancedMode,
    user,
    setSessionBypass,
    switchSession,
    createSession,
    upsertRule,
    toggleRule,
    toggleRuleLock,
    deleteRule,
    rollbackRule,
    importRulesBatch,
    deleteOrigin,
  } = useStudio();

  const originParam = searchParams.get("origin") || "";
  const viewParam = searchParams.get("view") || "";

  const origin = useMemo(() => {
    if (!originParam) return origins[0];
    const normalized = normalizeOriginUrl(originParam);
    return (
      origins.find(
        (o) =>
          normalizeOriginUrl(o.origin) === normalized ||
          extractOriginHostname(o.origin) === extractOriginHostname(originParam)
      ) ?? origins[0]
    );
  }, [originParam, origins]);

  const activeSession = useMemo(() => {
    if (!origin) return undefined;
    if (viewParam) {
      const matched = origin.sessions.find((s) => s.id === viewParam);
      if (matched) return matched;
    }
    return origin.sessions.find((s) => s.id === origin.activeSessionId) ?? origin.sessions[0];
  }, [origin, viewParam]);

  const [newViewOpen, setNewViewOpen] = useState(false);
  const [newViewName, setNewViewName] = useState("");
  const [newViewDesc, setNewViewDesc] = useState("");

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<StudioRule | null>(null);
  const [ruleName, setRuleName] = useState("");
  const [ruleOriginal, setRuleOriginal] = useState("");
  const [ruleEdited, setRuleEdited] = useState("");
  const [ruleLocked, setRuleLocked] = useState(false);

  const [historyRuleId, setHistoryRuleId] = useState<string | null>(null);

  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareTitle, setShareTitle] = useState("");
  const [shareUrl, setShareUrl] = useState("");
  const [shareCopied, setShareCopied] = useState(false);
  const [shareCreating, setShareCreating] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

  if (!origin || !activeSession) {
    return (
      <EmptyState
        icon={<Layers className="h-5 w-5" />}
        title="Website not found"
        description="We couldn't find that saved website in your browser. Head back to Home to pick or add a website."
        action={
          <Link href="/">
            <Button variant="primary" size="sm">
              <ArrowLeft className="h-4 w-4" />
              Back to Home
            </Button>
          </Link>
        }
      />
    );
  }

  const isOriginal = activeSession.livePreviewBypass || !activeSession.isEnabled;
  const activeCount = activeSession.rules.filter((r) => r.enabled).length;
  const historyRule = activeSession.rules.find((r) => r.id === historyRuleId) ?? null;
  const hostname = extractOriginHostname(origin.origin);
  const demoPresetMap: Record<string, string> = {
    "demo-storefront.resplayer.app": "storefront",
    "demo-analytics.resplayer.app": "analytics",
    "demo-article.resplayer.app": "article",
  };
  const matchedDemoPreset = demoPresetMap[hostname];
  const isSafeExternalOrigin = /^https?:\/\//i.test(origin.origin) && !matchedDemoPreset;

  const openCreateEdit = () => {
    setEditingRule(null);
    setRuleName("");
    setRuleOriginal("");
    setRuleEdited("");
    setRuleLocked(false);
    setEditModalOpen(true);
  };

  const openModifyEdit = (rule: StudioRule) => {
    setEditingRule(rule);
    setRuleName(rule.name);
    setRuleOriginal(rule.originalPreview ?? "");
    setRuleEdited(rule.editedPreview ?? "");
    setRuleLocked(rule.mode === "FULL_REPLACE");
    setEditModalOpen(true);
  };

  const handleSaveEdit = (event: React.FormEvent) => {
    event.preventDefault();
    const cleanEdited = ruleEdited.trim();
    const cleanName = ruleName.trim() || (cleanEdited ? `Changed to ${cleanEdited}` : "Custom Edit");

    upsertRule(
      origin.id,
      activeSession.id,
      {
        id: editingRule?.id,
        name: cleanName,
        originalPreview: ruleOriginal.trim() || null,
        editedPreview: cleanEdited || null,
        mode: ruleLocked ? "FULL_REPLACE" : editingRule?.mode === "DOM_PATCH" ? "DOM_PATCH" : "JSON_PATCH",
      },
      editingRule ? "Updated from website view" : "Created from website view"
    );
    setEditModalOpen(false);
  };

  const handleCreateView = (event: React.FormEvent) => {
    event.preventDefault();
    if (!newViewName.trim()) return;
    const created = createSession(origin.id, newViewName.trim(), newViewDesc.trim() || undefined);
    setNewViewName("");
    setNewViewDesc("");
    setNewViewOpen(false);
    if (created) {
      router.replace(
        `/site/?origin=${encodeURIComponent(origin.origin)}&view=${encodeURIComponent(created.id)}`
      );
    }
  };

  const openShareModal = () => {
    setShareTitle(`${origin.label} — ${activeSession.name}`);
    setShareUrl("");
    setShareCopied(false);
    setShareNote(null);
    setShareModalOpen(true);
  };

  const handleGenerateShare = async () => {
    setShareCreating(true);
    setShareNote(null);
    setShareCopied(false);
    const originUrl = typeof window !== "undefined" ? window.location.origin : "";
    const basePath = getBasePath();

    try {
      if (user && !origin.isSample) {
        const snapshot = await apiClient.createShareSnapshot(activeSession.id, {
          title: shareTitle.trim() || activeSession.name,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        });
        setShareUrl(`${originUrl}${basePath}/share/?token=${encodeURIComponent(snapshot.shareToken)}`);
        setShareNote("Hosted link created! Anyone with this link can preview and import a copy.");
        return;
      }
    } catch {
      // Gracefully fall back to portable link
    } finally {
      setShareCreating(false);
    }

    const encoded = encodePortableShare({
      v: 1,
      title: shareTitle.trim() || activeSession.name,
      origin: origin.origin,
      originLabel: origin.label,
      createdAt: new Date().toISOString(),
      frozenRules: activeSession.rules,
    });
    setShareUrl(`${originUrl}${basePath}/share/#data=${encoded}`);
    setShareNote(
      "Portable copy link created! No sign-up needed—sensitive details are automatically stripped before sharing."
    );
  };

  const handleCopyShareUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2000);
    } catch {
      setShareCopied(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Breadcrumb */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium studio-link"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Home
        </Link>
        {!origin.isSample ? (
          <button
            type="button"
            onClick={() => {
              deleteOrigin(origin.id);
              router.push("/");
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-transparent px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--state-danger-bg)]"
            style={{ color: "var(--state-danger-text)" }}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Remove Website
          </button>
        ) : null}
      </div>

      {/* Header Card */}
      <section className="rl-card space-y-5">
        <div className="flex flex-col justify-between gap-5 lg:flex-row lg:items-center">
          <div className="flex items-center gap-4">
            <span
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-base font-bold text-white"
              style={{ background: origin.accentColor || "#4F46E5" }}
              aria-hidden="true"
            >
              {getMonogram(origin.label)}
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1
                  className="m-0 text-2xl font-bold tracking-tight"
                  style={{ fontFamily: "var(--font-display)", letterSpacing: "-0.02em" }}
                >
                  {origin.label}
                </h1>
                {origin.isSample ? <StatusBadge tone="brand">Sample</StatusBadge> : null}
                {isOriginal ? (
                  <StatusBadge tone="original" dot>
                    Showing Original
                  </StatusBadge>
                ) : (
                  <StatusBadge tone="edited" dot>
                    {activeCount} {activeCount === 1 ? "Edit" : "Edits"} Active
                  </StatusBadge>
                )}
              </div>
              <p className="m-0 mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>
                {extractOriginHostname(origin.origin)} · Edits stay in your browser and never change the real site
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <ModeSwitch
              value={isOriginal ? "original" : "edited"}
              onChange={(next) => setSessionBypass(origin.id, activeSession.id, next === "original")}
              editedLabel="My Edits"
              originalLabel="Original"
              layoutId={`site-mode-switch-${origin.id}`}
              ariaLabel="Switch between my edits and original website"
            />
            {matchedDemoPreset ? (
              <Link
                href={`/open/?demo=${encodeURIComponent(matchedDemoPreset)}`}
                className="rl-btn rl-btn--secondary rl-btn--sm"
                style={{ textDecoration: "none" }}
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                Open Live Demo ↗
              </Link>
            ) : isSafeExternalOrigin ? (
              <a
                href={origin.origin}
                target="_blank"
                rel="noopener noreferrer"
                className="rl-btn rl-btn--secondary rl-btn--sm"
                style={{ textDecoration: "none" }}
              >
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                Open Site Directly ↗
              </a>
            ) : null}
            <Button variant="secondary" size="sm" onClick={openShareModal}>
              <Share2 className="h-4 w-4" aria-hidden="true" />
              Share a Copy
            </Button>
          </div>
        </div>

        {/* Saved View Selector */}
        <div
          className="flex flex-col justify-between gap-3 border-t pt-4 sm:flex-row sm:items-center"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide"
              style={{ color: "var(--text-secondary)" }}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              Saved View:
            </span>
            {origin.sessions.map((session) => {
              const selected = session.id === activeSession.id;
              return (
                <button
                  key={session.id}
                  type="button"
                  onClick={() => {
                    switchSession(origin.id, session.id);
                    router.replace(
                      `/site/?origin=${encodeURIComponent(origin.origin)}&view=${encodeURIComponent(session.id)}`
                    );
                  }}
                  className="cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors"
                  style={{
                    background: selected ? "#4F46E5" : "var(--bg-subtle)",
                    borderColor: selected ? "transparent" : "var(--border-hairline)",
                    color: selected ? "#FFFFFF" : "var(--text-primary)",
                  }}
                >
                  {session.name}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setNewViewOpen(true)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-dashed px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-[var(--bg-subtle)]"
              style={{ borderColor: "var(--border-strong)", color: "var(--text-brand-link)", background: "transparent" }}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New View
            </button>
          </div>

          <Button variant="primary" size="sm" onClick={openCreateEdit}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Edit
          </Button>
        </div>
      </section>

      {/* Edits List */}
      <section aria-labelledby="edits-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2
              id="edits-heading"
              className="m-0 text-xl font-bold tracking-tight"
              style={{ fontFamily: "var(--font-display)" }}
            >
              {activeSession.name}
            </h2>
            {activeSession.description ? (
              <p className="m-0 mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>
                {activeSession.description}
              </p>
            ) : null}
          </div>
          <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
            {activeSession.rules.length} {activeSession.rules.length === 1 ? "edit" : "edits"} saved
          </span>
        </div>

        {activeSession.rules.length === 0 ? (
          <EmptyState
            icon={<Sparkles className="h-5 w-5" />}
            title="No edits in this Saved View yet"
            description="Add a simple Before → After edit here, or use the browser helper to click directly on the website."
            action={
              <Button variant="primary" size="sm" onClick={openCreateEdit}>
                <Plus className="h-4 w-4" />
                Add Your First Edit
              </Button>
            }
          />
        ) : (
          <motion.div
            variants={cardGridVariants}
            initial="hidden"
            animate="visible"
            className="space-y-3"
          >
            {activeSession.rules.map((rule, idx) => {
              const isLocked = rule.mode === "FULL_REPLACE";
              const revisionCount = rule.revisions?.length ?? 0;

              return (
                <motion.div
                  key={rule.id}
                  variants={cardItemVariants}
                  custom={idx}
                  className="rl-card flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
                  style={{ opacity: rule.enabled ? 1 : 0.72 }}
                >
                  <div className="min-w-0 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3
                        className="m-0 text-base font-semibold"
                        style={{ fontFamily: "var(--font-display)" }}
                      >
                        {rule.name}
                      </h3>
                      {isLocked ? (
                        <StatusBadge tone="edited" dot={false}>
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          Locked
                        </StatusBadge>
                      ) : null}
                      {!rule.enabled ? <StatusBadge tone="neutral">Paused</StatusBadge> : null}
                    </div>

                    <BeforeAfterChip
                      before={rule.originalPreview || "Original value"}
                      after={rule.editedPreview || "Custom value"}
                    />

                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs" style={{ color: "var(--text-secondary)" }}>
                      <input
                        type="checkbox"
                        checked={isLocked}
                        onChange={(e) => toggleRuleLock(origin.id, activeSession.id, rule.id, e.target.checked)}
                        className="h-3.5 w-3.5 accent-[#4F46E5]"
                      />
                      <span>Keep even if this website updates</span>
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                    <ToggleSwitch
                      checked={rule.enabled}
                      onChange={(checked) => toggleRule(origin.id, activeSession.id, rule.id, checked)}
                      ariaLabel={rule.enabled ? `Pause ${rule.name}` : `Turn on ${rule.name}`}
                    />
                    <Button variant="secondary" size="sm" onClick={() => openModifyEdit(rule)}>
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setHistoryRuleId(rule.id)}
                      title="History and Undo"
                    >
                      <History className="h-3.5 w-3.5" aria-hidden="true" />
                      History{revisionCount > 0 ? ` (${revisionCount})` : ""}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => deleteRule(origin.id, activeSession.id, rule.id)}
                      aria-label={`Delete ${rule.name}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" style={{ color: "var(--state-danger)" }} aria-hidden="true" />
                    </Button>
                  </div>
                </motion.div>
              );
            })}
          </motion.div>
        )}
      </section>

      {/* Optional Advanced Developer Mode Panel (STRICTLY gated!) */}
      {advancedMode ? (
        <AdvancedRulePanel
          origin={origin}
          session={activeSession}
          onSaveRule={(ruleInput, note) => upsertRule(origin.id, activeSession.id, ruleInput, note)}
          onImportRules={(rules) => importRulesBatch(origin.id, activeSession.id, rules)}
        />
      ) : null}

      {/* Add / Edit Modal */}
      <Modal
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        title={editingRule ? "Change Edit" : "Add a New Edit"}
        description="Describe what you want to see instead of the original text or number."
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <label htmlFor="edit-name" className="studio-label">
              Short Description
            </label>
            <input
              id="edit-name"
              type="text"
              value={ruleName}
              onChange={(e) => setRuleName(e.target.value)}
              placeholder="Updated price for client demo"
              className="studio-input"
              autoFocus
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="edit-before" className="studio-label">
                Original Text
              </label>
              <input
                id="edit-before"
                type="text"
                value={ruleOriginal}
                onChange={(e) => setRuleOriginal(e.target.value)}
                placeholder="$149.00"
                className="studio-input"
              />
            </div>
            <div>
              <label htmlFor="edit-after" className="studio-label">
                Show This Instead
              </label>
              <input
                id="edit-after"
                type="text"
                value={ruleEdited}
                onChange={(e) => setRuleEdited(e.target.value)}
                placeholder="$99.00"
                className="studio-input"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 text-sm" style={{ color: "var(--text-primary)" }}>
            <input
              type="checkbox"
              checked={ruleLocked}
              onChange={(e) => setRuleLocked(e.target.checked)}
              className="h-4 w-4 accent-[#4F46E5]"
            />
            <span>Keep even if this website updates</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setEditModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm">
              Save Edit
            </Button>
          </div>
        </form>
      </Modal>

      {/* New Saved View Modal */}
      <Modal
        open={newViewOpen}
        onClose={() => setNewViewOpen(false)}
        title="Create a Saved View"
        description={`Keep a separate set of edits for ${origin.label} (for example, "Client Presentation" or "Clean Screenshot").`}
      >
        <form onSubmit={handleCreateView} className="space-y-4">
          <div>
            <label htmlFor="new-view-name" className="studio-label">
              Saved View Name
            </label>
            <input
              id="new-view-name"
              type="text"
              value={newViewName}
              onChange={(e) => setNewViewName(e.target.value)}
              placeholder="Client Presentation"
              className="studio-input"
              autoFocus
            />
          </div>
          <div>
            <label htmlFor="new-view-desc" className="studio-label">
              Note (optional)
            </label>
            <input
              id="new-view-desc"
              type="text"
              value={newViewDesc}
              onChange={(e) => setNewViewDesc(e.target.value)}
              placeholder="Clean numbers for Tuesday's walkthrough"
              className="studio-input"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setNewViewOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm">
              Create View
            </Button>
          </div>
        </form>
      </Modal>

      {/* History / Undo Drawer */}
      <SlideOverDrawer
        open={Boolean(historyRule)}
        onClose={() => setHistoryRuleId(null)}
        title="History / Undo"
        description={historyRule ? `Earlier versions of "${historyRule.name}"` : undefined}
      >
        {historyRule && (historyRule.revisions?.length ?? 0) > 0 ? (
          <div className="space-y-3">
            {[...(historyRule.revisions ?? [])]
              .sort((a, b) => b.versionNumber - a.versionNumber)
              .map((rev, idx) => {
                const isLatest = idx === 0;
                return (
                  <div
                    key={rev.id}
                    className="rounded-xl border p-4 space-y-2.5"
                    style={{
                      background: isLatest ? "var(--bg-subtle)" : "var(--bg-surface)",
                      borderColor: "var(--border-hairline)",
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">
                        Version {rev.versionNumber} {isLatest ? "· Current" : ""}
                      </span>
                      <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
                        {new Date(rev.createdAt).toLocaleString()}
                      </span>
                    </div>
                    {rev.changeNote ? (
                      <p className="m-0 text-sm" style={{ color: "var(--text-primary)" }}>
                        {rev.changeNote}
                      </p>
                    ) : null}
                    {rev.snapshotPayload.originalPreview || rev.snapshotPayload.editedPreview ? (
                      <BeforeAfterChip
                        before={rev.snapshotPayload.originalPreview || "Original"}
                        after={rev.snapshotPayload.editedPreview || "Custom value"}
                      />
                    ) : null}
                    {!isLatest ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          rollbackRule(origin.id, activeSession.id, historyRule.id, rev.versionNumber);
                          setHistoryRuleId(null);
                        }}
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        Restore this version
                      </Button>
                    ) : null}
                  </div>
                );
              })}
          </div>
        ) : (
          <EmptyState
            icon={<History className="h-5 w-5" />}
            title="No earlier versions yet"
            description="Every time you save a change to this edit, we keep a copy here so you can undo anytime."
          />
        )}
      </SlideOverDrawer>

      {/* Share a Copy Modal */}
      <Modal
        open={shareModalOpen}
        onClose={() => setShareModalOpen(false)}
        title="Share a Copy"
        description="Send a safe, read-only preview link so a friend or teammate can import this Saved View into their browser."
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="share-title" className="studio-label">
              Copy Title
            </label>
            <input
              id="share-title"
              type="text"
              value={shareTitle}
              onChange={(e) => setShareTitle(e.target.value)}
              className="studio-input"
            />
          </div>

          {!shareUrl ? (
            <Button
              variant="primary"
              size="md"
              onClick={() => void handleGenerateShare()}
              disabled={shareCreating}
              className="w-full"
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
              {shareCreating ? "Creating link..." : "Create Share Link"}
            </Button>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  aria-label="Share link"
                  className="studio-input min-w-0 flex-1 text-xs"
                />
                <Button variant="primary" size="sm" onClick={() => void handleCopyShareUrl()} className="shrink-0">
                  {shareCopied ? (
                    <>
                      <Check className="h-4 w-4" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      Copy
                    </>
                  )}
                </Button>
              </div>
              {shareNote ? (
                <p
                  className="m-0 rounded-xl px-3 py-2 text-xs"
                  style={{ background: "var(--state-original-bg)", color: "var(--state-original-text)" }}
                >
                  {shareNote}
                </p>
              ) : null}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}

export default function SitePage() {
  return (
    <Suspense
      fallback={
        <div className="rl-card py-12 text-center text-sm" style={{ color: "var(--text-secondary)" }}>
          Loading Saved View...
        </div>
      }
    >
      <SitePageContent />
    </Suspense>
  );
}
