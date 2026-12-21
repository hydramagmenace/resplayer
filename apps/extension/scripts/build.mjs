import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import { generateIcons } from "./icons.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");
const releaseDir = path.join(rootDir, "release");
const publicIconsDir = path.join(rootDir, "public", "icons");
const distIconsDir = path.join(distDir, "icons");

const watchMode = process.argv.includes("--watch");
const prodMode = process.env.NODE_ENV === "production" || !watchMode;

const USERSCRIPT_HEADER = `// ==UserScript==
// @name RespLayer Mobile
// @namespace https://resplayer.app
// @version 0.1.0
// @description Edit any website locally and persist changes across reloads on phones and desktop.
// @match *://*/*
// @run-at document-start
// @grant none
// ==/UserScript==
`;

const BOOKMARKLET_MAX_BYTES = 35000;

function ensureStaticAssets() {
  fs.mkdirSync(distDir, { recursive: true });
  fs.mkdirSync(path.join(distDir, "sidepanel"), { recursive: true });
  fs.mkdirSync(path.join(distDir, "popup"), { recursive: true });

  // Generate crisp PNG icons using pure Node zlib (zero extra deps)
  generateIcons([publicIconsDir, distIconsDir]);

  // Copy manifest.json
  fs.copyFileSync(
    path.join(rootDir, "manifest.json"),
    path.join(distDir, "manifest.json")
  );

  // Copy HTML shells
  fs.copyFileSync(
    path.join(rootDir, "src", "sidepanel", "index.html"),
    path.join(distDir, "sidepanel", "index.html")
  );
  fs.copyFileSync(
    path.join(rootDir, "src", "popup", "index.html"),
    path.join(distDir, "popup", "index.html")
  );
}

const DEFAULT_STUDIO_URL = (process.env.RESPLAYER_STUDIO_URL || "http://localhost:3000").replace(
  /\/+$/,
  ""
);
const DEFAULT_API_URL = (process.env.RESPLAYER_API_URL || "http://localhost:4000").replace(
  /\/+$/,
  ""
);

const commonOptions = {
  bundle: true,
  sourcemap: watchMode ? "inline" : false,
  minify: prodMode,
  target: ["chrome120", "firefox121"],
  define: {
    "process.env.NODE_ENV": JSON.stringify(prodMode ? "production" : "development"),
    __RESPLAYER_DEFAULT_STUDIO_URL__: JSON.stringify(DEFAULT_STUDIO_URL),
    __RESPLAYER_DEFAULT_API_URL__: JSON.stringify(DEFAULT_API_URL),
  },
  logLevel: "info",
};

const targets = [
  // 1. MAIN world hook — single self-contained IIFE, zero chunk imports
  {
    ...commonOptions,
    entryPoints: [path.join(rootDir, "src", "content", "main-hook.ts")],
    outfile: path.join(distDir, "content", "main-hook.js"),
    format: "iife",
    globalName: "__ResplayerMainHook__",
    splitting: false,
  },
  // 2. ISOLATED world bridge + Shadow DOM HUD — single self-contained IIFE
  {
    ...commonOptions,
    entryPoints: [path.join(rootDir, "src", "content", "isolated.ts")],
    outfile: path.join(distDir, "content", "isolated.js"),
    format: "iife",
    globalName: "__ResplayerIsolated__",
    splitting: false,
  },
  // 3. Background Service Worker — ES module bundle
  {
    ...commonOptions,
    entryPoints: [path.join(rootDir, "src", "background", "service-worker.ts")],
    outfile: path.join(distDir, "background", "service-worker.js"),
    format: "esm",
    splitting: false,
  },
  // 4. Side Panel React 19 app
  {
    ...commonOptions,
    entryPoints: [path.join(rootDir, "src", "sidepanel", "main.tsx")],
    outfile: path.join(distDir, "sidepanel", "sidepanel.js"),
    format: "esm",
    splitting: false,
    jsx: "automatic",
  },
  // 5. Popup React 19 app
  {
    ...commonOptions,
    entryPoints: [path.join(rootDir, "src", "popup", "main.tsx")],
    outfile: path.join(distDir, "popup", "popup.js"),
    format: "esm",
    splitting: false,
    jsx: "automatic",
  },
];

async function buildMobileArtifacts() {
  fs.mkdirSync(releaseDir, { recursive: true });

  // 1. Universal Mobile Userscript (single self-contained IIFE with UserScript header)
  const userscriptRes = await esbuild.build({
    entryPoints: [path.join(rootDir, "src", "userscript", "entry.ts")],
    bundle: true,
    write: false,
    format: "iife",
    splitting: false,
    sourcemap: false,
    minify: prodMode,
    target: ["safari15", "chrome110", "firefox115"],
    define: {
      "process.env.NODE_ENV": JSON.stringify(prodMode ? "production" : "development"),
      __RESPLAYER_DEFAULT_STUDIO_URL__: JSON.stringify(DEFAULT_STUDIO_URL),
      __RESPLAYER_DEFAULT_API_URL__: JSON.stringify(DEFAULT_API_URL),
    },
    logLevel: "info",
  });
  const userscriptCode = userscriptRes.outputFiles[0].text;
  const userscriptPath = path.join(releaseDir, "resplayer.user.js");
  fs.writeFileSync(userscriptPath, `${USERSCRIPT_HEADER}\n${userscriptCode}`, "utf8");

  // 2. Lean Self-Contained Mobile Bookmarklet (single-line javascript:(()=>{...})() URI < 35 KB)
  const bmRes = await esbuild.build({
    entryPoints: [path.join(rootDir, "src", "userscript", "bookmarklet.ts")],
    bundle: true,
    write: false,
    format: "iife",
    splitting: false,
    sourcemap: false,
    minify: true,
    charset: "ascii",
    legalComments: "none",
    target: ["safari15", "chrome110", "firefox110"],
    logLevel: "info",
  });
  const bmRaw = bmRes.outputFiles[0].text
    .trim()
    .replace(/^"use strict";/, "")
    .replace(/;+$/, "")
    .replace(/[\r\n]+/g, "");
  const bmUri = `javascript:${bmRaw}`;
  const bmBytes = Buffer.byteLength(bmUri, "utf8");
  if (!bmUri.startsWith("javascript:(()=>{")) {
    throw new Error(`Bookmarklet did not compile to expected IIFE prefix: ${bmUri.slice(0, 48)}`);
  }
  if (bmBytes >= BOOKMARKLET_MAX_BYTES) {
    throw new Error(`Bookmarklet exceeded ${BOOKMARKLET_MAX_BYTES} bytes (${bmBytes} bytes)`);
  }
  const bmPath = path.join(releaseDir, "resplayer-bookmarklet.txt");
  fs.writeFileSync(bmPath, bmUri, "utf8");

  console.log(
    `[resplayer/extension] Built mobile artifacts:\n` +
      `  - ${userscriptPath} (${fs.statSync(userscriptPath).size} bytes)\n` +
      `  - ${bmPath} (${bmBytes} bytes)`
  );
}

async function run() {
  if (!watchMode && fs.existsSync(distDir)) {
    fs.rmSync(distDir, { recursive: true, force: true });
  }
  ensureStaticAssets();

  if (watchMode) {
    await buildMobileArtifacts();
    const contexts = await Promise.all(targets.map((cfg) => esbuild.context(cfg)));
    await Promise.all(contexts.map((ctx) => ctx.watch()));
    console.log("[resplayer/extension] Watching for changes...");
    return;
  }

  await Promise.all(targets.map((cfg) => esbuild.build(cfg)));
  await buildMobileArtifacts();

  // Rename CSS outputs emitted by esbuild if present (outfile foo.js emits foo.css alongside it)
  // Verify critical outputs exist
  const required = [
    "manifest.json",
    "content/main-hook.js",
    "content/isolated.js",
    "background/service-worker.js",
    "sidepanel/index.html",
    "sidepanel/sidepanel.js",
    "sidepanel/sidepanel.css",
    "popup/index.html",
    "popup/popup.js",
    "popup/popup.css",
    "icons/icon-16.png",
    "icons/icon-32.png",
    "icons/icon-48.png",
    "icons/icon-128.png",
  ];
  for (const rel of required) {
    const full = path.join(distDir, rel);
    if (!fs.existsSync(full)) {
      throw new Error(`Missing expected build artifact: ${rel}`);
    }
  }
  console.log("[resplayer/extension] Built MV3 extension cleanly into dist/");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
