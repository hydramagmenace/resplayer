import { randomBytes } from "node:crypto";
import { Prisma, prisma } from "@resplayer/database";
import {
  domPatchConfigSchema,
  httpMethodSchema,
  matchTypeSchema,
  overrideModeSchema,
  redactSecrets,
  type SerializedOverrideRule,
} from "@resplayer/shared";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleRouteError, parseJsonBody } from "@/lib/errors";
import {
  MAX_SNAPSHOT_HTML_BYTES,
  MAX_SNAPSHOT_RULES,
  PUBLIC_SHARE_FORMAT,
  PUBLIC_SHARE_SESSION_NAME,
  PUBLIC_SHARE_TTL_MS,
  PUBLIC_SHARE_WORKSPACE_NAME,
  PUBLIC_SHARE_WORKSPACE_SLUG,
  sanitizeSnapshotHtml,
  type StoredPublicShareV2,
} from "@/lib/sanitize-snapshot";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function isValidHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

const publicShareRuleSchema = z.object({
  id: z.string().min(1).max(160).optional(),
  sessionId: z.string().min(1).max(160).optional(),
  name: z.string().min(1).max(160).optional(),
  originalPreview: z.string().max(500).optional().nullable(),
  editedPreview: z.string().max(500).optional().nullable(),
  enabled: z.boolean().optional(),
  priority: z.number().int().min(0).max(10000).optional(),
  mode: overrideModeSchema.optional(),
  matchType: matchTypeSchema.optional(),
  urlPattern: z.string().min(1).max(1024).optional(),
  httpMethod: httpMethodSchema.optional(),
  graphqlOperation: z.string().max(160).optional().nullable(),
  statusCode: z.number().int().min(100).max(599).optional(),
  responseHeaders: z.record(z.string(), z.string()).optional().nullable(),
  inlinePayload: z.unknown().optional(),
  payloadRef: z.string().max(200).optional().nullable(),
  latencyMs: z.number().int().min(0).max(30000).optional(),
  domSelector: z.string().max(512).optional().nullable(),
  domPatch: domPatchConfigSchema.optional().nullable(),
  version: z.number().int().positive().optional(),
  updatedAt: z.string().optional(),
});

const publicShareBodySchema = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    targetUrl: z
      .string()
      .trim()
      .min(1)
      .max(2048)
      .refine(isValidHttpUrl, "targetUrl must be a valid http or https URL"),
    targetOrigin: z
      .string()
      .trim()
      .min(1)
      .max(512)
      .refine(isValidHttpUrl, "targetOrigin must be a valid http or https URL")
      .optional(),
    sessionName: z.string().trim().min(1).max(120).optional(),
    rules: z.array(publicShareRuleSchema).max(MAX_SNAPSHOT_RULES).optional().default([]),
    capturedHtml: z
      .string()
      .refine(
        (html) => Buffer.byteLength(html, "utf8") <= MAX_SNAPSHOT_HTML_BYTES,
        `capturedHtml must be at most ${MAX_SNAPSHOT_HTML_BYTES} bytes (450 KB)`
      )
      .optional(),
  })
  .refine(
    (data) =>
      (data.rules?.length ?? 0) > 0 ||
      Boolean(data.capturedHtml && data.capturedHtml.trim().length > 0),
    {
      message: "Provide at least one edit rule or a capturedHtml snapshot.",
    }
  );

function generateShortShareToken(): string {
  // 10 random bytes base64url => 14 URL-safe chars (within 12-16 range)
  return randomBytes(10).toString("base64url");
}

function deriveLabelFromOrigin(origin: string): string {
  try {
    return new URL(origin).hostname.replace(/^www\./i, "") || origin;
  } catch {
    return origin;
  }
}

function normalizeAndRedactRule(
  raw: z.infer<typeof publicShareRuleSchema>,
  index: number,
  nowIso: string
): SerializedOverrideRule {
  const mode = raw.mode ?? (raw.domPatch || raw.domSelector ? "DOM_PATCH" : "JSON_PATCH");
  const selector = raw.domPatch?.selector ?? raw.domSelector ?? null;
  const domPatch =
    raw.domPatch ??
    (mode === "DOM_PATCH" && selector && typeof raw.editedPreview === "string"
      ? {
          selector,
          action: "setText" as const,
          text: raw.editedPreview,
          originalText: raw.originalPreview ?? undefined,
          fallbackTextAnchor: true,
        }
      : null);

  const normalized: SerializedOverrideRule = {
    id: raw.id?.trim() || `pub_rule_${index}_${Date.now().toString(36)}`,
    sessionId: raw.sessionId?.trim() || "public_share",
    name:
      raw.name?.trim() ||
      (raw.editedPreview ? `Changed to "${raw.editedPreview}"` : `Shared edit ${index + 1}`),
    originalPreview: raw.originalPreview ?? null,
    editedPreview: raw.editedPreview ?? null,
    enabled: raw.enabled !== false,
    priority: raw.priority ?? 100,
    mode,
    matchType: raw.matchType ?? "GLOB",
    urlPattern: raw.urlPattern?.trim() || "*",
    httpMethod: raw.httpMethod ?? (mode === "DOM_PATCH" ? "ANY" : "GET"),
    graphqlOperation: raw.graphqlOperation ?? null,
    statusCode: raw.statusCode ?? 200,
    responseHeaders: raw.responseHeaders ?? null,
    ...(raw.inlinePayload !== undefined ? { inlinePayload: raw.inlinePayload } : {}),
    payloadRef: raw.payloadRef ?? null,
    latencyMs: raw.latencyMs ?? 0,
    domSelector: selector,
    domPatch,
    version: raw.version ?? 1,
    updatedAt: raw.updatedAt ?? nowIso,
  };

  return redactSecrets(normalized);
}

export async function POST(request: Request) {
  try {
    const body = await parseJsonBody(request, publicShareBodySchema);
    const parsedTargetUrl = new URL(body.targetUrl);
    const targetOrigin = body.targetOrigin
      ? new URL(body.targetOrigin).origin
      : parsedTargetUrl.origin;
    const nowIso = new Date().toISOString();
    const sessionName = body.sessionName?.trim() || body.title?.trim() || "Shared View";
    const title =
      body.title?.trim() ||
      `${sessionName} (${deriveLabelFromOrigin(targetOrigin)})`.slice(0, 160);

    const sanitizedRules = (body.rules ?? []).map((rule, index) =>
      normalizeAndRedactRule(rule, index, nowIso)
    );

    const sanitizedHtml =
      typeof body.capturedHtml === "string" && body.capturedHtml.trim().length > 0
        ? sanitizeSnapshotHtml(body.capturedHtml)
        : undefined;

    const payload: StoredPublicShareV2 = {
      format: PUBLIC_SHARE_FORMAT,
      targetUrl: parsedTargetUrl.toString(),
      targetOrigin,
      sessionName,
      rules: sanitizedRules,
      ...(sanitizedHtml ? { capturedHtml: sanitizedHtml } : {}),
    };

    const workspace = await prisma.workspace.upsert({
      where: { slug: PUBLIC_SHARE_WORKSPACE_SLUG },
      update: {},
      create: {
        slug: PUBLIC_SHARE_WORKSPACE_SLUG,
        name: PUBLIC_SHARE_WORKSPACE_NAME,
      },
    });

    const originRecord = await prisma.targetOrigin.upsert({
      where: {
        workspaceId_origin: {
          workspaceId: workspace.id,
          origin: targetOrigin,
        },
      },
      update: {},
      create: {
        workspaceId: workspace.id,
        origin: targetOrigin,
        label: deriveLabelFromOrigin(targetOrigin),
      },
    });

    let bucketSession = await prisma.overrideSession.findFirst({
      where: {
        originId: originRecord.id,
        name: PUBLIC_SHARE_SESSION_NAME,
      },
    });

    if (!bucketSession) {
      bucketSession = await prisma.overrideSession.create({
        data: {
          originId: originRecord.id,
          name: PUBLIC_SHARE_SESSION_NAME,
          description: "Internal container for public share links",
          isEnabled: true,
          livePreviewBypass: false,
          storageDriver: "LOCAL_STORAGE",
        },
      });
    }

    const expiresAt = new Date(Date.now() + PUBLIC_SHARE_TTL_MS);

    let createdToken: string | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const candidate = generateShortShareToken();
      try {
        const snapshot = await prisma.sharedSnapshot.create({
          data: {
            sessionId: bucketSession.id,
            shareToken: candidate,
            title,
            frozenRules: payload as unknown as Prisma.InputJsonValue,
            expiresAt,
          },
        });
        createdToken = snapshot.shareToken;
        break;
      } catch (err) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === "P2002" &&
          attempt < 2
        ) {
          continue;
        }
        throw err;
      }
    }

    if (!createdToken) {
      throw new ApiError(500, "TOKEN_GENERATION_FAILED", "Could not allocate share token");
    }

    return NextResponse.json(
      {
        shareToken: createdToken,
        expiresAt: expiresAt.toISOString(),
        hasCapturedHtml: Boolean(sanitizedHtml),
      },
      { status: 201 }
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
