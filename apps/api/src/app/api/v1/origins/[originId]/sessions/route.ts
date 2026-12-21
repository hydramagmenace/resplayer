import { prisma } from "@resplayer/database";
import { NextResponse } from "next/server";
import { assertOriginAccess, requireAuth } from "@/lib/auth";
import { handleRouteError } from "@/lib/errors";

type RouteContext = {
  params: Promise<{ originId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  try {
    const auth = await requireAuth(request);
    const { originId } = await context.params;
    const origin = await assertOriginAccess(auth.userId, originId, "VIEWER");

    const sessions = await prisma.overrideSession.findMany({
      where: { originId },
      orderBy: { updatedAt: "desc" },
      include: {
        rules: {
          orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
        },
        _count: {
          select: { rules: true, snapshots: true },
        },
      },
    });

    return NextResponse.json({ origin, sessions });
  } catch (error) {
    return handleRouteError(error);
  }
}
