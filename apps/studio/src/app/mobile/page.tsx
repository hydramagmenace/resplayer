"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Monitor,
  PlusSquare,
  RefreshCw,
  RotateCcw,
  Share,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from "lucide-react";
import { Button, StatusBadge, cardItemVariants } from "@resplayer/ui";
import { getBasePath } from "@/lib/api-client";
import { useStudio } from "@/lib/store";

type DeviceTab = "ios" | "android" | "desktop";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const TABS: { id: DeviceTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "ios", label: "iPhone", icon: Smartphone },
  { id: "android", label: "Android", icon: Smartphone },
  { id: "desktop", label: "Desktop", icon: Monitor },
];

const SAFARI_HELPER_APP_STORE_URL = "https://apps.apple.com/app/userscripts/id1463298887";
const DESKTOP_EXTENSION_PATH = "apps/extension/dist";

function detectInitialTab(): DeviceTab {
  if (typeof navigator === "undefined") return "ios";
  const ua = navigator.userAgent || "";
  const isIPadOS = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  if (/iPhone|iPad|iPod/i.test(ua) || isIPadOS) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "desktop";
}

export default function MobileSetupPage() {
  const { extensionStatus, extensionVersion, recheckExtension, showToast } = useStudio();
  const [activeTab, setActiveTab] = useState<DeviceTab>("ios");
  const [detectedDevice, setDetectedDevice] = useState<DeviceTab>("desktop");
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [installingPwa, setInstallingPwa] = useState(false);
  const [showHomeScreenTip, setShowHomeScreenTip] = useState(false);

  const [bookmarkletState, setBookmarkletState] = useState<"idle" | "loading" | "copied" | "error">("idle");
  const [bookmarkletError, setBookmarkletError] = useState<string | null>(null);
  const [copiedPath, setCopiedPath] = useState(false);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const basePath = getBasePath();
  const helperFileUrl = `${basePath}/mobile/resplayer.user.js`;
  const chromeZipUrl = `${basePath}/mobile/resplayer-chrome-mv3.zip`;
  const firefoxZipUrl = `${basePath}/mobile/resplayer-firefox-mv3.zip`;
  const iosSafariZipUrl = `${basePath}/mobile/resplayer-ios-safari-mv3.zip`;
  const bookmarkletUrl = `${basePath}/mobile/resplayer-bookmarklet.txt`;

  useEffect(() => {
    const detected = detectInitialTab();
    setDetectedDevice(detected);
    setActiveTab(detected);

    if (typeof window === "undefined") return;

    const standaloneMatch =
      window.matchMedia?.("(display-mode: standalone)").matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
    setIsStandalone(standaloneMatch);

    const handleBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
      setShowHomeScreenTip(false);
      showToast({ message: "RespLayer added to your Home Screen!" });
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, [showToast]);

  const copyTextWithFallback = async (text: string): Promise<void> => {
    if (navigator.clipboard && window.isSecureContext) {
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
    if (!ok) throw new Error("Copy failed");
  };

  const handleInstallPwa = async () => {
    if (!deferredPrompt) {
      setShowHomeScreenTip((prev) => !prev);
      return;
    }
    setInstallingPwa(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setIsStandalone(true);
        showToast({ message: "Adding RespLayer to your Home Screen" });
      }
      setDeferredPrompt(null);
    } catch {
      setShowHomeScreenTip(true);
      showToast({ message: "Use your browser menu to add RespLayer to your Home Screen." });
    } finally {
      setInstallingPwa(false);
    }
  };

  const handleCopyBookmarklet = async () => {
    setBookmarkletState("loading");
    setBookmarkletError(null);
    try {
      const response = await fetch(bookmarkletUrl, { cache: "no-cache" });
      if (!response.ok) {
        throw new Error(`Could not load quick editor (${response.status})`);
      }
      const code = (await response.text()).trim();
      if (!code.startsWith("javascript:")) {
        throw new Error("The quick editor file is not ready yet.");
      }
      await copyTextWithFallback(code);
      setBookmarkletState("copied");
      showToast({
        message: "Quick editor copied! Paste it into a Chrome bookmark address.",
        actionLabel: "Copy Again",
        onAction: () => {
          void handleCopyBookmarklet();
        },
      });
    } catch (err) {
      setBookmarkletState("error");
      setBookmarkletError(
        err instanceof Error
          ? err.message
          : "Could not copy right now. Try refreshing and tapping again."
      );
    }
  };

  const handleCopyDesktopPath = async () => {
    try {
      await copyTextWithFallback(DESKTOP_EXTENSION_PATH);
      setCopiedPath(true);
      showToast({ message: "Folder path copied!" });
      window.setTimeout(() => setCopiedPath(false), 2000);
    } catch {
      showToast({ message: `Copy this folder path: ${DESKTOP_EXTENSION_PATH}` });
    }
  };

  const handleTabKeyDown = (event: React.KeyboardEvent, idx: number) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const delta = event.key === "ArrowRight" ? 1 : -1;
    const nextIdx = (idx + delta + TABS.length) % TABS.length;
    setActiveTab(TABS[nextIdx]!.id);
    tabRefs.current[nextIdx]?.focus();
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge tone="brand" dot={false}>
            <Smartphone className="h-3 w-3" aria-hidden="true" />
            Get RespLayer
          </StatusBadge>
          <StatusBadge tone="neutral">Free · Private · No account needed</StatusBadge>
        </div>

        <h1
          className="m-0 text-3xl font-bold tracking-tight sm:text-[36px] sm:leading-[44px]"
          style={{ fontFamily: "var(--font-display)", letterSpacing: "-0.025em" }}
        >
          Start editing in seconds on any device.
        </h1>
        <p className="m-0 max-w-2xl text-[15px] leading-6" style={{ color: "var(--text-secondary)" }}>
          Most people don&apos;t need to install anything. Open a website straight on the web, or add the free helper for pages you&apos;re signed into.
        </p>
      </section>

      {/* Primary Hero Card: Zero-Install */}
      <section
        aria-labelledby="instant-hero-heading"
        className="rl-card space-y-5"
        style={{
          borderColor: "var(--brand-primary)",
          boxShadow: "0 0 0 1px var(--brand-glow), var(--shadow-card)",
        }}
      >
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="flex min-w-0 items-start gap-3.5">
            <span
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white"
              style={{ background: "#4F46E5" }}
              aria-hidden="true"
            >
              <Globe className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                <StatusBadge tone="original" dot>
                  Fastest · Works Everywhere
                </StatusBadge>
                {isStandalone ? (
                  <StatusBadge tone="brand">Saved on Home Screen</StatusBadge>
                ) : null}
              </div>
              <h2
                id="instant-hero-heading"
                className="m-0 text-xl font-bold tracking-tight sm:text-2xl"
                style={{ fontFamily: "var(--font-display)" }}
              >
                Start Editing Right Now — No Install Needed
              </h2>
              <p className="m-0 mt-1 text-sm leading-6" style={{ color: "var(--text-secondary)" }}>
                Paste a website link or open a live demo straight inside RespLayer. Save it to your Home Screen so it feels like a native app.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <Link href="/open/" style={{ textDecoration: "none" }} className="w-full sm:w-auto">
            <Button variant="primary" size="lg" className="min-h-[48px] w-full sm:w-auto">
              Open Any Website Now
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </Link>

          {isStandalone ? (
            <span
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold"
              style={{ background: "var(--state-original-bg)", color: "var(--state-original-text)" }}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
              Added to Home Screen
            </span>
          ) : (
            <Button
              variant="secondary"
              size="lg"
              onClick={() => void handleInstallPwa()}
              disabled={installingPwa}
              className="min-h-[48px] w-full sm:w-auto"
            >
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              {installingPwa ? "Opening..." : "Add App to Home Screen"}
            </Button>
          )}
        </div>

        {!isStandalone && !deferredPrompt && (showHomeScreenTip || detectedDevice === "ios") ? (
          <div
            className="flex flex-wrap items-center gap-1.5 rounded-xl border px-3.5 py-3 text-xs leading-5 sm:text-sm"
            style={{
              background: "var(--bg-subtle)",
              borderColor: "var(--border-hairline)",
              color: "var(--text-primary)",
            }}
          >
            {detectedDevice === "ios" ? (
              <>
                <span>On iPhone:</span>
                <span className="font-semibold">1.</span>
                <span>Tap</span>
                <span
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold"
                  style={{ background: "var(--bg-surface)", color: "var(--text-brand-link)" }}
                >
                  <Share className="h-3.5 w-3.5" aria-hidden="true" />
                  Share
                </span>
                <span className="font-semibold">2.</span>
                <span>Tap</span>
                <span
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold"
                  style={{ background: "var(--bg-surface)", color: "var(--text-brand-link)" }}
                >
                  <PlusSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  Add to Home Screen
                </span>
              </>
            ) : (
              <span>
                Open your browser menu and choose <strong>Install app</strong> or <strong>Add to Home Screen</strong>.
              </span>
            )}
          </div>
        ) : null}
      </section>

      {/* Secondary Card: For Websites You're Logged Into */}
      <section aria-labelledby="logged-in-heading" className="rl-card space-y-5">
        <div className="space-y-1.5">
          <h2
            id="logged-in-heading"
            className="m-0 text-xl font-bold tracking-tight sm:text-2xl"
            style={{ fontFamily: "var(--font-display)" }}
          >
            For Websites You&apos;re Logged Into
          </h2>
          <p className="m-0 text-sm leading-6" style={{ color: "var(--text-secondary)" }}>
            Pick your device to edit private dashboards or signed-in pages directly inside your own browser.{" "}
            <Link
              href="/playground/?auth=required"
              className="studio-link inline-flex items-center gap-1 font-semibold whitespace-nowrap"
            >
              Try Logged-In Demo →
            </Link>
          </p>
        </div>

        {/* Single-Row 3-Tab Selector (fits on ONE row at 390px!) */}
        <div
          role="tablist"
          aria-label="Choose your device"
          className="grid w-full grid-cols-3 gap-1 rounded-2xl border p-1 sm:inline-grid sm:w-auto sm:min-w-[340px]"
          style={{ background: "var(--bg-subtle)", borderColor: "var(--border-hairline)" }}
        >
          {TABS.map(({ id, label, icon: Icon }, idx) => {
            const selected = activeTab === id;
            return (
              <button
                key={id}
                ref={(node) => {
                  tabRefs.current[idx] = node;
                }}
                id={`tab-${id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls={`panel-${id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => setActiveTab(id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className="inline-flex min-h-[44px] min-w-0 cursor-pointer items-center justify-center gap-1 rounded-xl border-0 px-2 text-[13px] font-semibold whitespace-nowrap transition-colors sm:gap-1.5 sm:px-4 sm:text-sm"
                style={{
                  background: selected ? "#4F46E5" : "transparent",
                  color: selected ? "#FFFFFF" : "var(--text-secondary)",
                }}
              >
                <Icon className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        <AnimatePresence mode="wait">
          {activeTab === "ios" ? (
            <motion.div
              key="panel-ios"
              id="panel-ios"
              role="tabpanel"
              aria-labelledby="tab-ios"
              variants={cardItemVariants}
              initial="hidden"
              animate="visible"
              exit="hidden"
              className="space-y-4"
            >
              <p className="m-0 text-sm" style={{ color: "var(--text-secondary)" }}>
                Two quick taps to edit any website inside Safari on iPhone or iPad—no computer needed.
              </p>

              <div className="grid gap-3 sm:grid-cols-2">
                <a
                  href={SAFARI_HELPER_APP_STORE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[76px] items-center justify-between gap-3 rounded-2xl border p-4 transition-colors hover:bg-[var(--bg-subtle)]"
                  style={{
                    background: "var(--bg-surface)",
                    borderColor: "var(--border-hairline)",
                    color: "var(--text-primary)",
                    textDecoration: "none",
                  }}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                      style={{ background: "#4F46E5" }}
                      aria-hidden="true"
                    >
                      1
                    </span>
                    <div className="min-w-0">
                      <p className="m-0 text-sm font-bold">Get Free Safari Helper</p>
                      <p className="m-0 mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
                        Opens the App Store
                      </p>
                    </div>
                  </div>
                  <ExternalLink className="h-4 w-4 shrink-0" style={{ color: "var(--text-brand-link)" }} aria-hidden="true" />
                </a>

                <a
                  href={helperFileUrl}
                  download="resplayer.user.js"
                  className="flex min-h-[76px] items-center justify-between gap-3 rounded-2xl border p-4 transition-opacity hover:opacity-95"
                  style={{
                    background: "#4F46E5",
                    borderColor: "#4F46E5",
                    color: "#FFFFFF",
                    textDecoration: "none",
                  }}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/20 text-sm font-bold text-white"
                      aria-hidden="true"
                    >
                      2
                    </span>
                    <div className="min-w-0">
                      <p className="m-0 text-sm font-bold text-white">Tap to Enable RespLayer</p>
                      <p className="m-0 mt-0.5 text-xs text-white/90">
                        Adds the editor to Safari
                      </p>
                    </div>
                  </div>
                  <Download className="h-4 w-4 shrink-0 text-white" aria-hidden="true" />
                </a>
              </div>

              <div
                className="flex items-start gap-2.5 rounded-xl px-3.5 py-3 text-xs leading-5"
                style={{ background: "var(--state-original-bg)", color: "var(--state-original-text)" }}
              >
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  After downloading, open <strong>Settings → Apps → Safari → Extensions</strong>, turn on the helper, and tap <strong>Edit Page</strong> on any site.
                </span>
              </div>
            </motion.div>
          ) : null}

          {activeTab === "android" ? (
            <motion.div
              key="panel-android"
              id="panel-android"
              role="tabpanel"
              aria-labelledby="tab-android"
              variants={cardItemVariants}
              initial="hidden"
              animate="visible"
              exit="hidden"
              className="space-y-4"
            >
              <p className="m-0 text-sm" style={{ color: "var(--text-secondary)" }}>
                Pick the easiest option for your phone:
              </p>

              <div className="grid gap-4 sm:grid-cols-2">
                <div
                  className="flex flex-col justify-between gap-4 rounded-2xl border p-4"
                  style={{ background: "var(--bg-subtle)", borderColor: "var(--border-hairline)" }}
                >
                  <div className="space-y-1.5">
                    <StatusBadge tone="brand" dot={false}>
                      <Bookmark className="h-3 w-3" aria-hidden="true" />
                      Works in Chrome
                    </StatusBadge>
                    <h3 className="m-0 text-base font-bold" style={{ fontFamily: "var(--font-display)" }}>
                      1-Tap Quick Editor
                    </h3>
                    <p className="m-0 text-xs leading-5" style={{ color: "var(--text-secondary)" }}>
                      Copy once, paste into a Chrome bookmark, and tap it whenever you want to edit a page.
                    </p>
                  </div>

                  <Button
                    variant="primary"
                    size="md"
                    onClick={() => void handleCopyBookmarklet()}
                    disabled={bookmarkletState === "loading"}
                    className="min-h-[44px] w-full"
                  >
                    {bookmarkletState === "copied" ? (
                      <>
                        <Check className="h-4 w-4" aria-hidden="true" />
                        Copied!
                      </>
                    ) : bookmarkletState === "error" ? (
                      <>
                        <RotateCcw className="h-4 w-4" aria-hidden="true" />
                        Try Again
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" aria-hidden="true" />
                        {bookmarkletState === "loading" ? "Loading..." : "1-Tap Quick Editor"}
                      </>
                    )}
                  </Button>
                </div>

                <div
                  className="flex flex-col justify-between gap-4 rounded-2xl border p-4"
                  style={{ background: "var(--bg-subtle)", borderColor: "var(--border-hairline)" }}
                >
                  <div className="space-y-1.5">
                    <StatusBadge tone="original" dot>
                      Saves after refresh
                    </StatusBadge>
                    <h3 className="m-0 text-base font-bold" style={{ fontFamily: "var(--font-display)" }}>
                      1-Tap Firefox Add-on
                    </h3>
                    <p className="m-0 text-xs leading-5" style={{ color: "var(--text-secondary)" }}>
                      Download the add-on for Firefox, Edge Canary, or Kiwi Browser so edits stay after every reload.
                    </p>
                  </div>

                  <a
                    href={firefoxZipUrl}
                    download="resplayer-firefox-mv3.zip"
                    className="rl-btn rl-btn--secondary rl-btn--md min-h-[44px] w-full"
                    style={{ textDecoration: "none" }}
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Download Firefox Add-on
                  </a>
                </div>
              </div>

              {bookmarkletError ? (
                <p
                  className="m-0 rounded-xl px-3.5 py-2.5 text-xs"
                  style={{ background: "var(--state-danger-bg)", color: "var(--state-danger-text)" }}
                >
                  {bookmarkletError}
                </p>
              ) : null}
            </motion.div>
          ) : null}

          {activeTab === "desktop" ? (
            <motion.div
              key="panel-desktop"
              id="panel-desktop"
              role="tabpanel"
              aria-labelledby="tab-desktop"
              variants={cardItemVariants}
              initial="hidden"
              animate="visible"
              exit="hidden"
              className="space-y-4"
            >
              {extensionStatus === "connected" ? (
                <div
                  className="flex flex-col justify-between gap-4 rounded-2xl border p-5 sm:flex-row sm:items-center"
                  style={{
                    background: "var(--state-original-bg)",
                    borderColor: "var(--state-original)",
                    color: "var(--state-original-text)",
                  }}
                >
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" />
                    <div>
                      <h3
                        className="m-0 text-lg font-bold"
                        style={{ fontFamily: "var(--font-display)", color: "var(--state-original-text)" }}
                      >
                        Connected! You&apos;re all set
                      </h3>
                      <p className="m-0 mt-0.5 text-sm" style={{ color: "var(--state-original-text)" }}>
                        Your browser helper{extensionVersion ? ` (v${extensionVersion})` : ""} is active and ready on any website you visit.
                      </p>
                    </div>
                  </div>
                  <Link href="/open/" style={{ textDecoration: "none" }} className="shrink-0">
                    <Button variant="primary" size="md" className="min-h-[44px] w-full sm:w-auto">
                      Open Live Editor
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </Link>
                </div>
              ) : (
                <div className="space-y-4">
                  <ol className="m-0 list-none space-y-3 p-0">
                    <li
                      className="flex flex-col justify-between gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center"
                      style={{ background: "var(--bg-subtle)", borderColor: "var(--border-hairline)" }}
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <span
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                          style={{ background: "#4F46E5" }}
                          aria-hidden="true"
                        >
                          1
                        </span>
                        <div className="min-w-0">
                          <p className="m-0 text-sm font-semibold">Copy the extension folder path</p>
                          <p className="m-0 mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
                            Folder: <span className="font-mono-adv">{DESKTOP_EXTENSION_PATH}</span>
                          </p>
                        </div>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleCopyDesktopPath()}
                        className="min-h-[44px] w-full shrink-0 sm:min-h-[36px] sm:w-auto"
                      >
                        {copiedPath ? (
                          <>
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Copied!
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            Copy Path
                          </>
                        )}
                      </Button>
                    </li>

                    <li
                      className="flex flex-col justify-between gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center"
                      style={{ background: "var(--bg-subtle)", borderColor: "var(--border-hairline)" }}
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        <span
                          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                          style={{ background: "#4F46E5" }}
                          aria-hidden="true"
                        >
                          2
                        </span>
                        <div className="min-w-0">
                          <p className="m-0 text-sm font-semibold">Load it in Chrome, Brave, or Edge</p>
                          <p className="m-0 mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
                            Open your browser&apos;s Extensions page, turn on Developer Mode, choose Load Unpacked, and paste the path.
                          </p>
                        </div>
                      </div>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => void recheckExtension()}
                        className="min-h-[44px] w-full shrink-0 sm:min-h-[36px] sm:w-auto"
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        Check Again
                      </Button>
                    </li>
                  </ol>

                  <div className="flex flex-wrap items-center gap-3 text-xs" style={{ color: "var(--text-secondary)" }}>
                    <Link href="/settings/" className="studio-link">
                      Connect custom extension ID
                    </Link>
                    <span>·</span>
                    <Link href="/playground/" className="studio-link">
                      Try Sample Playground
                    </Link>
                  </div>
                </div>
              )}
            </motion.div>
          ) : null}
        </AnimatePresence>
      </section>

      {/* Collapsed Developer & Manual Downloads Disclosure */}
      <details
        className="group rounded-2xl border"
        style={{ background: "var(--bg-surface)", borderColor: "var(--border-hairline)" }}
      >
        <summary
          className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-3 px-5 py-3.5 text-sm font-semibold"
          style={{ color: "var(--text-primary)" }}
        >
          <span>Developer &amp; Manual Downloads</span>
          <ChevronDown
            className="h-4 w-4 shrink-0 transition-transform duration-150 group-open:rotate-180"
            style={{ color: "var(--text-secondary)" }}
            aria-hidden="true"
          />
        </summary>
        <div
          className="space-y-4 border-t px-5 py-4"
          style={{ borderColor: "var(--border-hairline)" }}
        >
          <p className="m-0 text-xs leading-5" style={{ color: "var(--text-secondary)" }}>
            Direct packages for manual installation, Tampermonkey/Violentmonkey, Firefox for Android, or custom Safari builds.
          </p>
          <div className="flex flex-wrap gap-2.5">
            <a
              href={helperFileUrl}
              download="resplayer.user.js"
              className="rl-btn rl-btn--secondary rl-btn--sm min-h-[44px]"
              style={{ textDecoration: "none" }}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              resplayer.user.js
            </a>
            <a
              href={chromeZipUrl}
              download="resplayer-chrome-mv3.zip"
              className="rl-btn rl-btn--secondary rl-btn--sm min-h-[44px]"
              style={{ textDecoration: "none" }}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              resplayer-chrome-mv3.zip
            </a>
            <a
              href={firefoxZipUrl}
              download="resplayer-firefox-mv3.zip"
              className="rl-btn rl-btn--secondary rl-btn--sm min-h-[44px]"
              style={{ textDecoration: "none" }}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              resplayer-firefox-mv3.zip
            </a>
            <a
              href={iosSafariZipUrl}
              download="resplayer-ios-safari-mv3.zip"
              className="rl-btn rl-btn--secondary rl-btn--sm min-h-[44px]"
              style={{ textDecoration: "none" }}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              resplayer-ios-safari-mv3.zip
            </a>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleCopyBookmarklet()}
              disabled={bookmarkletState === "loading"}
              className="min-h-[44px]"
            >
              {bookmarkletState === "copied" ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  Bookmarklet Copied!
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  Copy Mobile Bookmarklet
                </>
              )}
            </Button>
          </div>
          <p className="m-0 text-xs leading-5" style={{ color: "var(--text-secondary)" }}>
            Mac + Xcode users can package a standalone Safari extension using{" "}
            <span className="font-mono-adv">apps/extension/scripts/ios-safari-setup.sh</span>.
          </p>
        </div>
      </details>

      {/* Bottom Reassurance Strip */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 text-sm"
        style={{
          background: "var(--bg-subtle)",
          borderColor: "var(--border-hairline)",
          color: "var(--text-secondary)",
        }}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <ShieldCheck className="h-4 w-4 shrink-0" style={{ color: "var(--state-original)" }} aria-hidden="true" />
          <span>Every edit stays private on your device and never changes the real website.</span>
        </div>
        <Link href="/open/" className="studio-link inline-flex items-center gap-1 text-xs font-semibold">
          Open Live Editor
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}
