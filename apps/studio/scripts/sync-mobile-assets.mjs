import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_DIR = path.resolve(__dirname, "../../extension/release");
const DEST_DIR = path.resolve(__dirname, "../public/mobile");

const FILES = [
  "resplayer.user.js",
  "resplayer-chrome-mv3.zip",
  "resplayer-firefox-mv3.zip",
  "resplayer-ios-safari-mv3.zip",
  "resplayer-bookmarklet.txt",
];

fs.mkdirSync(DEST_DIR, { recursive: true });

let copiedCount = 0;
let missingCount = 0;

for (const file of FILES) {
  const srcPath = path.join(SRC_DIR, file);
  const destPath = path.join(DEST_DIR, file);

  if (!fs.existsSync(srcPath)) {
    missingCount += 1;
    console.warn(`[sync-mobile-assets] Skipping missing file: ${srcPath}`);
    continue;
  }

  fs.copyFileSync(srcPath, destPath);
  const stat = fs.statSync(destPath);
  copiedCount += 1;
  console.log(`[sync-mobile-assets] Copied ${file} (${stat.size} bytes) -> public/mobile/${file}`);
}

console.log(
  `[sync-mobile-assets] Done: ${copiedCount} copied${missingCount > 0 ? `, ${missingCount} missing` : ""}.`
);
