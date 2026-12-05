// Generates PWA icons without any external image dependency.
// Usage: npm run icons
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "apps", "web", "public", "icons");
mkdirSync(outDir, { recursive: true });

const CORAL = [223, 95, 60];
const YELLOW = [246, 196, 69];
const CREAM = [255, 248, 242];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type, "ascii");
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // no filter
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function pointInTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(hasNeg && hasPos);
}

function renderIcon(size, { fullBleed = false } = {}) {
  const SS = 4;
  const S = size * SS;
  const pixels = new Uint8Array(S * S * 4);
  const radius = S * 0.3;

  for (let y = 0; y < S; y += 1) {
    for (let x = 0; x < S; x += 1) {
      let inside = true;
      if (!fullBleed) {
        if (x < radius && y < radius) inside = (radius - x) ** 2 + (radius - y) ** 2 <= radius ** 2;
        else if (x > S - radius && y < radius) inside = (x - (S - radius)) ** 2 + (radius - y) ** 2 <= radius ** 2;
        else if (x < radius && y > S - radius) inside = (radius - x) ** 2 + (y - (S - radius)) ** 2 <= radius ** 2;
        else if (x > S - radius && y > S - radius) inside = (x - (S - radius)) ** 2 + (y - (S - radius)) ** 2 <= radius ** 2;
      }
      if (!inside) continue;

      const index = (y * S + x) * 4;
      let color = CORAL;

      // Yellow dot at (10, 9.5) with r=2 in a 32-unit viewBox.
      const dotX = (10 / 32) * S;
      const dotY = (9.5 / 32) * S;
      if ((x - dotX) ** 2 + (y - dotY) ** 2 <= ((2 / 32) * S) ** 2) color = YELLOW;

      // Cream play triangle: (13.2,10.6) → (13.2,21.4) → (23.9,16).
      if (
        pointInTriangle(
          x,
          y,
          (13.2 / 32) * S,
          (10.6 / 32) * S,
          (13.2 / 32) * S,
          (21.4 / 32) * S,
          (23.9 / 32) * S,
          (16 / 32) * S,
        )
      ) {
        color = CREAM;
      }

      pixels[index] = color[0];
      pixels[index + 1] = color[1];
      pixels[index + 2] = color[2];
      pixels[index + 3] = 255;
    }
  }

  // Box-filter downsample with alpha-weighted colour averaging.
  const out = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < SS; sy += 1) {
        for (let sx = 0; sx < SS; sx += 1) {
          const index = ((y * SS + sy) * S + x * SS + sx) * 4;
          const alpha = pixels[index + 3];
          r += pixels[index] * alpha;
          g += pixels[index + 1] * alpha;
          b += pixels[index + 2] * alpha;
          a += alpha;
        }
      }
      const outIndex = (y * size + x) * 4;
      if (a === 0) {
        out[outIndex + 3] = 0;
      } else {
        out[outIndex] = Math.round(r / a);
        out[outIndex + 1] = Math.round(g / a);
        out[outIndex + 2] = Math.round(b / a);
        out[outIndex + 3] = Math.round(a / (SS * SS));
      }
    }
  }

  return encodePng(size, size, out);
}

const ICONS = [
  { name: "icon-192.png", size: 192, fullBleed: false },
  { name: "icon-512.png", size: 512, fullBleed: false },
  { name: "icon-maskable-512.png", size: 512, fullBleed: true },
  { name: "icon-180.png", size: 180, fullBleed: true },
];

for (const icon of ICONS) {
  const buffer = renderIcon(icon.size, { fullBleed: icon.fullBleed });
  writeFileSync(path.join(outDir, icon.name), buffer);
  console.info(`✔ ${icon.name} (${buffer.length} bytes)`);
}

console.info(`Icons written to ${outDir}`);
