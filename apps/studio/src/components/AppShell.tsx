"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CheckCircle2,
  Download,
  Globe,
  Home,
  Moon,
  RefreshCw,
  Settings,
  Smartphone,
  Sun,
} from "lucide-react";
import { Button, UndoToast } from "@resplayer/ui";
import { getBasePath } from "@/lib/api-client";
import { useStudio } from "@/lib/store";
import { Modal } from "./Modal";
import { RespLayerMark } from "./RespLayerMark";

const NAV_ITEMS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/open/", label: "Live Editor", icon: Globe },
  { href: "/mobile/", label: "Get App", icon: Smartphone },
  { href: "/settings/", label: "Settings", icon: Settings },
] as const;

function normalizePath(path: string): string {
  if (!path || path === "/") return "/";
  return path.endsWith("/") ? path : `${path}/`;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = normalizePath(usePathname() || "/");
  const isOpenRoute = pathname.startsWith("/open/");
  const isHomeRoute = pathname === "/";
  const [clientChromeHidden, setClientChromeHidden] = useState(false);
  const basePath = getBasePath();
  const chromeZipUrl = `${basePath}/mobile/resplayer-chrome-mv3.zip`;
  const firefoxZipUrl = `${basePath}/mobile/resplayer-firefox-mv3.zip`;
  const iosSafariZipUrl = `${basePath}/mobile/resplayer-ios-safari-mv3.zip`;

  const {
    theme,
    toggleTheme,
    extensionStatus,
    extensionVersion,
    recheckExtension,
    toast,
    dismissToast,
    installModalOpen,
    setInstallModalOpen,
    advancedMode,
  } = useStudio();

  useEffect(() => {
    if (!isOpenRoute) {
      setClientChromeHidden(false);
      return;
    }
    const handleClientView = (event: Event) => {
      const detail = (event as CustomEvent<boolean>).detail;
      setClientChromeHidden(Boolean(detail));
    };
    window.addEventListener("resplayer:client-view", handleClientView);
    return () => window.removeEventListener("resplayer:client-view", handleClientView);
  }, [isOpenRoute]);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    const { protocol, hostname } = window.location;
    if (protocol !== "https:" && protocol !== "http:") return;
    if (!window.isSecureContext && hostname !== "localhost" && hostname !== "127.0.0.1") {
      return;
    }

    const swUrl = `${getBasePath()}/sw.js`;
    navigator.serviceWorker.register(swUrl).catch(() => {
      // Ignore registration errors in unsupported or local file contexts
    });
  }, []);

  const hideAppChrome = isOpenRoute && clientChromeHidden;

  return (
    <div
      className={`flex flex-col ${
        hideAppChrome
          ? "h-dvh overflow-hidden"
          : isOpenRoute
            ? "h-dvh overflow-hidden pb-[calc(3.75rem+env(safe-area-inset-bottom))] md:pb-0"
            : "min-h-screen pb-[calc(3.75rem+env(safe-area-inset-bottom))] md:pb-0"
      }`}
    >
      {!hideAppChrome ? (
      <header
        className="sticky top-0 z-30 border-b"
        style={{
          background: "var(--surface-glass)",
          backdropFilter: "blur(18px) saturate(180%)",
          WebkitBackdropFilter: "blur(18px) saturate(180%)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div className="studio-container flex h-[60px] items-center justify-between gap-4">
          <div className="flex items-center gap-9">
            <Link
              href="/"
              className="flex items-center gap-2.5"
              style={{ textDecoration: "none", color: "var(--text-primary)" }}
            >
              <RespLayerMark size={26} />
              <span
                className="text-[16px] font-bold tracking-tight"
                style={{ fontFamily: "var(--font-display)", letterSpacing: "-0.02em" }}
              >
                RespLayer
              </span>
              {advancedMode ? (
                <span
                  className="hidden rounded-md px-1.5 py-0.5 text-[11px] font-semibold sm:inline-block"
                  style={{
                    background: "var(--state-edited-bg)",
                    color: "var(--state-edited-text)",
                  }}
                >
                  Advanced
                </span>
              ) : null}
            </Link>

            <nav className="hidden items-center gap-6 md:flex" aria-label="Main navigation">
              {NAV_ITEMS.map(({ href, label }) => {
                const isActive =
                  href === "/"
                    ? pathname === "/" || pathname.startsWith("/site/") || pathname.startsWith("/share/")
                    : pathname.startsWith(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`studio-nav-link ${isActive ? "studio-nav-link--active" : ""}`}
                    aria-current={isActive ? "page" : undefined}
                  >
                    {label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {extensionStatus === "connected" ? (
              <button
                type="button"
                onClick={() => void recheckExtension()}
                className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 border-0 bg-transparent px-2 text-xs font-semibold sm:min-h-[36px]"
                style={{ color: "var(--state-original-text)" }}
                title={`Browser helper connected${extensionVersion ? ` (v${extensionVersion})` : ""}. Click to refresh.`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ background: "var(--state-original)" }}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">Extension Connected</span>
                <span className="sm:hidden">Connected</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setInstallModalOpen(true)}
                className="inline-flex min-h-[44px] cursor-pointer items-center border-0 bg-transparent px-2 text-xs font-semibold transition-colors hover:underline sm:min-h-[36px] sm:text-[13px]"
                style={{ color: "var(--text-brand-link)", textUnderlineOffset: "3px" }}
              >
                <span className="hidden sm:inline">Install extension</span>
                <span className="sm:hidden">Install</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
              title={theme === "light" ? "Switch to Dark" : "Switch to Light"}
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border transition-colors hover:bg-[var(--bg-subtle)] sm:h-9 sm:w-9"
              style={{
                background: "transparent",
                borderColor: "var(--border-hairline)",
                color: "var(--text-primary)",
              }}
            >
              {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>
      ) : null}

      {isOpenRoute ? (
        <main className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</main>
      ) : (
        <>
          {isHomeRoute ? (
            <main className="flex-1 pb-20 md:pb-12">{children}</main>
          ) : (
            <main className="flex-1 py-8 pb-24 sm:py-12 md:pb-12">
              <div className="studio-container">{children}</div>
            </main>
          )}

          <footer className="border-t py-8" style={{ borderColor: "var(--border-hairline)" }}>
            <div className="studio-container flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-2.5 text-sm" style={{ color: "var(--text-secondary)" }}>
                <RespLayerMark size={18} />
                <span>Every edit stays in your browser and never modifies the live site.</span>
              </div>
              <div className="flex flex-wrap items-center gap-5 text-xs font-medium">
                <Link href="/open/" className="studio-link">
                  Live Editor
                </Link>
                <Link href="/playground/" className="studio-link">
                  Sample Playground
                </Link>
                <Link href="/mobile/" className="studio-link">
                  Get App
                </Link>
                <Link href="/settings/" className="studio-link">
                  Privacy and Settings
                </Link>
              </div>
            </div>
          </footer>
        </>
      )}

      {/* Mobile Bottom Tab Bar (iOS-style frosted bar, clean Cobalt active state) */}
      {!hideAppChrome ? (
      <nav
        aria-label="Mobile navigation"
        className="studio-bottom-nav fixed inset-x-0 bottom-0 z-30 md:hidden"
      >
        <div className="mx-auto flex max-w-md items-stretch justify-around px-1">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const isActive =
              href === "/"
                ? pathname === "/" || pathname.startsWith("/site/") || pathname.startsWith("/share/")
                : pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={isActive ? "page" : undefined}
                className={`studio-bottom-nav-link ${
                  isActive ? "studio-bottom-nav-link--active" : ""
                }`}
              >
                <Icon className="h-[19px] w-[19px] shrink-0" strokeWidth={isActive ? 2.2 : 1.8} aria-hidden="true" />
                <span className="whitespace-nowrap">{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
      ) : null}

      <UndoToast
        open={Boolean(toast)}
        message={toast?.message ?? ""}
        actionLabel={toast?.actionLabel}
        onAction={toast?.onAction}
        onDismiss={dismissToast}
      />

      <Modal
        open={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
        title="Install Extension"
        description="Edit any website directly in your browser with no sign-up required."
      >
        <div className="space-y-4">
          <div className="space-y-2.5">
            <a
              href={chromeZipUrl}
              download="resplayer-chrome-mv3.zip"
              data-testid="download-chrome-ext-btn"
              className="rl-btn rl-btn--primary rl-btn--lg min-h-[46px] w-full justify-center"
              style={{ textDecoration: "none" }}
            >
              <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
              Download Chrome Extension
            </a>

            <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-xs">
              <a
                href={firefoxZipUrl}
                download="resplayer-firefox-mv3.zip"
                className="studio-link inline-flex items-center gap-1.5 font-semibold"
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Download for Firefox
              </a>
              <a
                href={iosSafariZipUrl}
                download="resplayer-ios-safari-mv3.zip"
                className="studio-link inline-flex items-center gap-1.5 font-semibold"
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Download for Safari
              </a>
            </div>
          </div>

          <ol className="studio-ledger m-0 list-none p-0">
            <li className="flex items-start gap-3 p-4">
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                style={{ background: "var(--btn-solid)" }}
              >
                1
              </span>
              <div>
                <p className="m-0 text-sm font-semibold">Unzip the downloaded folder.</p>
                <p className="m-0 mt-0.5 text-xs leading-5" style={{ color: "var(--text-secondary)" }}>
                  Extract <span className="font-mono-adv">resplayer-chrome-mv3.zip</span> somewhere easy to find.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3 p-4">
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                style={{ background: "var(--btn-solid)" }}
              >
                2
              </span>
              <div>
                <p className="m-0 text-sm font-semibold">
                  Open <span className="font-mono-adv">chrome://extensions</span> and turn on Developer mode.
                </p>
                <p className="m-0 mt-0.5 text-xs leading-5" style={{ color: "var(--text-secondary)" }}>
                  Toggle Developer mode in the top right corner of the Extensions page.
                </p>
              </div>
            </li>
            <li className="flex items-start gap-3 p-4">
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                style={{ background: "var(--btn-solid)" }}
              >
                3
              </span>
              <div>
                <p className="m-0 text-sm font-semibold">Click Load unpacked and choose the unzipped folder.</p>
                <p className="m-0 mt-0.5 text-xs leading-5" style={{ color: "var(--text-secondary)" }}>
                  Visit any website, click Edit Page, and your edits stay saved on refresh.
                </p>
              </div>
            </li>
          </ol>

          <div
            className="flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-xs"
            style={{ background: "var(--state-original-bg)", color: "var(--state-original-text)" }}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Want to test right away? Open the Live Editor or Home sandbox with nothing installed.
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void recheckExtension();
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Check connection
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/mobile/" onClick={() => setInstallModalOpen(false)} style={{ textDecoration: "none" }}>
                <Button variant="ghost" size="sm">
                  <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                  Phone setup
                </Button>
              </Link>
              <Link href="/settings/" onClick={() => setInstallModalOpen(false)} style={{ textDecoration: "none" }}>
                <Button variant="ghost" size="sm">
                  Extension ID
                </Button>
              </Link>
              <Button variant="primary" size="sm" onClick={() => setInstallModalOpen(false)}>
                Got it
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
