"use client";

import React, { useState } from "react";
import {
  Cloud,
  Code2,
  HardDrive,
  LogOut,
  Moon,
  Puzzle,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sun,
} from "lucide-react";
import { Button, StatusBadge, ToggleSwitch } from "@resplayer/ui";
import { ApiError } from "@/lib/api-client";
import { useStudio } from "@/lib/store";

export default function SettingsPage() {
  const {
    theme,
    setTheme,
    storageDriver,
    setStorageDriver,
    advancedMode,
    setAdvancedMode,
    extensionStatus,
    extensionVersion,
    extensionId,
    setExtensionId,
    recheckExtension,
    user,
    syncStatus,
    lastSyncedAt,
    login,
    register,
    logout,
    syncWithCloud,
    resetSampleData,
    showToast,
  } = useStudio();

  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [extIdDraft, setExtIdDraft] = useState(extensionId);

  const handleAuthSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setAuthError(null);
    setAuthLoading(true);
    try {
      if (authMode === "signin") {
        await login(email.trim(), password);
      } else {
        await register(email.trim(), password, displayName.trim() || undefined);
      }
      setPassword("");
    } catch (err) {
      if (err instanceof ApiError) {
        setAuthError(err.message);
      } else {
        setAuthError("Could not reach the sync service right now. Your browser edits are still safe.");
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSaveExtensionId = (event: React.FormEvent) => {
    event.preventDefault();
    setExtensionId(extIdDraft);
    void recheckExtension();
    showToast({ message: "Extension connection settings updated" });
  };

  return (
    <div className="space-y-8">
      <div className="space-y-1.5">
        <h1
          className="m-0 text-3xl font-bold tracking-tight"
          style={{ fontFamily: "var(--font-display)", letterSpacing: "-0.025em" }}
        >
          Settings
        </h1>
        <p className="m-0 text-sm" style={{ color: "var(--text-secondary)" }}>
          Choose how your edits are saved, pick your theme, or optionally connect cloud backup.
        </p>
      </div>

      {/* Unified Architectural Preferences Ledger */}
      <div className="studio-ledger">
        {/* Where Edits Are Saved */}
        <section className="space-y-4 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <HardDrive
              className="mt-0.5 h-5 w-5 shrink-0"
              style={{ color: "var(--text-brand-link)" }}
              aria-hidden="true"
            />
            <div>
              <h2 className="m-0 text-base font-semibold" style={{ fontFamily: "var(--font-display)" }}>
                Where edits are saved
              </h2>
              <p className="m-0 mt-0.5 text-sm" style={{ color: "var(--text-secondary)" }}>
                Your changes always stay on your device unless you choose to sign in for backup.
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setStorageDriver("LOCAL_STORAGE")}
              className="cursor-pointer rounded-lg border p-4 text-left transition-colors"
              style={{
                background: storageDriver === "LOCAL_STORAGE" ? "var(--brand-glow)" : "var(--bg-canvas)",
                borderColor: storageDriver === "LOCAL_STORAGE" ? "var(--brand-primary)" : "var(--border-hairline)",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                  Saved on this browser
                </span>
                {storageDriver === "LOCAL_STORAGE" ? <StatusBadge tone="brand">Active</StatusBadge> : null}
              </div>
              <p className="m-0 mt-1 text-xs leading-5" style={{ color: "var(--text-secondary)" }}>
                Stays ready even after you close tabs or restart your computer.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setStorageDriver("SESSION_STORAGE")}
              className="cursor-pointer rounded-lg border p-4 text-left transition-colors"
              style={{
                background: storageDriver === "SESSION_STORAGE" ? "var(--brand-glow)" : "var(--bg-canvas)",
                borderColor: storageDriver === "SESSION_STORAGE" ? "var(--brand-primary)" : "var(--border-hairline)",
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                  Temporary (clears when tab closes)
                </span>
                {storageDriver === "SESSION_STORAGE" ? <StatusBadge tone="brand">Active</StatusBadge> : null}
              </div>
              <p className="m-0 mt-1 text-xs leading-5" style={{ color: "var(--text-secondary)" }}>
                Handy for one-off experiments or quick screenshots that clean themselves up.
              </p>
            </button>
          </div>
        </section>

        {/* Appearance */}
        <section className="space-y-4 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            {theme === "light" ? (
              <Sun className="mt-0.5 h-5 w-5 shrink-0" style={{ color: "var(--text-brand-link)" }} aria-hidden="true" />
            ) : (
              <Moon className="mt-0.5 h-5 w-5 shrink-0" style={{ color: "var(--text-brand-link)" }} aria-hidden="true" />
            )}
            <div>
              <h2 className="m-0 text-base font-semibold" style={{ fontFamily: "var(--font-display)" }}>
                Appearance
              </h2>
              <p className="m-0 mt-0.5 text-sm" style={{ color: "var(--text-secondary)" }}>
                Architectural Daylight light mode is the default for clear readability.
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setTheme("light")}
              className="cursor-pointer rounded-lg border p-4 text-left transition-colors"
              style={{
                background: theme === "light" ? "var(--brand-glow)" : "var(--bg-canvas)",
                borderColor: theme === "light" ? "var(--brand-primary)" : "var(--border-hairline)",
              }}
            >
              <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                <Sun className="h-4 w-4" aria-hidden="true" />
                Warm Light (Default)
              </div>
              <p className="m-0 mt-1 text-xs leading-5" style={{ color: "var(--text-secondary)" }}>
                Crisp cool-white canvas with high-contrast slate ink.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setTheme("dark")}
              className="cursor-pointer rounded-lg border p-4 text-left transition-colors"
              style={{
                background: theme === "dark" ? "var(--brand-glow)" : "var(--bg-canvas)",
                borderColor: theme === "dark" ? "var(--brand-primary)" : "var(--border-hairline)",
              }}
            >
              <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: "var(--text-primary)" }}>
                <Moon className="h-4 w-4" aria-hidden="true" />
                Soft Dark
              </div>
              <p className="m-0 mt-1 text-xs leading-5" style={{ color: "var(--text-secondary)" }}>
                Midnight Obsidian surfaces with calm clear contrast.
              </p>
            </button>
          </div>
        </section>

        {/* Optional Cloud Account */}
        <section className="space-y-5 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <Cloud className="mt-0.5 h-5 w-5 shrink-0" style={{ color: "var(--text-brand-link)" }} aria-hidden="true" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="m-0 text-base font-semibold" style={{ fontFamily: "var(--font-display)" }}>
                  Optional Cloud Account
                </h2>
                <StatusBadge tone={user ? "original" : "neutral"} dot={Boolean(user)}>
                  {user ? "Signed In" : "Optional"}
                </StatusBadge>
              </div>
              <p className="m-0 mt-0.5 text-sm" style={{ color: "var(--text-secondary)" }}>
                Back up Saved Views across computers and create hosted share links. Not needed for everyday local editing.
              </p>
            </div>
          </div>

          <div
            className="flex items-start gap-2.5 rounded-lg px-3.5 py-3 text-xs leading-5"
            style={{
              background: "var(--state-original-bg)",
              color: "var(--state-original-text)",
            }}
          >
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              <strong>Privacy Guarantee:</strong> Before anything ever syncs or shares, RespLayer automatically strips passwords, cookies, sign-in keys, and secret values on your own device.
            </span>
          </div>

          {user ? (
            <div
              className="flex flex-col justify-between gap-4 rounded-lg border p-4 sm:flex-row sm:items-center"
              style={{ borderColor: "var(--border-hairline)", background: "var(--bg-canvas)" }}
            >
              <div className="min-w-0">
                <p className="m-0 break-words text-sm font-semibold">{user.displayName || user.email}</p>
                <p className="m-0 break-words text-xs" style={{ color: "var(--text-secondary)" }}>
                  {user.email}
                  {lastSyncedAt ? `, last synced ${new Date(lastSyncedAt).toLocaleTimeString()}` : ""}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void syncWithCloud()}
                  disabled={syncStatus === "syncing"}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncStatus === "syncing" ? "animate-spin" : ""}`} />
                  {syncStatus === "syncing" ? "Syncing..." : "Sync Now"}
                </Button>
                <Button variant="ghost" size="sm" onClick={() => void logout()}>
                  <LogOut className="h-3.5 w-3.5" />
                  Sign Out
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleAuthSubmit(e)} className="space-y-4">
              <div className="inline-flex items-center gap-1 rounded-lg border p-1" style={{ background: "var(--bg-subtle)", borderColor: "var(--border-hairline)" }}>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("signin");
                    setAuthError(null);
                  }}
                  className="cursor-pointer rounded-[6px] border-0 px-3 py-1.5 text-xs font-semibold"
                  style={{
                    background: authMode === "signin" ? "var(--bg-surface)" : "transparent",
                    color: authMode === "signin" ? "var(--text-primary)" : "var(--text-secondary)",
                    boxShadow: authMode === "signin" ? "0 1px 2px rgba(15,23,42,0.08)" : "none",
                  }}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode("signup");
                    setAuthError(null);
                  }}
                  className="cursor-pointer rounded-[6px] border-0 px-3 py-1.5 text-xs font-semibold"
                  style={{
                    background: authMode === "signup" ? "var(--bg-surface)" : "transparent",
                    color: authMode === "signup" ? "var(--text-primary)" : "var(--text-secondary)",
                    boxShadow: authMode === "signup" ? "0 1px 2px rgba(15,23,42,0.08)" : "none",
                  }}
                >
                  Create Free Account
                </button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {authMode === "signup" ? (
                  <div className="sm:col-span-2">
                    <label htmlFor="auth-name" className="studio-label">
                      Your Name
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="studio-input"
                    />
                  </div>
                ) : null}
                <div>
                  <label htmlFor="auth-email" className="studio-label">
                    Email
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="studio-input"
                  />
                </div>
                <div>
                  <label htmlFor="auth-password" className="studio-label">
                    Password
                  </label>
                  <input
                    id="auth-password"
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="studio-input"
                  />
                </div>
              </div>

              {authError ? (
                <p
                  className="m-0 rounded-lg px-3 py-2 text-xs"
                  style={{ background: "var(--state-danger-bg)", color: "var(--state-danger-text)" }}
                >
                  {authError}
                </p>
              ) : null}

              <div className="flex justify-end">
                <Button type="submit" variant="primary" size="sm" disabled={authLoading}>
                  {authLoading ? "Connecting..." : authMode === "signin" ? "Sign In" : "Create Account"}
                </Button>
              </div>
            </form>
          )}
        </section>

        {/* Browser Helper Connection */}
        <section className="space-y-4 p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <Puzzle className="mt-0.5 h-5 w-5 shrink-0" style={{ color: "var(--text-brand-link)" }} aria-hidden="true" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="m-0 text-base font-semibold" style={{ fontFamily: "var(--font-display)" }}>
                    Browser Helper Connection
                  </h2>
                  {extensionStatus === "connected" ? (
                    <StatusBadge tone="original" dot>
                      Connected{extensionVersion ? ` v${extensionVersion}` : ""}
                    </StatusBadge>
                  ) : (
                    <StatusBadge tone="neutral" dot>
                      Not Detected
                    </StatusBadge>
                  )}
                </div>
                <p className="m-0 mt-0.5 text-sm" style={{ color: "var(--text-secondary)" }}>
                  Detected automatically when installed. You can also enter an Extension ID if you loaded a custom build.
                </p>
              </div>
            </div>

            <Button variant="secondary" size="sm" onClick={() => void recheckExtension()}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Check Again
            </Button>
          </div>

          <form onSubmit={handleSaveExtensionId} className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <label htmlFor="extension-id" className="studio-label">
                Extension ID (optional)
              </label>
              <input
                id="extension-id"
                type="text"
                value={extIdDraft}
                onChange={(e) => setExtIdDraft(e.target.value)}
                placeholder="Paste ID from browser extensions page"
                className="studio-input"
              />
            </div>
            <Button type="submit" variant="secondary" size="md">
              Save and Connect
            </Button>
          </form>

          <div
            className="flex flex-wrap items-center justify-between gap-3 border-t pt-4"
            style={{ borderColor: "var(--border-hairline)" }}
          >
            <span className="text-xs" style={{ color: "var(--text-secondary)" }}>
              Want to preview the starter sample websites again?
            </span>
            <Button variant="ghost" size="sm" onClick={resetSampleData}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Restore Sample Views
            </Button>
          </div>
        </section>

        {/* Advanced Developer Mode */}
        <section className="p-5 sm:p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <Code2
                className="mt-0.5 h-5 w-5 shrink-0"
                style={{
                  color: advancedMode ? "var(--state-edited-text)" : "var(--text-secondary)",
                }}
                aria-hidden="true"
              />
              <div>
                <h2 className="m-0 text-base font-semibold" style={{ fontFamily: "var(--font-display)" }}>
                  Enable Advanced Developer Mode
                </h2>
                <p className="m-0 mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>
                  Unlocks custom URL patterns, raw response editors, status codes, delay controls, and file imports inside each website page. Off by default to keep things simple.
                </p>
              </div>
            </div>

            <div className="shrink-0">
              <ToggleSwitch
                checked={advancedMode}
                onChange={setAdvancedMode}
                ariaLabel="Enable Advanced Developer Mode"
              />
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
