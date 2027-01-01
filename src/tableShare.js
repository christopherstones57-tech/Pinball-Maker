// Sharing tables as copyable text codes or downloadable JSON files, and
// importing them back into a free table slot. A shared payload is self
// contained: the chosen background (built-in reference or embedded image),
// picture layers, blocks, custom blocks, colours, angle and missions all travel
// together. Pictures are compressed to compact imprints on the way out, while
// animated GIF pictures and GIF backgrounds are kept intact so they stay
// animated.

import { TABLE_ANGLE } from './table.js';
import { migrateLayout } from './blocks.js';
import { normalizeTableColors } from './palette.js';
import { normalizeMissions } from './missions.js';
import { normalizeDecals, MAX_DECALS } from './decals.js';
import { isBuiltinBg, isGifDataUrl, resolveBgImage } from './backgrounds.js';
import { getTable } from './tableData.js';

export const SHARE_PREFIX = 'PMT1:';
export const SHARE_LIMITS = {
  maxCodeChars: 1800000,
  maxImportTextChars: 2000000,
  maxImageChars: 1200000,
  maxTotalImageChars: 1500000,
  bgTargetChars: 80000,
  decalTargetChars: 28000
};

const IMAGE_MIME_RE = /^data:image\/(png|jpe?g|gif|webp);base64,/i;

export function isShareImageSrc(src) {
  return typeof src === 'string' && IMAGE_MIME_RE.test(src);
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function cleanShareName(name) {
  return String(name || '').trim().slice(0, 24) || 'IMPORTED TABLE';
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image decode failed'));
    img.src = src;
  });
}

// Resize and re-encode a still picture until it fits the share budget. GIF
// backgrounds are returned untouched so their animation survives.
async function squeezeImage(src, { maxW = 0, maxH = 0, maxDim = 0, targetChars = 0, forceJpeg = false } = {}) {
  if (!isShareImageSrc(src) || isGifDataUrl(src)) return src;
  let img;
  try {
    img = await loadImage(src);
  } catch (e) {
    return src;
  }
  const iw = img.naturalWidth || img.width || 1;
  const ih = img.naturalHeight || img.height || 1;
  let scale = 1;
  if (maxW) scale = Math.min(scale, maxW / iw);
  if (maxH) scale = Math.min(scale, maxH / ih);
  if (maxDim) scale = Math.min(scale, maxDim / Math.max(iw, ih));
  if (scale >= 1 && src.length <= targetChars) return src;

  const isPng = /^data:image\/png/i.test(src);
  const outType = forceJpeg || !isPng ? 'image/jpeg' : 'image/png';
  let quality = 0.78;
  let best = src;
  for (let attempt = 0; attempt < 14; attempt++) {
    const w = Math.max(1, Math.round(iw * scale));
    const h = Math.max(1, Math.round(ih * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) break;
    if (outType === 'image/jpeg') {
      ctx.fillStyle = '#05061a';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    let out;
    try {
      out = canvas.toDataURL(outType, quality);
    } catch (e) {
      return src;
    }
    if (out.length < best.length) best = out;
    if (out.length <= targetChars) return out;
    if (outType === 'image/jpeg' && quality > 0.4) {
      quality = Math.max(0.4, quality - 0.12);
      continue;
    }
    scale *= 0.8;
    if (Math.max(w, h) <= 48) break;
  }
  return best;
}

function shareFileName(name) {
  const base =
    String(name || 'table')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'table';
  return `${base}.pinball-table.json`;
}

// Build the share code and downloadable JSON for a saved table. Large still
// pictures are squeezed so the code stays compact; GIF backgrounds are kept.
export async function prepareTableShare(tableId) {
  const table = getTable(tableId);
  if (!table) return { ok: false, errorType: 'missing', message: 'That table could not be found.' };
  const src = table.layout || {};

  let bg = typeof src.bg === 'string' && src.bg ? src.bg : null;
  if (bg && bg.startsWith('lib:')) bg = resolveBgImage(bg) || null;
  if (bg && !isBuiltinBg(bg)) {
    if (!isShareImageSrc(bg)) bg = null;
    else if (!isGifDataUrl(bg)) {
      bg = await squeezeImage(bg, {
        maxW: 540,
        maxH: 1920,
        targetChars: SHARE_LIMITS.bgTargetChars,
        forceJpeg: true
      });
    }
  }

  const decals = [];
  for (const d of Array.isArray(src.decals) ? src.decals : []) {
    if (!d || !isShareImageSrc(d.src)) continue;
    let decalSrc = d.src;
    if (!isGifDataUrl(decalSrc)) {
      decalSrc = await squeezeImage(decalSrc, {
        maxDim: 360,
        targetChars: SHARE_LIMITS.decalTargetChars
      });
    }
    decals.push({
      id: d.id,
      src: decalSrc,
      x: d.x,
      y: d.y,
      w: d.w,
      h: d.h,
      rot: d.rot ?? 0,
      solid: !!d.solid,
      outline: Array.isArray(d.outline) ? d.outline : []
    });
  }

  let imageChars = bg && !isBuiltinBg(bg) ? bg.length : 0;
  for (const d of decals) imageChars += d.src.length;
  if (
    (bg && !isBuiltinBg(bg) && bg.length > SHARE_LIMITS.maxImageChars) ||
    imageChars > SHARE_LIMITS.maxTotalImageChars
  ) {
    return {
      ok: false,
      errorType: 'oversized',
      message: 'This table has oversized images to share — try a smaller background GIF or fewer pictures.'
    };
  }

  const angle = Number(src.angle);
  const layout = {
    bg,
    angle: Number.isFinite(angle)
      ? clamp(angle, TABLE_ANGLE.min, TABLE_ANGLE.max)
      : TABLE_ANGLE.default,
    colors: normalizeTableColors(src.colors),
    customBlocks: Array.isArray(src.customBlocks) ? JSON.parse(JSON.stringify(src.customBlocks)) : [],
    missions: normalizeMissions(src.missions),
    decals,
    blocks: Array.isArray(src.blocks) ? JSON.parse(JSON.stringify(src.blocks)) : []
  };
  const payload = { fmt: 'pmt1', name: table.name, layout };
  const code = SHARE_PREFIX + JSON.stringify(payload);
  if (code.length > SHARE_LIMITS.maxCodeChars) {
    return {
      ok: false,
      errorType: 'oversized',
      message: 'This table is too large to share as a code — try a smaller background GIF or fewer pictures.'
    };
  }
  return {
    ok: true,
    name: table.name,
    code,
    json: JSON.stringify(payload, null, 2),
    filename: shareFileName(table.name),
    chars: code.length
  };
}

function invalid(message = 'That is not a valid Pinball Maker share code.') {
  return { ok: false, errorType: 'invalid', message };
}

function oversized(message = 'The table has oversized images to import.') {
  return { ok: false, errorType: 'oversized', message };
}

function validateBg(rawBg) {
  if (rawBg === null || rawBg === undefined || rawBg === '') return { ok: true, bg: null, chars: 0 };
  if (typeof rawBg !== 'string') return invalid('The background in that code is not valid.');
  if (isBuiltinBg(rawBg)) return { ok: true, bg: rawBg, chars: 0 };
  let src = rawBg;
  if (rawBg.startsWith('lib:')) {
    src = resolveBgImage(rawBg);
    if (!src) return invalid('The code references a background that is not included.');
  }
  if (!isShareImageSrc(src)) return invalid('The background in that code is not a supported image.');
  if (src.length > SHARE_LIMITS.maxImageChars) return oversized('This table has oversized images to import.');
  return { ok: true, bg: src, chars: src.length };
}

function validateDecals(rawDecals) {
  if (rawDecals === undefined || rawDecals === null) return { ok: true, decals: [], chars: 0 };
  if (!Array.isArray(rawDecals)) return invalid('The picture layers in that code are not valid.');
  if (rawDecals.length > MAX_DECALS) {
    return invalid(`That table has too many picture layers (maximum ${MAX_DECALS}).`);
  }
  let chars = 0;
  for (const d of rawDecals) {
    if (!d || typeof d !== 'object' || typeof d.id !== 'string' || !d.id) {
      return invalid('A picture layer in that code is missing its details.');
    }
    if (!isShareImageSrc(d.src)) return invalid('A picture layer in that code is not a supported image.');
    if (
      !Number.isFinite(d.x) ||
      !Number.isFinite(d.y) ||
      !Number.isFinite(d.w) ||
      !Number.isFinite(d.h) ||
      (d.rot !== undefined && !Number.isFinite(d.rot))
    ) {
      return invalid('A picture layer in that code has an invalid position or size.');
    }
    if (d.src.length > SHARE_LIMITS.maxImageChars) {
      return oversized('This table has oversized images to import.');
    }
    chars += d.src.length;
  }
  return { ok: true, decals: rawDecals, chars };
}

// Validate and decode a pasted share code or JSON payload.
export function parseTableShare(text) {
  if (typeof text !== 'string') return invalid();
  const raw = text.replace(/^\uFEFF/, '').trim();
  if (!raw) return invalid('Paste a share code or choose a JSON file first.');
  if (raw.length > SHARE_LIMITS.maxImportTextChars) {
    return oversized('That table file is too large to import — its images are oversized.');
  }

  let jsonText = raw;
  if (raw.startsWith(SHARE_PREFIX)) jsonText = raw.slice(SHARE_PREFIX.length).trim();
  let payload;
  try {
    payload = JSON.parse(jsonText);
  } catch (e) {
    return invalid();
  }
  if (!payload || typeof payload !== 'object' || payload.fmt !== 'pmt1' || !payload.layout) {
    return invalid();
  }
  const rawLayout = payload.layout;
  if (typeof rawLayout !== 'object' || !Array.isArray(rawLayout.blocks)) {
    return invalid('That code is missing the table layout.');
  }
  if (rawLayout.customBlocks !== undefined && !Array.isArray(rawLayout.customBlocks)) {
    return invalid('The custom blocks in that code are not valid.');
  }

  const bgRes = validateBg(rawLayout.bg);
  if (!bgRes.ok) return bgRes;
  const decRes = validateDecals(rawLayout.decals);
  if (!decRes.ok) return decRes;
  if (bgRes.chars + decRes.chars > SHARE_LIMITS.maxTotalImageChars) {
    return oversized('This table has oversized images to import.');
  }

  const migrated = migrateLayout(rawLayout);
  if (!migrated) return invalid();
  const angle = Number(rawLayout.angle);
  const layout = {
    bg: bgRes.bg,
    angle: Number.isFinite(angle)
      ? clamp(angle, TABLE_ANGLE.min, TABLE_ANGLE.max)
      : TABLE_ANGLE.default,
    colors: normalizeTableColors(rawLayout.colors),
    customBlocks: migrated.customBlocks,
    missions: normalizeMissions(rawLayout.missions),
    decals: normalizeDecals(decRes.decals),
    blocks: migrated.blocks
  };
  if (layout.decals.length !== decRes.decals.length) {
    return invalid('A picture layer in that code is not valid.');
  }
  return { ok: true, name: cleanShareName(payload.name), layout };
}
