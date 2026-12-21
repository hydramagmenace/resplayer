import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcPath = path.resolve(__dirname, "../../extension/release/resplayer.user.js");
const destDir = path.resolve(__dirname, "../runtime");
const destPath = path.join(destDir, "resplayer.user.js");

if (!fs.existsSync(srcPath)) {
  const message = `[sync-preview-runtime] Missing preview runtime at ${srcPath}. Run @resplayer/extension build first.`;
  if (process.env.VERCEL || process.env.REQUIRE_PREVIEW_RUNTIME === "1") {
    console.error(message);
    process.exit(1);
  }
  console.warn(message);
} else {
  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(srcPath, destPath);
  const stat = fs.statSync(destPath);
  console.log(
    `[sync-preview-runtime] Copied resplayer.user.js (${stat.size} bytes) -> runtime/resplayer.user.js`
  );
}
