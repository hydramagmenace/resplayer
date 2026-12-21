import { prisma } from "@resplayer/database";
import { updateOriginSchema } from "@resplayer/shared";
import { NextResponse } from "next/server";
import { assertOriginAccess, requireAuth } from "@/lib/auth";
import { handleRouteError, parseJsonBody } from "@/lib/errors";

type RouteContext = {
  params: Promise<{ originId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { originId } = await context.params;
    await assertOriginAccess(auth.userId, originId, "VIEWER");

    const origin = await prisma.targetOrigin.findUnique({
      where: { id: originId },
      include: {
        sessions: {
          orderBy: { updatedAt: "desc" },
          include: {
            rules: {
              orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
            },
            _count: {
              select: { rules: true, snapshots: true },
            },
          },
        },
      },
    });

    return NextResponse.json({ origin });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { originId } = await context.params;
    await assertOriginAccess(auth.userId, originId, "EDITOR");

    const input = await parseJsonBody(request, updateOriginSchema);
    const origin = await prisma.targetOrigin.update({
      where: { id: originId },
      data: {
        ...(input.label !== undefined ? { label: input.label } : {}),
        ...(input.faviconUrl !== undefined
          ? { faviconUrl: input.faviconUrl }
          : {}),
      },
    });

    return NextResponse.json({ origin });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { originId } = await context.params;
    await assertOriginAccess(auth.userId, originId, "EDITOR");

    await prisma.targetOrigin.delete({
      where: { id: originId },
    });

    return NextResponse.json({ deleted: true, id: originId });
  } catch (error) {
    return handleRouteError(error);
  }
}
