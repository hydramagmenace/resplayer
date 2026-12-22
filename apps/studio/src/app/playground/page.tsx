"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CreditCard,
  LayoutDashboard,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Store,
  Wifi,
} from "lucide-react";
import { Button, StatusBadge } from "@resplayer/ui";
import {
  apiClient,
  getBasePath,
  type DemoPrivateDashboardResult,
  type DemoStorefrontResult,
} from "@/lib/api-client";
import { FALLBACK_DEMO_PRIVATE_DASHBOARD, FALLBACK_DEMO_STOREFRONT } from "@/lib/seed";
import type { DemoPrivateDashboardData, DemoStorefrontData } from "@/lib/types";

const DEMO_AUTH_TOKEN_KEY = "resplayer_demo_auth_token";

type PlaygroundMode = "public" | "account";
type AuthFlowMode = "required" | "redirect";
type AccountTab = "overview" | "billing";

function readStoredDemoToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(DEMO_AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

function writeStoredDemoToken(token: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (token) {
      window.localStorage.setItem(DEMO_AUTH_TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(DEMO_AUTH_TOKEN_KEY);
    }
  } catch {
    // Ignore storage quota or restricted context errors
  }
}

function PlaygroundContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const basePath = getBasePath();

  const rawAuthParam = searchParams.get("auth");
  const authMode: AuthFlowMode | null =
    rawAuthParam === "required" || rawAuthParam === "redirect" ? rawAuthParam : null;
  const activeMode: PlaygroundMode = authMode ? "account" : "public";

  // Public Store state
  const [data, setData] = useState<DemoStorefrontData>(FALLBACK_DEMO_STOREFRONT);
  const [source, setSource] = useState<DemoStorefrontResult["source"]>("server");
  const [overrideHeader, setOverrideHeader] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastLoadedAt, setLastLoadedAt] = useState<string | null>(null);

  // Logged-In Account Mode state
  const [authChecked, setAuthChecked] = useState(false);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState("alex@shopexample.com");
  const [passwordInput, setPasswordInput] = useState("••••••••");
  const [signingIn, setSigningIn] = useState(false);

  const [privateData, setPrivateData] = useState<DemoPrivateDashboardData | null>(null);
  const [privateSource, setPrivateSource] = useState<DemoPrivateDashboardResult["source"]>("server");
  const [privateOverrideHeader, setPrivateOverrideHeader] = useState<string | null>(null);
  const [privateLoading, setPrivateLoading] = useState(false);
  const [privateLoadedAt, setPrivateLoadedAt] = useState<string | null>(null);
  const [accountTab, setAccountTab] = useState<AccountTab>("overview");

  const loadStorefront = useCallback(async () => {
    setLoading(true);
    try {
      const result = await apiClient.fetchDemoStorefront();
      setData(result.data);
      setSource(result.source);
      setOverrideHeader(result.overrideHeader);
      setLastLoadedAt(new Date().toLocaleTimeString());
    } finally {
      setLoading(false);
    }
  }, []);

  const loadPrivateDashboard = useCallback(async (token: string) => {
    setPrivateLoading(true);
    try {
      const result = await apiClient.fetchDemoPrivateDashboard(token);
      setPrivateData(result.data);
      setPrivateSource(result.source);
      setPrivateOverrideHeader(result.overrideHeader);
      setPrivateLoadedAt(new Date().toLocaleTimeString());
    } finally {
      setPrivateLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeMode !== "public") return;
    void loadStorefront();
  }, [activeMode, loadStorefront]);

  useEffect(() => {
    const stored = readStoredDemoToken();
    setAuthToken(stored);
    setAuthChecked(true);
    if (typeof window !== "undefined") {
      setAccountTab(window.location.hash === "#billing" ? "billing" : "overview");
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onHashChange = () => {
      setAccountTab(window.location.hash === "#billing" ? "billing" : "overview");
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  useEffect(() => {
    if (activeMode !== "account" || !authChecked || !authToken) return;
    void loadPrivateDashboard(authToken);
  }, [activeMode, authChecked, authToken, loadPrivateDashboard]);

  const handleModeSwitch = (next: PlaygroundMode) => {
    if (next === activeMode) return;
    if (next === "account") {
      router.push("/playground/?auth=required");
    } else {
      router.push("/playground/");
    }
  };

  const handleSignIn = async (event: React.FormEvent) => {
    event.preventDefault();
    setSigningIn(true);
    try {
      const loginResult = await apiClient.demoLogin(emailInput, passwordInput);
      writeStoredDemoToken(loginResult.token);
      setAuthToken(loginResult.token);
      setAccountTab("overview");
      if (authMode === "redirect") {
        router.push("/playground/?auth=redirect&view=dashboard");
      }
      await loadPrivateDashboard(loginResult.token);
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = () => {
    writeStoredDemoToken(null);
    setAuthToken(null);
    setPrivateData(null);
    setPrivateOverrideHeader(null);
    setPrivateLoadedAt(null);
    setAccountTab("overview");
    if (authMode === "redirect") {
      router.push("/playground/?auth=redirect");
    }
  };

  const handleSelectAccountTab = (tab: AccountTab) => {
    setAccountTab(tab);
    if (typeof window !== "undefined") {
      const nextUrl = `${window.location.pathname}${window.location.search}#${tab}`;
      window.history.pushState(null, "", nextUrl);
    }
  };

  const isEditedLocally = Boolean(overrideHeader) || source === "override";
  const isPrivateEditedLocally = Boolean(privateOverrideHeader) || privateSource === "override";

  return (
    <div className="space-y-8">
      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Playground mode"
          className="inline-grid grid-cols-2 gap-1 rounded-lg border p-1"
          style={{
            background: "var(--bg-subtle)",
            borderColor: "var(--border-hairline)",
          }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeMode === "public"}
            onClick={() => handleModeSwitch("public")}
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border-0 px-3.5 text-xs font-semibold whitespace-nowrap transition-colors sm:min-h-[34px] sm:text-sm"
            style={{
              background: activeMode === "public" ? "var(--bg-surface)" : "transparent",
              color: activeMode === "public" ? "var(--text-primary)" : "var(--text-secondary)",
              boxShadow: activeMode === "public" ? "0 1px 2px rgba(15,23,42,0.08)" : "none",
            }}
          >
            <Store className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Public Store</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeMode === "account"}
            onClick={() => handleModeSwitch("account")}
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border-0 px-3.5 text-xs font-semibold whitespace-nowrap transition-colors sm:min-h-[34px] sm:text-sm"
            style={{
              background: activeMode === "account" ? "var(--bg-surface)" : "transparent",
              color: activeMode === "account" ? "var(--text-primary)" : "var(--text-secondary)",
              boxShadow: activeMode === "account" ? "0 1px 2px rgba(15,23,42,0.08)" : "none",
            }}
          >
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Logged-In Account</span>
          </button>
        </div>

        <Link href="/mobile/" className="studio-link text-xs font-semibold">
          Edit your own logged-in sites
        </Link>
      </div>

      {activeMode === "public" ? (
        <>
          {/* Header */}
          <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {isEditedLocally ? (
                  <StatusBadge tone="edited" dot data-testid="playground-source-badge">
                    Edited Locally
                  </StatusBadge>
                ) : (
                  <StatusBadge tone="original" dot data-testid="playground-source-badge">
                    Live Server
                  </StatusBadge>
                )}
                <StatusBadge tone="neutral" dot={false}>
                  <Wifi className="h-3 w-3" aria-hidden="true" />
                  {isEditedLocally
                    ? "Custom view active"
                    : source === "server"
                      ? "Fresh live data"
                      : "Sample fallback data"}
                </StatusBadge>
              </div>
              <h1
                className="m-0 text-3xl font-bold tracking-tight"
                style={{ fontFamily: "var(--font-display)", letterSpacing: "-0.025em" }}
              >
                {data.storeName} Playground
              </h1>
              <p className="m-0 max-w-2xl text-sm leading-6" style={{ color: "var(--text-secondary)" }}>
                This sample storefront fetches fresh data on every page load. Open the RespLayer browser helper, click any value below, save an edit, and reload to see it persist locally.
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3 sm:flex-nowrap">
              {lastLoadedAt ? (
                <span className="whitespace-nowrap text-xs" style={{ color: "var(--text-secondary)" }}>
                  Updated {lastLoadedAt}
                </span>
              ) : null}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void loadStorefront()}
                disabled={loading}
                className="min-h-[44px] sm:min-h-[36px]"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
                Refresh Data
              </Button>
            </div>
          </section>

          {/* Featured Studio Showcase + Primary Metrics Ledger */}
          <section
            aria-label="Storefront summary metrics"
            className="overflow-hidden rounded-xl border"
            style={{ background: "var(--bg-surface)", borderColor: "var(--border-hairline)" }}
          >
            <div className="grid md:grid-cols-[1.05fr_1fr]">
              <div
                className="relative aspect-[4/3] overflow-hidden border-b md:aspect-auto md:min-h-[340px] md:border-r md:border-b-0"
                style={{ borderColor: "var(--border-hairline)", background: "var(--surface-band)" }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`${basePath}/images/demo-store-product.png`}
                  alt="Studio Pour-Over Kettle in brushed aluminum on a light stone plinth"
                  className="h-full w-full object-cover object-center dark:brightness-[0.88] dark:contrast-[1.03]"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 hidden dark:block"
                  style={{
                    background:
                      "radial-gradient(circle at 50% 48%, rgba(11,14,20,0) 45%, rgba(11,14,20,0.44) 100%)",
                  }}
                />
              </div>

              <div className="flex flex-col justify-center p-6 sm:p-8 lg:p-10">
                <h2
                  className="m-0 text-2xl font-bold tracking-tight"
                  style={{ fontFamily: "var(--font-display)", letterSpacing: "-0.025em" }}
                >
                  Studio Pour-Over Kettle
                </h2>
                <p className="m-0 mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>
                  Brushed aluminum with solid walnut handle
                </p>

                <div
                  className="mt-6 divide-y border-t border-b"
                  style={{ borderColor: "var(--border-hairline)" }}
                >
                  <div className="flex items-center justify-between gap-4 py-3.5" style={{ borderColor: "var(--border-hairline)" }}>
                    <span className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                      Monthly Revenue
                    </span>
                    <span
                      data-testid="metric-revenue"
                      className="text-2xl font-bold tracking-tight"
                      style={{ fontFamily: "var(--font-display)", color: "var(--text-primary)" }}
                    >
                      {data.metrics.revenue}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-4 py-3.5" style={{ borderColor: "var(--border-hairline)" }}>
                    <span className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                      Current Status
                    </span>
                    <span
                      data-testid="metric-status"
                      className="inline-flex items-center rounded-md px-2.5 py-1 text-sm font-semibold"
                      style={{
                        background: isEditedLocally ? "var(--state-edited-bg)" : "var(--bg-subtle)",
                        color: isEditedLocally ? "var(--state-edited-text)" : "var(--text-primary)",
                      }}
                    >
                      {data.metrics.status}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-4 py-3.5" style={{ borderColor: "var(--border-hairline)" }}>
                    <span className="text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                      Orders
                    </span>
                    <span
                      data-testid="metric-orders"
                      className="text-2xl font-bold tracking-tight"
                      style={{ fontFamily: "var(--font-display)", color: "var(--text-primary)" }}
                    >
                      {data.metrics.orders}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Featured Items Ledger */}
          <section aria-labelledby="products-heading" className="space-y-3">
            <h2
              id="products-heading"
              className="m-0 text-lg font-bold tracking-tight"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Featured Items
            </h2>

            <div className="studio-ledger">
              {data.items.map((item) => {
                const stockLabel =
                  item.stock ?? (item.inStock === false ? "Out of Stock" : "In Stock");
                const inStock = stockLabel === "In Stock";
                return (
                  <article
                    key={item.id}
                    className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center sm:px-6"
                  >
                    <div className="min-w-0">
                      <h3
                        className="m-0 text-[15px] font-semibold"
                        style={{ fontFamily: "var(--font-display)" }}
                      >
                        {item.name}
                      </h3>
                      <p className="m-0 mt-0.5 text-xs" style={{ color: "var(--text-secondary)" }}>
                        {item.category ?? "Store Item"}
                      </p>
                    </div>

                    <div className="flex items-center gap-6 sm:shrink-0">
                      <span
                        className="text-xs font-semibold"
                        style={{
                          color: inStock
                            ? "var(--state-original-text)"
                            : "var(--state-edited-text)",
                        }}
                      >
                        {stockLabel}
                      </span>
                      <span
                        className="min-w-[68px] text-right text-base font-bold"
                        style={{ fontFamily: "var(--font-display)" }}
                      >
                        {item.price}
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>

          {/* Quiet Tip */}
          <div
            className="flex flex-wrap items-center justify-between gap-3 border-t pt-5 text-sm"
            style={{ borderColor: "var(--border-hairline)", color: "var(--text-secondary)" }}
          >
            <span>
              Every refresh fetches fresh data cleanly. Active browser helper edits switch the status above to{" "}
              <strong style={{ color: "var(--state-edited-text)" }}>Edited Locally</strong>.
            </span>
            <Link href="/playground/?auth=required" className="studio-link text-xs font-semibold">
              Try Logged-In Account Demo
            </Link>
          </div>
        </>
      ) : !authChecked ? (
        <div className="rl-card py-12 text-center text-sm" style={{ color: "var(--text-secondary)" }}>
          Checking demo session...
        </div>
      ) : !authToken ? (
        /* Logged-Out View */
        <section className="mx-auto max-w-md space-y-5 py-4">
          <div className="rl-card space-y-6">
            <div className="space-y-2 text-center">
              <span
                className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl text-white"
                style={{ background: "var(--btn-solid)" }}
                aria-hidden="true"
              >
                <Lock className="h-5 w-5" />
              </span>
              <h1
                data-testid="demo-login-heading"
                className="m-0 text-2xl font-bold tracking-tight"
                style={{ fontFamily: "var(--font-display)", letterSpacing: "-0.025em" }}
              >
                Sign in to ShopExample
              </h1>
              <p className="m-0 text-sm leading-5" style={{ color: "var(--text-secondary)" }}>
                {authMode === "redirect"
                  ? "This demo signs you in and moves to your account dashboard URL."
                  : "This demo keeps the exact same page address before and after you sign in."}
              </p>
            </div>

            <form onSubmit={(e) => void handleSignIn(e)} className="space-y-4">
              <div>
                <label htmlFor="demo-email" className="studio-label">
                  Email
                </label>
                <input
                  id="demo-email"
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  className="studio-input min-h-[44px]"
                  style={{ fontSize: "16px" }}
                  autoComplete="email"
                  required
                />
              </div>

              <div>
                <label htmlFor="demo-password" className="studio-label">
                  Password
                </label>
                <input
                  id="demo-password"
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="studio-input min-h-[44px]"
                  style={{ fontSize: "16px" }}
                  autoComplete="current-password"
                  required
                />
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                data-testid="demo-signin-btn"
                disabled={signingIn}
                className="min-h-[46px] w-full"
              >
                {signingIn ? "Signing in..." : "Sign In"}
              </Button>
            </form>

            <div
              className="flex items-start gap-2 rounded-lg px-3.5 py-2.5 text-xs leading-5"
              style={{
                background: "var(--bg-subtle)",
                color: "var(--text-secondary)",
              }}
            >
              <ShieldCheck
                className="mt-0.5 h-4 w-4 shrink-0"
                style={{ color: "var(--state-original)" }}
                aria-hidden="true"
              />
              <span>
                Safe practice account. Edits stay inside your own browser and never touch a real login or password.
              </span>
            </div>
          </div>
        </section>
      ) : !privateData ? (
        <div className="rl-card py-12 text-center text-sm" style={{ color: "var(--text-secondary)" }}>
          Loading your account...
        </div>
      ) : (
        /* Logged-In Private Dashboard View (Sign Out cleanly aligned on desktop!) */
        <div className="space-y-6">
          <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {isPrivateEditedLocally ? (
                  <StatusBadge tone="edited" dot data-testid="private-source-badge">
                    Edited Locally
                  </StatusBadge>
                ) : (
                  <StatusBadge tone="original" dot data-testid="private-source-badge">
                    Live Server
                  </StatusBadge>
                )}
                <StatusBadge tone="brand" dot={false}>
                  <span data-testid="private-plan">{privateData.account.plan}</span>
                </StatusBadge>
                <StatusBadge tone="neutral" dot={false}>
                  <span data-testid="private-status">{privateData.account.status}</span>
                </StatusBadge>
              </div>
              <h1
                data-testid="private-greeting"
                className="m-0 text-3xl font-bold tracking-tight"
                style={{ fontFamily: "var(--font-display)", letterSpacing: "-0.025em" }}
              >
                Welcome back, Alex
              </h1>
              <p className="m-0 max-w-2xl text-sm leading-6" style={{ color: "var(--text-secondary)" }}>
                Signed-in demo view ({authMode === "redirect" ? "redirect login" : "same-URL login"}). Try editing the greeting, balance, and plan name with your browser helper, then reload or sign out and sign back in.
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2.5 sm:flex-nowrap sm:pt-1">
              {privateLoadedAt ? (
                <span className="whitespace-nowrap text-xs" style={{ color: "var(--text-secondary)" }}>
                  Updated {privateLoadedAt}
                </span>
              ) : null}
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void loadPrivateDashboard(authToken)}
                disabled={privateLoading}
                className="min-h-[44px] whitespace-nowrap sm:min-h-[36px]"
              >
                <RefreshCw className={`h-4 w-4 ${privateLoading ? "animate-spin" : ""}`} aria-hidden="true" />
                Refresh
              </Button>
              <Button
                variant="secondary"
                size="sm"
                data-testid="demo-signout-btn"
                onClick={handleSignOut}
                className="min-h-[44px] whitespace-nowrap sm:min-h-[36px]"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Sign Out
              </Button>
            </div>
          </section>

          {/* Overview / Billing Tabs */}
          <div
            role="tablist"
            aria-label="Account sections"
            className="inline-grid grid-cols-2 gap-1 rounded-lg border p-1"
            style={{
              background: "var(--bg-subtle)",
              borderColor: "var(--border-hairline)",
            }}
          >
            <button
              type="button"
              role="tab"
              data-testid="private-overview-tab"
              aria-selected={accountTab === "overview"}
              onClick={() => handleSelectAccountTab("overview")}
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border-0 px-3.5 text-sm font-semibold whitespace-nowrap transition-colors sm:min-h-[34px]"
              style={{
                background: accountTab === "overview" ? "var(--bg-surface)" : "transparent",
                color: accountTab === "overview" ? "var(--text-primary)" : "var(--text-secondary)",
                boxShadow: accountTab === "overview" ? "0 1px 2px rgba(15,23,42,0.08)" : "none",
              }}
            >
              <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Overview</span>
            </button>
            <button
              type="button"
              role="tab"
              data-testid="private-billing-tab"
              aria-selected={accountTab === "billing"}
              onClick={() => handleSelectAccountTab("billing")}
              className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-[6px] border-0 px-3.5 text-sm font-semibold whitespace-nowrap transition-colors sm:min-h-[34px]"
              style={{
                background: accountTab === "billing" ? "var(--bg-surface)" : "transparent",
                color: accountTab === "billing" ? "var(--text-primary)" : "var(--text-secondary)",
                boxShadow: accountTab === "billing" ? "0 1px 2px rgba(15,23,42,0.08)" : "none",
              }}
            >
              <CreditCard className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Billing</span>
            </button>
          </div>

          {accountTab === "overview" ? (
            <section
              aria-label="Private account overview"
              className="grid divide-y overflow-hidden rounded-xl border sm:grid-cols-3 sm:divide-x sm:divide-y-0"
              style={{ background: "var(--bg-surface)", borderColor: "var(--border-hairline)" }}
            >
              <div className="p-6" style={{ borderColor: "var(--border-hairline)" }}>
                <p className="m-0 text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                  Account Balance
                </p>
                <p
                  data-testid="private-balance"
                  className="m-0 mt-2 text-3xl font-bold tracking-tight"
                  style={{ fontFamily: "var(--font-display)", color: "var(--text-primary)" }}
                >
                  {privateData.metrics.balance}
                </p>
                <p className="m-0 mt-1.5 text-xs" style={{ color: "var(--text-secondary)" }}>
                  Loaded from your private dashboard endpoint.
                </p>
              </div>

              <div className="p-6" style={{ borderColor: "var(--border-hairline)" }}>
                <p className="m-0 text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                  Monthly Spend
                </p>
                <p
                  className="m-0 mt-2 text-3xl font-bold tracking-tight"
                  style={{ fontFamily: "var(--font-display)", color: "var(--text-primary)" }}
                >
                  {privateData.metrics.monthlySpend}
                </p>
                <p className="m-0 mt-1.5 text-xs" style={{ color: "var(--text-secondary)" }}>
                  Current billing cycle total.
                </p>
              </div>

              <div className="p-6" style={{ borderColor: "var(--border-hairline)" }}>
                <p className="m-0 text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                  Team Seats
                </p>
                <p
                  className="m-0 mt-2 text-3xl font-bold tracking-tight"
                  style={{ fontFamily: "var(--font-display)", color: "var(--text-primary)" }}
                >
                  {privateData.metrics.seats}
                </p>
                <p className="m-0 mt-1.5 text-xs" style={{ color: "var(--text-secondary)" }}>
                  Active members on your account.
                </p>
              </div>
            </section>
          ) : (
            <section
              aria-label="Billing summary"
              className="grid divide-y overflow-hidden rounded-xl border sm:grid-cols-3 sm:divide-x sm:divide-y-0"
              style={{ background: "var(--bg-surface)", borderColor: "var(--border-hairline)" }}
            >
              <div className="p-6" style={{ borderColor: "var(--border-hairline)" }}>
                <p className="m-0 text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                  Next Invoice
                </p>
                <p
                  className="m-0 mt-2 text-xl font-bold tracking-tight"
                  style={{ fontFamily: "var(--font-display)", color: "var(--text-primary)" }}
                >
                  {privateData.billing.nextInvoiceDate}
                </p>
              </div>

              <div className="p-6" style={{ borderColor: "var(--border-hairline)" }}>
                <p className="m-0 text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                  Payment Card
                </p>
                <p
                  className="m-0 mt-2 text-xl font-bold tracking-tight"
                  style={{ fontFamily: "var(--font-display)", color: "var(--text-primary)" }}
                >
                  Ending in {privateData.billing.cardLast4}
                </p>
              </div>

              <div className="p-6" style={{ borderColor: "var(--border-hairline)" }}>
                <p className="m-0 text-xs font-medium" style={{ color: "var(--text-secondary)" }}>
                  Billing Email
                </p>
                <p
                  className="m-0 mt-2 break-all text-base font-semibold"
                  style={{ color: "var(--text-primary)" }}
                >
                  {privateData.billing.billingEmail}
                </p>
              </div>
            </section>
          )}

          <div
            className="flex flex-wrap items-center justify-between gap-3 border-t pt-5 text-sm"
            style={{ borderColor: "var(--border-hairline)", color: "var(--text-secondary)" }}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <ShieldCheck
                className="h-4 w-4 shrink-0"
                style={{ color: "var(--state-original)" }}
                aria-hidden="true"
              />
              <span>
                Signing out leaves the login heading untouched, and signing back in brings your edits right back.
              </span>
            </div>
            <Link
              href={authMode === "redirect" ? "/playground/?auth=required" : "/playground/?auth=redirect"}
              className="studio-link text-xs font-semibold"
            >
              {authMode === "redirect" ? "Try Same-URL Login" : "Try Redirect Login"}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

export default function PlaygroundPage() {
  return (
    <Suspense
      fallback={
        <div className="rl-card py-12 text-center text-sm" style={{ color: "var(--text-secondary)" }}>
          Loading Playground...
        </div>
      }
    >
      <PlaygroundContent />
    </Suspense>
  );
}
