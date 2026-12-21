import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { build } from "esbuild";

rmSync("dist", { recursive: true, force: true });

await Promise.all([
  build({
    entryPoints: ["src/index.ts"],
    outfile: "dist/index.mjs",
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: "es2022",
    sourcemap: true,
    external: ["zod"],
  }),
  build({
    entryPoints: ["src/index.ts"],
    outfile: "dist/index.cjs",
    bundle: true,
    format: "cjs",
    platform: "neutral",
    target: "es2022",
    sourcemap: true,
    external: ["zod"],
  }),
]);

execFileSync("tsc", ["-p", "tsconfig.build.json"], { stdio: "inherit" });
