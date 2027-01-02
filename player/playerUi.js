// Shared drawing helpers for the standalone game's screens: the animated menu
// backdrop, styled menu buttons, data-URL picture loading and text fitting.

import { registerIcons } from '../src/icons.js';
import { makeChipButton } from '../src/chip.js';

export const SANS = '-apple-system, system-ui, "Segoe UI", Roboto, sans-serif';
export const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

export function formatScore(n) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  return v.toLocaleString ? v.toLocaleString('en-US') : String(v);
}

export function shorten(text, max) {
  const s = String(text || '');
  if (s.length <= max) return s;
  return s.slice(0, Math.max(1, max - 1)) + '…';
}

export function fitTextWidth(textObj, maxW, minSize = 9) {
  if (!textObj) return;
  if (textObj.width > maxW) {
    const size = Number(textObj.style.fontSize) || 16;
    const next = Math.max(minSize, Math.floor((size * maxW) / textObj.width));
    textObj.setFontSize(next);
  }
}

const IMAGE_RE = /^data:image\/(png|jpe?g|webp|gif);base64,/i;

export function isImageDataUrl(src) {
  return typeof src === 'string' && IMAGE_RE.test(src);
}

// Draw a data-URL picture into a Phaser texture once it decodes. Returns the
// texture key if it is already available.
export function ensureDataUrlTexture(scene, key, dataUrl, onReady) {
  if (scene.textures.exists(key)) return key;
  if (!isImageDataUrl(dataUrl)) return null;
  const img = new Image();
  img.onload = () => {
    try {
      if (!scene.textures.exists(key)) {
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(2048, img.naturalWidth || img.width || 512);
        canvas.height = Math.min(2048, img.naturalHeight || img.height || 512);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        scene.textures.addCanvas(key, canvas);
      }
      if (onReady) onReady(key);
    } catch (e) {
      // leave the code-drawn fallback in place
    }
  };
  img.src = dataUrl;
  return null;
}

function hash01(i, salt = 1) {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

// Animated full-screen backdrop for the custom start screen and sub-screens.
// `bg` is a preset id ('preset:grid', 'preset:stars'), a built-in table
// backdrop reference ('builtin:*') or an image data URL. The picture itself
// sits underneath when `withPicture` is true or bg is an image, so only the
// moving veil and streaks are drawn over it.
export function hashKey(str) {
  let h = 5381;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export function drawBackdrop(g, bg, scheme, w, h, time, withPicture) {
  const t = time / 1000;
  const builtinWithPicture = withPicture && typeof bg === 'string' && bg.startsWith('builtin:');
  if (isImageDataUrl(bg) || builtinWithPicture) {
    // The picture itself sits underneath; add a moving veil, light streaks and
    // vignette so the menu text stays readable.
    g.fillStyle(scheme.bg, 0.42);
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3; i++) {
      const p = ((t * 0.05 + i / 3) % 1 + 1) % 1;
      g.fillStyle(i % 2 ? scheme.accent : scheme.accent2, 0.06);
      g.fillTriangle(w * p - w * 0.14, 0, w * p + w * 0.02, 0, w * p + w * 0.2, h);
    }
    g.fillStyle(0x000000, 0.34);
    g.fillRect(0, 0, w, Math.round(h * 0.26));
    g.fillRect(0, h - Math.round(h * 0.3), w, Math.round(h * 0.3));
    g.fillStyle(0x000000, 0.05);
    for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
    return;
  }
  g.fillStyle(scheme.bg, 1);
  g.fillRect(0, 0, w, h);
  g.fillStyle(scheme.bg2, 0.9);
  g.fillRect(0, 0, w, Math.round(h * 0.42));
  g.fillStyle(scheme.bg, 0.55);
  for (let i = 0; i < 5; i++) {
    g.fillRect(0, Math.round(h * (0.42 + i * 0.02)), w, Math.round(h * 0.02));
  }

  const size = Math.min(w, h);
  if (bg === 'preset:stars') {
    // drifting starfield with a few big nebula glows
    for (let i = 0; i < 5; i++) {
      const nx = w * (0.15 + 0.7 * hash01(i, 3)) + Math.sin(t * 0.2 + i) * size * 0.03;
      const ny = h * (0.15 + 0.6 * hash01(i, 7));
      g.fillStyle(i % 2 ? scheme.accent : scheme.accent2, 0.06);
      g.fillCircle(nx, ny, size * (0.24 + 0.12 * hash01(i, 11)));
    }
    for (let i = 0; i < 90; i++) {
      const speed = 0.008 + hash01(i, 13) * 0.03;
      const x = (hash01(i, 17) * w + t * speed * w * 0.08) % w;
      const y = (hash01(i, 19) * h + Math.sin(t * 0.4 + i) * 3) % h;
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * (0.7 + hash01(i, 23)) + i));
      const r = 0.7 + hash01(i, 29) * 1.7;
      g.fillStyle(i % 9 === 0 ? scheme.accent : 0xffffff, tw * 0.8);
      g.fillRect(x, y, r, r);
    }
  } else if (bg === 'preset:grid') {
    // synthwave grid and blazing sun
    const horizon = Math.round(h * 0.58);
    const sunX = w * 0.5;
    const sunY = horizon * 0.86;
    const sunR = size * 0.2;
    g.fillStyle(scheme.accent2, 0.12);
    g.fillCircle(sunX, sunY, sunR * 1.55);
    g.fillStyle(scheme.accent2, 0.85);
    g.fillCircle(sunX, sunY, sunR);
    g.fillStyle(scheme.accent, 0.55);
    g.fillCircle(sunX, sunY, sunR * 0.72);
    g.fillStyle(scheme.bg, 0.85);
    for (let i = 0; i < 5; i++) {
      g.fillRect(sunX - sunR, sunY + sunR * (0.05 + i * 0.18), sunR * 2, Math.max(2, sunR * 0.07));
    }
    g.fillStyle(scheme.accent, 0.35);
    g.fillRect(0, horizon - 2, w, 2);
    // converging vertical lines
    const vpx = w / 2;
    g.lineStyle(1, scheme.accent, 0.35);
    for (let i = -9; i <= 9; i++) {
      const bx = w / 2 + (i / 9) * (w * 0.95);
      g.lineBetween(vpx + (bx - vpx) * 0.12, horizon, bx, h);
    }
    // scrolling horizontal lines
    for (let k = 0; k < 12; k++) {
      const p = ((k / 12 + t * 0.09) % 1 + 1) % 1;
      const y = horizon + Math.pow(p, 2.1) * (h - horizon);
      const a = 0.18 + p * 0.4;
      g.lineStyle(1.5, k % 3 === 0 ? scheme.accent2 : scheme.accent, a);
      g.lineBetween(0, y, w, y);
    }
    // rising sparkles
    for (let i = 0; i < 24; i++) {
      const x = hash01(i, 31) * w;
      const y = h - ((t * (40 + hash01(i, 37) * 60) + hash01(i, 41) * h) % h);
      const a = 0.25 + 0.5 * Math.abs(Math.sin(t * 2 + i));
      g.fillStyle(scheme.warm, a);
      g.fillRect(x, y, 2, 2);
    }
  } else {
    // built-in pinball backdrops: neon rails, dome arcs and glowing bumpers
    const cols = [scheme.accent, scheme.accent2, scheme.warm];
    for (let k = 0; k < 4; k++) {
      const r = size * (0.2 + k * 0.16);
      const cx = w * (k % 2 === 0 ? 0.18 : 0.82);
      const cy = h * (0.3 + (k % 3) * 0.2);
      g.lineStyle(k === 1 ? 5 : 3, cols[k % 3], 0.28 - k * 0.04);
      g.strokeCircle(cx, cy, r);
      g.lineStyle(2, 0xffffff, 0.1);
      g.strokeCircle(cx, cy, r * 0.72);
    }
    for (let i = 0; i < 7; i++) {
      const bx = w * (0.12 + 0.76 * hash01(i, 43));
      const by = h * (0.16 + 0.62 * hash01(i, 47));
      const pulse = 0.4 + 0.6 * Math.abs(Math.sin(t * (1.1 + i * 0.13) + i));
      const r = size * (0.035 + 0.012 * (i % 3));
      const col = cols[i % 3];
      g.fillStyle(col, 0.1 + 0.16 * pulse);
      g.fillCircle(bx, by, r * 2.1);
      g.lineStyle(3, col, 0.55 + 0.35 * pulse);
      g.strokeCircle(bx, by, r);
      g.fillStyle(0xffffff, 0.4 + 0.4 * pulse);
      g.fillCircle(bx, by, r * 0.28);
    }
    for (let i = 0; i < 5; i++) {
      const p = ((t * 0.14 + i / 5) % 1 + 1) % 1;
      g.fillStyle(cols[i % 3], 0.06);
      g.fillTriangle(w * p - w * 0.08, h, w * p + w * 0.02, h, w * p + w * 0.18, 0);
    }
  }

  // vignette bands and faint pixel grid for depth
  g.fillStyle(0x000000, 0.22);
  g.fillRect(0, h - Math.round(h * 0.24), w, Math.round(h * 0.24));
  g.fillStyle(0x000000, 0.2);
  g.fillRect(0, 0, w, Math.round(h * 0.1));
  g.fillStyle(0x000000, 0.05);
  for (let y = 0; y < h; y += 4) g.fillRect(0, y, w, 1);
}

// One menu button drawn into `g`. State drives the highlight so the selected
// entry glows and pulses.
export function drawMenuButton(g, x, y, w, h, style, scheme, state, time) {
  const active = state === 'active' || state === 'focus';
  const pressed = state === 'pressed';
  const pulse = 0.5 + 0.5 * Math.sin(time / 260);
  const r = Math.min(h / 2, 28);

  if (style === 'arcade') {
    const rad = Math.min(8, h * 0.2);
    g.fillStyle(0x02030e, 0.85);
    g.fillRoundedRect(x, y + 5, w, h, rad);
    g.fillStyle(active ? scheme.accent2 : scheme.accent, active ? 0.98 : 0.88);
    g.fillRoundedRect(x, y + (pressed ? 2 : 0), w, h, rad);
    g.fillStyle(0x000000, 0.22);
    g.fillRoundedRect(x, y + (pressed ? 2 : 0) + h - 7, w, 7, rad);
    g.lineStyle(2, 0xffffff, active ? 0.85 : 0.45);
    g.strokeRoundedRect(x + 2, y + (pressed ? 2 : 0) + 2, w - 4, h - 4, Math.max(2, rad - 2));
    const rivet = Math.max(2, Math.min(4, h * 0.08));
    g.fillStyle(0xffffff, 0.65);
    g.fillRect(x + 9, y + (pressed ? 2 : 0) + h / 2 - rivet / 2, rivet, rivet);
    g.fillRect(x + w - 9 - rivet, y + (pressed ? 2 : 0) + h / 2 - rivet / 2, rivet, rivet);
    return;
  }

  if (style === 'glass') {
    const rad = Math.min(10, h * 0.25);
    g.fillStyle(0xffffff, active ? 0.14 : 0.06);
    g.fillRoundedRect(x, y, w, h, rad);
    if (active) {
      g.fillStyle(scheme.accent, 0.18 + pulse * 0.08);
      g.fillRoundedRect(x, y, w, h, rad);
    }
    g.lineStyle(1.5, active ? scheme.accent : 0xffffff, active ? 0.95 : 0.32);
    g.strokeRoundedRect(x, y, w, h, rad);
    g.fillStyle(active ? scheme.accent : 0xffffff, active ? 1 : 0.55);
    g.fillRoundedRect(x + 3, y + 5, Math.max(4, w * 0.016), h - 10, 3);
    g.fillStyle(0xffffff, 0.08);
    g.fillRect(x + w * 0.12, y + 4, w * 0.5, 2);
    return;
  }

  // neon rounded pill
  g.fillStyle(0x02030e, 0.85);
  g.fillRoundedRect(x, y + 4, w, h, r);
  g.fillStyle(scheme.panel, 0.96);
  g.fillRoundedRect(x, y, w, h, r);
  if (active) {
    g.fillStyle(scheme.accent, 0.16 + pulse * 0.1);
    g.fillRoundedRect(x, y, w, h, r);
  }
  g.lineStyle(active ? 6 : 3, scheme.accent, active ? 0.16 + pulse * 0.12 : 0.08);
  g.strokeRoundedRect(x, y, w, h, r);
  g.lineStyle(active ? 2.5 : 1.8, active ? scheme.accent : scheme.dim, active ? 1 : 0.5);
  g.strokeRoundedRect(x, y, w, h, r);
  g.lineStyle(1, active ? scheme.accent2 : 0xffffff, active ? 0.7 : 0.14);
  g.strokeRoundedRect(x + 4, y + 4, w - 8, h - 8, Math.max(4, r - 4));
}

export function buttonLabelColor(style, scheme, active) {
  if (style === 'arcade') return '#04121a';
  return active ? scheme.cssText : '#dfe4ff';
}

// A consistent back chip used on every sub-screen.
export function addBackChip(scene, { depth = 60, onTap, label = '' } = {}) {
  registerIcons(scene, ['arrow-left'], 96, '#ffffff');
  const chip = makeChipButton(scene, { icon: 'arrow-left', size: 44, depth, onTap });
  let text = null;
  if (label) {
    text = scene.add
      .text(0, 0, label, { fontFamily: SANS, fontSize: '11px', fontStyle: '900', color: '#dfe4ff' })
      .setOrigin(0, 0.5)
      .setDepth(depth);
  }
  return {
    chip,
    text,
    setPos(x, y) {
      chip.setSize(44).setPos(x, y);
      if (text) text.setPosition(x + 28, y);
      return this;
    }
  };
}

export function drawKeyCap(g, x, y, w, h, accent) {
  g.fillStyle(0x02030e, 0.85);
  g.fillRoundedRect(x, y + 3, w, h, 7);
  g.fillStyle(0x151a44, 0.98);
  g.fillRoundedRect(x, y, w, h, 7);
  g.lineStyle(1.5, accent, 0.8);
  g.strokeRoundedRect(x, y, w, h, 7);
  g.lineStyle(1, 0xffffff, 0.2);
  g.lineBetween(x + 4, y + 3, x + w - 4, y + 3);
}
