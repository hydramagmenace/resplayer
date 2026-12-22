"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  Download,
  Globe,
  MoveRight,
  Newspaper,
  Plus,
  Search,
  ShoppingBag,
} from "lucide-react";
import {
  BeforeAfterChip,
  Button,
  EmptyState,
  StatusBadge,
  ToggleSwitch,
} from "@resplayer/ui";
import { InteractiveSandbox } from "@/components/InteractiveSandbox";
import { Modal } from "@/components/Modal";
import { getBasePath } from "@/lib/api-client";
import { normalizeWebPreviewUrl } from "@/lib/share-codec";
import { useStudio } from "@/lib/store";
import { extractOriginHostname, getMonogram, type StudioOrigin } from "@/lib/types";

function getActiveSession(origin: StudioOrigin) {
  return origin.sessions.find((s) => s.id === origin.activeSessionId) ?? origin.sessions[0];
}

const LIVE_DEMOS = [
  { href: "/open/?demo=storefront", label: "Online Store", icon: ShoppingBag },
  { href: "/open/?demo=analytics", label: "Analytics Dashboard", icon: BarChart3 },
  { href: "/open/?demo=article", label: "News Article", icon: Newspaper },
] as const;

const PRINCIPLES = [
  {
    title: "Open any webpage",
    description:
      "Paste a public website address or launch one of our built-in samples right in your browser with no setup required.",
  },
  {
    title: "Tap any text to edit",
    description:
      "Change prices, labels, headlines, or order counts with instant undo and switch back to the original page anytime.",
  },
  {
    title: "Save and share safely",
    description:
      "Every edit stays locally after you refresh and exports into a clean read-only link with private details stripped out.",
  },
] as const;

export default function HomePage() {
  const router = useRouter();
  const basePath = getBasePath();
  const {
    origins,
    hasSampleOnly,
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
    <div>
      {/* Asymmetric Editorial Split Hero */}
      <section className="studio-container pt-8 pb-12 sm:pt-12 sm:pb-16 lg:pt-16 lg:pb-20">
        <div className="grid items-center gap-8 lg:grid-cols-[1.06fr_0.94fr] lg:gap-12">
          <div className="space-y-6">
            <div className="space-y-4">
              <h1
                className="m-0 text-[2.25rem] leading-[1.08] font-bold tracking-[-0.03em] sm:text-[3rem] lg:text-[3.35rem]"
                style={{ fontFamily: "var(--font-display)" }}
              >
                Edit any webpage right in your browser.
              </h1>
              <p
                className="m-0 max-w-[46ch] text-[15px] leading-6 sm:text-[17px] sm:leading-[1.55]"
                style={{ color: "var(--text-secondary)" }}
              >
                Paste a link or try a live sample below to change text, prices, and numbers locally without touching the real site.
              </p>
            </div>

            {/* Sculpted Unified URL Bar */}
            <div className="space-y-2.5 max-w-[560px]">
              <form onSubmit={handleLauncherSubmit} className="studio-url-bar">
                <div className="relative min-w-0 flex-1">
                  <Globe
                    className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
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
                  />
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  data-testid="home-open-btn"
                  className="min-h-[46px] w-full shrink-0 sm:min-h-[42px] sm:w-auto sm:px-5"
                >
                  Open website
                </Button>
              </form>

              {launcherError ? (
                <p
                  className="m-0 text-xs font-medium"
                  style={{ color: "var(--state-danger-text)" }}
                  role="alert"
                >
                  {launcherError}
                </p>
              ) : null}

              {/* Quiet Inline Demo Links */}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 pt-1">
                <span className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                  Try a demo
                </span>
                {LIVE_DEMOS.map(({ href, label, icon: Icon }) => (
                  <Link
                    key={href}
                    href={href}
                    className="inline-flex min-h-[44px] items-center gap-1.5 text-[13px] font-semibold transition-colors hover:underline sm:min-h-[32px]"
                    style={{
                      color: "var(--text-brand-link)",
                      textDecorationThickness: "1px",
                      textUnderlineOffset: "3px",
                    }}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </Link>
                ))}
              </div>

              <div className="hidden items-center gap-4 pt-0.5 sm:flex">
                <a
                  href={`${basePath}/mobile/resplayer-chrome-mv3.zip`}
                  download="resplayer-chrome-mv3.zip"
                  data-testid="home-download-chrome-link"
                  className="studio-link inline-flex items-center gap-1.5 text-[13px] font-semibold"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Download Chrome Extension</span>
                </a>
                <Link href="/mobile/" className="studio-link text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                  Firefox, Safari, and phone setup
                </Link>
              </div>
            </div>
          </div>

          {/* Right: Seamlessly Blended Studio Photograph with ONE Restrained Glass Edit Chip */}
          <div className="relative">
            <div className="studio-photo-blend aspect-[4/3] w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`${basePath}/images/hero-studio-scene.png`}
                alt="Brushed aluminum laptop and dark smartphone resting on pale architectural stone"
              />
            </div>

            <div
              className="studio-glass-chip absolute top-3.5 right-3.5 z-10 px-3.5 py-2.5 sm:top-5 sm:right-5"
              aria-hidden="true"
            >
              <div className="flex items-center gap-2 text-xs font-semibold">
                <span
                  className="line-through"
                  style={{ color: "var(--text-secondary)" }}
                >
                  $149.00
                </span>
                <MoveRight
                  className="h-3.5 w-3.5 shrink-0"
                  style={{ color: "var(--text-secondary)" }}
                />
                <span
                  className="rounded px-1.5 py-0.5 font-bold"
                  style={{
                    background: "var(--state-edited-bg)",
                    color: "var(--state-edited-text)",
                  }}
                >
                  $99.00
                </span>
              </div>
              <p
                className="m-0 mt-1 text-[11px] font-medium"
                style={{ color: "var(--text-secondary)" }}
              >
                Saved locally
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Full-Width Tonal Live Stage */}
      <InteractiveSandbox />

      {/* Quiet 3-Column Feature Strip (Pure Typography + Crisp Hairlines) */}
      <section className="studio-container py-14 sm:py-20" aria-label="How RespLayer works">
        <div
          className="grid divide-y border-t border-b md:grid-cols-3 md:divide-x md:divide-y-0"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          {PRINCIPLES.map((item, idx) => (
            <div
              key={item.title}
              className={`py-7 md:py-8 ${idx === 0 ? "md:pr-8" : idx === 1 ? "md:px-8" : "md:pl-8"}`}
              style={{ borderColor: "var(--border-hairline)" }}
            >
              <h2
                className="m-0 text-base font-bold tracking-tight"
                style={{ fontFamily: "var(--font-display)" }}
              >
                {item.title}
              </h2>
              <p
                className="m-0 mt-2 text-sm leading-6"
                style={{ color: "var(--text-secondary)" }}
              >
                {item.description}
              </p>
            </div>
          ))}
        </div>

        {/* Calm Two-Option Comparison */}
        <div className="mt-10 grid gap-8 md:grid-cols-2 md:gap-12">
          <div className="space-y-2.5">
            <h3
              className="m-0 text-lg font-bold tracking-tight"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Instant on the web
            </h3>
            <p className="m-0 text-sm leading-6" style={{ color: "var(--text-secondary)" }}>
              Ideal for public webpages, demos, and mockups on any phone or computer. Open a link and start editing with nothing to install.
            </p>
            <div className="pt-1">
              <Link href="/open/" className="studio-link text-sm font-semibold">
                Open live editor
              </Link>
            </div>
          </div>

          <div className="space-y-2.5">
            <h3
              className="m-0 text-lg font-bold tracking-tight"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Browser helper for signed-in sites
            </h3>
            <p className="m-0 text-sm leading-6" style={{ color: "var(--text-secondary)" }}>
              Edit private dashboards or pages where you are already logged in. Runs privately inside Safari, Chrome, Edge, or Firefox.
            </p>
            <div className="flex flex-wrap items-center gap-5 pt-1">
              <a
                href={`${basePath}/mobile/resplayer-chrome-mv3.zip`}
                download="resplayer-chrome-mv3.zip"
                className="studio-link inline-flex items-center gap-1.5 text-sm font-semibold"
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Download Chrome Extension</span>
              </a>
              <Link href="/mobile/" className="studio-link text-sm font-semibold">
                Set up browser helper
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Saved Websites Architectural Ledger */}
      <section aria-labelledby="websites-heading" className="studio-container pb-16 sm:pb-24">
        <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2
                id="websites-heading"
                className="m-0 text-2xl font-bold tracking-tight sm:text-[28px]"
                style={{ fontFamily: "var(--font-display)", letterSpacing: "-0.025em" }}
              >
                My Edited Websites
              </h2>
              {hasSampleOnly ? <StatusBadge tone="neutral">Sample Views</StatusBadge> : null}
            </div>
            <p className="m-0 text-sm" style={{ color: "var(--text-secondary)" }}>
              {hasSampleOnly
                ? "Example websites so you can explore Saved Views right away. Add your own anytime."
                : "Pause or enable a website anytime without losing your saved edits."}
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2"
                style={{ color: "var(--text-secondary)" }}
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search sites or edits..."
                className="studio-input min-h-[44px] sm:min-h-[38px]"
                style={{ paddingLeft: 36 }}
                aria-label="Search sites or edits"
              />
            </div>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => setAddModalOpen(true)}
              className="min-h-[44px] shrink-0 sm:min-h-[38px]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add website
            </Button>
          </div>
        </div>

        {filteredOrigins.length === 0 ? (
          <EmptyState
            icon={<Globe className="h-5 w-5" />}
            title={query ? "No matching websites found" : "No edited websites yet"}
            description={
              query
                ? `We couldn't find any saved websites matching "${query}". Try a different search or add a new website.`
                : "Add a website address to organize your Saved Views and local edits."
            }
            action={
              query ? (
                <Button variant="secondary" size="sm" onClick={() => setQuery("")}>
                  Clear search
                </Button>
              ) : (
                <Button variant="primary" size="sm" onClick={() => setAddModalOpen(true)}>
                  <Plus className="h-4 w-4" />
                  Add website
                </Button>
              )
            }
          />
        ) : (
          <div className="studio-ledger">
            {filteredOrigins.map((origin) => {
              const activeSession = getActiveSession(origin);
              const isShowingEdits = Boolean(activeSession?.isEnabled && !activeSession?.livePreviewBypass);
              const enabledEdits = activeSession?.rules.filter((r) => r.enabled) ?? [];
              const primaryRule = activeSession?.rules[0];
              const hostname = extractOriginHostname(origin.origin);
              const siteHref = `/site/?origin=${encodeURIComponent(origin.origin)}${
                activeSession ? `&view=${encodeURIComponent(activeSession.id)}` : ""
              }`;

              return (
                <div
                  key={origin.id}
                  className="flex flex-col gap-4 px-5 py-4 transition-colors hover:bg-[var(--bg-subtle)]/50 sm:px-6 lg:flex-row lg:items-center lg:justify-between"
                >
                  {/* Site Identity */}
                  <Link
                    href={siteHref}
                    className="flex min-w-0 items-center gap-3.5 lg:w-[260px] lg:shrink-0"
                    style={{ textDecoration: "none", color: "inherit" }}
                  >
                    {origin.faviconUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={origin.faviconUrl}
                        alt=""
                        className="h-9 w-9 shrink-0 rounded-lg border object-cover"
                        style={{ borderColor: "var(--border-hairline)" }}
                      />
                    ) : (
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white"
                        style={{ background: origin.accentColor || "#0B57D0" }}
                        aria-hidden="true"
                      >
                        {getMonogram(origin.label)}
                      </span>
                    )}
                    <div className="min-w-0">
                      <p
                        className="m-0 truncate text-[15px] font-semibold"
                        style={{ fontFamily: "var(--font-display)", color: "var(--text-primary)" }}
                      >
                        {origin.label}
                      </p>
                      <p className="m-0 truncate text-xs" style={{ color: "var(--text-secondary)" }}>
                        {hostname}
                      </p>
                    </div>
                  </Link>

                  {/* Primary Edit Preview */}
                  <div className="min-w-0 flex-1">
                    {primaryRule ? (
                      <BeforeAfterChip
                        before={primaryRule.originalPreview || "Original text"}
                        after={primaryRule.editedPreview || "Custom value"}
                      />
                    ) : (
                      <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
                        No edits saved yet
                      </span>
                    )}
                  </div>

                  {/* Status, Toggle, and Open Link */}
                  <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end lg:shrink-0">
                    <div className="flex items-center gap-2">
                      {isShowingEdits ? (
                        <StatusBadge tone="edited" dot>
                          {enabledEdits.length} {enabledEdits.length === 1 ? "Edit" : "Edits"} Active
                        </StatusBadge>
                      ) : (
                        <StatusBadge tone="original" dot>
                          Showing Original
                        </StatusBadge>
                      )}
                    </div>

                    <div className="flex items-center gap-3">
                      <ToggleSwitch
                        checked={isShowingEdits}
                        onChange={(checked) => toggleOriginEnabled(origin.id, checked)}
                        ariaLabel={
                          isShowingEdits
                            ? `Pause edits for ${origin.label}`
                            : `Turn on edits for ${origin.label}`
                        }
                      />
                      <Link
                        href={siteHref}
                        className="studio-link inline-flex min-h-[44px] items-center px-1 text-xs font-semibold whitespace-nowrap sm:min-h-0"
                      >
                        Open
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Add Website Modal */}
      <Modal
        open={addModalOpen}
        onClose={() => {
          setAddModalOpen(false);
          setFormError(null);
        }}
        title="Add a website"
        description="Save a website so you can keep named views and organize your browser edits."
      >
        <form onSubmit={handleAddWebsite} className="space-y-4">
          <div>
            <label htmlFor="new-site-url" className="studio-label">
              Website address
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
              Friendly name (optional)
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
              Add website
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
