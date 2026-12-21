"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Globe,
  Layers,
  MousePointerClick,
  Newspaper,
  Plus,
  Search,
  Share2,
  ShoppingBag,
  Smartphone,
  Sparkles,
} from "lucide-react";
import {
  BeforeAfterChip,
  Button,
  EmptyState,
  StatusBadge,
  ToggleSwitch,
  cardGridVariants,
  cardItemVariants,
} from "@resplayer/ui";
import { InteractiveSandbox } from "@/components/InteractiveSandbox";
import { Modal } from "@/components/Modal";
import { normalizeWebPreviewUrl } from "@/lib/share-codec";
import { useStudio } from "@/lib/store";
import { extractOriginHostname, getMonogram, type StudioOrigin } from "@/lib/types";

function getActiveSession(origin: StudioOrigin) {
  return origin.sessions.find((s) => s.id === origin.activeSessionId) ?? origin.sessions[0];
}

const LIVE_DEMOS = [
  {
    href: "/open/?demo=storefront",
    label: "Online Store",
    icon: ShoppingBag,
  },
  {
    href: "/open/?demo=analytics",
    label: "Analytics Dashboard",
    icon: BarChart3,
  },
  {
    href: "/open/?demo=article",
    label: "News Article",
    icon: Newspaper,
  },
] as const;

const HOW_IT_WORKS = [
  {
    step: 1,
    title: "Open a link or demo",
    description: "Paste any website link or tap a live demo to start right away.",
    icon: Globe,
  },
  {
    step: 2,
    title: "Tap any text or number",
    description: "Click a price, label, or headline, type your change, and press Save.",
    icon: MousePointerClick,
  },
  {
    step: 3,
    title: "Save & share a copy",
    description: "Your edits stay after refreshing—and you can share a link in one tap.",
    icon: Share2,
  },
] as const;

export default function HomePage() {
  const router = useRouter();
  const {
    origins,
    hasSampleOnly,
    extensionStatus,
    toggleOriginEnabled,
    addOrigin,
  } = useStudio();

  const [launcherUrl, setLauncherUrl] = useState("");
  const [launcherError, setLauncherError] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newSiteUrl, setNewSiteUrl] = useState("");
  const [newSiteLabel, setNewSiteLabel] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const filteredOrigins = useMemo(() => {
    const clean = query.trim().toLowerCase();
    if (!clean) return origins;
    return origins.filter((origin) => {
      const session = getActiveSession(origin);
      const matchesName =
        origin.label.toLowerCase().includes(clean) ||
        origin.origin.toLowerCase().includes(clean) ||
        (session?.name.toLowerCase().includes(clean) ?? false);
      const matchesEdit =
        session?.rules.some(
          (r) =>
            r.name.toLowerCase().includes(clean) ||
            (r.originalPreview?.toLowerCase().includes(clean) ?? false) ||
            (r.editedPreview?.toLowerCase().includes(clean) ?? false)
        ) ?? false;
      return matchesName || matchesEdit;
    });
  }, [origins, query]);

  const handleLauncherSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const result = normalizeWebPreviewUrl(launcherUrl);
    if ("error" in result) {
      setLauncherError(result.error);
      return;
    }
    setLauncherError(null);
    router.push(`/open/?url=${encodeURIComponent(result.url)}`);
  };

  const handleAddWebsite = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = newSiteUrl.trim();
    if (!trimmed) {
      setFormError("Please enter a website address like shop.example.com");
      return;
    }
    const created = addOrigin({
      origin: trimmed,
      label: newSiteLabel.trim() || extractOriginHostname(trimmed),
    });
    setNewSiteUrl("");
    setNewSiteLabel("");
    setFormError(null);
    setAddModalOpen(false);
    if (!created) return;
  };

  return (
    <div className="space-y-10">
      {/* Hero with Instant Website Launcher & 1-Tap Demos */}
      <section className="space-y-6">
        <div className="max-w-3xl space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {extensionStatus === "connected" ? (
              <StatusBadge tone="original" dot>
                Extension Connected
              </StatusBadge>
            ) : (
              <StatusBadge tone="brand" dot={false}>
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                No install needed to start
              </StatusBadge>
            )}
            <StatusBadge tone="neutral">Private · Never changes real sites</StatusBadge>
          </div>

          <h1
            className="m-0 text-3xl font-bold tracking-tight sm:text-[40px] sm:leading-[48px]"
            style={{ fontFamily: "var(--font-display)", letterSpacing: "-0.025em" }}
          >
            Edit any website on your phone or computer — just tap, type, and save.
          </h1>
          <p className="m-0 max-w-2xl text-[15px] leading-6 sm:text-base" style={{ color: "var(--text-secondary)" }}>
            Open a link or try a live demo right here on the web. Change prices, headlines, or numbers in seconds, and flip back to the original anytime.
          </p>
        </div>

        {/* Instant Website Launcher Card */}
        <div
          className="rounded-2xl border p-4 sm:p-5"
          style={{
            background: "var(--bg-surface)",
            borderColor: "var(--border-hairline)",
            boxShadow: "var(--shadow-card)",
          }}
        >
          <form onSubmit={handleLauncherSubmit} className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative min-w-0 flex-1">
              <Globe
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
                style={{ color: "var(--text-secondary)" }}
                aria-hidden="true"
              />
              <input
                type="text"
                inputMode="url"
                data-testid="home-url-input"
                value={launcherUrl}
                onChange={(e) => {
                  setLauncherUrl(e.target.value);
                  if (launcherError) setLauncherError(null);
                }}
                placeholder="Paste link, e.g. example.com"
                aria-label="Paste any website link"
                className="studio-input min-h-[48px]"
                style={{ paddingLeft: 40, fontSize: "16px" }}
              />
            </div>
            <Button
              type="submit"
              variant="primary"
              size="lg"
              data-testid="home-open-btn"
              className="min-h-[48px] w-full shrink-0 sm:w-auto"
            >
              Open &amp; Edit
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </form>

          {launcherError ? (
            <p
              className="m-0 mt-2 text-xs font-medium"
              style={{ color: "var(--state-danger-text)" }}
              role="alert"
            >
              {launcherError}
            </p>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>
              Or try a live demo:
            </span>
            {LIVE_DEMOS.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full border px-3.5 text-sm font-semibold transition-colors hover:bg-[var(--bg-subtle)] sm:min-h-[38px] sm:text-xs"
                style={{
                  background: "var(--bg-subtle)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--text-primary)",
                  textDecoration: "none",
                }}
              >
                <Icon className="h-4 w-4 shrink-0 sm:h-3.5 sm:w-3.5" style={{ color: "var(--text-brand-link)" }} aria-hidden="true" />
                <span>{label}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 20-Second Interactive Sandbox */}
      <InteractiveSandbox />

      {/* How It Works Strip */}
      <section aria-labelledby="how-it-works-heading" className="space-y-4">
        <h2
          id="how-it-works-heading"
          className="m-0 text-xl font-bold tracking-tight sm:text-2xl"
          style={{ fontFamily: "var(--font-display)", letterSpacing: "-0.02em" }}
        >
          How It Works
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          {HOW_IT_WORKS.map(({ step, title, description, icon: Icon }) => (
            <div
              key={step}
              className="flex items-start gap-3.5 rounded-2xl border p-4 sm:p-5"
              style={{
                background: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
              }}
            >
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
                style={{ background: "#4F46E5" }}
                aria-hidden="true"
              >
                <Icon className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <p className="m-0 text-xs font-semibold" style={{ color: "var(--text-brand-link)" }}>
                  Step {step}
                </p>
                <h3
                  className="m-0 mt-0.5 text-base font-semibold"
                  style={{ fontFamily: "var(--font-display)" }}
                >
                  {title}
                </h3>
                <p className="m-0 mt-1 text-sm leading-5" style={{ color: "var(--text-secondary)" }}>
                  {description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Two Simple Ways to Use RespLayer */}
      <section aria-labelledby="ways-heading" className="space-y-4">
        <h2
          id="ways-heading"
          className="m-0 text-xl font-bold tracking-tight sm:text-2xl"
          style={{ fontFamily: "var(--font-display)", letterSpacing: "-0.02em" }}
        >
          Two Simple Ways to Use RespLayer
        </h2>
        <div className="grid gap-5 md:grid-cols-2">
          <div className="rl-card flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <StatusBadge tone="original" dot>
                No install needed
              </StatusBadge>
              <h3
                className="m-0 text-xl font-bold tracking-tight"
                style={{ fontFamily: "var(--font-display)" }}
              >
                Instant on the Web
              </h3>
              <p className="m-0 text-sm leading-6" style={{ color: "var(--text-secondary)" }}>
                Best for quick mockups, demos, and public web pages on any phone or computer. Just paste a link and start tapping.
              </p>
              <ul className="m-0 list-none space-y-1.5 p-0 text-sm" style={{ color: "var(--text-primary)" }}>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: "var(--state-original)" }} aria-hidden="true" />
                  Works right in Safari, Chrome, or Firefox
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: "var(--state-original)" }} aria-hidden="true" />
                  Share an edited preview link in one tap
                </li>
              </ul>
            </div>
            <div>
              <Link href="/open/" style={{ textDecoration: "none" }}>
                <Button variant="primary" size="md" className="min-h-[44px] w-full sm:w-auto">
                  Open Live Editor
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
            </div>
          </div>

          <div className="rl-card flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <StatusBadge tone="brand" dot={false}>
                <Smartphone className="h-3 w-3" aria-hidden="true" />
                For logged-in sites
              </StatusBadge>
              <h3
                className="m-0 text-xl font-bold tracking-tight"
                style={{ fontFamily: "var(--font-display)" }}
              >
                Browser Helper
              </h3>
              <p className="m-0 text-sm leading-6" style={{ color: "var(--text-secondary)" }}>
                Best when you want to edit private dashboards or sites where you&apos;re already signed in. Runs privately inside your own browser.
              </p>
              <ul className="m-0 list-none space-y-1.5 p-0 text-sm" style={{ color: "var(--text-primary)" }}>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: "var(--state-original)" }} aria-hidden="true" />
                  Guided setup for iPhone, Android, and Desktop
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: "var(--state-original)" }} aria-hidden="true" />
                  Keeps your edits saved every time you refresh
                </li>
              </ul>
            </div>
            <div>
              <Link href="/mobile/" style={{ textDecoration: "none" }}>
                <Button variant="secondary" size="md" className="min-h-[44px] w-full sm:w-auto">
                  Get Browser Helper
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* My Edited Websites Grid */}
      <section aria-labelledby="websites-heading" className="space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="websites-heading"
                className="m-0 text-2xl font-bold tracking-tight"
                style={{ fontFamily: "var(--font-display)", letterSpacing: "-0.02em" }}
              >
                My Edited Websites
              </h2>
              {hasSampleOnly ? (
                <StatusBadge tone="neutral">Sample Views</StatusBadge>
              ) : null}
            </div>
            <p className="m-0 mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>
              {hasSampleOnly
                ? "Friendly example websites so you can explore Saved Views right away. Add your own anytime."
                : "Flip a website on or off anytime without losing your saved edits."}
            </p>
          </div>

          <Button variant="secondary" size="sm" onClick={() => setAddModalOpen(true)} className="min-h-[44px] sm:min-h-0">
            <Plus className="h-4 w-4" aria-hidden="true" />
            Add Website
          </Button>
        </div>

        {/* Quick Search Bar */}
        <div className="relative max-w-md">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
            style={{ color: "var(--text-secondary)" }}
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search sites or edits..."
            className="studio-input min-h-[44px] sm:min-h-0"
            style={{ paddingLeft: 40 }}
            aria-label="Search sites or edits"
          />
        </div>

        {filteredOrigins.length === 0 ? (
          <EmptyState
            icon={<Globe className="h-5 w-5" />}
            title={query ? "No matching websites found" : "No edited websites yet"}
            description={
              query
                ? `We couldn't find any saved websites matching "${query}". Try a different search or add a new website.`
                : "Add a website address to start organizing your Saved Views and Before → After edits."
            }
            action={
              query ? (
                <Button variant="secondary" size="sm" onClick={() => setQuery("")}>
                  Clear Search
                </Button>
              ) : (
                <Button variant="primary" size="sm" onClick={() => setAddModalOpen(true)}>
                  <Plus className="h-4 w-4" />
                  Add Website
                </Button>
              )
            }
          />
        ) : (
          <motion.div
            variants={cardGridVariants}
            initial="hidden"
            animate="visible"
            className="grid gap-5 md:grid-cols-2 lg:grid-cols-3"
          >
            {filteredOrigins.map((origin, idx) => {
              const activeSession = getActiveSession(origin);
              const isShowingEdits = Boolean(activeSession?.isEnabled && !activeSession?.livePreviewBypass);
              const enabledEdits = activeSession?.rules.filter((r) => r.enabled) ?? [];
              const previewRules = activeSession?.rules.slice(0, 2) ?? [];
              const hostname = extractOriginHostname(origin.origin);
              const siteHref = `/site/?origin=${encodeURIComponent(origin.origin)}${
                activeSession ? `&view=${encodeURIComponent(activeSession.id)}` : ""
              }`;

              return (
                <motion.div
                  key={origin.id}
                  variants={cardItemVariants}
                  custom={idx}
                  className="rl-card rl-card--interactive flex flex-col justify-between gap-4"
                >
                  <div className="space-y-4">
                    {/* Card Header */}
                    <div className="flex items-start justify-between gap-3">
                      <Link
                        href={siteHref}
                        className="flex min-w-0 items-center gap-3"
                        style={{ textDecoration: "none", color: "inherit" }}
                      >
                        {origin.faviconUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={origin.faviconUrl}
                            alt=""
                            className="h-10 w-10 shrink-0 rounded-xl border object-cover"
                            style={{ borderColor: "var(--border-hairline)" }}
                          />
                        ) : (
                          <span
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white"
                            style={{ background: origin.accentColor || "#4F46E5" }}
                            aria-hidden="true"
                          >
                            {getMonogram(origin.label)}
                          </span>
                        )}
                        <div className="min-w-0">
                          <h3
                            className="m-0 truncate text-base font-semibold"
                            style={{ fontFamily: "var(--font-display)" }}
                          >
                            {origin.label}
                          </h3>
                          <p className="m-0 truncate text-xs" style={{ color: "var(--text-secondary)" }}>
                            {hostname}
                          </p>
                        </div>
                      </Link>

                      <ToggleSwitch
                        checked={isShowingEdits}
                        onChange={(checked) => toggleOriginEnabled(origin.id, checked)}
                        ariaLabel={
                          isShowingEdits
                            ? `Pause edits for ${origin.label}`
                            : `Turn on edits for ${origin.label}`
                        }
                      />
                    </div>

                    {/* Status + Saved View Row */}
                    <div className="flex flex-wrap items-center gap-2">
                      {isShowingEdits ? (
                        <StatusBadge tone="edited" dot>
                          {enabledEdits.length} {enabledEdits.length === 1 ? "Edit" : "Edits"} Active
                        </StatusBadge>
                      ) : (
                        <StatusBadge tone="original" dot>
                          Showing Original
                        </StatusBadge>
                      )}
                      {activeSession ? (
                        <StatusBadge tone="neutral" dot={false}>
                          <Layers className="h-3 w-3" aria-hidden="true" />
                          {activeSession.name}
                        </StatusBadge>
                      ) : null}
                      {origin.isSample ? <StatusBadge tone="brand">Sample</StatusBadge> : null}
                    </div>

                    {/* Before -> After Previews */}
                    <div className="space-y-2">
                      {previewRules.length > 0 ? (
                        previewRules.map((rule) => (
                          <div key={rule.id} className="space-y-1">
                            <p className="m-0 text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                              {rule.name}
                            </p>
                            <BeforeAfterChip
                              before={rule.originalPreview || "Original text"}
                              after={rule.editedPreview || "Custom value"}
                            />
                          </div>
                        ))
                      ) : (
                        <div
                          className="flex items-center gap-2 rounded-xl border border-dashed px-3 py-3 text-xs"
                          style={{ borderColor: "var(--border-hairline)", color: "var(--text-secondary)" }}
                        >
                          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Ready for your first edit. Open to add one.</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Footer */}
                  <div
                    className="flex items-center justify-between border-t pt-3"
                    style={{ borderColor: "var(--border-hairline)" }}
                  >
                    <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
                      {origin.sessions.length} {origin.sessions.length === 1 ? "Saved View" : "Saved Views"}
                    </span>
                    <Link
                      href={siteHref}
                      className="studio-link inline-flex items-center gap-1 text-xs font-semibold"
                    >
                      Open edits
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </motion.div>
              );
            })}
          </motion.div>
        )}
      </section>

      {/* Add Website Modal */}
      <Modal
        open={addModalOpen}
        onClose={() => {
          setAddModalOpen(false);
          setFormError(null);
        }}
        title="Add a Website"
        description="Save a website so you can keep named views and organize your browser edits."
      >
        <form onSubmit={handleAddWebsite} className="space-y-4">
          <div>
            <label htmlFor="new-site-url" className="studio-label">
              Website Address
            </label>
            <input
              id="new-site-url"
              type="text"
              value={newSiteUrl}
              onChange={(e) => {
                setNewSiteUrl(e.target.value);
                setFormError(null);
              }}
              placeholder="shop.example.com"
              className="studio-input"
              autoFocus
            />
            {formError ? (
              <p className="m-0 mt-1 text-xs" style={{ color: "var(--state-danger-text)" }}>
                {formError}
              </p>
            ) : (
              <p className="studio-helper m-0 mt-1">
                We never send changes to this website&apos;s server.
              </p>
            )}
          </div>

          <div>
            <label htmlFor="new-site-label" className="studio-label">
              Friendly Name (optional)
            </label>
            <input
              id="new-site-label"
              type="text"
              value={newSiteLabel}
              onChange={(e) => setNewSiteLabel(e.target.value)}
              placeholder="My Online Store"
              className="studio-input"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setAddModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm">
              Add Website
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
