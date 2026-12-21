import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { build } from "esbuild";

rmSync("dist", { recursive: true, force: true });
mkdirSync("dist", { recursive: true });

const external = ["react", "react-dom", "react/jsx-runtime", "framer-motion", "lucide-react"];

await Promise.all([
  build({
    entryPoints: ["src/index.ts"],
    outfile: "dist/index.mjs",
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    sourcemap: true,
    jsx: "automatic",
    external,
    banner: { js: '"use client";' },
  }),
  build({
    entryPoints: ["src/index.ts"],
    outfile: "dist/index.cjs",
    bundle: true,
    format: "cjs",
    platform: "browser",
    target: "es2022",
    sourcemap: true,
    jsx: "automatic",
    external,
    banner: { js: '"use client";' },
  }),
  build({
    entryPoints: ["src/motion.ts"],
    outfile: "dist/motion.mjs",
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    sourcemap: true,
    external,
  }),
  build({
    entryPoints: ["src/motion.ts"],
    outfile: "dist/motion.cjs",
    bundle: true,
    format: "cjs",
    platform: "browser",
    target: "es2022",
    sourcemap: true,
    external,
  }),
]);

copyFileSync("src/tokens.css", "dist/tokens.css");
execFileSync("tsc", ["-p", "tsconfig.build.json"], { stdio: "inherit" });
