// Builds the Windows player host's icon files: a pinball icon rendered in
// software at every icon size. The .ico holds uncompressed 32-bit BMP entries
// of fixed sizes, so the exporter can swap in a game's own artwork later
// without rebuilding the host.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ICON_DIR = path.join(ROOT, 'desktop', 'player-host', 'icons');
const SIZES = [16, 32, 48, 64, 128, 256];

function clamp(v, lo = 0, hi = 1) {
  return Math.max(lo, Math.min(hi, v));
}

// Small software rasteriser: blend a colour over an RGBA buffer with coverage.
function makeCanvas(w, h) {
  const rgba = new Uint8ClampedArray(w * h * 4);
  const blend = (i, r, g, b, a) => {
    if (a <= 0) return;
    const da = rgba[i + 3] / 255;
    const outA = a + da * (1 - a);
    if (outA <= 0) return;
    rgba[i] = Math.round((r * a + rgba[i] * da * (1 - a)) / outA);
    rgba[i + 1] = Math.round((g * a + rgba[i + 1] * da * (1 - a)) / outA);
    rgba[i + 2] = Math.round((b * a + rgba[i + 2] * da * (1 - a)) / outA);
    rgba[i + 3] = Math.round(outA * 255);
  };
  return {
    rgba,
    w,
    h,
    blend,
    // signed distance helpers in pixels
    circle(cx, cy, r, color, alpha = 1, soft = 1) {
      const x0 = Math.max(0, Math.floor(cx - r - soft));
      const x1 = Math.min(w - 1, Math.ceil(cx + r + soft));
      const y0 = Math.max(0, Math.floor(cy - r - soft));
      const y1 = Math.min(h - 1, Math.ceil(cy + r + soft));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
          const cov = clamp((r - d) / soft + 0.5);
          if (cov <= 0) continue;
          blend((y * w + x) * 4, color[0], color[1], color[2], alpha * cov);
        }
      }
    },
    ring(cx, cy, r, thickness, color, alpha = 1) {
      const outer = r + thickness / 2;
      const inner = r - thickness / 2;
      const x0 = Math.max(0, Math.floor(cx - outer - 1));
      const x1 = Math.min(w - 1, Math.ceil(cx + outer + 1));
      const y0 = Math.max(0, Math.floor(cy - outer - 1));
      const y1 = Math.min(h - 1, Math.ceil(cy + outer + 1));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
          const cov = clamp(Math.min(outer - d, d - inner) + 0.5);
          if (cov <= 0) continue;
          blend((y * w + x) * 4, color[0], color[1], color[2], alpha * cov);
        }
      }
    },
    rect(x0, y0, rw, rh, color, alpha = 1, radius = 0) {
      const xa = Math.max(0, Math.floor(x0));
      const xb = Math.min(w - 1, Math.ceil(x0 + rw));
      const ya = Math.max(0, Math.floor(y0));
      const yb = Math.min(h - 1, Math.ceil(y0 + rh));
      for (let y = ya; y <= yb; y++) {
        for (let x = xa; x <= xb; x++) {
          const px = x + 0.5 - (x0 + rw / 2);
          const py = y + 0.5 - (y0 + rh / 2);
          const qx = Math.abs(px) - (rw / 2 - radius);
          const qy = Math.abs(py) - (rh / 2 - radius);
          const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - radius;
          const cov = clamp(0.5 - d);
          if (cov <= 0) continue;
          blend((y * w + x) * 4, color[0], color[1], color[2], alpha * cov);
        }
      }
    }
  };
}

function renderIcon(size) {
  const c = makeCanvas(size, size);
  const u = size / 256;
  const cx = size / 2;
  const cy = size / 2;

  // cabinet background: navy gradient with rounded corners
  for (let y = 0; y < size; y++) {
    const t = y / Math.max(1, size - 1);
    const r = Math.round(6 + 18 * t);
    const g = Math.round(10 + 22 * t);
    const b = Math.round(42 + 76 * t);
    for (let x = 0; x < size; x++) {
      const dx = Math.abs(x + 0.5 - cx) - (size / 2 - 18 * u);
      const dy = Math.abs(y + 0.5 - cy) - (size / 2 - 18 * u);
      const dist = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - 18 * u;
      if (dist > 0.6) continue;
      if (dx > 0 && dy > 0 && Math.hypot(dx, dy) > 18 * u + 0.6) continue;
      const i = (y * size + x) * 4;
      c.rgba[i] = r;
      c.rgba[i + 1] = g;
      c.rgba[i + 2] = b;
      c.rgba[i + 3] = 255;
    }
  }
  // glow blobs
  c.circle(cx * 0.72, cy * 0.78, size * 0.34, [154, 107, 255], 0.34, size * 0.08);
  c.circle(cx * 1.32, cy * 1.24, size * 0.3, [46, 230, 255], 0.28, size * 0.08);

  // cabinet rails
  c.rect(26 * u, 18 * u, 204 * u, 8 * u, [46, 230, 255], 0.8, 4 * u);
  c.rect(26 * u, 230 * u, 204 * u, 8 * u, [255, 63, 180], 0.8, 4 * u);

  // neon rings
  c.ring(cx, cy * 0.96, 74 * u, 11 * u, [255, 63, 180], 0.9);
  c.ring(cx, cy * 0.96, 58 * u, 7 * u, [46, 230, 255], 0.95);
  c.circle(cx, cy * 0.96, 44 * u, [10, 16, 54], 0.95, 1);

  // steel ball with highlight
  c.circle(cx, cy * 0.96, 33 * u, [200, 214, 235], 1, 1);
  c.circle(cx - 9 * u, cy * 0.96 - 10 * u, 14 * u, [255, 255, 255], 0.9, 3 * u);
  c.circle(cx + 10 * u, cy * 0.96 + 12 * u, 18 * u, [110, 126, 170], 0.35, 4 * u);

  // little bumpers
  c.circle(62 * u, 82 * u, 13 * u, [255, 179, 31], 0.95);
  c.circle(196 * u, 86 * u, 12 * u, [77, 255, 184], 0.95);
  c.circle(60 * u, 176 * u, 9 * u, [46, 230, 255], 0.9);
  c.circle(198 * u, 172 * u, 10 * u, [255, 179, 31], 0.9);

  return c.rgba;
}

// 32-bit BMP icon image (BITMAPINFOHEADER + BGRA + AND mask).
function makeDib(rgba, width, height) {
  const andRow = Math.ceil(width / 32) * 4;
  const xorSize = width * height * 4;
  const andSize = andRow * height;
  const out = Buffer.alloc(40 + xorSize + andSize);
  out.writeUInt32LE(40, 0);
  out.writeInt32LE(width, 4);
  out.writeInt32LE(height * 2, 8);
  out.writeUInt16LE(1, 12);
  out.writeUInt16LE(32, 14);
  out.writeUInt32LE(0, 16);
  out.writeUInt32LE(xorSize + andSize, 20);
  let p = 40;
  for (let y = height - 1; y >= 0; y--) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      out[p++] = rgba[i + 2];
      out[p++] = rgba[i + 1];
      out[p++] = rgba[i];
      out[p++] = rgba[i + 3];
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    const rowStart = p;
    for (let x = 0; x < width; x++) {
      const a = rgba[(y * width + x) * 4 + 3];
      if (a < 128) out[rowStart + (x >> 3)] |= 0x80 >> (x & 7);
    }
    p += andRow;
  }
  return out;
}

// --- PNG encoding (for the Tauri bundle icon files) ---
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePng(rgba, w, h) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

function buildIco() {
  const entries = SIZES.map((size) => {
    const dib = makeDib(renderIcon(size), size, size);
    return { size, dib };
  });
  const header = Buffer.alloc(6 + entries.length * 16);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  let offset = header.length;
  entries.forEach((e, i) => {
    const p = 6 + i * 16;
    header[p] = e.size === 256 ? 0 : e.size;
    header[p + 1] = e.size === 256 ? 0 : e.size;
    header[p + 2] = 0;
    header[p + 3] = 0;
    header.writeUInt16LE(1, p + 4);
    header.writeUInt16LE(32, p + 6);
    header.writeUInt32LE(e.dib.length, p + 8);
    header.writeUInt32LE(offset, p + 12);
    offset += e.dib.length;
  });
  return Buffer.concat([header, ...entries.map((e) => e.dib)]);
}

fs.mkdirSync(ICON_DIR, { recursive: true });
fs.writeFileSync(path.join(ICON_DIR, 'icon.ico'), buildIco());
fs.writeFileSync(path.join(ICON_DIR, '32x32.png'), encodePng(renderIcon(32), 32, 32));
fs.writeFileSync(path.join(ICON_DIR, '128x128.png'), encodePng(renderIcon(128), 128, 128));
fs.writeFileSync(path.join(ICON_DIR, '128x128@2x.png'), encodePng(renderIcon(256), 256, 256));
console.log(`Wrote player host icons to ${path.relative(ROOT, ICON_DIR)} (slots: ${SIZES.join(', ')})`);
