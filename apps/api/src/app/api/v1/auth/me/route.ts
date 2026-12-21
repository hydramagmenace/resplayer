import { prisma } from "@resplayer/database";
import { NextResponse } from "next/server";
import { getUserWorkspaceMemberships, requireAuth } from "@/lib/auth";
import { ApiError, handleRouteError } from "@/lib/errors";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);

    const [user, memberships] = await Promise.all([
      prisma.user.findUnique({
        where: { id: auth.userId },
        select: {
          id: true,
          email: true,
          displayName: true,
          avatarUrl: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      getUserWorkspaceMemberships(auth.userId),
    ]);

    if (!user) {
      throw new ApiError(404, "NOT_FOUND", "User not found");
    }

    return NextResponse.json({
      user,
      workspaces: memberships.map((m) => ({
        id: m.workspace.id,
        name: m.workspace.name,
        slug: m.workspace.slug,
        role: m.role,
        createdAt: m.workspace.createdAt,
      })),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
