import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const distDir = path.join(rootDir, "dist");
const releaseDir = path.join(rootDir, "release");

function copyDirRecursive(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function createZip(sourceDir, outZipPath) {
  if (fs.existsSync(outZipPath)) {
    fs.rmSync(outZipPath, { force: true });
  }
  execFileSync("zip", ["-r", "-q", outZipPath, "."], {
    cwd: sourceDir,
    stdio: "inherit",
  });
}

function buildFirefoxManifest(chromeManifest) {
  const ff = structuredClone(chromeManifest);

  ff.browser_specific_settings = {
    gecko: {
      id: "resplayer@local.dev",
      strict_min_version: "121.0",
    },
    gecko_android: {
      strict_min_version: "121.0",
    },
  };

  // Firefox MV3 uses background.scripts instead of service_worker
  ff.background = {
    scripts: ["background/service-worker.js"],
    type: "module",
  };

  // Firefox uses sidebar_action instead of side_panel
  delete ff.side_panel;
  ff.sidebar_action = {
    default_panel: "sidepanel/index.html",
    default_title: "RespLayer",
    default_icon: "icons/icon-32.png",
  };

  // Filter Chromium-only sidePanel permission
  if (Array.isArray(ff.permissions)) {
    ff.permissions = ff.permissions.filter((p) => p !== "sidePanel");
  }

  // Firefox ignores Chromium externally_connectable matches for chrome-extension URLs
  delete ff.externally_connectable;

  return ff;
}

function buildIosSafariManifest(chromeManifest) {
  const safari = structuredClone(chromeManifest);

  // Safari MV3 does not support Chrome's side_panel API or sidePanel permission
  delete safari.side_panel;
  if (Array.isArray(safari.permissions)) {
    safari.permissions = safari.permissions.filter((p) => p !== "sidePanel");
  }

  // Remove Chromium-specific externally_connectable declaration
  delete safari.externally_connectable;

  // Preserve MV3 service_worker, popup, icons, host_permissions, and document_start MAIN/ISOLATED scripts
  return safari;
}

function run() {
  if (!fs.existsSync(path.join(distDir, "manifest.json"))) {
    throw new Error("dist/manifest.json not found. Run build before zip.");
  }

  fs.mkdirSync(releaseDir, { recursive: true });
  const chromeZip = path.join(releaseDir, "resplayer-chrome-mv3.zip");
  const firefoxZip = path.join(releaseDir, "resplayer-firefox-mv3.zip");
  const safariZip = path.join(releaseDir, "resplayer-ios-safari-mv3.zip");

  const chromeManifest = JSON.parse(
    fs.readFileSync(path.join(distDir, "manifest.json"), "utf8")
  );

  // 1. Chrome MV3 zip straight from dist/
  createZip(distDir, chromeZip);

  // 2. Firefox MV3 zip from temp copy with transformed manifest (includes gecko_android)
  const tmpFfDir = fs.mkdtempSync(path.join(os.tmpdir(), "resplayer-ff-"));
  try {
    copyDirRecursive(distDir, tmpFfDir);
    const ffManifest = buildFirefoxManifest(chromeManifest);
    fs.writeFileSync(
      path.join(tmpFfDir, "manifest.json"),
      JSON.stringify(ffManifest, null, 2) + "\n"
    );
    createZip(tmpFfDir, firefoxZip);
  } finally {
    fs.rmSync(tmpFfDir, { recursive: true, force: true });
  }

  // 3. iOS Safari MV3 zip from temp copy with Safari-compatible manifest
  const tmpSafariDir = fs.mkdtempSync(path.join(os.tmpdir(), "resplayer-safari-"));
  try {
    copyDirRecursive(distDir, tmpSafariDir);
    const safariManifest = buildIosSafariManifest(chromeManifest);
    fs.writeFileSync(
      path.join(tmpSafariDir, "manifest.json"),
      JSON.stringify(safariManifest, null, 2) + "\n"
    );
    createZip(tmpSafariDir, safariZip);
  } finally {
    fs.rmSync(tmpSafariDir, { recursive: true, force: true });
  }

  const chromeSize = fs.statSync(chromeZip).size;
  const firefoxSize = fs.statSync(firefoxZip).size;
  const safariSize = fs.statSync(safariZip).size;
  console.log(
    `[resplayer/extension] Packaged:\n` +
      `  - ${chromeZip} (${chromeSize} bytes)\n` +
      `  - ${firefoxZip} (${firefoxSize} bytes)\n` +
      `  - ${safariZip} (${safariSize} bytes)`
  );
}

run();
