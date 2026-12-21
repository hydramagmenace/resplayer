import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleRouteError, parseJsonBody } from "@/lib/errors";

export const dynamic = "force-dynamic";

const DEMO_SESSION_TOKEN = "demo_session_alex_2026";
const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

const demoLoginSchema = z.object({
  email: z.string().trim().min(1, "Email is required."),
  password: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    const input = await parseJsonBody(request, demoLoginSchema);

    return NextResponse.json(
      {
        token: DEMO_SESSION_TOKEN,
        user: {
          name: "Alex",
          email: input.email,
        },
      },
      {
        status: 200,
        headers: NO_STORE_HEADERS,
      }
    );
  } catch (error) {
    const response =
      error instanceof ApiError
        ? handleRouteError(error)
        : handleRouteError(
            new ApiError(400, "VALIDATION_ERROR", "Email is required.")
          );
    response.headers.set("Cache-Control", "no-store");
    return response;
  }
}
