import { refreshSchema } from "@resplayer/shared";
import { NextResponse } from "next/server";
import { rotateRefreshToken } from "@/lib/auth";
import { handleRouteError, parseJsonBody } from "@/lib/errors";

export async function POST(request: Request) {
  try {
    const input = await parseJsonBody(request, refreshSchema);
    const rotated = await rotateRefreshToken(input.refreshToken);
    return NextResponse.json(rotated);
  } catch (error) {
    return handleRouteError(error);
  }
}
