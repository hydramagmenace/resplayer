"use client";

import React, { useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Code2, Download, Upload } from "lucide-react";
import {
  exportSessionToHar,
  importHarToRules,
  type HarDocument,
  type MatchType,
  type OverrideMode,
  type SerializedOverrideRule,
} from "@resplayer/shared";
import { Button, StatusBadge } from "@resplayer/ui";
import type { StudioOrigin, StudioRule, StudioSession } from "@/lib/types";

interface AdvancedRulePanelProps {
  origin: StudioOrigin;
  session: StudioSession;
  onSaveRule: (rule: Partial<StudioRule> & { name: string }, note?: string) => void;
  onImportRules: (rules: SerializedOverrideRule[]) => void;
}

export function AdvancedRulePanel({
  origin,
  session,
  onSaveRule,
  onImportRules,
}: AdvancedRulePanelProps) {
  const [selectedRuleId, setSelectedRuleId] = useState<string>(session.rules[0]?.id ?? "");
  const activeRule = session.rules.find((r) => r.id === selectedRuleId) ?? session.rules[0];

  const [name, setName] = useState(activeRule?.name ?? "Custom API Rule");
  const [urlPattern, setUrlPattern] = useState(activeRule?.urlPattern ?? `${origin.origin}/api/*`);
  const [matchType, setMatchType] = useState<MatchType>(activeRule?.matchType ?? "GLOB");
  const [httpMethod, setHttpMethod] = useState(activeRule?.httpMethod ?? "GET");
  const [graphqlOperation, setGraphqlOperation] = useState(activeRule?.graphqlOperation ?? "");
  const [mode, setMode] = useState<OverrideMode>(activeRule?.mode ?? "JSON_PATCH");
  const [statusCode, setStatusCode] = useState(String(activeRule?.statusCode ?? 200));
  const [latencyMs, setLatencyMs] = useState(String(activeRule?.latencyMs ?? 0));
  const [headersText, setHeadersText] = useState(
    JSON.stringify(activeRule?.responseHeaders ?? { "content-type": "application/json" }, null, 2)
  );
  const [payloadText, setPayloadText] = useState(
    JSON.stringify(
      activeRule?.inlinePayload ?? {
        __resplayerPatch: "paths",
        edits: [{ path: "$.metrics.revenue", value: "$99.00" }],
      },
      null,
      2
    )
  );
  const [statusMessage, setStatusMessage] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadRuleIntoForm = (ruleId: string) => {
    setSelectedRuleId(ruleId);
    const target = session.rules.find((r) => r.id === ruleId);
    if (!target) return;
    setName(target.name);
    setUrlPattern(target.urlPattern);
    setMatchType(target.matchType);
    setHttpMethod(target.httpMethod);
    setGraphqlOperation(target.graphqlOperation ?? "");
    setMode(target.mode);
    setStatusCode(String(target.statusCode));
    setLatencyMs(String(target.latencyMs ?? 0));
    setHeadersText(JSON.stringify(target.responseHeaders ?? { "content-type": "application/json" }, null, 2));
    setPayloadText(JSON.stringify(target.inlinePayload ?? {}, null, 2));
    setStatusMessage(null);
  };

  let payloadError: string | null = null;
  try {
    if (payloadText.trim()) JSON.parse(payloadText);
  } catch (err) {
    payloadError = err instanceof Error ? err.message : "Invalid JSON payload";
  }

  let headersError: string | null = null;
  try {
    if (headersText.trim()) {
      const parsed = JSON.parse(headersText);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        headersError = "Headers must be a JSON object";
      }
    }
  } catch (err) {
    headersError = err instanceof Error ? err.message : "Invalid JSON headers";
  }

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    if (payloadError || headersError) {
      setStatusMessage({ kind: "err", text: payloadError || headersError || "Fix JSON validation errors first." });
      return;
    }

    const parsedPayload = payloadText.trim() ? (JSON.parse(payloadText) as unknown) : undefined;
    const parsedHeaders = headersText.trim() ? (JSON.parse(headersText) as Record<string, string>) : null;
    const parsedStatus = Math.min(599, Math.max(100, Number(statusCode) || 200));
    const parsedLatency = Math.max(0, Math.min(30000, Number(latencyMs) || 0));

    onSaveRule(
      {
        id: activeRule?.id,
        name: name.trim() || "Custom API Rule",
        matchType,
        urlPattern: urlPattern.trim() || `${origin.origin}/*`,
        httpMethod,
        graphqlOperation: matchType === "GRAPHQL_OPERATION" ? graphqlOperation.trim() || null : null,
        mode,
        statusCode: parsedStatus,
        latencyMs: parsedLatency,
        responseHeaders: parsedHeaders,
        inlinePayload: parsedPayload,
      },
      "Saved from Advanced Developer Mode"
    );
    setStatusMessage({ kind: "ok", text: "Saved technical rule configuration." });
  };

  const handleExportHar = () => {
    const har = exportSessionToHar({
      enabled: session.isEnabled,
      livePreviewBypass: session.livePreviewBypass,
      sessionId: session.id,
      sessionName: session.name,
      origin: origin.origin,
      storageDriver: session.storageDriver,
      version: session.version,
      updatedAt: session.updatedAt,
      rules: session.rules,
    });
    const blob = new Blob([JSON.stringify(har, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `resplayer-${origin.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.har.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusMessage({ kind: "ok", text: "Exported HAR archive with secrets redacted." });
  };

  const handleImportHarFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as HarDocument;
      const imported = importHarToRules(parsed, { sessionId: session.id, mode: "JSON_PATCH", redact: true });
      if (imported.length === 0) {
        setStatusMessage({ kind: "err", text: "No JSON API entries found in that HAR file." });
      } else {
        onImportRules(imported);
        setStatusMessage({ kind: "ok", text: `Imported ${imported.length} rule(s) from HAR.` });
      }
    } catch {
      setStatusMessage({ kind: "err", text: "Could not parse HAR JSON file." });
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <section
      className="mt-8 rounded-2xl border p-6"
      style={{
        background: "var(--bg-surface)",
        borderColor: "var(--state-edited)",
      }}
    >
      <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <StatusBadge tone="edited" dot>
              Advanced Developer Mode
            </StatusBadge>
          </div>
          <h3
            className="m-0 mt-2 flex items-center gap-2 text-lg font-bold"
            style={{ fontFamily: "var(--font-display)" }}
          >
            <Code2 className="h-5 w-5" aria-hidden="true" />
            Raw Rule Inspector &amp; HAR Tools
          </h3>
          <p className="m-0 mt-1 text-sm" style={{ color: "var(--text-secondary)" }}>
            Configure URL patterns, HTTP methods, match types, response payloads, simulated latency, and HAR archives.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".har,.json,application/json"
            onChange={(e) => void handleImportHarFile(e)}
            className="hidden"
          />
          <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Import HAR
          </Button>
          <Button variant="secondary" size="sm" onClick={handleExportHar}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export HAR
          </Button>
        </div>
      </div>

      {session.rules.length > 0 ? (
        <div className="mb-4">
          <label htmlFor="adv-rule-select" className="studio-label">
            Inspect rule
          </label>
          <select
            id="adv-rule-select"
            value={activeRule?.id ?? ""}
            onChange={(e) => loadRuleIntoForm(e.target.value)}
            className="studio-input"
          >
            {session.rules.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.mode})
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <form onSubmit={handleSave} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="min-w-0">
            <label htmlFor="adv-name" className="studio-label">
              Rule Name
            </label>
            <input
              id="adv-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="studio-input"
            />
          </div>
          <div>
            <label htmlFor="adv-pattern" className="studio-label">
              URL Pattern
            </label>
            <input
              id="adv-pattern"
              type="text"
              value={urlPattern}
              onChange={(e) => setUrlPattern(e.target.value)}
              className="studio-input font-mono-adv text-sm"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-4">
          <div>
            <label htmlFor="adv-match" className="studio-label">
              Match Type
            </label>
            <select
              id="adv-match"
              value={matchType}
              onChange={(e) => setMatchType(e.target.value as MatchType)}
              className="studio-input font-mono-adv text-sm"
            >
              <option value="GLOB">GLOB</option>
              <option value="EXACT">EXACT</option>
              <option value="REGEX">REGEX</option>
              <option value="GRAPHQL_OPERATION">GRAPHQL_OPERATION</option>
            </select>
          </div>

          <div>
            <label htmlFor="adv-method" className="studio-label">
              HTTP Method
            </label>
            <select
              id="adv-method"
              value={httpMethod}
              onChange={(e) => setHttpMethod(e.target.value)}
              className="studio-input font-mono-adv text-sm"
            >
              <option value="ANY">ANY</option>
              <option value="GET">GET</option>
              <option value="POST">POST</option>
              <option value="PUT">PUT</option>
              <option value="PATCH">PATCH</option>
              <option value="DELETE">DELETE</option>
            </select>
          </div>

          <div>
            <label htmlFor="adv-mode" className="studio-label">
              Override Mode
            </label>
            <select
              id="adv-mode"
              value={mode}
              onChange={(e) => setMode(e.target.value as OverrideMode)}
              className="studio-input font-mono-adv text-sm"
            >
              <option value="JSON_PATCH">JSON_PATCH</option>
              <option value="FULL_REPLACE">FULL_REPLACE</option>
              <option value="DOM_PATCH">DOM_PATCH</option>
              <option value="PASS_THROUGH">PASS_THROUGH</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="adv-status" className="studio-label">
                Status
              </label>
              <input
                id="adv-status"
                type="number"
                min={100}
                max={599}
                value={statusCode}
                onChange={(e) => setStatusCode(e.target.value)}
                className="studio-input font-mono-adv text-sm"
              />
            </div>
            <div>
              <label htmlFor="adv-latency" className="studio-label">
                Delay ms
              </label>
              <input
                id="adv-latency"
                type="number"
                min={0}
                max={30000}
                value={latencyMs}
                onChange={(e) => setLatencyMs(e.target.value)}
                className="studio-input font-mono-adv text-sm"
              />
            </div>
          </div>
        </div>

        {matchType === "GRAPHQL_OPERATION" ? (
          <div>
            <label htmlFor="adv-gql" className="studio-label">
              GraphQL Operation Name
            </label>
            <input
              id="adv-gql"
              type="text"
              value={graphqlOperation}
              onChange={(e) => setGraphqlOperation(e.target.value)}
              placeholder="GetStorefrontSummary"
              className="studio-input font-mono-adv text-sm"
            />
          </div>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-2">
          <div className="min-w-0">
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="adv-payload" className="studio-label m-0">
                JSON Payload
              </label>
              {payloadError ? (
                <span className="text-xs font-medium" style={{ color: "var(--state-danger-text)" }}>
                  Invalid JSON
                </span>
              ) : (
                <span className="text-xs font-medium" style={{ color: "var(--state-original-text)" }}>
                  Valid JSON
                </span>
              )}
            </div>
            <textarea
              id="adv-payload"
              rows={9}
              value={payloadText}
              onChange={(e) => setPayloadText(e.target.value)}
              className="studio-input font-mono-adv text-[13px] leading-5"
              spellCheck={false}
            />
            {payloadError ? (
              <p className="m-0 mt-1 text-xs" style={{ color: "var(--state-danger-text)" }}>
                {payloadError}
              </p>
            ) : null}
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="adv-headers" className="studio-label m-0">
                Response Headers (JSON)
              </label>
              {headersError ? (
                <span className="text-xs font-medium" style={{ color: "var(--state-danger-text)" }}>
                  Invalid JSON
                </span>
              ) : (
                <span className="text-xs font-medium" style={{ color: "var(--state-original-text)" }}>
                  Valid JSON
                </span>
              )}
            </div>
            <textarea
              id="adv-headers"
              rows={9}
              value={headersText}
              onChange={(e) => setHeadersText(e.target.value)}
              className="studio-input font-mono-adv text-[13px] leading-5"
              spellCheck={false}
            />
            {headersError ? (
              <p className="m-0 mt-1 text-xs" style={{ color: "var(--state-danger-text)" }}>
                {headersError}
              </p>
            ) : null}
          </div>
        </div>

        {statusMessage ? (
          <div
            className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm"
            style={{
              background: statusMessage.kind === "ok" ? "var(--state-original-bg)" : "var(--state-danger-bg)",
              color: statusMessage.kind === "ok" ? "var(--state-original-text)" : "var(--state-danger-text)",
            }}
          >
            {statusMessage.kind === "ok" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{statusMessage.text}</span>
          </div>
        ) : null}

        <div className="flex justify-end">
          <Button type="submit" variant="primary" size="sm" disabled={Boolean(payloadError || headersError)}>
            Save Rule Configuration
          </Button>
        </div>
      </form>
    </section>
  );
}
