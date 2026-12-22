"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Download,
  Lock,
  Share2,
} from "lucide-react";
import type { SharedSnapshotData } from "@resplayer/shared";
import { BeforeAfterChip, Button, EmptyState, StatusBadge } from "@resplayer/ui";
import { ApiError, apiClient } from "@/lib/api-client";
import { decodePortableShare } from "@/lib/share-codec";
import { useStudio } from "@/lib/store";
import { extractOriginHostname } from "@/lib/types";

type ShareLoadState =
  | { status: "loading" }
  | { status: "ready"; snapshot: SharedSnapshotData; source: "cloud" | "portable" }
  | { status: "expired" }
  | { status: "not_found" };

function SharePageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { importSnapshot } = useStudio();
  const [state, setState] = useState<ShareLoadState>({ status: "loading" });
  const [importing, setImporting] = useState(false);

  const token = searchParams.get("token") || "";

  useEffect(() => {
    let active = true;

    async function load() {
      setState({ status: "loading" });

      if (token) {
        try {
          const snapshot = await apiClient.getShareSnapshot(token);
          if (active) {
            setState({ status: "ready", snapshot, source: "cloud" });
          }
          return;
        } catch (err) {
          if (err instanceof ApiError && err.status === 410) {
            if (active) setState({ status: "expired" });
            return;
          }
          if (active) setState({ status: "not_found" });
          return;
        }
      }

      if (typeof window !== "undefined") {
        const hash = window.location.hash || "";
        const dataIndex = hash.indexOf("data=");
        if (dataIndex >= 0) {
          const encoded = hash.slice(dataIndex + 5).split("&")[0] || "";
          const decoded = decodePortableShare(encoded);
          if (decoded && active) {
            setState({ status: "ready", snapshot: decoded, source: "portable" });
            return;
          }
        }
      }

      if (active) setState({ status: "not_found" });
    }

    void load();
    return () => {
      active = false;
    };
  }, [token]);

  const handleImport = async () => {
    if (state.status !== "ready") return;
    setImporting(true);
    try {
      const createdOrigin = await importSnapshot(state.snapshot);
      router.push(
        `/site/?origin=${encodeURIComponent(createdOrigin.origin)}&view=${encodeURIComponent(createdOrigin.activeSessionId)}`
      );
    } finally {
      setImporting(false);
    }
  };

  if (state.status === "loading") {
    return (
      <div className="rl-card py-16 text-center text-sm" style={{ color: "var(--text-secondary)" }}>
        Opening shared copy...
      </div>
    );
  }

  if (state.status === "expired") {
    return (
      <EmptyState
        icon={<Clock className="h-5 w-5" />}
        title="This share link has expired"
        description="Ask the sender to generate a fresh copy so you can import their Saved View."
        action={
          <Link href="/">
            <Button variant="primary" size="sm">
              <ArrowLeft className="h-4 w-4" />
              Go to Home
            </Button>
          </Link>
        }
      />
    );
  }

  if (state.status === "not_found") {
    return (
      <EmptyState
        icon={<AlertTriangle className="h-5 w-5" />}
        title="We couldn't find that shared copy"
        description="Double-check that you opened the full link, or head back to Home to explore sample views."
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

  const { snapshot, source } = state;

  return (
    <div className="space-y-8">
      <Link href="/" className="studio-link inline-flex items-center gap-1.5 text-sm font-medium">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to Home
      </Link>

      <section className="space-y-5 border-b pb-6" style={{ borderColor: "var(--border-hairline)" }}>
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-start">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge tone="brand" dot={false}>
                <Share2 className="h-3 w-3" aria-hidden="true" />
                Shared read-only preview
              </StatusBadge>
              <StatusBadge tone="neutral">
                {source === "cloud" ? "Hosted Link" : "Portable Link"}
              </StatusBadge>
            </div>
            <h1
              className="m-0 text-2xl font-bold tracking-tight sm:text-3xl"
              style={{ fontFamily: "var(--font-display)", letterSpacing: "-0.025em" }}
            >
              {snapshot.title}
            </h1>
            <p className="m-0 text-sm" style={{ color: "var(--text-secondary)" }}>
              {snapshot.originLabel || (snapshot.origin ? extractOriginHostname(snapshot.origin) : "Website")},{" "}
              {snapshot.frozenRules.length} {snapshot.frozenRules.length === 1 ? "edit" : "edits"} included
            </p>
          </div>

          <Button variant="primary" size="md" onClick={() => void handleImport()} disabled={importing}>
            <Download className="h-4 w-4" aria-hidden="true" />
            {importing ? "Importing..." : "Import to My Browser"}
          </Button>
        </div>

        <div
          className="flex items-center gap-2 rounded-lg px-3.5 py-2.5 text-xs"
          style={{ background: "var(--state-original-bg)", color: "var(--state-original-text)" }}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Safe to import: text-only changes are applied securely, and personal passwords or sign-in details are stripped automatically.
          </span>
        </div>
      </section>

      <section className="space-y-3" aria-labelledby="preview-edits-heading">
        <h2
          id="preview-edits-heading"
          className="m-0 text-lg font-bold tracking-tight"
          style={{ fontFamily: "var(--font-display)" }}
        >
          Included edits
        </h2>

        <div className="studio-ledger">
          {snapshot.frozenRules.map((rule) => (
            <div key={rule.id} className="flex flex-col gap-2.5 px-5 py-4 sm:px-6">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="m-0 text-[15px] font-semibold" style={{ fontFamily: "var(--font-display)" }}>
                  {rule.name}
                </h3>
                {rule.mode === "FULL_REPLACE" ? (
                  <StatusBadge tone="edited" dot={false}>
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    Locked
                  </StatusBadge>
                ) : null}
              </div>
              <BeforeAfterChip
                before={rule.originalPreview || "Original value"}
                after={rule.editedPreview || "Custom value"}
              />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export default function SharePage() {
  return (
    <Suspense
      fallback={
        <div className="rl-card py-16 text-center text-sm" style={{ color: "var(--text-secondary)" }}>
          Opening shared copy...
        </div>
      }
    >
      <SharePageContent />
    </Suspense>
  );
}
