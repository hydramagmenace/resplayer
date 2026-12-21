import { randomBytes } from "node:crypto";
import { Prisma, type OverrideRule } from "@resplayer/database";
import {
  redactSecrets,
  type DomPatchConfig,
  type SerializedOverrideRule,
} from "@resplayer/shared";

export function toNullableJsonInput(
  value: unknown
): Prisma.InputJsonValue | typeof Prisma.DbNull | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return Prisma.DbNull;
  }
  return redactSecrets(value) as Prisma.InputJsonValue;
}

export function createRuleSnapshotPayload(
  rule: OverrideRule
): Prisma.InputJsonValue {
  const snapshot = {
    name: rule.name,
    originalPreview: rule.originalPreview,
    editedPreview: rule.editedPreview,
    enabled: rule.enabled,
    priority: rule.priority,
    mode: rule.mode,
    matchType: rule.matchType,
    urlPattern: rule.urlPattern,
    httpMethod: rule.httpMethod,
    graphqlOperation: rule.graphqlOperation,
    statusCode: rule.statusCode,
    responseHeaders: rule.responseHeaders,
    payload: rule.payload,
    latencyMs: rule.latencyMs,
    domSelector: rule.domSelector,
    domPatch: rule.domPatch,
  };
  return redactSecrets(snapshot) as Prisma.InputJsonValue;
}

export function serializeRuleForSnapshot(
  rule: OverrideRule
): SerializedOverrideRule {
  const redactedHeaders = rule.responseHeaders
    ? (redactSecrets(rule.responseHeaders) as Record<string, string>)
    : null;
  const redactedPayload =
    rule.payload !== null && rule.payload !== undefined
      ? redactSecrets(rule.payload)
      : undefined;
  const redactedDomPatch = rule.domPatch
    ? (redactSecrets(rule.domPatch) as unknown as DomPatchConfig)
    : null;

  return {
    id: rule.id,
    sessionId: rule.sessionId,
    name: rule.name,
    originalPreview: rule.originalPreview,
    editedPreview: rule.editedPreview,
    enabled: rule.enabled,
    priority: rule.priority,
    mode: rule.mode,
    matchType: rule.matchType,
    urlPattern: rule.urlPattern,
    httpMethod: rule.httpMethod,
    graphqlOperation: rule.graphqlOperation,
    statusCode: rule.statusCode,
    responseHeaders: redactedHeaders,
    ...(redactedPayload !== undefined ? { inlinePayload: redactedPayload } : {}),
    payloadRef: null,
    latencyMs: rule.latencyMs,
    domSelector: rule.domSelector,
    domPatch: redactedDomPatch,
    version: rule.version,
    updatedAt: rule.updatedAt.toISOString(),
  };
}

export function generateWorkspaceSlug(base: string): string {
  const clean = base
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  const suffix = randomBytes(4).toString("hex");
  return `${clean || "workspace"}-${suffix}`;
}

export function generateShareToken(): string {
  return randomBytes(18).toString("base64url");
}

export function toPlainRecord(value: unknown): Record<string, unknown> {
  return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
}
