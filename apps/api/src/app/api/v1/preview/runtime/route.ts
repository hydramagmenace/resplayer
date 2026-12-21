import { readFile } from "node:fs/promises";
import path from "node:path";
import { jsonError } from "@/lib/errors";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function getRuntimeCandidates(): string[] {
  const candidates: string[] = [];
  const seen = new Set<string>();
  const add = (candidate: string) => {
    const resolved = path.resolve(candidate);
    if (!seen.has(resolved)) {
      seen.add(resolved);
      candidates.push(resolved);
    }
  };

  add(path.join(process.cwd(), "runtime/resplayer.user.js"));

  let dir = process.cwd();
  for (let depth = 0; depth < 6; depth++) {
    add(path.join(dir, "runtime/resplayer.user.js"));
    add(path.join(dir, "apps/api/runtime/resplayer.user.js"));
    add(path.join(dir, "apps/extension/release/resplayer.user.js"));
    add(path.join(dir, "extension/release/resplayer.user.js"));
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }

  return candidates;
}

export async function GET() {
  for (const candidate of getRuntimeCandidates()) {
    try {
      const content = await readFile(/*turbopackIgnore: true*/ candidate, "utf-8");
      return new Response(content, {
        status: 200,
        headers: {
          "Content-Type": "application/javascript; charset=utf-8",
          "Cache-Control": "no-cache",
          "X-Content-Type-Options": "nosniff",
          "X-Robots-Tag": "noindex, nofollow",
        },
      });
    } catch (error) {
      const code = (error as NodeJS.ErrnoException)?.code;
      if (code === "ENOENT") continue;
      console.error("[api] Failed to read preview runtime:", error);
      return jsonError(
        500,
        "RUNTIME_READ_FAILED",
        "Could not load the preview runtime script."
      );
    }
  }

  return jsonError(
    503,
    "RUNTIME_UNAVAILABLE",
    "Preview runtime script has not been built yet."
  );
}
