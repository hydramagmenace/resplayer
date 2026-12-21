import { prisma } from "@resplayer/database";
import { loginSchema } from "@resplayer/shared";
import { NextResponse } from "next/server";
import { getUserWorkspaceMemberships, issueTokenPair } from "@/lib/auth";
import { ApiError, handleRouteError, parseJsonBody } from "@/lib/errors";
import { verifyPassword } from "@/lib/password";

export async function POST(request: Request) {
  try {
    const input = await parseJsonBody(request, loginSchema);

    const user = await prisma.user.findUnique({
      where: { email: input.email },
    });

    if (!user) {
      throw new ApiError(
        401,
        "INVALID_CREDENTIALS",
        "Invalid email or password"
      );
    }

    const valid = await verifyPassword(input.password, user.passwordHash);
    if (!valid) {
      throw new ApiError(
        401,
        "INVALID_CREDENTIALS",
        "Invalid email or password"
      );
    }

    const [tokens, memberships] = await Promise.all([
      issueTokenPair(
        { id: user.id, email: user.email },
        input.deviceName ?? null
      ),
      getUserWorkspaceMemberships(user.id),
    ]);

    return NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        avatarUrl: user.avatarUrl,
        createdAt: user.createdAt,
      },
      workspaces: memberships.map((m) => ({
        id: m.workspace.id,
        name: m.workspace.name,
        slug: m.workspace.slug,
        role: m.role,
        createdAt: m.workspace.createdAt,
      })),
      ...tokens,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
