import { prisma } from "@resplayer/database";
import { updateRuleSchema } from "@resplayer/shared";
import { NextResponse } from "next/server";
import { assertRuleAccess, requireAuth } from "@/lib/auth";
import { ApiError, handleRouteError, parseJsonBody } from "@/lib/errors";
import {
  createRuleSnapshotPayload,
  toNullableJsonInput,
} from "@/lib/serializers";

type RouteContext = {
  params: Promise<{ ruleId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { ruleId } = await context.params;
    await assertRuleAccess(auth.userId, ruleId, "VIEWER");

    const rule = await prisma.overrideRule.findUnique({
      where: { id: ruleId },
      include: {
        revisions: {
          orderBy: { versionNumber: "desc" },
        },
        session: {
          include: { origin: true },
        },
      },
    });

    return NextResponse.json({ rule });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { ruleId } = await context.params;
    const existing = await assertRuleAccess(auth.userId, ruleId, "EDITOR");

    const input = await parseJsonBody(request, updateRuleSchema);

    if (
      input.expectedVersion !== undefined &&
      existing.version !== input.expectedVersion
    ) {
      const { session: _session, ...ruleRecord } = existing;
      void _session;
      return NextResponse.json(
        {
          error: {
            code: "VERSION_CONFLICT",
            message: "Rule has been modified on the server",
          },
          serverState: ruleRecord,
        },
        { status: 409 }
      );
    }

    const responseHeaders = toNullableJsonInput(input.responseHeaders);
    const payload = toNullableJsonInput(input.payload);
    const domPatch = toNullableJsonInput(input.domPatch);

    const targetVersion = input.expectedVersion ?? existing.version;
    const nextVersion = targetVersion + 1;

    const result = await prisma.$transaction(async (tx) => {
      const updatedCount = await tx.overrideRule.updateMany({
        where: { id: ruleId, version: targetVersion },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.originalPreview !== undefined
            ? { originalPreview: input.originalPreview }
            : {}),
          ...(input.editedPreview !== undefined
            ? { editedPreview: input.editedPreview }
            : {}),
          ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
          ...(input.priority !== undefined ? { priority: input.priority } : {}),
          ...(input.mode !== undefined ? { mode: input.mode } : {}),
          ...(input.matchType !== undefined
            ? { matchType: input.matchType }
            : {}),
          ...(input.urlPattern !== undefined
            ? { urlPattern: input.urlPattern }
            : {}),
          ...(input.httpMethod !== undefined
            ? { httpMethod: input.httpMethod }
            : {}),
          ...(input.graphqlOperation !== undefined
            ? { graphqlOperation: input.graphqlOperation }
            : {}),
          ...(input.statusCode !== undefined
            ? { statusCode: input.statusCode }
            : {}),
          ...(responseHeaders !== undefined ? { responseHeaders } : {}),
          ...(payload !== undefined ? { payload } : {}),
          ...(input.latencyMs !== undefined
            ? { latencyMs: input.latencyMs }
            : {}),
          ...(input.domSelector !== undefined
            ? { domSelector: input.domSelector }
            : {}),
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

      const revision = await tx.ruleRevision.create({
        data: {
          ruleId: updatedRule.id,
          versionNumber: updatedRule.version,
          snapshotPayload: createRuleSnapshotPayload(updatedRule),
          changeNote: input.changeNote ?? `Updated to v${updatedRule.version}`,
        },
      });

      await tx.overrideSession.update({
        where: { id: updatedRule.sessionId },
        data: { updatedAt: new Date() },
      });

      return { conflict: false as const, rule: updatedRule, revision };
    });

    if (result.conflict) {
      const latest = await prisma.overrideRule.findUnique({
        where: { id: ruleId },
      });
      if (!latest) {
        throw new ApiError(404, "NOT_FOUND", "Override rule not found");
      }
      return NextResponse.json(
        {
          error: {
            code: "VERSION_CONFLICT",
            message: "Rule has been modified on the server",
          },
          serverState: latest,
        },
        { status: 409 }
      );
    }

    return NextResponse.json({
      rule: result.rule,
      revision: result.revision,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { ruleId } = await context.params;
    await assertRuleAccess(auth.userId, ruleId, "EDITOR");

    await prisma.overrideRule.delete({
      where: { id: ruleId },
    });

    return NextResponse.json({ deleted: true, id: ruleId });
  } catch (error) {
    return handleRouteError(error);
  }
}
