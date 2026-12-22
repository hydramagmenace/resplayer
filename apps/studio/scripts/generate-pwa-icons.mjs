import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT_DIR = path.resolve(__dirname, "../public/icons");

// Swiss Cobalt (#0B57D0) brand palette
const COBALT = [0x0b / 255, 0x57 / 255, 0xd0 / 255];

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

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothCoverage(dist, aa) {
  return clamp01(0.5 - dist / aa);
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

/**
 * Renders the RespLayer Swiss Cobalt (#0B57D0) geometric two-plane lens mark,
 * matching apps/studio/public/favicon.svg.
 * Uses full-bleed background when `rounded === false` (recommended for apple-touch-icon.png).
 */
function renderIcon(size, { rounded }) {
  const rgba = Buffer.alloc(size * size * 4);
  const aa = 1 / size;

  // Match favicon.svg proportions on [0, 1] space:
  // Back plane:  x=6.5, y=6.5, w=14, h=14, rx=3.2 on 32 -> center 0.421875, half 0.21875, r 0.1
  // Front gap:   x=10.7, y=10.7, w=15.6, h=15.6, rx=4 on 32 -> center 0.578125, half 0.24375, r 0.125
  // Front plane: x=11.5, y=11.5, w=14, h=14, rx=3.2 on 32 -> center 0.578125, half 0.21875, r 0.1
  const scale = rounded ? 1 : 0.88; // Slight breathing room inside iOS rounded mask
  const toIcon = (v) => 0.5 + (v - 0.5) * scale;
  const planeHalf = (14 / 32 / 2) * scale;
  const planeR = (3.2 / 32) * scale;
  const gapHalf = (15.6 / 32 / 2) * scale;
  const gapR = (4 / 32) * scale;
  const backCenter = toIcon(13.5 / 32);
  const frontCenter = toIcon(18.5 / 32);

  for (let y = 0; y < size; y++) {
    const ny = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5) / size;
      const px = [0, 0, 0, 0];

      // 1. Flat architectural Swiss Cobalt container (rx = 7/32 = 0.21875)
      if (rounded) {
        const bgDist = sdRoundedBox(nx, ny, 0.5, 0.5, 0.49, 0.49, 7 / 32);
        const bgAlpha = smoothCoverage(bgDist, aa * 1.15);
        if (bgAlpha <= 0) continue;
        blendOver(px, COBALT[0], COBALT[1], COBALT[2], bgAlpha);
      } else {
        blendOver(px, COBALT[0], COBALT[1], COBALT[2], 1);
      }

      const clipA = rounded ? px[3] : 1;

      // 2. Back architectural plane (translucent white)
      const backDist = sdRoundedBox(nx, ny, backCenter, backCenter, planeHalf, planeHalf, planeR);
      const backAlpha = smoothCoverage(backDist, aa * 1.15) * 0.42 * clipA;
      blendOver(px, 1, 1, 1, backAlpha);

      // 3. Precision Cobalt seam separating the two planes
      const gapDist = sdRoundedBox(nx, ny, frontCenter, frontCenter, gapHalf, gapHalf, gapR);
      const gapAlpha = smoothCoverage(gapDist, aa * 1.15) * clipA;
      blendOver(px, COBALT[0], COBALT[1], COBALT[2], gapAlpha);

      // 4. Front offset architectural plane (crisp solid white)
      const frontDist = sdRoundedBox(nx, ny, frontCenter, frontCenter, planeHalf, planeHalf, planeR);
      const frontAlpha = smoothCoverage(frontDist, aa * 1.15) * clipA;
      blendOver(px, 1, 1, 1, frontAlpha);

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
