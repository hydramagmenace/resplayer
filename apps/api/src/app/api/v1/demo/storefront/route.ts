import { NextResponse } from "next/server";
import { getDemoPayload, parseDemoPreset } from "@/lib/demo-pages";

export const dynamic = "force-dynamic";

export async function GET(request?: Request) {
  let presetParam: string | null = null;
  if (request?.url) {
    try {
      presetParam = new URL(request.url).searchParams.get("preset");
    } catch {
      presetParam = null;
    }
  }

  const preset = parseDemoPreset(presetParam) ?? "storefront";
  const payload = getDemoPayload(preset);

  return NextResponse.json(payload, {
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate",
    },
  });
}
