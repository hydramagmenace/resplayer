"use client";

import React, { useEffect } from "react";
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
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
} from "lucide-react";
import { Button, UndoToast } from "@resplayer/ui";
import { getBasePath } from "@/lib/api-client";
import { useStudio } from "@/lib/store";
import { Modal } from "./Modal";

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

  return (
    <div
      className={`flex flex-col ${
        isOpenRoute
          ? "h-dvh overflow-hidden pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:pb-0"
          : "min-h-screen pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:pb-0"
      }`}
    >
      <header
        className="sticky top-0 z-30 border-b"
        style={{
          background: "var(--surface-glass)",
          backdropFilter: "blur(16px) saturate(180%)",
          WebkitBackdropFilter: "blur(16px) saturate(180%)",
          borderColor: "var(--border-hairline)",
        }}
      >
        <div className="studio-container flex h-16 items-center justify-between gap-3">
          <div className="flex items-center gap-6">
            <Link
              href="/"
              className="flex items-center gap-2.5 text-decoration-none"
              style={{ textDecoration: "none", color: "var(--text-primary)" }}
            >
              <span
                className="flex h-8 w-8 items-center justify-center rounded-[10px]"
                style={{ background: "#4F46E5", color: "#FFFFFF" }}
                aria-hidden="true"
              >
                <Sparkles className="h-4 w-4" />
              </span>
              <span
                className="text-[17px] font-bold tracking-tight"
                style={{ fontFamily: "var(--font-display)" }}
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

            <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
              {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
                const isActive =
                  href === "/"
                    ? pathname === "/" || pathname.startsWith("/site/") || pathname.startsWith("/share/")
                    : pathname.startsWith(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`studio-nav-pill inline-flex items-center gap-1.5 ${
                      isActive ? "studio-nav-pill--active" : ""
                    }`}
                    style={{ textDecoration: "none" }}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    {label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {extensionStatus === "connected" ? (
              <button
                type="button"
                onClick={() => void recheckExtension()}
                className="rl-badge rl-badge--original border-0 cursor-pointer"
                title={`Browser helper connected${extensionVersion ? ` (v${extensionVersion})` : ""}. Click to refresh.`}
              >
                <span className="rl-badge__dot" aria-hidden="true" />
                <span className="hidden sm:inline">Extension Connected</span>
                <span className="sm:hidden">Connected</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setInstallModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer"
                style={{
                  background: "var(--bg-surface)",
                  borderColor: "var(--border-hairline)",
                  color: "var(--text-primary)",
                }}
              >
                <Download className="h-3.5 w-3.5" style={{ color: "var(--text-brand-link)" }} aria-hidden="true" />
                <span className="hidden sm:inline">Install Extension</span>
                <span className="sm:hidden">Install</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "light" ? "Switch to soft dark theme" : "Switch to warm light theme"}
              title={theme === "light" ? "Switch to Soft Dark" : "Switch to Warm Light"}
              className="flex h-11 w-11 items-center justify-center rounded-full border transition-colors hover:bg-[var(--bg-subtle)] cursor-pointer sm:h-9 sm:w-9"
              style={{
                background: "var(--bg-surface)",
                borderColor: "var(--border-hairline)",
                color: "var(--text-primary)",
              }}
            >
              {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {isOpenRoute ? (
        <main className="flex min-h-0 flex-1 flex-col overflow-hidden">{children}</main>
      ) : (
        <>
          <main className="flex-1 py-6 pb-24 sm:py-10 md:pb-8">
            <div className="studio-container">{children}</div>
          </main>

          <footer className="border-t py-6" style={{ borderColor: "var(--border-hairline)" }}>
            <div className="studio-container flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex items-center gap-2 text-sm" style={{ color: "var(--text-secondary)" }}>
                <ShieldCheck className="h-4 w-4 shrink-0" style={{ color: "var(--state-original)" }} aria-hidden="true" />
                <span>Zero server changes. Every edit stays safely in your browser.</span>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs" style={{ color: "var(--text-secondary)" }}>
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
                  Privacy &amp; Settings
                </Link>
              </div>
            </div>
          </footer>
        </>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="studio-bottom-nav fixed inset-x-0 bottom-0 z-30 md:hidden"
      >
        <div className="mx-auto flex max-w-md items-center justify-around gap-1 px-2 pt-2 pb-2">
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
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap text-[11px] leading-tight sm:text-xs">{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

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
        title="Install Free Browser Extension"
        description="Edit any website directly with a calm floating pill—no sign-up needed."
      >
        <div className="space-y-4">
          <ol className="m-0 list-none space-y-3 p-0">
            <li
              className="flex items-start gap-3 rounded-xl border p-3.5"
              style={{ background: "var(--bg-subtle)", borderColor: "var(--border-hairline)" }}
            >
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                style={{ background: "#4F46E5" }}
              >
                1
              </span>
              <div>
                <p className="m-0 text-sm font-semibold">Add RespLayer to Chrome or Edge</p>
                <p className="m-0 mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
                  Download the latest extension release or load the built extension folder from developer extensions.
                </p>
              </div>
            </li>
            <li
              className="flex items-start gap-3 rounded-xl border p-3.5"
              style={{ background: "var(--bg-subtle)", borderColor: "var(--border-hairline)" }}
            >
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                style={{ background: "#4F46E5" }}
              >
                2
              </span>
              <div>
                <p className="m-0 text-sm font-semibold">Open any website and click &ldquo;Edit Page&rdquo;</p>
                <p className="m-0 mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
                  Click any price, label, or number, type your change, and press Enter.
                </p>
              </div>
            </li>
            <li
              className="flex items-start gap-3 rounded-xl border p-3.5"
              style={{ background: "var(--bg-subtle)", borderColor: "var(--border-hairline)" }}
            >
              <span
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                style={{ background: "#4F46E5" }}
              >
                3
              </span>
              <div>
                <p className="m-0 text-sm font-semibold">Refresh anytime—your edits stay</p>
                <p className="m-0 mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
                  Flip the single switch between <strong>My Edits</strong> and <strong>Show Original</strong> whenever you want.
                </p>
              </div>
            </li>
          </ol>

          <div
            className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs"
            style={{ background: "var(--state-original-bg)", color: "var(--state-original-text)" }}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              You can already try RespLayer right now in the <strong>Try It Live</strong> box on Home or in the{" "}
              <strong>Playground</strong> without installing anything.
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                void recheckExtension();
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Check Connection
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              <Link href="/mobile/" onClick={() => setInstallModalOpen(false)} style={{ textDecoration: "none" }}>
                <Button variant="ghost" size="sm">
                  <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
                  Phone Setup
                </Button>
              </Link>
              <Link href="/settings/" onClick={() => setInstallModalOpen(false)} style={{ textDecoration: "none" }}>
                <Button variant="ghost" size="sm">
                  Extension ID Setup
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
