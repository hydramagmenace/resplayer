import { refreshSchema } from "@resplayer/shared";
import { NextResponse } from "next/server";
import { revokeRefreshToken } from "@/lib/auth";
import { handleRouteError, parseJsonBody } from "@/lib/errors";

export async function POST(request: Request) {
  try {
    const input = await parseJsonBody(request, refreshSchema);
    await revokeRefreshToken(input.refreshToken);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
