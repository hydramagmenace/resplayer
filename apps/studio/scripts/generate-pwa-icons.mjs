import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, "../public/icons");

// CRC32 lookup table for PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter type None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

function sdRoundedBox(px, py, cx, cy, halfW, halfH, r) {
  const qx = Math.abs(px - cx) - halfW + r;
  const qy = Math.abs(py - cy) - halfH + r;
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(qx, qy), 0) - r;
}

function blendOver(dst, sr, sg, sb, sa) {
  if (sa <= 0) return;
  const da = dst[3];
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return;
  dst[0] = (sr * sa + dst[0] * da * (1 - sa)) / outA;
  dst[1] = (sg * sa + dst[1] * da * (1 - sa)) / outA;
  dst[2] = (sb * sa + dst[2] * da * (1 - sa)) / outA;
  dst[3] = outA;
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothCoverage(dist, aa) {
  return clamp01(0.5 - dist / aa);
}

/**
 * Renders the RespLayer Electric Indigo (#4F46E5) layered emblem matching favicon.svg.
 * Uses full-bleed background when `rounded === false` (recommended for apple-touch-icon.png).
 */
function renderIcon(size, { rounded }) {
  const rgba = Buffer.alloc(size * size * 4);
  const aa = 1 / size; // normalized 1px anti-aliasing width in [0, 1] coordinate space

  for (let y = 0; y < size; y++) {
    const ny = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5) / size;
      const px = [0, 0, 0, 0];

      // 1. Background Electric Indigo (#4F46E5) with subtle top-left sheen toward #6366F1 / #4338CA
      const t = clamp01(ny * 0.85 + nx * 0.25);
      const bgR = (0x5b * (1 - t) + 0x43 * t) / 255;
      const bgG = (0x52 * (1 - t) + 0x38 * t) / 255;
      const bgB = (0xf0 * (1 - t) + 0xca * t) / 255;

      // Blend subtly with core #4F46E5 so dominant hue is exact Electric Indigo
      const baseR = bgR * 0.35 + (0x4f / 255) * 0.65;
      const baseG = bgG * 0.35 + (0x46 / 255) * 0.65;
      const baseB = bgB * 0.35 + (0xe5 / 255) * 0.65;

      if (rounded) {
        const bgDist = sdRoundedBox(nx, ny, 0.5, 0.5, 0.47, 0.47, 0.22);
        const bgAlpha = smoothCoverage(bgDist, aa * 1.25);
        blendOver(px, baseR, baseG, baseB, bgAlpha);

        // Subtle inner highlight border for crisp depth
        const rimDist = Math.abs(bgDist + 0.012) - 0.008;
        const rimAlpha = smoothCoverage(rimDist, aa * 1.25) * bgAlpha * 0.14;
        blendOver(px, 1, 1, 1, rimAlpha);
      } else {
        blendOver(px, baseR, baseG, baseB, 1);
      }

      // Soft ambient glow behind the emblem
      const glowDist = Math.hypot(nx - 0.36, ny - 0.28);
      const glowAlpha = clamp01(1 - glowDist / 0.62) * px[3] * 0.16;
      blendOver(px, 0.78, 0.82, 1.0, glowAlpha);

      // 2. Back layered card outline (warm cream #FEF3C7 stroke, matching favicon.svg)
      const backOuter = sdRoundedBox(nx, ny, 0.56, 0.585, 0.18, 0.145, 0.068);
      const backStrokeDist = Math.abs(backOuter) - 0.028;
      const backAlpha = smoothCoverage(backStrokeDist, aa * 1.2) * (rounded ? px[3] : 1);
      blendOver(px, 0xfe / 255, 0xf3 / 255, 0xc7 / 255, backAlpha * 0.96);

      // 3. Soft shadow beneath front card for tactile elevation
      const shadowDist = sdRoundedBox(nx, ny, 0.445, 0.445, 0.195, 0.15, 0.07);
      const shadowAlpha = clamp01(0.5 - shadowDist / 0.06) * 0.22;
      blendOver(px, 0x1e / 255, 0x1b / 255, 0x4b / 255, shadowAlpha);

      // 4. Front layered card (crisp white)
      const frontDist = sdRoundedBox(nx, ny, 0.445, 0.425, 0.195, 0.15, 0.07);
      const frontAlpha = smoothCoverage(frontDist, aa * 1.2);
      blendOver(px, 1, 1, 1, frontAlpha * 0.96);

      // Subtle indigo text/edit lines inside the white card
      const line1Dist = sdRoundedBox(nx, ny, 0.405, 0.39, 0.095, 0.017, 0.017);
      blendOver(px, 0x4f / 255, 0x46 / 255, 0xe5 / 255, smoothCoverage(line1Dist, aa * 1.1) * frontAlpha * 0.3);

      const line2Dist = sdRoundedBox(nx, ny, 0.385, 0.455, 0.072, 0.017, 0.017);
      blendOver(px, 0x4f / 255, 0x46 / 255, 0xe5 / 255, smoothCoverage(line2Dist, aa * 1.1) * frontAlpha * 0.22);

      // 5. Electric Indigo ring halo around the amber edit dot
      const dotCx = 0.655;
      const dotCy = 0.315;
      const dotDist = Math.hypot(nx - dotCx, ny - dotCy);
      blendOver(px, 0x4f / 255, 0x46 / 255, 0xe5 / 255, smoothCoverage(dotDist - 0.105, aa * 1.2));

      // 6. Signature Amber active-edit dot (#F59E0B)
      blendOver(px, 0xf5 / 255, 0x9e / 255, 0x0b / 255, smoothCoverage(dotDist - 0.078, aa * 1.2));

      // Subtle warm highlight inside dot
      const dotHighlightDist = Math.hypot(nx - (dotCx - 0.022), ny - (dotCy - 0.024)) - 0.025;
      blendOver(px, 0xfe / 255, 0xf3 / 255, 0xc7 / 255, smoothCoverage(dotHighlightDist, aa * 1.5) * 0.55);

      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round(clamp01(px[0]) * 255);
      rgba[idx + 1] = Math.round(clamp01(px[1]) * 255);
      rgba[idx + 2] = Math.round(clamp01(px[2]) * 255);
      rgba[idx + 3] = Math.round(clamp01(px[3]) * 255);
    }
  }

  return encodePng(size, size, rgba);
}

fs.mkdirSync(OUT_DIR, { recursive: true });

const targets = [
  { file: "icon-192.png", size: 192, rounded: true },
  { file: "icon-512.png", size: 512, rounded: true },
  { file: "apple-touch-icon.png", size: 180, rounded: false },
];

for (const target of targets) {
  const png = renderIcon(target.size, { rounded: target.rounded });
  const outPath = path.join(OUT_DIR, target.file);
  fs.writeFileSync(outPath, png);
  console.log(`Generated ${path.relative(process.cwd(), outPath)} (${png.length} bytes, ${target.size}x${target.size})`);
}
