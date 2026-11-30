/**
 * Generates the placeholder PWA app icons in `public/icons/`.
 *
 * These are neutral placeholders using the design-system primary colour
 * (docs/DESIGN.md §5) so the web app manifest is installable. Replace them
 * with the laboratory's real brand assets before production; re-running this
 * script is only needed while the placeholders are in use.
 *
 *   node scripts/generate-app-icons.mjs
 */
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "icons");

const PRIMARY = [0x25, 0x63, 0xeb]; // --color-primary #2563EB
const WHITE = [0xff, 0xff, 0xff];
const SAMPLES = 4; // supersampling factor for anti-aliasing

/** Signed-distance-ish coverage test for a rounded square. */
function inRoundedSquare(x, y, size, radius) {
  const dx = Math.max(radius - x, 0, x - (size - radius));
  const dy = Math.max(radius - y, 0, y - (size - radius));
  return Math.hypot(dx, dy) <= radius;
}

/** A droplet: a circle with a cone rising to an apex. */
function inDroplet(x, y, cx, cy, r, apexY) {
  if (Math.hypot(x - cx, y - cy) <= r) return true;
  if (y < apexY || y > cy) return false;
  const halfWidth = (r * (y - apexY)) / (cy - apexY);
  return Math.abs(x - cx) <= halfWidth;
}

function renderIcon(size, { maskable }) {
  // Maskable icons are full-bleed; the mark must stay inside the 80% safe zone.
  const cornerRadius = maskable ? 0 : size * 0.22;
  const markScale = maskable ? 0.52 : 0.68;

  const markSize = size * markScale;
  const originX = size / 2;
  const r = markSize * 0.3;
  const cy = size / 2 + markSize * 0.16;
  const apexY = size / 2 - markSize * 0.44;

  const pixels = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let bgHits = 0;
      let markHits = 0;

      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const px = x + (sx + 0.5) / SAMPLES;
          const py = y + (sy + 0.5) / SAMPLES;
          if (cornerRadius === 0 || inRoundedSquare(px, py, size, cornerRadius)) bgHits++;
          if (inDroplet(px, py, originX, cy, r, apexY)) markHits++;
        }
      }

      const total = SAMPLES * SAMPLES;
      const bgAlpha = bgHits / total;
      const markAlpha = (markHits / total) * bgAlpha;

      const offset = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) {
        pixels[offset + c] = Math.round(PRIMARY[c] * (1 - markAlpha) + WHITE[c] * markAlpha);
      }
      pixels[offset + 3] = Math.round(bgAlpha * 255);
    }
  }

  return encodePng(size, size, pixels);
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([length, body, crc]);
}

let crcTable;
function crc32(buf) {
  if (!crcTable) {
    crcTable = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c;
    }
  }
  let c = -1;
  for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return c ^ -1;
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // filter type: None
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: RGBA

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

mkdirSync(OUT_DIR, { recursive: true });

const targets = [
  { file: "icon-192.png", size: 192, maskable: false },
  { file: "icon-512.png", size: 512, maskable: false },
  { file: "maskable-512.png", size: 512, maskable: true },
  { file: "apple-touch-icon.png", size: 180, maskable: true },
];

for (const { file, size, maskable } of targets) {
  writeFileSync(join(OUT_DIR, file), renderIcon(size, { maskable }));
  console.log(`generated ${file} (${size}x${size})`);
}
