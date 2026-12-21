import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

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
 * Generates crisp Electric Indigo (#4F46E5) layered RespLayer PNG icons
 * using 2x2 supersampling for smooth edges at 16, 32, 48, and 128 px.
 */
function renderIconPng(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = [0.25, 0.75];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let accR = 0;
      let accG = 0;
      let accB = 0;
      let accA = 0;

      for (const sy of samples) {
        for (const sx of samples) {
          const u = (x + sx) / size; // 0..1
          const v = (y + sy) / size; // 0..1

          // Outer rounded square icon badge
          const bgDist = sdRoundBox(u, v, 0.5, 0.5, 0.46, 0.46, 0.22);
          if (bgDist > 0.01) continue;
          const bgAlpha = clamp01(0.5 - bgDist * size);

          // Rich Electric Indigo gradient (#6366F1 top-left -> #4F46E5 mid -> #3730A3 bottom-right)
          const t = clamp01(u * 0.55 + v * 0.55 - 0.05);
          const pr = 99 + (55 - 99) * t;
          const pg = 102 + (48 - 102) * t;
          const pb = 241 + (163 - 241) * t;

          const tmp = Buffer.alloc(4);
          blendPixel(tmp, 0, pr, pg, pb, bgAlpha);

          // Subtle top-left glass sheen highlight
          const sheenDist = sdRoundBox(u, v, 0.5, 0.26, 0.36, 0.16, 0.14);
          if (sheenDist < 0) {
            blendPixel(tmp, 0, 255, 255, 255, 0.09 * bgAlpha);
          }

          // Back layer card (soft translucent white)
          const layer1 = sdRoundBox(u, v, 0.44, 0.42, 0.24, 0.16, 0.055);
          if (layer1 < 0.008) {
            const a = clamp01(0.5 - layer1 * size) * 0.42;
            blendPixel(tmp, 0, 224, 231, 255, a);
          }

          // Middle layer card (slightly brighter white)
          const layer2 = sdRoundBox(u, v, 0.5, 0.5, 0.24, 0.16, 0.055);
          if (layer2 < 0.008) {
            const a = clamp01(0.5 - layer2 * size) * 0.72;
            blendPixel(tmp, 0, 238, 242, 255, a);
          }

          // Front layer card (crisp solid white)
          const layer3 = sdRoundBox(u, v, 0.56, 0.58, 0.24, 0.16, 0.055);
          if (layer3 < 0.008) {
            const a = clamp01(0.5 - layer3 * size) * 0.98;
            blendPixel(tmp, 0, 255, 255, 255, a);
          }

          // Small warm amber "active edit" dot on front layer corner (#D97706 / #F59E0B)
          const dotDist = Math.hypot(u - 0.71, v - 0.58) - 0.048;
          if (dotDist < 0.008) {
            const a = clamp01(0.5 - dotDist * size);
            blendPixel(tmp, 0, 245, 158, 11, a);
          }

          // Crisp indigo edit line inside front card (skip on tiny 16px if blurry, keep subtle)
          if (size >= 24) {
            const lineDist = sdRoundBox(u, v, 0.5, 0.58, 0.11, 0.022, 0.015);
            if (lineDist < 0.008) {
              const a = clamp01(0.5 - lineDist * size) * 0.85;
              blendPixel(tmp, 0, 79, 70, 229, a);
            }
          }

          accR += tmp[0];
          accG += tmp[1];
          accB += tmp[2];
          accA += tmp[3];
        }
      }

      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round(accR / 4);
      rgba[idx + 1] = Math.round(accG / 4);
      rgba[idx + 2] = Math.round(accB / 4);
      rgba[idx + 3] = Math.round(accA / 4);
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
