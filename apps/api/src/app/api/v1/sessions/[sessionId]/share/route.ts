import { prisma, type Prisma } from "@resplayer/database";
import { createSnapshotSchema, redactSecrets } from "@resplayer/shared";
import { NextResponse } from "next/server";
import { assertSessionAccess, requireAuth } from "@/lib/auth";
import { handleRouteError, parseJsonBody } from "@/lib/errors";
import {
  generateShareToken,
  serializeRuleForSnapshot,
} from "@/lib/serializers";

type RouteContext = {
  params: Promise<{ sessionId: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { sessionId } = await context.params;
    await assertSessionAccess(auth.userId, sessionId, "EDITOR");

    const input = await parseJsonBody(request, createSnapshotSchema);

    const session = await prisma.overrideSession.findUniqueOrThrow({
      where: { id: sessionId },
      include: {
        origin: true,
        rules: {
          orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
        },
      },
    });

    const frozenRules = redactSecrets(
      session.rules.map(serializeRuleForSnapshot)
    );
    const shareToken = generateShareToken();
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;

    const snapshot = await prisma.sharedSnapshot.create({
      data: {
        sessionId: session.id,
        shareToken,
        title: input.title,
        frozenRules: frozenRules as unknown as Prisma.InputJsonValue,
        expiresAt,
      },
    });

    return NextResponse.json(
      {
        snapshot: {
          id: snapshot.id,
          shareToken: snapshot.shareToken,
          title: snapshot.title,
          origin: session.origin.origin,
          originLabel: session.origin.label,
          frozenRules,
          expiresAt: snapshot.expiresAt
            ? snapshot.expiresAt.toISOString()
            : null,
          createdAt: snapshot.createdAt.toISOString(),
        },
        shareUrl: `/snapshots/${snapshot.shareToken}`,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
