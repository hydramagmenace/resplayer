import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

// Swiss Cobalt (#0B57D0) brand palette
const COBALT_R = 0x0b;
const COBALT_G = 0x57;
const COBALT_B = 0xd0;

// Precomputed CRC32 table for PNG chunk integrity
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePngRgba(width, height, rgba) {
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
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", compressed),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// Signed distance to a rounded box centered at (cx, cy) with half-size (hx, hy) and corner radius r
function sdRoundBox(px, py, cx, cy, hx, hy, r) {
  const qx = Math.abs(px - cx) - hx + r;
  const qy = Math.abs(py - cy) - hy + r;
  const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return outside + inside - r;
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function blendPixel(buf, idx, r, g, b, a) {
  const srcA = clamp01(a);
  if (srcA <= 0) return;
  const dstA = buf[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  const dstR = buf[idx];
  const dstG = buf[idx + 1];
  const dstB = buf[idx + 2];
  buf[idx] = Math.round((r * srcA + dstR * dstA * (1 - srcA)) / outA);
  buf[idx + 1] = Math.round((g * srcA + dstG * dstA * (1 - srcA)) / outA);
  buf[idx + 2] = Math.round((b * srcA + dstB * dstA * (1 - srcA)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

/**
 * Generates crisp Swiss Cobalt (#0B57D0) two-plane architectural lens PNG icons
 * matching apps/studio/public/favicon.svg, supersampled for clean edges at 16, 32, 48, and 128 px.
 */
function renderIconPng(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = size <= 32 ? [0.125, 0.375, 0.625, 0.875] : [0.25, 0.75];
  const sampleCount = samples.length * samples.length;
  const aa = 1 / size;

  const bgHalf = size <= 16 ? 0.5 : 0.49;
  const bgR = 7 / 32;
  const backCenter = 13.5 / 32;
  const frontCenter = 18.5 / 32;
  const planeHalf = 14 / 32 / 2;
  const planeR = 3.2 / 32;
  const gapHalf = 15.6 / 32 / 2;
  const gapR = 4 / 32;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;

      for (const sy of samples) {
        for (const sx of samples) {
          const u = (x + sx) / size;
          const v = (y + sy) / size;

          const bgDist = sdRoundBox(u, v, 0.5, 0.5, bgHalf, bgHalf, bgR);
          const bgAlpha = clamp01(0.5 - bgDist / aa);
          if (bgAlpha <= 0) continue;

          const tmp = Buffer.alloc(4);
          blendPixel(tmp, 0, COBALT_R, COBALT_G, COBALT_B, bgAlpha);

          // Back plane (translucent white)
          const backDist = sdRoundBox(u, v, backCenter, backCenter, planeHalf, planeHalf, planeR);
          const backAlpha = clamp01(0.5 - backDist / aa) * 0.42 * bgAlpha;
          blendPixel(tmp, 0, 255, 255, 255, backAlpha);

          // Precision Cobalt architectural seam separating the two planes
          const gapDist = sdRoundBox(u, v, frontCenter, frontCenter, gapHalf, gapHalf, gapR);
          const gapAlpha = clamp01(0.5 - gapDist / aa) * bgAlpha;
          blendPixel(tmp, 0, COBALT_R, COBALT_G, COBALT_B, gapAlpha);

          // Front offset plane (crisp solid white)
          const frontDist = sdRoundBox(u, v, frontCenter, frontCenter, planeHalf, planeHalf, planeR);
          const frontAlpha = clamp01(0.5 - frontDist / aa) * bgAlpha;
          blendPixel(tmp, 0, 255, 255, 255, frontAlpha);

          accR += tmp[0] * (tmp[3] / 255);
          accG += tmp[1] * (tmp[3] / 255);
          accB += tmp[2] * (tmp[3] / 255);
          accA += tmp[3];
        }
      }

      const idx = (y * size + x) * 4;
      const outA = accA / sampleCount;
      if (outA > 0) {
        rgba[idx] = Math.round(accR / (outA / 255) / sampleCount);
        rgba[idx + 1] = Math.round(accG / (outA / 255) / sampleCount);
        rgba[idx + 2] = Math.round(accB / (outA / 255) / sampleCount);
        rgba[idx + 3] = Math.round(outA);
      }
    }
  }

  return encodePngRgba(size, size, rgba);
}

export function generateIcons(outDirs) {
  const sizes = [16, 32, 48, 128];
  const rendered = new Map();
  for (const size of sizes) {
    rendered.set(size, renderIconPng(size));
  }

  for (const dir of outDirs) {
    fs.mkdirSync(dir, { recursive: true });
    for (const [size, buf] of rendered.entries()) {
      fs.writeFileSync(path.join(dir, `icon-${size}.png`), buf);
    }
  }
}

// Allow direct execution: node scripts/icons.mjs
if (import.meta.url === `file://${process.argv[1]}`) {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
  generateIcons([path.join(root, "public/icons")]);
  console.log("Generated RespLayer icons in public/icons/");
}
