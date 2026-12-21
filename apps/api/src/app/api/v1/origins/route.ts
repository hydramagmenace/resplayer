import { prisma } from "@resplayer/database";
import { createOriginSchema } from "@resplayer/shared";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  assertWorkspaceAccess,
  getUserWorkspaceMemberships,
  getWritableWorkspaceId,
  requireAuth,
} from "@/lib/auth";
import { handleRouteError, parseJsonBody } from "@/lib/errors";

const createOriginWithWorkspaceSchema = createOriginSchema.extend({
  workspaceId: z.string().min(1).optional(),
});

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request);
    const url = new URL(request.url);
    const requestedWorkspaceId = url.searchParams.get("workspaceId");

    let workspaceIds: string[];
    if (requestedWorkspaceId) {
      await assertWorkspaceAccess(auth.userId, requestedWorkspaceId, "VIEWER");
      workspaceIds = [requestedWorkspaceId];
    } else {
      const memberships = await getUserWorkspaceMemberships(auth.userId);
      workspaceIds = memberships.map((m) => m.workspaceId);
    }

    const origins = await prisma.targetOrigin.findMany({
      where: { workspaceId: { in: workspaceIds } },
      include: {
        sessions: {
          orderBy: { updatedAt: "desc" },
          include: {
            _count: {
              select: { rules: true, snapshots: true },
            },
          },
        },
        _count: {
          select: { sessions: true },
        },
      },
      orderBy: { updatedAt: "desc" },
    });

    return NextResponse.json({ origins });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    const input = await parseJsonBody(request, createOriginWithWorkspaceSchema);

    let workspaceId: string;
    if (input.workspaceId) {
      await assertWorkspaceAccess(auth.userId, input.workspaceId, "EDITOR");
      workspaceId = input.workspaceId;
    } else {
      workspaceId = await getWritableWorkspaceId(auth.userId);
    }

    const origin = await prisma.targetOrigin.create({
      data: {
        workspaceId,
        origin: input.origin,
        label: input.label ?? new URL(input.origin).host,
        faviconUrl: input.faviconUrl ?? null,
      },
      include: {
        _count: { select: { sessions: true } },
      },
    });

    return NextResponse.json({ origin }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}
