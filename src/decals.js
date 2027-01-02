// Imported background pictures (decals): users add their own images on top of
// the table background and place, size and rotate them in the Table Maker.
// Animated GIFs stay animated pictures: their frames are decoded in code
// (gif.js) and played back on the decal's texture, because a canvas only gets
// the first frame of an animated <img> on iOS.

import { TABLE } from './table.js';
import { isGifDataUrl } from './backgrounds.js';
import { loadGifAnimation } from './gif.js';

export const MAX_DECALS = 10;
export const DECAL_GIF_OPTIONS = { maxDim: 480, maxFrames: 60, maxPixels: 2800000 };

function clamp(v, lo, hi, def) {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def;
}

export function newDecalId() {
  return 'd' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36);
}

function cleanOutline(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  for (const s of list) {
    if (!s || typeof s !== 'object') continue;
    if (
      !Number.isFinite(s.x1) ||
      !Number.isFinite(s.y1) ||
      !Number.isFinite(s.x2) ||
      !Number.isFinite(s.y2)
    ) {
      continue;
    }
    const clampN = (v) => Math.max(-0.6, Math.min(0.6, v));
    out.push({ x1: clampN(s.x1), y1: clampN(s.y1), x2: clampN(s.x2), y2: clampN(s.y2) });
    if (out.length >= 300) break;
  }
  return out;
}

export function normalizeDecals(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((d) => d && typeof d.id === 'string' && typeof d.src === 'string' && d.src.startsWith('data:image/'))
    .slice(0, MAX_DECALS)
    .map((d) => {
      const outline = cleanOutline(d.outline);
      return {
        id: d.id,
        src: d.src,
        x: clamp(d.x, -TABLE.W, TABLE.W * 2, TABLE.W / 2),
        y: clamp(d.y, -TABLE.H, TABLE.H * 2, TABLE.H / 2),
        w: clamp(d.w, 16, TABLE.W * 2, 150),
        h: clamp(d.h, 16, TABLE.H * 2, 150),
        rot: typeof d.rot === 'number' && Number.isFinite(d.rot) ? d.rot : 0,
        solid: !!d.solid && outline.length > 0,
        outline
      };
    });
}

// Inverse-rotate a point into a decal's local frame and test its rectangle.
export function decalContains(d, x, y) {
  const c = Math.cos(d.rot || 0);
  const s = Math.sin(d.rot || 0);
  const dx = x - d.x;
  const dy = y - d.y;
  const lx = dx * c + dy * s;
  const ly = -dx * s + dy * c;
  return Math.abs(lx) <= d.w / 2 && Math.abs(ly) <= d.h / 2;
}

export function decalTextureKey(src) {
  let h = 2166136261 >>> 0;
  const s = String(src || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return `decal-${s.length}-${h.toString(36)}`;
}

// Paint a decal onto a texture canvas once the browser has decoded its data URL.
function applyDecalTexture(scene, decal, onReady) {
  const key = decalTextureKey(decal.src);
  if (scene.textures.exists(key)) {
    if (onReady) onReady(key);
    return key;
  }
  const img = new Image();
  img.onload = () => {
    try {
      const max = 512;
      const iw = img.width || 1;
      const ih = img.height || 1;
      const k = Math.min(1, max / Math.max(iw, ih));
      const w = Math.max(1, Math.round(iw * k));
      const h = Math.max(1, Math.round(ih * k));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      if (scene.textures.exists(key)) scene.textures.remove(key);
      scene.textures.addCanvas(key, canvas);
      if (onReady) onReady(key);
    } catch (e) {
      if (onReady) onReady(null);
    }
  };
  img.onerror = () => {
    if (onReady) onReady(null);
  };
  img.src = decal.src;
  return key;
}

// ---------- animated GIF pictures ----------

// Every scene with animated pictures keeps one entry per GIF, sharing the
// decoded frames and the CanvasTexture between every copy of that picture.
const sceneGifs = new WeakMap();

function gifTextureKey(src) {
  return `gif-${decalTextureKey(src)}`;
}

function gifMapFor(scene) {
  let map = sceneGifs.get(scene);
  if (map) return map;
  map = new Map();
  sceneGifs.set(scene, map);
  scene.events.once('shutdown', () => {
    map.clear();
    if (sceneGifs.get(scene) === map) sceneGifs.delete(scene);
  });
  return map;
}

function paintGifEntry(entry, index) {
  const tex = entry.texture;
  const frame = entry.frames && entry.frames[index];
  if (!tex || !frame) return;
  const canvas = tex.canvas || (tex.getSourceImage && tex.getSourceImage());
  const ctx = tex.context || (canvas && canvas.getContext('2d'));
  if (!canvas || !ctx) return;
  try {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(frame.canvas, 0, 0, canvas.width, canvas.height);
    if (tex.refresh) tex.refresh();
  } catch (e) {
    // keep the previous frame
  }
}

function showGifEntry(entry) {
  for (const [img, size] of entry.images) {
    if (!img.active) continue;
    img.setTexture(entry.key);
    img.setDisplaySize(size.w, size.h);
    img.setAlpha(1);
  }
}

// A GIF the decoder could not read still shows its first frame when the
// browser can draw the data URL itself.
function fallbackGifStill(scene, entry) {
  if (entry.fallbackTried) return;
  entry.fallbackTried = true;
  const img = new Image();
  img.onload = () => {
    if (!entry.images.size) return;
    try {
      const max = 480;
      const iw = img.naturalWidth || img.width || 1;
      const ih = img.naturalHeight || img.height || 1;
      const k = Math.min(1, max / Math.max(iw, ih));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(iw * k));
      canvas.height = Math.max(1, Math.round(ih * k));
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      let tex = scene.textures.exists(entry.key) ? scene.textures.get(entry.key) : null;
      if (tex) scene.textures.remove(entry.key);
      tex = scene.textures.addCanvas(entry.key, canvas);
      entry.texture = tex;
      showGifEntry(entry);
    } catch (e) {
      // leave the picture hidden
    }
  };
  img.src = entry.src;
}

function loadGifEntry(scene, entry) {
  if (entry.loading || entry.frames) return;
  entry.loading = true;
  loadGifAnimation(entry.src, DECAL_GIF_OPTIONS)
    .then((anim) => {
      entry.loading = false;
      if (!entry.images.size) return;
      if (!anim || !anim.frames || !anim.frames.length) {
        fallbackGifStill(scene, entry);
        return;
      }
      let tex = scene.textures.exists(entry.key) ? scene.textures.get(entry.key) : null;
      if (!tex || tex.width !== anim.frameWidth || tex.height !== anim.frameHeight) {
        if (tex) scene.textures.remove(entry.key);
        const canvas = document.createElement('canvas');
        canvas.width = anim.frameWidth;
        canvas.height = anim.frameHeight;
        tex = scene.textures.addCanvas(entry.key, canvas);
      }
      entry.texture = tex;
      entry.frames = anim.frames;
      entry.total = anim.frames.reduce((sum, f) => sum + (f.delay || 0), 0) || 100;
      entry.index = 0;
      entry.elapsed = 0;
      paintGifEntry(entry, 0);
      showGifEntry(entry);
    })
    .catch(() => {
      entry.loading = false;
    });
}

function mountGifDecal(scene, container, decal) {
  const key = gifTextureKey(decal.src);
  const map = gifMapFor(scene);
  let entry = map.get(key);
  const img = scene.add
    .image(decal.x, decal.y, scene.textures.exists(key) ? key : 'glow-white')
    .setDisplaySize(decal.w, decal.h)
    .setRotation(decal.rot || 0);
  if (!entry) {
    entry = {
      key,
      src: decal.src,
      frames: null,
      total: 0,
      index: 0,
      elapsed: 0,
      texture: null,
      loading: false,
      fallbackTried: false,
      images: new Map()
    };
    map.set(key, entry);
    loadGifEntry(scene, entry);
  } else if (entry.texture) {
    img.setTexture(key).setDisplaySize(decal.w, decal.h);
  }
  if (!entry.texture) img.setAlpha(0.001);
  entry.images.set(img, { w: decal.w, h: decal.h });
  img.once('destroy', () => {
    entry.images.delete(img);
    if (!entry.images.size && map.get(key) === entry) map.delete(key);
  });
  container.add(img);
  return { decal, img, gifEntry: entry };
}

// Resize a mounted decal in place. Animated GIF frames share one texture, so
// changing the display size updates the image and its stored target size
// without reloading or interrupting the animation.
export function resizeDecalItem(item, w, h) {
  if (!item || !item.img) return;
  item.img.setDisplaySize(w, h);
  if (item.decal) {
    item.decal.w = w;
    item.decal.h = h;
  }
  if (item.gifEntry) {
    item.gifEntry.images.set(item.img, { w, h });
  }
}

// Advance the animated pictures of a scene; each scene calls this from its
// own update loop with the frame's delta in milliseconds.
export function updateDecalAnimations(scene, delta) {
  const map = sceneGifs.get(scene);
  if (!map || !map.size) return;
  const dt = Math.max(0, Math.min(250, typeof delta === 'number' && delta > 0 ? delta : 16));
  for (const entry of map.values()) {
    if (!entry.frames || entry.frames.length < 2 || !entry.texture) continue;
    if (!entry.images.size) continue;
    entry.elapsed += dt;
    if (entry.elapsed >= entry.total) entry.elapsed %= entry.total;
    let acc = 0;
    let index = entry.frames.length - 1;
    for (let i = 0; i < entry.frames.length; i++) {
      acc += entry.frames[i].delay || 0;
      if (entry.elapsed < acc) {
        index = i;
        break;
      }
    }
    if (index !== entry.index) {
      entry.index = index;
      paintGifEntry(entry, index);
    }
  }
}

// Trace the outline of a picture or animated GIF into normalized collision
// segments. Transparent pixels are followed around their visible silhouette;
// fully opaque pictures keep their rectangular edge. Coordinates are stored
// relative to the decal centre in [-0.5, 0.5] so resizing and rotating the
// picture also transforms its solid edge.
export async function traceDecalOutline(src) {
  let source = null;
  if (isGifDataUrl(src)) {
    const anim = await loadGifAnimation(src, DECAL_GIF_OPTIONS);
    if (anim && anim.frames && anim.frames[0] && anim.frames[0].canvas) {
      source = anim.frames[0].canvas;
    }
  } else {
    source = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const max = 96;
          const iw = img.naturalWidth || img.width || 1;
          const ih = img.naturalHeight || img.height || 1;
          const k = Math.min(1, max / Math.max(iw, ih));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(iw * k));
          canvas.height = Math.max(1, Math.round(ih * k));
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas);
        } catch (e) {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
  }
  if (!source || !source.width || !source.height) return null;

  const maxSide = 36;
  const scale = Math.min(1, maxSide / Math.max(source.width, source.height));
  const cols = Math.max(4, Math.round(source.width * scale));
  const rows = Math.max(4, Math.round(source.height * scale));
  const sample = document.createElement('canvas');
  sample.width = cols;
  sample.height = rows;
  const sctx = sample.getContext('2d', { willReadFrequently: true });
  if (!sctx) return null;
  sctx.imageSmoothingEnabled = true;
  sctx.drawImage(source, 0, 0, cols, rows);
  let data;
  try {
    data = sctx.getImageData(0, 0, cols, rows).data;
  } catch (e) {
    return null;
  }

  // Missing alpha means the picture is completely opaque: the whole frame is
  // solid and the outline below comes out as the four rectangle edges.
  const mask = [];
  let solidCount = 0;
  for (let r = 0; r < rows; r++) {
    const row = new Uint8Array(cols);
    for (let c = 0; c < cols; c++) {
      const a = data[(r * cols + c) * 4 + 3];
      if (a >= 48) {
        row[c] = 1;
        solidCount++;
      }
    }
    mask.push(row);
  }
  if (!solidCount) return null;

  const hLines = new Map();
  const vLines = new Map();
  const addInterval = (map, key, a, b) => {
    let list = map.get(key);
    if (!list) {
      list = [];
      map.set(key, list);
    }
    list.push([a, b]);
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (!mask[r][c]) continue;
      if (r === 0 || !mask[r - 1][c]) addInterval(hLines, r, c, c + 1);
      if (r === rows - 1 || !mask[r + 1][c]) addInterval(hLines, r + 1, c, c + 1);
      if (c === 0 || !mask[r][c - 1]) addInterval(vLines, c, r, r + 1);
      if (c === cols - 1 || !mask[r][c + 1]) addInterval(vLines, c + 1, r, r + 1);
    }
  }
  const merge = (list) => {
    list.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const out = [];
    for (const [a, b] of list) {
      const last = out[out.length - 1];
      if (last && a <= last[1] + 1e-4) last[1] = Math.max(last[1], b);
      else out.push([a, b]);
    }
    return out;
  };
  const round = (v) => Math.round(v * 10000) / 10000;
  const segs = [];
  for (const [yi, list] of hLines) {
    const y = round(-0.5 + yi / rows);
    for (const [a, b] of merge(list)) {
      segs.push({ x1: round(-0.5 + a / cols), y1: y, x2: round(-0.5 + b / cols), y2: y });
    }
  }
  for (const [xi, list] of vLines) {
    const x = round(-0.5 + xi / cols);
    for (const [a, b] of merge(list)) {
      segs.push({ x1: x, y1: round(-0.5 + a / rows), x2: x, y2: round(-0.5 + b / rows) });
    }
  }
  return segs.length ? segs.slice(0, 300) : null;
}

// Add images for every decal to a scene container, under the blocks.
export function mountDecals(scene, container, decals) {
  const items = [];
  for (const d of normalizeDecals(decals)) {
    if (isGifDataUrl(d.src)) {
      items.push(mountGifDecal(scene, container, d));
      continue;
    }
    const key = decalTextureKey(d.src);
    const ready = scene.textures.exists(key);
    const img = scene.add
      .image(d.x, d.y, ready ? key : 'glow-white')
      .setDisplaySize(d.w, d.h)
      .setRotation(d.rot || 0);
    if (!ready) img.setAlpha(0.001);
    applyDecalTexture(scene, d, (k) => {
      if (!img.active) return;
      if (k) {
        img.setTexture(k);
        img.setDisplaySize(d.w, d.h);
        img.setAlpha(1);
      } else {
        img.setAlpha(1);
      }
    });
    container.add(img);
    items.push({ decal: d, img });
  }
  return items;
}
