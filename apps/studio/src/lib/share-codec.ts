import { redactSecrets, type SerializedOverrideRule, type SharedSnapshotData } from "@resplayer/shared";
import type { SharePayloadEnvelope } from "./types";

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padding = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + padding);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function encodePortableShare(payload: SharePayloadEnvelope): string {
  const safePayload: SharePayloadEnvelope = {
    ...payload,
    frozenRules: payload.frozenRules.map((rule) => ({
      ...rule,
      responseHeaders: rule.responseHeaders ? redactSecrets(rule.responseHeaders) : null,
      inlinePayload: rule.inlinePayload !== undefined ? redactSecrets(rule.inlinePayload) : undefined,
    })),
  };
  const json = JSON.stringify(safePayload);
  const bytes = new TextEncoder().encode(json);
  return bytesToBase64Url(bytes);
}

export function decodePortableShare(encoded: string): SharedSnapshotData | null {
  try {
    const clean = encoded.trim();
    if (!clean) return null;
    const bytes = base64UrlToBytes(clean);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<SharePayloadEnvelope>;
    if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.frozenRules) || !parsed.title) {
      return null;
    }
    return {
      id: `portable-${Date.now()}`,
      shareToken: "portable",
      title: String(parsed.title),
      origin: parsed.origin ? String(parsed.origin) : undefined,
      originLabel: parsed.originLabel ? String(parsed.originLabel) : null,
      frozenRules: parsed.frozenRules.map((rule) => ({
        ...rule,
        responseHeaders: rule.responseHeaders ? redactSecrets(rule.responseHeaders) : null,
        inlinePayload: rule.inlinePayload !== undefined ? redactSecrets(rule.inlinePayload) : undefined,
      })),
      expiresAt: null,
      createdAt: parsed.createdAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export interface PreviewEditsEnvelope {
  v: 1;
  sessionName?: string;
  rules: Array<Partial<SerializedOverrideRule>>;
}

function sanitizePreviewRule(
  rule: Partial<SerializedOverrideRule>
): Partial<SerializedOverrideRule> {
  return {
    ...rule,
    responseHeaders: rule.responseHeaders ? redactSecrets(rule.responseHeaders) : null,
    inlinePayload: rule.inlinePayload !== undefined ? redactSecrets(rule.inlinePayload) : undefined,
  };
}

export function encodePreviewEdits(envelope: {
  sessionName?: string;
  rules: Array<Partial<SerializedOverrideRule>>;
}): string {
  const safePayload: PreviewEditsEnvelope = {
    v: 1,
    sessionName: envelope.sessionName ? String(envelope.sessionName) : undefined,
    rules: envelope.rules.map(sanitizePreviewRule),
  };
  const json = JSON.stringify(safePayload);
  const bytes = new TextEncoder().encode(json);
  return bytesToBase64Url(bytes);
}

export function decodePreviewEdits(encoded: string): PreviewEditsEnvelope | null {
  try {
    const clean = encoded.trim();
    if (!clean) return null;
    const bytes = base64UrlToBytes(clean);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as unknown;
    if (Array.isArray(parsed)) {
      return {
        v: 1,
        rules: parsed
          .filter((item): item is Partial<SerializedOverrideRule> => Boolean(item && typeof item === "object"))
          .map(sanitizePreviewRule),
      };
    }
    if (!parsed || typeof parsed !== "object") return null;
    const obj = parsed as Partial<PreviewEditsEnvelope>;
    if (!Array.isArray(obj.rules)) return null;
    return {
      v: 1,
      sessionName: typeof obj.sessionName === "string" ? obj.sessionName : undefined,
      rules: obj.rules
        .filter((item): item is Partial<SerializedOverrideRule> => Boolean(item && typeof item === "object"))
        .map(sanitizePreviewRule),
    };
  } catch {
    return null;
  }
}

export function normalizeWebPreviewUrl(raw: string): { url: string } | { error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { error: "Paste a website link like example.com to get started." };
  }
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed);
  if (hasScheme && !/^https?:\/\//i.test(trimmed)) {
    return { error: "Please enter a regular website address starting with http:// or https://." };
  }
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { error: "Please enter a regular website address starting with http:// or https://." };
    }
    if (!parsed.hostname || !parsed.hostname.includes(".")) {
      if (parsed.hostname !== "localhost") {
        return { error: "Please enter a complete website link like example.com." };
      }
    }
    return { url: parsed.toString() };
  } catch {
    return { error: "That doesn't look like a valid website link. Try something like example.com." };
  }
}
