import { prisma } from "@resplayer/database";
import { updateSessionSchema } from "@resplayer/shared";
import { NextResponse } from "next/server";
import { assertSessionAccess, requireAuth } from "@/lib/auth";
import { ApiError, handleRouteError, parseJsonBody } from "@/lib/errors";

type RouteContext = {
  params: Promise<{ sessionId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { sessionId } = await context.params;
    await assertSessionAccess(auth.userId, sessionId, "VIEWER");

    const session = await prisma.overrideSession.findUnique({
      where: { id: sessionId },
      include: {
        origin: true,
        rules: {
          orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
        },
        _count: {
          select: { rules: true, snapshots: true },
        },
      },
    });

    return NextResponse.json({ session });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { sessionId } = await context.params;
    const existing = await assertSessionAccess(auth.userId, sessionId, "EDITOR");

    const input = await parseJsonBody(request, updateSessionSchema);

    if (
      input.expectedVersion !== undefined &&
      existing.version !== input.expectedVersion
    ) {
      return NextResponse.json(
        {
          error: {
            code: "VERSION_CONFLICT",
            message: "Session has been modified on the server",
          },
          serverState: existing,
        },
        { status: 409 }
      );
    }

    const updateData = {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined
        ? { description: input.description }
        : {}),
      ...(input.isEnabled !== undefined ? { isEnabled: input.isEnabled } : {}),
      ...(input.livePreviewBypass !== undefined
        ? { livePreviewBypass: input.livePreviewBypass }
        : {}),
      ...(input.storageDriver !== undefined
        ? { storageDriver: input.storageDriver }
        : {}),
      version: { increment: 1 as const },
    };

    const targetVersion = input.expectedVersion ?? existing.version;
    const updatedCount = await prisma.overrideSession.updateMany({
      where: { id: sessionId, version: targetVersion },
      data: updateData,
    });

    if (updatedCount.count !== 1) {
      const latest = await prisma.overrideSession.findUnique({
        where: { id: sessionId },
        include: { origin: true },
      });
      if (!latest) {
        throw new ApiError(404, "NOT_FOUND", "Override session not found");
      }
      return NextResponse.json(
        {
          error: {
            code: "VERSION_CONFLICT",
            message: "Session has been modified on the server",
          },
          serverState: latest,
        },
        { status: 409 }
      );
    }

    const session = await prisma.overrideSession.findUnique({
      where: { id: sessionId },
      include: {
        origin: true,
        rules: {
          orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
        },
      },
    });

    return NextResponse.json({ session });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { sessionId } = await context.params;
    await assertSessionAccess(auth.userId, sessionId, "EDITOR");

    await prisma.overrideSession.delete({
      where: { id: sessionId },
    });

    return NextResponse.json({ deleted: true, id: sessionId });
  } catch (error) {
    return handleRouteError(error);
  }
}
