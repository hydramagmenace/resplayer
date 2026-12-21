import { prisma } from "@resplayer/database";
import { registerSchema } from "@resplayer/shared";
import { NextResponse } from "next/server";
import { issueTokenPair } from "@/lib/auth";
import { ApiError, handleRouteError, parseJsonBody } from "@/lib/errors";
import { hashPassword } from "@/lib/password";
import { generateWorkspaceSlug } from "@/lib/serializers";

export async function POST(request: Request) {
  try {
    const input = await parseJsonBody(request, registerSchema);

    const existing = await prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    });
    if (existing) {
      throw new ApiError(
        409,
        "EMAIL_ALREADY_EXISTS",
        "An account with this email already exists"
      );
    }

    const passwordHash = await hashPassword(input.password);
    const displayName = input.displayName ?? input.email.split("@")[0] ?? "User";
    const workspaceName = `${displayName}'s Workspace`;
    const workspaceSlug = generateWorkspaceSlug(displayName);

    const result = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: input.email,
          passwordHash,
          displayName,
        },
        select: {
          id: true,
          email: true,
          displayName: true,
          avatarUrl: true,
          createdAt: true,
        },
      });

      const workspace = await tx.workspace.create({
        data: {
          name: workspaceName,
          slug: workspaceSlug,
        },
      });

      await tx.workspaceMember.create({
        data: {
          workspaceId: workspace.id,
          userId: user.id,
          role: "OWNER",
        },
      });

      const tokens = await issueTokenPair(
        { id: user.id, email: user.email },
        "web-register",
        tx
      );

      return { user, workspace, tokens };
    });

    const workspaceSummary = {
      id: result.workspace.id,
      name: result.workspace.name,
      slug: result.workspace.slug,
      role: "OWNER" as const,
      createdAt: result.workspace.createdAt,
    };

    return NextResponse.json(
      {
        user: result.user,
        workspace: workspaceSummary,
        workspaces: [workspaceSummary],
        ...result.tokens,
      },
      { status: 201 }
    );
  } catch (error) {
    return handleRouteError(error);
  }
}
