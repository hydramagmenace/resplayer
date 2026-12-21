import { prisma } from "@resplayer/database";
import { redactSecrets } from "@resplayer/shared";
import { NextResponse } from "next/server";
import { ApiError, handleRouteError } from "@/lib/errors";

type RouteContext = {
  params: Promise<{ shareToken: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { shareToken } = await context.params;

    const snapshot = await prisma.sharedSnapshot.findUnique({
      where: { shareToken },
      include: {
        session: {
          include: {
            origin: true,
          },
        },
      },
    });

    if (!snapshot) {
      throw new ApiError(
        404,
        "SNAPSHOT_NOT_FOUND",
        "Shared snapshot was not found"
      );
    }

    if (snapshot.expiresAt && snapshot.expiresAt.getTime() <= Date.now()) {
      throw new ApiError(
        410,
        "SNAPSHOT_EXPIRED",
        "This shared snapshot link has expired"
      );
    }

    return NextResponse.json({
      snapshot: {
        id: snapshot.id,
        shareToken: snapshot.shareToken,
        title: snapshot.title,
        origin: snapshot.session.origin.origin,
        originLabel: snapshot.session.origin.label,
        frozenRules: redactSecrets(snapshot.frozenRules),
        expiresAt: snapshot.expiresAt ? snapshot.expiresAt.toISOString() : null,
        createdAt: snapshot.createdAt.toISOString(),
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
