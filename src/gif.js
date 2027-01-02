// Pure-JS GIF decoder for animated pictures. Drawing an animated <img> onto a
// canvas only paints its first frame in WebKit (iOS Safari and the app's web
// view), so GIFs are decoded frame by frame here and played back on the game's
// own textures instead of relying on the browser's GIF player.

import { isGifDataUrl } from './backgrounds.js';

const MAX_CACHE = 24;
const DEFAULTS = { maxDim: 400, maxFrames: 60, maxPixels: 2400000 };
const cache = new Map();

function cacheKey(src, opts) {
  let h = 2166136261 >>> 0;
  const s = String(src || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return `${s.length}-${h.toString(36)}-${opts.maxDim}-${opts.maxFrames}-${opts.maxPixels}`;
}

// Decode a GIF data URL into scaled frame canvases with their delays in ms.
// Resolves to null when the data is not a readable GIF.
export function loadGifAnimation(src, options = {}) {
  if (!isGifDataUrl(src)) return Promise.resolve(null);
  const opts = {
    maxDim: Math.max(16, Math.round(options.maxDim || DEFAULTS.maxDim)),
    maxFrames: Math.max(1, Math.min(160, Math.round(options.maxFrames || DEFAULTS.maxFrames))),
    maxPixels: Math.max(4096, Math.round(options.maxPixels || DEFAULTS.maxPixels))
  };
  const key = cacheKey(src, opts);
  const hit = cache.get(key);
  if (hit) return hit;
  const promise = decodeGif(src, opts)
    .catch(() => null)
    .then((res) => {
      if (!res) cache.delete(key);
      return res;
    });
  cache.set(key, promise);
  for (const k of cache.keys()) {
    if (cache.size <= MAX_CACHE) break;
    if (k !== key) cache.delete(k);
  }
  return promise;
}

function dataUrlBytes(src) {
  const comma = src.indexOf(',');
  if (comma < 0) return null;
  const head = src.slice(0, comma);
  const body = src.slice(comma + 1);
  try {
    if (/;base64/i.test(head)) {
      const bin = atob(body);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    const text = decodeURIComponent(body);
    const out = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
    return out;
  } catch (e) {
    return null;
  }
}

function frameDelay(f) {
  const cs = f.delay || 0;
  if (cs <= 1) return 100;
  return Math.max(20, Math.min(cs * 10, 10000));
}

function yieldToBrowser() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function parseGif(bytes) {
  if (!bytes || bytes.length < 13) return null;
  const sig = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5]);
  if (sig !== 'GIF87a' && sig !== 'GIF89a') return null;
  let p = 6;
  const width = bytes[p] | (bytes[p + 1] << 8);
  const height = bytes[p + 2] | (bytes[p + 3] << 8);
  p += 4;
  const packed = bytes[p++];
  p += 2; // background colour index and pixel aspect ratio
  if (!width || !height) return null;
  let gct = null;
  if (packed & 0x80) {
    const size = 3 * (2 << (packed & 7));
    if (p + size > bytes.length) return null;
    gct = bytes.subarray(p, p + size);
    p += size;
  }
  const frames = [];
  let gce = null;
  const readSubBlocks = () => {
    const parts = [];
    let total = 0;
    while (p < bytes.length) {
      const n = bytes[p++];
      if (!n) break;
      if (p + n > bytes.length) {
        const rest = bytes.subarray(p);
        parts.push(rest);
        total += rest.length;
        p = bytes.length;
        break;
      }
      const chunk = bytes.subarray(p, p + n);
      p += n;
      parts.push(chunk);
      total += n;
    }
    if (!total) return null;
    if (parts.length === 1) return parts[0];
    const out = new Uint8Array(total);
    let o = 0;
    for (const c of parts) {
      out.set(c, o);
      o += c.length;
    }
    return out;
  };
  while (p < bytes.length) {
    const block = bytes[p++];
    if (block === 0x3b) break;
    if (block === 0x21) {
      if (p >= bytes.length) break;
      const label = bytes[p++];
      const ext = readSubBlocks();
      if (label === 0xf9 && ext && ext.length >= 4) {
        gce = {
          disposal: (ext[0] >> 2) & 7,
          transparent: !!(ext[0] & 1),
          delay: ext[1] | (ext[2] << 8),
          tIndex: ext[3]
        };
      }
      continue;
    }
    if (block === 0x2c) {
      if (p + 9 > bytes.length) break;
      const left = bytes[p] | (bytes[p + 1] << 8);
      const top = bytes[p + 2] | (bytes[p + 3] << 8);
      const w = bytes[p + 4] | (bytes[p + 5] << 8);
      const h = bytes[p + 6] | (bytes[p + 7] << 8);
      const ipacked = bytes[p + 8];
      p += 9;
      let lct = null;
      if (ipacked & 0x80) {
        const size = 3 * (2 << (ipacked & 7));
        if (p + size > bytes.length) break;
        lct = bytes.subarray(p, p + size);
        p += size;
      }
      if (p >= bytes.length) break;
      const minCodeSize = bytes[p++];
      const data = readSubBlocks();
      if (w > 0 && h > 0 && data && data.length) {
        frames.push({
          left,
          top,
          w,
          h,
          lct,
          interlaced: !!(ipacked & 0x40),
          minCodeSize,
          data,
          disposal: gce ? gce.disposal : 0,
          transparent: !!(gce && gce.transparent),
          tIndex: gce ? gce.tIndex : -1,
          delay: gce ? gce.delay : 0
        });
      }
      gce = null;
      continue;
    }
    if (block === 0x00) continue;
    break;
  }
  if (!frames.length) return null;
  return { width, height, gct, frames };
}

function lzwDecode(minCodeSize, data, pixelCount) {
  if (!data || minCodeSize < 2 || minCodeSize > 11 || pixelCount <= 0) return null;
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  const prefix = new Int32Array(4096);
  const suffix = new Uint8Array(4096);
  const stack = new Uint8Array(4097);
  for (let i = 0; i < clearCode; i++) {
    prefix[i] = -1;
    suffix[i] = i & 0xff;
  }
  const out = new Uint8Array(pixelCount);
  let outPos = 0;
  let codeSize = minCodeSize + 1;
  let codeMask = (1 << codeSize) - 1;
  let nextCode = eoiCode + 1;
  let oldCode = -1;
  let firstChar = 0;
  let datum = 0;
  let bits = 0;
  let pos = 0;
  while (outPos < pixelCount) {
    while (bits < codeSize && pos < data.length) {
      datum |= data[pos++] << bits;
      bits += 8;
    }
    if (bits < codeSize) break;
    const code = datum & codeMask;
    datum >>>= codeSize;
    bits -= codeSize;
    if (code === clearCode) {
      codeSize = minCodeSize + 1;
      codeMask = (1 << codeSize) - 1;
      nextCode = eoiCode + 1;
      oldCode = -1;
      continue;
    }
    if (code === eoiCode) break;
    let cur = code;
    let top = 0;
    if (cur > nextCode || (cur === nextCode && oldCode < 0)) break;
    if (cur === nextCode) {
      stack[top++] = firstChar;
      cur = oldCode;
    }
    let guard = 0;
    while (cur > eoiCode && guard++ < 4096) {
      if (top >= 4096) break;
      stack[top++] = suffix[cur];
      cur = prefix[cur];
      if (cur < 0) break;
    }
    if (cur < 0) break;
    firstChar = suffix[cur] & 0xff;
    stack[top++] = firstChar;
    if (oldCode >= 0 && nextCode < 4096) {
      prefix[nextCode] = oldCode;
      suffix[nextCode] = firstChar;
      nextCode++;
      if (nextCode === (1 << codeSize) && codeSize < 12) {
        codeSize++;
        codeMask = (1 << codeSize) - 1;
      }
    }
    while (top > 0 && outPos < pixelCount) {
      out[outPos++] = stack[--top];
    }
    oldCode = code;
  }
  if (outPos <= 0) return null;
  return outPos >= pixelCount ? out : out.subarray(0, outPos);
}

function interlaceRows(h) {
  const rows = new Uint32Array(h);
  let i = 0;
  for (const [start, step] of [
    [0, 8],
    [4, 8],
    [2, 4],
    [1, 2]
  ]) {
    for (let y = start; y < h; y += step) rows[i++] = y;
  }
  for (; i < h; i++) rows[i] = i;
  return rows;
}

function clearFrameRect(composed, sw, sh, f) {
  const x0 = Math.max(0, f.left);
  const y0 = Math.max(0, f.top);
  const x1 = Math.min(sw, f.left + f.w);
  const y1 = Math.min(sh, f.top + f.h);
  for (let y = y0; y < y1; y++) {
    const o = (y * sw + x0) * 4;
    composed.fill(0, o, o + Math.max(0, x1 - x0) * 4);
  }
}

function blitFrame(composed, sw, sh, f, gct) {
  const pal = f.lct || gct;
  if (!pal || !pal.length) return;
  const indices = lzwDecode(f.minCodeSize, f.data, f.w * f.h);
  if (!indices) return;
  const transparent = f.transparent ? f.tIndex : -1;
  const rows = f.interlaced ? interlaceRows(f.h) : null;
  const fw = f.w;
  const fh = f.h;
  for (let sy = 0; sy < fh; sy++) {
    const dy = f.top + (rows ? rows[sy] : sy);
    if (dy < 0 || dy >= sh) continue;
    const rowBase = sy * fw;
    const dstRow = dy * sw;
    for (let sx = 0; sx < fw; sx++) {
      const dx = f.left + sx;
      if (dx < 0 || dx >= sw) continue;
      const idxPos = rowBase + sx;
      if (idxPos >= indices.length) continue;
      const ci = indices[idxPos];
      if (ci === transparent) continue;
      const p = ci * 3;
      if (p + 2 >= pal.length) continue;
      const o = (dstRow + dx) * 4;
      composed[o] = pal[p];
      composed[o + 1] = pal[p + 1];
      composed[o + 2] = pal[p + 2];
      composed[o + 3] = 255;
    }
  }
}

async function decodeGif(src, opts) {
  const bytes = dataUrlBytes(src);
  if (!bytes) return null;
  const gif = parseGif(bytes);
  if (!gif || !gif.frames.length) return null;
  const width = gif.width;
  const height = gif.height;
  const total = gif.frames.length;
  const step = Math.max(1, Math.ceil(total / opts.maxFrames));
  const kept = Math.ceil(total / step);
  const longest = Math.max(width, height);
  let scale = Math.min(1, opts.maxDim / longest);
  const perFrame = opts.maxPixels / Math.max(1, kept);
  const pixels = width * height * scale * scale;
  if (pixels > perFrame) scale *= Math.sqrt(perFrame / pixels);
  scale = Math.max(0.02, scale);
  const fw = Math.max(1, Math.round(width * scale));
  const fh = Math.max(1, Math.round(height * scale));

  const composed = new Uint8ClampedArray(width * height * 4);
  const full = document.createElement('canvas');
  full.width = width;
  full.height = height;
  const fctx = full.getContext('2d');
  const image = fctx.createImageData(width, height);
  const frames = [];
  let saved = null;
  let pendingDelay = 0;

  for (let i = 0; i < total; i++) {
    if (i > 0) {
      const prev = gif.frames[i - 1];
      if (prev.disposal === 2) clearFrameRect(composed, width, height, prev);
      else if (prev.disposal === 3 && saved) composed.set(saved);
    }
    const f = gif.frames[i];
    saved = f.disposal === 3 ? composed.slice() : null;
    blitFrame(composed, width, height, f, gif.gct);
    pendingDelay += frameDelay(f);
    if (i % step === 0 && frames.length < opts.maxFrames) {
      image.data.set(composed);
      fctx.putImageData(image, 0, 0);
      const canvas = document.createElement('canvas');
      canvas.width = fw;
      canvas.height = fh;
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'medium';
      ctx.drawImage(full, 0, 0, width, height, 0, 0, fw, fh);
      frames.push({ canvas, delay: pendingDelay });
      pendingDelay = 0;
    }
    if (i % 4 === 3) await yieldToBrowser();
  }
  if (!frames.length) return null;
  if (pendingDelay > 0) frames[frames.length - 1].delay += pendingDelay;
  return { width, height, frameWidth: fw, frameHeight: fh, frames };
}
