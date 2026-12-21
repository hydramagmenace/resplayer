import { prisma } from "@resplayer/database";
import { createSessionSchema } from "@resplayer/shared";
import { NextResponse } from "next/server";
import { assertOriginAccess, requireAuth } from "@/lib/auth";
import { handleRouteError, parseJsonBody } from "@/lib/errors";

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request);
    const input = await parseJsonBody(request, createSessionSchema);
    await assertOriginAccess(auth.userId, input.originId, "EDITOR");

    const session = await prisma.overrideSession.create({
      data: {
        originId: input.originId,
        name: input.name,
        description: input.description ?? null,
        isEnabled: input.isEnabled,
        livePreviewBypass: input.livePreviewBypass,
        storageDriver: input.storageDriver,
        version: 1,
      },
      include: {
        origin: true,
        rules: true,
      },
    });

    return NextResponse.json({ session }, { status: 201 });
  } catch (error) {
    return handleRouteError(error);
  }
}
