// Imported background pictures (decals): users add their own images on top of
// the table background and place, size and rotate them in the Table Maker.

import { TABLE } from './table.js';

export const MAX_DECALS = 10;

function clamp(v, lo, hi, def) {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def;
}

export function newDecalId() {
  return 'd' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36);
}

export function normalizeDecals(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((d) => d && typeof d.id === 'string' && typeof d.src === 'string' && d.src.startsWith('data:image/'))
    .slice(0, MAX_DECALS)
    .map((d) => ({
      id: d.id,
      src: d.src,
      x: clamp(d.x, -TABLE.W, TABLE.W * 2, TABLE.W / 2),
      y: clamp(d.y, -TABLE.H, TABLE.H * 2, TABLE.H / 2),
      w: clamp(d.w, 16, TABLE.W * 2, 150),
      h: clamp(d.h, 16, TABLE.H * 2, 150),
      rot: typeof d.rot === 'number' && Number.isFinite(d.rot) ? d.rot : 0
    }));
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
  let h = 7;
  for (let i = 0; i < src.length; i += 61) h = (h * 31 + src.charCodeAt(i)) | 0;
  return `decal-${src.length}-${h}`;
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

// Add images for every decal to a scene container, under the blocks.
export function mountDecals(scene, container, decals) {
  const items = [];
  for (const d of normalizeDecals(decals)) {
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
