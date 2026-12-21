import { prisma } from "@resplayer/database";
import { createRuleSchema } from "@resplayer/shared";
import { NextResponse } from "next/server";
import { assertSessionAccess, requireAuth } from "@/lib/auth";
import { handleRouteError, parseJsonBody } from "@/lib/errors";
import {
  createRuleSnapshotPayload,
  toNullableJsonInput,
} from "@/lib/serializers";

type RouteContext = {
  params: Promise<{ sessionId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { sessionId } = await context.params;
    await assertSessionAccess(auth.userId, sessionId, "EDITOR");

    const input = await parseJsonBody(request, createRuleSchema);

    const responseHeaders = toNullableJsonInput(input.responseHeaders);
    const payload = toNullableJsonInput(input.payload);
    const domPatch = toNullableJsonInput(input.domPatch);

    const { rule, revision } = await prisma.$transaction(async (tx) => {
      const createdRule = await tx.overrideRule.create({
        data: {
          sessionId,
          authorId: auth.userId,
          name: input.name,
          originalPreview: input.originalPreview ?? null,
          editedPreview: input.editedPreview ?? null,
          enabled: input.enabled,
          priority: input.priority,
          mode: input.mode,
          matchType: input.matchType,
          urlPattern: input.urlPattern,
          httpMethod: input.httpMethod,
          graphqlOperation: input.graphqlOperation ?? null,
          statusCode: input.statusCode,
          ...(responseHeaders !== undefined ? { responseHeaders } : {}),
          ...(payload !== undefined ? { payload } : {}),
          latencyMs: input.latencyMs,
          domSelector: input.domSelector ?? null,
          ...(domPatch !== undefined ? { domPatch } : {}),
          version: 1,
        },
      });

      const createdRevision = await tx.ruleRevision.create({
        data: {
          ruleId: createdRule.id,
          versionNumber: 1,
          snapshotPayload: createRuleSnapshotPayload(createdRule),
          changeNote: input.changeNote ?? "Initial version",
        },
      });

      await tx.overrideSession.update({
        where: { id: sessionId },
        data: { updatedAt: new Date() },
      });

      return { rule: createdRule, revision: createdRevision };
    });

    return NextResponse.json({ rule, revision }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}
