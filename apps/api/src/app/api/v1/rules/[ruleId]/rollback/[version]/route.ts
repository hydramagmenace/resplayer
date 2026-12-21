import {
  prisma,
  type MatchType,
  type OverrideMode,
} from "@resplayer/database";
import { NextResponse } from "next/server";
import { assertRuleAccess, requireAuth } from "@/lib/auth";
import { ApiError, handleRouteError } from "@/lib/errors";
import {
  createRuleSnapshotPayload,
  toNullableJsonInput,
} from "@/lib/serializers";

type RouteContext = {
  params: Promise<{ ruleId: string; version: string }>;
};

interface RuleSnapshotShape {
  name?: string;
  originalPreview?: string | null;
  editedPreview?: string | null;
  enabled?: boolean;
  priority?: number;
  mode?: OverrideMode;
  matchType?: MatchType;
  urlPattern?: string;
  httpMethod?: string;
  graphqlOperation?: string | null;
  statusCode?: number;
  responseHeaders?: Record<string, string> | null;
  payload?: unknown;
  latencyMs?: number;
  domSelector?: string | null;
  domPatch?: unknown;
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { ruleId, version } = await context.params;

    if (!/^\d+$/.test(version)) {
      throw new ApiError(
        400,
        "INVALID_VERSION",
        "Version parameter must be a positive integer"
      );
    }

    const targetVersion = Number.parseInt(version, 10);
    if (!Number.isSafeInteger(targetVersion) || targetVersion < 1) {
      throw new ApiError(
        400,
        "INVALID_VERSION",
        "Version parameter must be a positive integer"
      );
    }

    const existing = await assertRuleAccess(auth.userId, ruleId, "EDITOR");

    const targetRevision = await prisma.ruleRevision.findUnique({
      where: {
        ruleId_versionNumber: {
          ruleId,
          versionNumber: targetVersion,
        },
      },
    });

    if (!targetRevision) {
      throw new ApiError(
        404,
        "REVISION_NOT_FOUND",
        `Revision v${targetVersion} not found for this rule`
      );
    }

    const snap = (targetRevision.snapshotPayload ?? {}) as RuleSnapshotShape;
    const responseHeaders = toNullableJsonInput(
      snap.responseHeaders === undefined ? null : snap.responseHeaders
    );
    const payload = toNullableJsonInput(
      snap.payload === undefined ? null : snap.payload
    );
    const domPatch = toNullableJsonInput(
      snap.domPatch === undefined ? null : snap.domPatch
    );

    const nextVersion = existing.version + 1;

    const result = await prisma.$transaction(async (tx) => {
      const updatedCount = await tx.overrideRule.updateMany({
        where: { id: ruleId, version: existing.version },
        data: {
          name: snap.name ?? existing.name,
          originalPreview:
            snap.originalPreview === undefined
              ? null
              : snap.originalPreview,
          editedPreview:
            snap.editedPreview === undefined ? null : snap.editedPreview,
          enabled: snap.enabled ?? existing.enabled,
          priority: snap.priority ?? existing.priority,
          mode: snap.mode ?? existing.mode,
          matchType: snap.matchType ?? existing.matchType,
          urlPattern: snap.urlPattern ?? existing.urlPattern,
          httpMethod: snap.httpMethod ?? existing.httpMethod,
          graphqlOperation:
            snap.graphqlOperation === undefined
              ? null
              : snap.graphqlOperation,
          statusCode: snap.statusCode ?? existing.statusCode,
          ...(responseHeaders !== undefined ? { responseHeaders } : {}),
          ...(payload !== undefined ? { payload } : {}),
          latencyMs: snap.latencyMs ?? existing.latencyMs,
          domSelector:
            snap.domSelector === undefined ? null : snap.domSelector,
          ...(domPatch !== undefined ? { domPatch } : {}),
          version: nextVersion,
        },
      });

      if (updatedCount.count !== 1) {
        return { conflict: true as const };
      }

      const updatedRule = await tx.overrideRule.findUniqueOrThrow({
        where: { id: ruleId },
      });

      const newRevision = await tx.ruleRevision.create({
        data: {
          ruleId: updatedRule.id,
          versionNumber: updatedRule.version,
          snapshotPayload: createRuleSnapshotPayload(updatedRule),
          changeNote: `Rolled back to v${targetVersion}`,
        },
      });

      await tx.overrideSession.update({
        where: { id: updatedRule.sessionId },
        data: { updatedAt: new Date() },
      });

      return { conflict: false as const, rule: updatedRule, newRevision };
    });

    if (result.conflict) {
      const latest = await prisma.overrideRule.findUnique({
        where: { id: ruleId },
      });
      return NextResponse.json(
        {
          error: {
            code: "VERSION_CONFLICT",
            message: "Rule was modified concurrently during rollback",
          },
          serverState: latest,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      rule: result.rule,
      revision: result.newRevision,
      rolledBackFromVersion: targetVersion,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
