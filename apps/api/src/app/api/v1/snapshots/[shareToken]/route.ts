import { prisma } from "@resplayer/database";
import { redactSecrets } from "@resplayer/shared";
import { NextResponse } from "next/server";
import { ApiError, handleRouteError } from "@/lib/errors";
import { parseStoredSnapshotPayload } from "@/lib/sanitize-snapshot";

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

    const parsed = parseStoredSnapshotPayload(
      snapshot.frozenRules,
      snapshot.session.origin.origin,
      snapshot.title
    );
    const safeRules = redactSecrets(parsed.rules);

    return NextResponse.json({
      snapshot: {
        id: snapshot.id,
        shareToken: snapshot.shareToken,
        title: snapshot.title,
        origin:
          parsed.format === "resplayer_web_share_v2"
            ? parsed.targetOrigin
            : snapshot.session.origin.origin,
        originLabel: snapshot.session.origin.label,
        frozenRules: safeRules,
        shareMeta: {
          format: parsed.format,
          targetUrl: parsed.targetUrl,
          targetOrigin: parsed.targetOrigin,
          sessionName: parsed.sessionName,
          rules: safeRules,
          hasCapturedHtml: Boolean(parsed.capturedHtml),
        },
        expiresAt: snapshot.expiresAt ? snapshot.expiresAt.toISOString() : null,
        createdAt: snapshot.createdAt.toISOString(),
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
