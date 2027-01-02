// All artwork is drawn in code with the Canvas 2D API and registered as
// textures. Supersampled (2x) so it stays crisp on a phone screen.

import { TABLE, WALL_DEFS, LANE_GATE } from './table.js';
import { normalizeTableColors, colorHex, lightenColor, darkenColor } from './palette.js';
import { isBumperBlock } from './blocks.js';
import { isBuiltinBg, isGifDataUrl, resolveBgImage, builtinBackgroundImage } from './backgrounds.js';
import { loadGifAnimation } from './gif.js';

function canvasOf(scene, key, w, h, draw) {
  if (scene.textures.exists(key)) return;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  scene.textures.addCanvas(key, canvas);
}

const hex = (n) => '#' + n.toString(16).padStart(6, '0');

function glowStroke(ctx, drawPath, color, width, blur) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  drawPath(ctx);
  ctx.stroke();
  ctx.restore();
}

function tracePolyline(ctx, pts) {
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
}

function neonTubes(ctx, color, width, blur = 18, outline = null) {
  // outer bloom, then the tube, then a hot white core
  const domeColor = outline !== null ? hex(outline) : color;
  glowStroke(ctx, (c) => c.arc(270, 270, 246, Math.PI, Math.PI * 2), domeColor, width + 6, blur * 1.7);
  glowStroke(ctx, (c) => c.arc(270, 270, 246, Math.PI, Math.PI * 2), domeColor, width, blur);
  glowStroke(ctx, (c) => c.arc(270, 270, 246, Math.PI, Math.PI * 2), '#ffffff', width * 0.35, 4);

  for (const def of WALL_DEFS) {
    if (!def.pts) continue;
    const c = outline !== null ? hex(outline) : hex(def.color);
    glowStroke(ctx, (g) => tracePolyline(g, def.pts), c, width + 5, blur * 1.5);
    glowStroke(ctx, (g) => tracePolyline(g, def.pts), c, width, blur);
    glowStroke(ctx, (g) => tracePolyline(g, def.pts), '#ffffff', width * 0.32, 3);
  }

  // slingshot neon frames are drawn per layout by the scene, not baked here
}

function ambientGlow(ctx, x, y, r, color, alpha) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

export function backdropKeyFor(colors) {
  const theme = normalizeTableColors(colors);
  return `table-bg-${theme.outline === null ? 'classic' : theme.outline}-${theme.plunger}`;
}

export function makeTableBackdrop(scene, colors) {
  const theme = normalizeTableColors(colors);
  const key = backdropKeyFor(theme);
  canvasOf(scene, key, 1080, TABLE.H * 2, (ctx) => {
    ctx.scale(2, 2);
    drawBackdrop(ctx, null, theme);
  });
  return key;
}

// --- built-in table backgrounds ------------------------------------------
// Selectable backdrops at playfield resolution: a bright yellow "Stonkies
// Pinball." logo table and a neon pinball emblem table drawn in code, plus
// five illustrated backdrops loaded from full-quality PNGs in
// assets/backgrounds (neon city, gothic moon, desert sphinx, cursed arcade and
// dragon castle). They sit under the neon walls, lane inserts, drain and
// cabinet frame the same way an imported photo does, but without the dark
// photo veil.

function builtinBolt(ctx, pts, color, width) {
  ctx.save();
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'round';
  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  };
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  trace();
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = Math.max(1.5, width * 0.36);
  trace();
  ctx.stroke();
  ctx.restore();
}

function builtinBumper(ctx, x, y, R, color, inner) {
  ctx.save();
  const halo = ctx.createRadialGradient(x, y, R * 0.5, x, y, R * 1.75);
  halo.addColorStop(0, color);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.38;
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, R * 1.75, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  ctx.fillStyle = '#070a24';
  ctx.beginPath();
  ctx.arc(x, y, R * 0.98, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = R * 0.55;
  ctx.strokeStyle = color;
  ctx.lineWidth = R * 0.17;
  ctx.beginPath();
  ctx.arc(x, y, R * 0.84, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = R * 0.05;
  ctx.beginPath();
  ctx.arc(x, y, R * 0.84, 0, Math.PI * 2);
  ctx.stroke();

  const ticks = 14;
  ctx.strokeStyle = color;
  ctx.lineWidth = R * 0.11;
  ctx.lineCap = 'round';
  for (let i = 0; i < ticks; i++) {
    const a = (i / ticks) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * R * 0.5, y + Math.sin(a) * R * 0.5);
    ctx.lineTo(x + Math.cos(a) * R * 0.68, y + Math.sin(a) * R * 0.68);
    ctx.stroke();
  }

  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = R * 0.3;
  ctx.strokeStyle = inner || color;
  ctx.lineWidth = R * 0.09;
  ctx.beginPath();
  ctx.arc(x, y, R * 0.42, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  const cap = ctx.createRadialGradient(x - R * 0.1, y - R * 0.12, 1, x, y, R * 0.34);
  cap.addColorStop(0, '#1a2050');
  cap.addColorStop(1, '#05071c');
  ctx.fillStyle = cap;
  ctx.beginPath();
  ctx.arc(x, y, R * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = inner || '#ffffff';
  ctx.beginPath();
  ctx.arc(x, y, R * 0.11, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = R * 0.055;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(x, y, R * 0.84, Math.PI * 1.08, Math.PI * 1.5);
  ctx.stroke();
  ctx.restore();
}

function builtinBall(ctx, x, y, R) {
  ctx.save();
  const halo = ctx.createRadialGradient(x, y, R * 0.8, x, y, R * 2);
  halo.addColorStop(0, 'rgba(46,230,255,0.85)');
  halo.addColorStop(0.5, 'rgba(46,190,255,0.35)');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(x, y, R * 2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#070a22';
  ctx.beginPath();
  ctx.arc(x, y, R * 1.06, 0, Math.PI * 2);
  ctx.fill();

  const body = ctx.createRadialGradient(x - R * 0.35, y - R * 0.38, R * 0.05, x, y, R);
  body.addColorStop(0, '#ffffff');
  body.addColorStop(0.18, '#dfeaff');
  body.addColorStop(0.45, '#8ea6d8');
  body.addColorStop(0.7, '#3c4f8a');
  body.addColorStop(0.9, '#111a44');
  body.addColorStop(1, '#05071c');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(x, y, R, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(46,230,255,0.9)';
  ctx.lineWidth = R * 0.09;
  ctx.beginPath();
  ctx.arc(x, y, R * 0.97, -0.5, 1.9);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.ellipse(x - R * 0.32, y - R * 0.38, R * 0.26, R * 0.16, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.ellipse(x + R * 0.4, y + R * 0.34, R * 0.2, R * 0.07, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function builtinFlipper(ctx, px, py, tx, ty) {
  const line = (width, style, blur, alpha) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.lineCap = 'round';
    if (blur) {
      ctx.shadowColor = style;
      ctx.shadowBlur = blur;
    }
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.restore();
  };
  line(58, '#ff2f9e', 26, 0.55);
  line(46, '#1a0624', 0, 1);
  line(38, '#ff3fb4', 14, 0.9);
  line(16, '#ffd7f2', 6, 0.95);

  ctx.save();
  ctx.fillStyle = '#0a0c26';
  ctx.beginPath();
  ctx.arc(px, py, 19, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ff5ac8';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = '#111633';
  ctx.beginPath();
  ctx.arc(px, py, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function builtinStar(ctx, x, y, r, color) {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = r * 0.8;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 - Math.PI / 2;
    const rr = i % 2 === 0 ? r : r * 0.28;
    const px = x + Math.cos(a) * rr;
    const py = y + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = 'rgba(235,255,255,0.9)';
  ctx.beginPath();
  ctx.arc(x, y, r * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function builtinPixels(ctx, x, y, cols, rows, cell, seed, palette) {
  let s = seed;
  const rnd = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const v = rnd();
      if (v < 0.32) continue;
      const col = palette[Math.floor(rnd() * palette.length)];
      ctx.save();
      ctx.globalAlpha = 0.55 + rnd() * 0.45;
      ctx.shadowColor = col;
      ctx.shadowBlur = 8;
      ctx.fillStyle = col;
      ctx.fillRect(x + c * cell * 1.35, y + r * cell * 1.35, cell, cell);
      ctx.restore();
    }
  }
}

function drawNeonEmblem(ctx) {
  const glow = ctx.createRadialGradient(0, 0, 40, 0, 0, 320);
  glow.addColorStop(0, 'rgba(46,200,255,0.22)');
  glow.addColorStop(0.55, 'rgba(80,60,220,0.12)');
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-270, -270, 540, 540);

  builtinBolt(ctx, [[-232, -120], [-206, -96], [-220, -64], [-186, -40]], '#ff3fb4', 7);
  builtinBolt(ctx, [[-190, -168], [-170, -184], [-178, -206]], '#2ee6ff', 5);
  builtinBolt(ctx, [[196, -140], [222, -110], [204, -84], [238, -54]], '#ffb21f', 8);
  builtinBolt(ctx, [[178, -96], [194, -74], [184, -50]], '#ff3fb4', 5);
  builtinBolt(ctx, [[-54, -232], [-40, -214], [-52, -196]], '#ffb21f', 4);

  builtinPixels(ctx, -246, -6, 4, 4, 8, 11, ['#ff3fb4', '#2ee6ff', '#ffb21f', '#9a6bff']);
  builtinPixels(ctx, 208, -16, 4, 4, 8, 23, ['#2ee6ff', '#ff3fb4', '#ffb21f', '#ffffff']);
  builtinPixels(ctx, -218, 140, 3, 3, 7, 37, ['#2ee6ff', '#ffb21f', '#ffffff']);
  builtinPixels(ctx, 196, 130, 3, 3, 7, 41, ['#ff3fb4', '#ffb21f', '#9a6bff']);

  const beam = ctx.createLinearGradient(0, 40, 0, 232);
  beam.addColorStop(0, 'rgba(235,255,255,0.95)');
  beam.addColorStop(0.35, 'rgba(70,225,255,0.75)');
  beam.addColorStop(1, 'rgba(46,160,255,0.05)');
  ctx.save();
  ctx.shadowColor = '#2ee6ff';
  ctx.shadowBlur = 20;
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(-34, 46);
  ctx.lineTo(34, 46);
  ctx.lineTo(10, 228);
  ctx.lineTo(-10, 228);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  builtinStar(ctx, 0, 238, 42, '#2ee6ff');
  builtinStar(ctx, 0, 238, 22, '#ffffff');

  ctx.save();
  ctx.strokeStyle = 'rgba(120,235,255,0.75)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  const dashCount = 12;
  for (let i = 0; i < dashCount; i++) {
    const a = (i / dashCount) * Math.PI * 2 + 0.2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 78, Math.sin(a) * 78);
    ctx.lineTo(Math.cos(a) * 96, Math.sin(a) * 96);
    ctx.stroke();
  }
  ctx.restore();

  builtinBumper(ctx, 10, -166, 64, '#ffb21f', '#ffe07a');
  builtinBumper(ctx, -152, -104, 46, '#ff3fb4', '#ffd0f0');
  builtinBumper(ctx, 142, -86, 46, '#2ee6ff', '#d6fbff');

  builtinBall(ctx, 0, 32, 56);

  builtinFlipper(ctx, -176, 164, -74, 236);
  builtinFlipper(ctx, 176, 164, 74, 236);
}

function drawNeonBuiltin(ctx) {
  const W = TABLE.W;
  const H = TABLE.H;
  const bg = ctx.createRadialGradient(W / 2, 900, 80, W / 2, 900, 1150);
  bg.addColorStop(0, '#111a56');
  bg.addColorStop(0.42, '#0a0f3a');
  bg.addColorStop(1, '#04051a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  let seed = 1337;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 150; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    ctx.fillStyle = `rgba(150,200,255,${0.06 + rnd() * 0.22})`;
    ctx.fillRect(x, y, 2, 2);
  }
  const dots = ['#ff3fb4', '#2ee6ff', '#ffb21f'];
  for (let i = 0; i < 46; i++) {
    const x = 24 + rnd() * (W - 48);
    const y = rnd() < 0.5 ? 90 + rnd() * 480 : 1230 + rnd() * 560;
    ctx.save();
    ctx.globalAlpha = 0.18 + rnd() * 0.25;
    ctx.fillStyle = dots[i % dots.length];
    const s = 4 + Math.floor(rnd() * 5);
    ctx.fillRect(x, y, s, s);
    ctx.restore();
  }

  ctx.save();
  ctx.strokeStyle = 'rgba(120,150,255,0.08)';
  ctx.lineWidth = 2;
  for (const [cx, cy] of [
    [W / 2, 150],
    [W / 2, 1500],
    [W / 2, 1760]
  ]) {
    for (const r of [150, 210, 274]) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.restore();

  ctx.save();
  ctx.translate(W / 2, 900);
  drawNeonEmblem(ctx);
  ctx.restore();

  ambientGlow(ctx, W / 2, 1600, 260, 'rgba(46,230,255,0.35)', 0.28);
  ambientGlow(ctx, W / 2, 300, 250, 'rgba(255,63,180,0.3)', 0.22);
}

function drawStonkiesBuiltin(ctx) {
  const W = TABLE.W;
  const H = TABLE.H;
  ctx.fillStyle = '#fbff6f';
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  ctx.translate(W / 2, H * 0.42);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a - 0.06) * 1300, Math.sin(a - 0.06) * 1300);
    ctx.lineTo(Math.cos(a + 0.06) * 1300, Math.sin(a + 0.06) * 1300);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(225,215,60,0.16)';
    ctx.fill();
  }
  ctx.restore();

  const vg = ctx.createRadialGradient(W / 2, H * 0.45, 240, W / 2, H * 0.45, H * 0.72);
  vg.addColorStop(0, 'rgba(255,255,200,0)');
  vg.addColorStop(0.75, 'rgba(255,250,140,0)');
  vg.addColorStop(1, 'rgba(185,170,30,0.22)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  const fontAt = (size) => `italic 900 ${size}px "Cooper Black", "Rockwell Extra Bold", "Arial Black", Georgia, serif`;
  let size = 100;
  ctx.font = fontAt(size);
  const w1 = ctx.measureText('Stonkies').width;
  const w2 = ctx.measureText('Pinball.').width;
  const fit = Math.min(496 / Math.max(1, w1), 496 / Math.max(1, w2));
  size = Math.max(64, Math.min(126, Math.round(size * fit)));

  const drawLine = (text, y) => {
    ctx.save();
    ctx.font = fontAt(size);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const outline = size * 0.1;
    const off = size * 0.085;
    ctx.fillStyle = '#090705';
    ctx.strokeStyle = '#090705';
    ctx.lineWidth = outline * 1.5;
    for (let d = 6; d >= 1; d--) {
      const k = d / 6;
      const x = W / 2 + off * k * 1.7;
      const yy = y + off * k * 1.7;
      ctx.strokeText(text, x, yy);
      ctx.fillText(text, x, yy);
    }
    const face = ctx.createLinearGradient(0, y - size * 0.72, 0, y + size * 0.08);
    face.addColorStop(0, '#ff2e22');
    face.addColorStop(0.55, '#e61414');
    face.addColorStop(1, '#ad0b0b');
    ctx.fillStyle = face;
    ctx.strokeStyle = '#090705';
    ctx.lineWidth = outline * 0.5;
    ctx.strokeText(text, W / 2, y);
    ctx.fillText(text, W / 2, y);
    ctx.restore();
  };
  drawLine('Stonkies', Math.round(H * 0.866));
  drawLine('Pinball.', Math.round(H * 0.909));
}

export function drawBuiltinBackdrop(ctx, id) {
  if (id === 'stonkies') drawStonkiesBuiltin(ctx);
  else if (id === 'neon') drawNeonBuiltin(ctx);
}

const builtinImageCache = new Map();

// Decode an illustrated built-in backdrop once and keep the image for the
// current session. Returns the image synchronously when it is already loaded,
// otherwise calls onLoad(img or null) when it finishes and returns null.
export function loadBuiltinBackgroundImage(id, onLoad) {
  const src = builtinBackgroundImage('builtin:' + id);
  if (!src) {
    if (onLoad) onLoad(null);
    return null;
  }
  let entry = builtinImageCache.get(id);
  if (!entry) {
    const img = new Image();
    entry = { img, loaded: false, failed: false, waiters: [] };
    builtinImageCache.set(id, entry);
    img.onload = () => {
      entry.loaded = true;
      const waiters = entry.waiters.splice(0);
      for (const cb of waiters) cb(img);
    };
    img.onerror = () => {
      entry.failed = true;
      const waiters = entry.waiters.splice(0);
      for (const cb of waiters) cb(null);
    };
    img.src = src;
  }
  if (entry.loaded) return entry.img;
  if (entry.failed) {
    if (onLoad) onLoad(null);
    return null;
  }
  if (onLoad) entry.waiters.push(onLoad);
  return null;
}

// Paint an illustrated built-in backdrop into the playfield. The original
// picture keeps its full resolution and transparency: it is cover-fitted so
// only its transparent border can fall outside, with the dark table floor
// showing through the transparent corners.
export function drawBuiltinBackdropImage(ctx, img) {
  const W = TABLE.W;
  const H = TABLE.H;
  ctx.fillStyle = '#04051a';
  ctx.fillRect(0, 0, W, H);
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const k = Math.max(W / iw, H / ih);
  const dw = iw * k;
  const dh = ih * k;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
}

// The playfield backdrop: either the built-in neon artwork, a built-in or
// player-made background, or the player's uploaded photo (cover-cropped into
// the 540 x 1920 playfield) with the neon walls, drain and lane marks kept on
// top so the table still plays clearly.
// The playfield's photo/built-in/base layer, before the neon frame and lane
// markings are laid over it.
function drawBackdropBase(ctx, photo, colors) {
  const theme = normalizeTableColors(colors);
  const W = TABLE.W;
  const H = TABLE.H;
  const builtinId = photo && typeof photo === 'object' && photo.builtin ? photo.builtin : null;
  if (builtinId) {
    if (photo.image) drawBuiltinBackdropImage(ctx, photo.image);
    else {
      ctx.fillStyle = '#04051a';
      ctx.fillRect(0, 0, W, H);
    }
  } else if (photo) {
    const iw = photo.naturalWidth || photo.width;
    const ih = photo.naturalHeight || photo.height;
    const k = Math.max(W / iw, H / ih);
    const dw = iw * k;
    const dh = ih * k;
    ctx.drawImage(photo, (W - dw) / 2, (H - dh) / 2, dw, dh);

    // dark veil so the walls, bumpers and ball read clearly over any photo
    ctx.fillStyle = 'rgba(8,6,32,0.40)';
    ctx.fillRect(0, 0, W, H);
    const veil = ctx.createLinearGradient(0, 0, 0, H);
    veil.addColorStop(0, 'rgba(6,8,30,0.60)');
    veil.addColorStop(0.3, 'rgba(6,8,30,0.10)');
    veil.addColorStop(0.72, 'rgba(6,8,30,0.14)');
    veil.addColorStop(1, 'rgba(6,8,30,0.68)');
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, W, H);
  } else {
    // deep playfield gradient
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0a0d2e');
    bg.addColorStop(0.25, '#140c3a');
    bg.addColorStop(0.6, '#0e0b34');
    bg.addColorStop(1, '#07061c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // ambient coloured pools of light on both screens
    ambientGlow(ctx, 150, 400, 170, 'rgba(46,230,255,0.55)', 0.5);
    ambientGlow(ctx, 344, 400, 170, 'rgba(255,63,180,0.55)', 0.5);
    ambientGlow(ctx, 247, 285, 190, 'rgba(255,179,31,0.5)', 0.42);
    ambientGlow(ctx, 150, 1300, 190, 'rgba(46,230,255,0.45)', 0.4);
    ambientGlow(ctx, 344, 1300, 190, 'rgba(255,63,180,0.45)', 0.4);
    ambientGlow(ctx, 250, 820, 240, 'rgba(154,107,255,0.5)', 0.32);
    ambientGlow(ctx, 270, 1740, 260, 'rgba(154,107,255,0.5)', 0.3);

    // subtle diamond grid texture
    ctx.save();
    ctx.strokeStyle = 'rgba(130,150,255,0.06)';
    ctx.lineWidth = 1;
    for (let i = -H; i < H; i += 44) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + H, H);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i + H, 0);
      ctx.lineTo(i, H);
      ctx.stroke();
    }
    ctx.restore();

    // centre emblems behind the top bumper and the middle of the table
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 2;
    for (const [ex, ey] of [[247, 285], [270, 1100]]) {
      for (const r of [58, 84, 112]) {
        ctx.beginPath();
        ctx.arc(ex, ey, r, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();

    // star field across the playfield
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 150; i++) {
      const x = 30 + rnd() * 430;
      const y = 500 + rnd() * 1340;
      ctx.fillStyle = `rgba(180,200,255,${0.08 + rnd() * 0.2})`;
      ctx.fillRect(x, y, 1.6, 1.6);
    }

    // faint diagonal sheen across the glossy playfield surface
    ctx.save();
    const sheen = ctx.createLinearGradient(0, 0, W, H * 0.6);
    sheen.addColorStop(0, 'rgba(190,225,255,0.07)');
    sheen.addColorStop(0.32, 'rgba(190,225,255,0.02)');
    sheen.addColorStop(0.34, 'rgba(190,225,255,0)');
    sheen.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}

// Static neon lane inserts, walls, drain mouth and cabinet frame drawn over
// the background layer.
function drawBackdropOverlay(ctx, colors) {
  const theme = normalizeTableColors(colors);
  const W = TABLE.W;
  const H = TABLE.H;

  // glowing lane inserts along the dome (kept for both backdrops)
  const domeColors = ['#2ee6ff', '#ff3fb4', '#ffb31f', '#9a6bff', '#4dffb8'];
  for (let i = 0; i <= 16; i++) {
    const a = Math.PI + (Math.PI * i) / 16;
    const x = 270 + Math.cos(a) * 224;
    const y = 270 + Math.sin(a) * 224;
    const col = domeColors[i % domeColors.length];
    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = 14;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, y, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // neon walls and rails
  neonTubes(ctx, '#2ee6ff', 5, 16, theme.outline);

  // drain mouth at the bottom of the table
  ctx.save();
  const drain = ctx.createLinearGradient(0, H - 80, 0, H);
  drain.addColorStop(0, 'rgba(255,40,90,0)');
  drain.addColorStop(1, 'rgba(255,40,90,0.42)');
  ctx.fillStyle = drain;
  ctx.fillRect(100, H - 80, 300, 80);
  ctx.strokeStyle = 'rgba(255,60,110,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(104, TABLE.lane.restY);
  ctx.lineTo(396, TABLE.lane.restY);
  ctx.stroke();
  ctx.restore();

  // launch lane chevrons near the plunger
  ctx.save();
  ctx.strokeStyle = colorHex(theme.plunger);
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const y = TABLE.lane.restY - 200 - i * 26;
    ctx.beginPath();
    ctx.moveTo(482, y + 10);
    ctx.lineTo(493, y);
    ctx.lineTo(504, y + 10);
    ctx.stroke();
  }
  ctx.restore();

  // raised cabinet frame with beveled rails and an inner shadow
  ctx.save();
  const frameW = 14;
  const rail = ctx.createLinearGradient(0, 0, W, H);
  rail.addColorStop(0, 'rgba(150,205,255,0.6)');
  rail.addColorStop(0.45, 'rgba(84,96,214,0.4)');
  rail.addColorStop(1, 'rgba(22,22,78,0.65)');
  ctx.strokeStyle = rail;
  ctx.lineWidth = frameW;
  ctx.strokeRect(frameW / 2, frameW / 2, W - frameW, H - frameW);

  // bright top/left bevel, dark bottom/right bevel
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(225,248,255,0.45)';
  ctx.beginPath();
  ctx.moveTo(2, H - 2);
  ctx.lineTo(2, 2);
  ctx.lineTo(W - 2, 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(2,3,14,0.55)';
  ctx.beginPath();
  ctx.moveTo(W - 2, 2);
  ctx.lineTo(W - 2, H - 2);
  ctx.lineTo(2, H - 2);
  ctx.stroke();

  // inner shadow where the playfield drops into the cabinet
  ctx.strokeStyle = 'rgba(3,4,18,0.45)';
  ctx.lineWidth = 10;
  ctx.strokeRect(frameW + 5, frameW + 5, W - frameW * 2 - 10, H - frameW * 2 - 10);
  ctx.strokeStyle = 'rgba(140,200,255,0.16)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(frameW, frameW, W - frameW * 2, H - frameW * 2);
  ctx.restore();
}

function drawBackdrop(ctx, photo, colors) {
  drawBackdropBase(ctx, photo, colors);
  drawBackdropOverlay(ctx, colors);
}

// A transparent template of the empty table for drawing a custom background
// in an art app: the fixed walls, flippers, plunger lane and lane gate are
// outlined on a clear canvas at 2x the playfield resolution.
export function makeTableTemplateCanvas(colors) {
  const theme = normalizeTableColors(colors);
  const S = 2;
  const canvas = document.createElement('canvas');
  canvas.width = TABLE.W * S;
  canvas.height = TABLE.H * S;
  const ctx = canvas.getContext('2d');
  ctx.scale(S, S);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const strokeGuide = (pts, color, width) => {
    const trace = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    };
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = width + 3;
    trace();
    ctx.stroke();
    ctx.globalAlpha = 0.95;
    ctx.lineWidth = width;
    trace();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = Math.max(0.8, width * 0.32);
    trace();
    ctx.stroke();
    ctx.globalAlpha = 1;
  };

  // faint dashed outline of the full 540 x 1920 playfield
  ctx.save();
  ctx.setLineDash([10, 6]);
  ctx.strokeStyle = 'rgba(143,162,255,0.5)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, TABLE.W - 2, TABLE.H - 2);
  ctx.restore();

  // fixed table walls: dome, sides, outlanes and launch lane
  for (const def of WALL_DEFS) {
    const color = theme.outline !== null ? colorHex(theme.outline) : hex(def.color ?? 0x2ee6ff);
    if (def.kind === 'arc') {
      const pts = [];
      for (let i = 0; i <= def.n; i++) {
        const a = def.a0 + (def.a1 - def.a0) * (i / def.n);
        pts.push([def.cx + Math.cos(a) * def.r, def.cy + Math.sin(a) * def.r]);
      }
      strokeGuide(pts, color, 4);
    } else {
      strokeGuide(def.pts.map((p) => [p[0], p[1]]), color, 4);
    }
  }

  // one-way lane gate lever
  strokeGuide(
    [
      [LANE_GATE.x1, LANE_GATE.y1],
      [LANE_GATE.x2, LANE_GATE.y2]
    ],
    colorHex(theme.plunger),
    4
  );
  ctx.fillStyle = '#0a1030';
  ctx.strokeStyle = colorHex(theme.plunger);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(LANE_GATE.x2, LANE_GATE.y2, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // flippers at their resting position
  for (const side of ['L', 'R']) {
    const f = TABLE.flippers[side];
    const tipX = f.px + Math.cos(f.rest) * f.len;
    const tipY = f.py + Math.sin(f.rest) * f.len;
    const color = side === 'L' ? colorHex(theme.flipperL) : colorHex(theme.flipperR);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = f.r * 2 + 4;
    ctx.beginPath();
    ctx.moveTo(f.px, f.py);
    ctx.lineTo(tipX, tipY);
    ctx.stroke();
    ctx.globalAlpha = 0.95;
    ctx.lineWidth = f.r * 2;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = f.r * 2 * 0.34;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#0a1030';
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(f.px, f.py, f.r * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // drain line and plunger rest mark
  ctx.save();
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = 'rgba(255,90,130,0.75)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(118, 1836);
  ctx.lineTo(372, 1836);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = colorHex(theme.plunger);
  ctx.globalAlpha = 0.8;
  ctx.fillRect(TABLE.lane.x0 + 8, TABLE.lane.restY - 8, TABLE.lane.x1 - TABLE.lane.x0 - 16, 8);
  ctx.globalAlpha = 1;

  return canvas;
}

// Texture key for a background data URL, stable across scene restarts.
function tableBgKey(bg, theme) {
  let h = 7;
  for (let i = 0; i < bg.length; i += 89) h = (h * 31 + bg.charCodeAt(i)) | 0;
  return `${backdropKeyFor(theme)}-custom-${bg.length}-${h}`;
}

// Animated GIF backgrounds: the GIF's frames are decoded in code (gif.js)
// because a canvas only gets the first frame of an animated <img> on iOS, and
// painted onto a CanvasTexture on their own delays. The dark veil and static
// neon frame are composed once, so each frame is two canvas blits.
const GIF_BG_W = 360;
const GIF_BG_H = 1280;
const GIF_BG_OPTIONS = { maxDim: 960, maxFrames: 48, maxPixels: 6000000 };
const animatedBackdrops = new Map();
const sceneAnimatedBg = new WeakMap();

function stopAnimatedBackdrop(key) {
  const entry = animatedBackdrops.get(key);
  if (!entry) return;
  entry.stopped = true;
  if (entry.timer) clearTimeout(entry.timer);
  animatedBackdrops.delete(key);
}

function stopSceneAnimatedBackdrop(scene, keepKey) {
  const prev = sceneAnimatedBg.get(scene);
  if (prev && prev !== keepKey) {
    const entry = animatedBackdrops.get(prev);
    if (entry && entry.scene === scene) stopAnimatedBackdrop(prev);
  }
}

function applyGifBackdrop(scene, key, src, theme, baseKey, onReady) {
  let entry = animatedBackdrops.get(key);
  if (entry && entry.scene !== scene) {
    stopAnimatedBackdrop(key);
    entry = null;
  }
  if (entry) {
    if (entry.ready) {
      if (onReady) onReady(key);
      return key;
    }
    if (onReady) entry.callbacks.push(onReady);
    return baseKey;
  }

  stopSceneAnimatedBackdrop(scene, key);
  entry = {
    scene,
    key,
    baseKey,
    ready: false,
    stopped: false,
    callbacks: onReady ? [onReady] : [],
    timer: null,
    texture: null
  };
  animatedBackdrops.set(key, entry);
  sceneAnimatedBg.set(scene, key);
  scene.events.once('shutdown', () => {
    if (animatedBackdrops.get(key) === entry) stopAnimatedBackdrop(key);
  });

  const fail = () => {
    if (animatedBackdrops.get(key) !== entry) return;
    const callbacks = entry.callbacks.slice();
    entry.callbacks.length = 0;
    const fallback = entry.baseKey;
    stopAnimatedBackdrop(key);
    for (const cb of callbacks) cb(fallback);
  };

  loadGifAnimation(src, GIF_BG_OPTIONS)
    .then((anim) => {
      if (entry.stopped || animatedBackdrops.get(key) !== entry) return;
      if (!anim || !anim.frames || !anim.frames.length) {
        fail();
        return;
      }
      try {
        const sx = GIF_BG_W / TABLE.W;
        const sy = GIF_BG_H / TABLE.H;
        const canvas = document.createElement('canvas');
        canvas.width = GIF_BG_W;
        canvas.height = GIF_BG_H;
        const ctx = canvas.getContext('2d');

        // Pre-compose the dark veil and static neon frame once.
        const overlay = document.createElement('canvas');
        overlay.width = GIF_BG_W;
        overlay.height = GIF_BG_H;
        const octx = overlay.getContext('2d');
        octx.setTransform(sx, 0, 0, sy, 0, 0);
        octx.fillStyle = 'rgba(8,6,32,0.40)';
        octx.fillRect(0, 0, TABLE.W, TABLE.H);
        const veil = octx.createLinearGradient(0, 0, 0, TABLE.H);
        veil.addColorStop(0, 'rgba(6,8,30,0.60)');
        veil.addColorStop(0.3, 'rgba(6,8,30,0.10)');
        veil.addColorStop(0.72, 'rgba(6,8,30,0.14)');
        veil.addColorStop(1, 'rgba(6,8,30,0.68)');
        octx.fillStyle = veil;
        octx.fillRect(0, 0, TABLE.W, TABLE.H);
        drawBackdropOverlay(octx, theme);

        if (scene.textures.exists(key)) scene.textures.remove(key);
        const tex = scene.textures.addCanvas(key, canvas);
        entry.texture = tex || scene.textures.get(key);

        const fw = anim.frameWidth || 1;
        const fh = anim.frameHeight || 1;
        const k = Math.max(TABLE.W / fw, TABLE.H / fh);
        const dw = fw * k;
        const dh = fh * k;
        const dx = (TABLE.W - dw) / 2;
        const dy = (TABLE.H - dh) / 2;
        const frames = anim.frames;
        const drawFrame = (index) => {
          try {
            ctx.setTransform(sx, 0, 0, sy, 0, 0);
            ctx.fillStyle = '#04051a';
            ctx.fillRect(0, 0, TABLE.W, TABLE.H);
            ctx.drawImage(frames[index].canvas, dx, dy, dw, dh);
            ctx.drawImage(overlay, 0, 0, TABLE.W, TABLE.H);
            if (entry.texture && entry.texture.refresh) entry.texture.refresh();
          } catch (e) {
            // keep the previous frame
          }
        };
        let index = 0;
        const step = () => {
          if (entry.stopped || animatedBackdrops.get(key) !== entry) return;
          index = (index + 1) % frames.length;
          drawFrame(index);
          entry.timer = setTimeout(step, Math.max(20, frames[index].delay || 60));
        };
        drawFrame(0);
        entry.ready = true;
        if (frames.length > 1) entry.timer = setTimeout(step, Math.max(20, frames[0].delay || 60));
        const callbacks = entry.callbacks.slice();
        entry.callbacks.length = 0;
        for (const cb of callbacks) cb(key);
      } catch (e) {
        fail();
      }
    })
    .catch(() => fail());
  return baseKey;
}

// Returns the texture key to show now and, when a custom photo must still be
// decoded, calls onReady(key) once its texture exists.
export function applyTableBackdrop(scene, bg, onReady, colors) {
  const theme = normalizeTableColors(colors);
  const baseKey = makeTableBackdrop(scene, theme);
  if (!bg || typeof bg !== 'string') {
    stopSceneAnimatedBackdrop(scene, null);
    return baseKey;
  }

  if (isBuiltinBg(bg)) {
    stopSceneAnimatedBackdrop(scene, null);
    const id = bg.slice(8);
    const key = `${baseKey}-builtin-${id}`;
    if (scene.textures.exists(key)) {
      if (onReady) onReady(key);
      return key;
    }
    if (builtinBackgroundImage(bg)) {
      const paint = (img) => {
        if (!img) {
          if (onReady) onReady(baseKey);
          return;
        }
        const canvas = document.createElement('canvas');
        canvas.width = 1080;
        canvas.height = TABLE.H * 2;
        const ctx = canvas.getContext('2d');
        ctx.scale(2, 2);
        drawBackdrop(ctx, { builtin: id, image: img }, theme);
        if (scene.textures.exists(key)) scene.textures.remove(key);
        scene.textures.addCanvas(key, canvas);
        if (onReady) onReady(key);
      };
      const cached = loadBuiltinBackgroundImage(id, (img) => {
        if (!img) {
          if (onReady) onReady(baseKey);
          return;
        }
        paint(img);
      });
      if (cached) paint(cached);
      return scene.textures.exists(key) ? key : baseKey;
    }
    return baseKey;
  }

  const src = resolveBgImage(bg);
  if (!src) {
    stopSceneAnimatedBackdrop(scene, null);
    return baseKey;
  }

  const key = tableBgKey(src, theme);
  if (isGifDataUrl(src)) {
    return applyGifBackdrop(scene, key, src, theme, baseKey, onReady);
  }
  stopSceneAnimatedBackdrop(scene, null);
  if (scene.textures.exists(key)) {
    if (onReady) onReady(key);
    return key;
  }

  const img = new Image();
  img.onload = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = TABLE.H * 2;
    const ctx = canvas.getContext('2d');
    ctx.scale(2, 2);
    drawBackdrop(ctx, img, theme);
    if (scene.textures.exists(key)) scene.textures.remove(key);
    scene.textures.addCanvas(key, canvas);
    if (onReady) onReady(key);
  };
  img.onerror = () => {
    if (onReady) onReady(baseKey);
  };
  img.src = src;
  return baseKey;
}

function bumperStyleOf(b) {
  if (b.style === 'classic') return 'classic';
  if (b.type && b.type !== 'bumper' && isBumperBlock(b)) return 'classic';
  return 'neon';
}

export const bumperTexKey = (b) => `bumper-${bumperStyleOf(b)}-${b.color.toString(16)}-${b.r}`;
export const bumperTexSize = (r) => Math.ceil(r * 1.55 * 2 * 4); // texture 4x, halo to the edge

// Lighten a colour toward white, for the hot inner light of a bumper.
function lighten(color, k) {
  const r = (color >> 16) & 255;
  const g = (color >> 8) & 255;
  const b = color & 255;
  const mix = (c) => Math.round(c + (255 - c) * k);
  return (mix(r) << 16) | (mix(g) << 8) | mix(b);
}

// Classic retro pop-bumper cap: tinted rubber outer ring, brushed chrome bezel
// with three screws, a translucent spoked plastic cap and a chrome centre dome.
function drawClassicBumper(ctx, c, R, color) {
  const col = hex(color);
  const hot = hex(lighten(color, 0.55));
  const pale = hex(lighten(color, 0.82));
  const deep = hex(darkenColor(color, 0.5));
  const edge = hex(darkenColor(color, 0.76));

  // soft coloured halo so the bumper still glows on the dark playfield
  const halo = ctx.createRadialGradient(c, c, R * 0.86, c, c, R * 1.55);
  halo.addColorStop(0, col);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.42;
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, c * 2, c * 2);
  ctx.globalAlpha = 1;

  // raised shadow under the bumper
  ctx.fillStyle = 'rgba(2,3,12,0.55)';
  ctx.beginPath();
  ctx.arc(c + R * 0.055, c + R * 0.085, R * 1.03, 0, Math.PI * 2);
  ctx.fill();

  // outer tinted rubber ring: outer radius = collision radius
  const ringGrad = ctx.createLinearGradient(c - R * 0.85, c - R * 0.85, c + R * 0.85, c + R * 0.85);
  ringGrad.addColorStop(0, hot);
  ringGrad.addColorStop(0.34, col);
  ringGrad.addColorStop(0.72, deep);
  ringGrad.addColorStop(1, edge);
  ctx.fillStyle = ringGrad;
  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.fill();

  // glossy rim highlight and dark underside
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = R * 0.045;
  ctx.beginPath();
  ctx.arc(c, c, R * 0.945, Math.PI * 1.06, Math.PI * 1.62);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(4,2,10,0.4)';
  ctx.lineWidth = R * 0.05;
  ctx.beginPath();
  ctx.arc(c, c, R * 0.945, Math.PI * 0.06, Math.PI * 0.62);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(3,2,8,0.68)';
  ctx.lineWidth = R * 0.03;
  ctx.beginPath();
  ctx.arc(c, c, R * 0.985, 0, Math.PI * 2);
  ctx.stroke();

  // brushed chrome bezel
  const bezelOuter = R * 0.895;
  const bezelInner = R * 0.63;
  const bezelMid = (bezelOuter + bezelInner) / 2;

  ctx.fillStyle = 'rgba(3,4,12,0.58)';
  ctx.beginPath();
  ctx.arc(c + R * 0.012, c + R * 0.018, bezelOuter * 1.015, 0, Math.PI * 2);
  ctx.fill();

  const metal = ctx.createLinearGradient(c - bezelOuter, c - bezelOuter, c + bezelOuter, c + bezelOuter);
  metal.addColorStop(0, '#fbfdff');
  metal.addColorStop(0.16, '#cfd7df');
  metal.addColorStop(0.36, '#767f8a');
  metal.addColorStop(0.5, '#eef3f8');
  metal.addColorStop(0.68, '#8a939e');
  metal.addColorStop(0.86, '#434b55');
  metal.addColorStop(1, '#aeb7c1');
  ctx.fillStyle = metal;
  ctx.beginPath();
  ctx.arc(c, c, bezelOuter, 0, Math.PI * 2);
  ctx.fill();

  // brushed reflections sweeping around the chrome band
  const streak = (a0, a1, style, width) => {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(c, c, bezelMid, a0, a1);
    ctx.stroke();
  };
  streak(Math.PI * 1.02, Math.PI * 1.58, 'rgba(255,255,255,0.62)', R * 0.16);
  streak(Math.PI * 1.68, Math.PI * 1.94, 'rgba(255,255,255,0.32)', R * 0.1);
  streak(Math.PI * 0.08, Math.PI * 0.42, 'rgba(5,8,14,0.38)', R * 0.18);
  streak(Math.PI * 0.56, Math.PI * 0.9, 'rgba(5,8,14,0.3)', R * 0.14);
  streak(Math.PI * 0.2, Math.PI * 0.32, 'rgba(255,255,255,0.3)', R * 0.07);
  streak(Math.PI * 1.7, Math.PI * 1.82, 'rgba(5,8,14,0.26)', R * 0.07);

  // bezel bevels
  ctx.strokeStyle = 'rgba(20,24,30,0.7)';
  ctx.lineWidth = R * 0.026;
  ctx.beginPath();
  ctx.arc(c, c, bezelOuter, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = R * 0.018;
  ctx.beginPath();
  ctx.arc(c, c, bezelOuter - R * 0.028, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(10,12,18,0.8)';
  ctx.lineWidth = R * 0.038;
  ctx.beginPath();
  ctx.arc(c, c, bezelInner, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = R * 0.014;
  ctx.beginPath();
  ctx.arc(c, c, bezelInner + R * 0.032, 0, Math.PI * 2);
  ctx.stroke();

  // three cross-head screws on the bezel
  const screwOrbit = bezelMid;
  const screwR = R * 0.062;
  const screwAngles = [-Math.PI / 2, Math.PI * 0.75, Math.PI / 4];
  screwAngles.forEach((a, i) => {
    const sx = c + Math.cos(a) * screwOrbit;
    const sy = c + Math.sin(a) * screwOrbit;
    ctx.fillStyle = 'rgba(6,8,14,0.78)';
    ctx.beginPath();
    ctx.arc(sx + screwR * 0.16, sy + screwR * 0.22, screwR * 1.16, 0, Math.PI * 2);
    ctx.fill();
    const sg = ctx.createRadialGradient(
      sx - screwR * 0.34,
      sy - screwR * 0.4,
      screwR * 0.06,
      sx,
      sy,
      screwR
    );
    sg.addColorStop(0, '#ffffff');
    sg.addColorStop(0.38, '#d2d9e1');
    sg.addColorStop(0.78, '#69717b');
    sg.addColorStop(1, '#282e36');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(sx, sy, screwR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(10,13,18,0.8)';
    ctx.lineWidth = screwR * 0.16;
    ctx.beginPath();
    ctx.arc(sx, sy, screwR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(i * 0.55);
    ctx.strokeStyle = 'rgba(12,15,20,0.86)';
    ctx.lineWidth = screwR * 0.28;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-screwR * 0.52, 0);
    ctx.lineTo(screwR * 0.52, 0);
    ctx.moveTo(0, -screwR * 0.52);
    ctx.lineTo(0, screwR * 0.52);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = screwR * 0.1;
    ctx.beginPath();
    ctx.moveTo(-screwR * 0.42, screwR * 0.2);
    ctx.lineTo(screwR * 0.42, screwR * 0.2);
    ctx.stroke();
    ctx.restore();
  });

  // translucent spoked plastic cap inside the bezel
  const wheelR = bezelInner;
  ctx.fillStyle = edge;
  ctx.beginPath();
  ctx.arc(c, c, wheelR, 0, Math.PI * 2);
  ctx.fill();

  const baseGrad = ctx.createRadialGradient(
    c - wheelR * 0.16,
    c - wheelR * 0.2,
    wheelR * 0.05,
    c,
    c,
    wheelR
  );
  baseGrad.addColorStop(0, pale);
  baseGrad.addColorStop(0.3, hot);
  baseGrad.addColorStop(0.68, col);
  baseGrad.addColorStop(1, deep);
  ctx.fillStyle = baseGrad;
  ctx.beginPath();
  ctx.arc(c, c, wheelR * 0.98, 0, Math.PI * 2);
  ctx.fill();

  const fins = 12;
  for (let i = 0; i < fins; i++) {
    const a = (i / fins) * Math.PI * 2 + Math.PI / fins;
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(a);
    const r0 = wheelR * 0.3;
    const r1 = wheelR * 0.975;
    const w0 = wheelR * 0.046;
    const w1 = wheelR * 0.112;
    // dark trough behind the rib
    ctx.fillStyle = 'rgba(8,4,16,0.34)';
    ctx.beginPath();
    ctx.moveTo(r0 * 0.9, -w0 * 0.58);
    ctx.lineTo(r1, -w1 * 0.58);
    ctx.lineTo(r1, w1 * 0.58);
    ctx.lineTo(r0 * 0.9, w0 * 0.58);
    ctx.closePath();
    ctx.fill();
    const rib = ctx.createLinearGradient(r0, 0, r1, 0);
    rib.addColorStop(0, pale);
    rib.addColorStop(0.4, col);
    rib.addColorStop(1, deep);
    ctx.fillStyle = rib;
    ctx.beginPath();
    ctx.moveTo(r0, -w0);
    ctx.lineTo(r1, -w1);
    ctx.quadraticCurveTo(r1 + wheelR * 0.022, 0, r1, w1);
    ctx.lineTo(r0, w0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = wheelR * 0.014;
    ctx.beginPath();
    ctx.moveTo(r0, -w0);
    ctx.lineTo(r1, -w1);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(6,3,14,0.45)';
    ctx.lineWidth = wheelR * 0.014;
    ctx.beginPath();
    ctx.moveTo(r0, w0);
    ctx.lineTo(r1, w1);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = wheelR * 0.012;
    ctx.beginPath();
    ctx.moveTo(r0 + wheelR * 0.03, -w0 * 0.35);
    ctx.lineTo(r1 - wheelR * 0.03, -w1 * 0.42);
    ctx.stroke();
    ctx.restore();
  }

  // glossy sheen across the translucent cap
  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, wheelR * 0.98, 0, Math.PI * 2);
  ctx.clip();
  const sheen = ctx.createRadialGradient(
    c - wheelR * 0.35,
    c - wheelR * 0.42,
    wheelR * 0.05,
    c - wheelR * 0.35,
    c - wheelR * 0.42,
    wheelR * 0.95
  );
  sheen.addColorStop(0, 'rgba(255,255,255,0.45)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0.12)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(c - wheelR, c - wheelR, wheelR * 2, wheelR * 2);
  const shade = ctx.createRadialGradient(
    c + wheelR * 0.4,
    c + wheelR * 0.46,
    wheelR * 0.05,
    c + wheelR * 0.4,
    c + wheelR * 0.46,
    wheelR * 0.95
  );
  shade.addColorStop(0, 'rgba(0,0,0,0.38)');
  shade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(c - wheelR, c - wheelR, wheelR * 2, wheelR * 2);
  ctx.restore();

  // raised rings of the cap
  ctx.strokeStyle = 'rgba(8,4,16,0.45)';
  ctx.lineWidth = wheelR * 0.05;
  ctx.beginPath();
  ctx.arc(c, c, wheelR * 0.31, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = wheelR * 0.02;
  ctx.beginPath();
  ctx.arc(c, c, wheelR * 0.3, Math.PI * 1.02, Math.PI * 1.62);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = wheelR * 0.024;
  ctx.beginPath();
  ctx.arc(c, c, wheelR * 0.955, Math.PI * 1.04, Math.PI * 1.62);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(6,3,14,0.5)';
  ctx.lineWidth = wheelR * 0.03;
  ctx.beginPath();
  ctx.arc(c, c, wheelR * 0.975, 0, Math.PI * 2);
  ctx.stroke();

  // centre chrome dome
  const domeR = R * 0.205;
  const collar = domeR * 1.26;
  const collarGrad = ctx.createLinearGradient(c - collar, c - collar, c + collar, c + collar);
  collarGrad.addColorStop(0, '#f8fbff');
  collarGrad.addColorStop(0.36, '#a1abb7');
  collarGrad.addColorStop(0.62, '#eef3f8');
  collarGrad.addColorStop(1, '#49515b');
  ctx.fillStyle = collarGrad;
  ctx.beginPath();
  ctx.arc(c, c, collar, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(10,12,18,0.7)';
  ctx.lineWidth = domeR * 0.12;
  ctx.beginPath();
  ctx.arc(c, c, collar, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = domeR * 0.07;
  ctx.beginPath();
  ctx.arc(c, c, collar - domeR * 0.1, Math.PI * 1.05, Math.PI * 1.6);
  ctx.stroke();

  ctx.fillStyle = 'rgba(5,7,12,0.75)';
  ctx.beginPath();
  ctx.arc(c + domeR * 0.05, c + domeR * 0.07, domeR, 0, Math.PI * 2);
  ctx.fill();
  const domeGrad = ctx.createRadialGradient(
    c - domeR * 0.36,
    c - domeR * 0.4,
    domeR * 0.05,
    c,
    c,
    domeR * 1.04
  );
  domeGrad.addColorStop(0, '#ffffff');
  domeGrad.addColorStop(0.22, '#eef3f8');
  domeGrad.addColorStop(0.5, '#a5afbb');
  domeGrad.addColorStop(0.78, '#58606b');
  domeGrad.addColorStop(1, '#232931');
  ctx.fillStyle = domeGrad;
  ctx.beginPath();
  ctx.arc(c, c, domeR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.ellipse(c - domeR * 0.34, c - domeR * 0.4, domeR * 0.34, domeR * 0.2, -0.65, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.42)';
  ctx.lineWidth = domeR * 0.08;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(c, c, domeR * 0.84, Math.PI * 0.08, Math.PI * 0.44);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = Math.max(0.5, domeR * 0.05);
  ctx.beginPath();
  ctx.arc(c, c, domeR, 0, Math.PI * 2);
  ctx.stroke();
}

function drawNeonBumper(ctx, c, R, color) {
  const col = hex(color);
  const hot = hex(lighten(color, 0.62));

  // halo
  const halo = ctx.createRadialGradient(c, c, R * 0.86, c, c, R * 1.55);
  halo.addColorStop(0, col);
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, c * 2, c * 2);
  ctx.globalAlpha = 1;

  // cast shadow under the bumper for a raised 3D look
  ctx.fillStyle = 'rgba(2,3,12,0.55)';
  ctx.beginPath();
  ctx.arc(c + 3, c + 5, R * 1.04, 0, Math.PI * 2);
  ctx.fill();

  // extruded dark base ring
  ctx.fillStyle = '#050718';
  ctx.beginPath();
  ctx.arc(c + 1.5, c + 3, R, 0, Math.PI * 2);
  ctx.fill();

  // outer ring: radius = collision radius
  ctx.save();
  ctx.shadowColor = col;
  ctx.shadowBlur = 11;
  ctx.strokeStyle = col;
  ctx.lineWidth = R * 0.22;
  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // ring bevel: bright rim on top-left, shaded inner edge below
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = R * 0.07;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(c, c, R, Math.PI * 1.05, Math.PI * 1.72);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(4,6,24,0.55)';
  ctx.lineWidth = R * 0.08;
  ctx.beginPath();
  ctx.arc(c, c, R, Math.PI * 0.05, Math.PI * 0.72);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(c, c, R, 0, Math.PI * 2);
  ctx.stroke();

  // glowing face disc
  const face = ctx.createRadialGradient(c - R * 0.3, c - R * 0.34, 2, c, c, R * 0.84);
  face.addColorStop(0, '#ffffff');
  face.addColorStop(0.3, hot);
  face.addColorStop(0.78, col);
  face.addColorStop(1, '#101436');
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.arc(c, c, R * 0.84, 0, Math.PI * 2);
  ctx.fill();

  // face inner shadow at the bottom-right and glossy rim at the top-left
  ctx.strokeStyle = 'rgba(4,6,24,0.4)';
  ctx.lineWidth = R * 0.13;
  ctx.beginPath();
  ctx.arc(c, c, R * 0.78, Math.PI * 0.05, Math.PI * 0.72);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = R * 0.08;
  ctx.beginPath();
  ctx.arc(c, c, R * 0.78, Math.PI * 1.08, Math.PI * 1.65);
  ctx.stroke();

  // spokes
  ctx.save();
  ctx.translate(c, c);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 2;
  ctx.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    ctx.rotate(Math.PI / 4);
    ctx.beginPath();
    ctx.moveTo(R * 0.42, 0);
    ctx.lineTo(R * 0.7, 0);
    ctx.stroke();
  }
  ctx.restore();

  // raised cap with its own bevel and shadow
  ctx.fillStyle = 'rgba(2,3,12,0.5)';
  ctx.beginPath();
  ctx.arc(c + 1.5, c + 2.5, R * 0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#0a1030';
  ctx.beginPath();
  ctx.arc(c, c, R * 0.36, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(c, c, R * 0.36, Math.PI * 1.05, Math.PI * 1.7);
  ctx.stroke();
  const capGrad = ctx.createRadialGradient(c - R * 0.08, c - R * 0.1, 1, c, c, R * 0.24);
  capGrad.addColorStop(0, '#ffffff');
  capGrad.addColorStop(0.5, hot);
  capGrad.addColorStop(1, col);
  ctx.fillStyle = capGrad;
  ctx.beginPath();
  ctx.arc(c, c, R * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(c - 2.4, c - 2.4, R * 0.1, 0, Math.PI * 2);
  ctx.fill();
}

export function makeBumperTexture(scene, b) {
  const key = bumperTexKey(b);
  const size = bumperTexSize(b.r);
  const style = bumperStyleOf(b);
  canvasOf(scene, key, size, size, (ctx) => {
    ctx.scale(4, 4);
    const c = size / 8;
    if (style === 'classic') drawClassicBumper(ctx, c, b.r, b.color);
    else drawNeonBumper(ctx, c, b.r, b.color);
  });
  return key;
}

export function makeBumperTextures(scene, blocks) {
  for (const b of blocks) {
    if (isBumperBlock(b)) makeBumperTexture(scene, b);
  }
}

export function makeBallTexture(scene) {
  canvasOf(scene, 'ball', 96, 96, (ctx) => {
    ctx.scale(2, 2);
    const cx = 24;
    const cy = 24;
    const r = 11;

    const steel = ctx.createRadialGradient(18, 17, 1, cx, cy, r + 1);
    steel.addColorStop(0, '#ffffff');
    steel.addColorStop(0.25, '#e8f4ff');
    steel.addColorStop(0.55, '#9fb4d8');
    steel.addColorStop(0.85, '#4a5a7e');
    steel.addColorStop(1, '#1b2238');
    ctx.fillStyle = steel;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // rim light
    ctx.strokeStyle = 'rgba(160,220,255,0.8)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 0.7, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();

    // specular
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.ellipse(18.5, 15.5, 2.6, 1.8, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.arc(28, 30, 0.9, 0, Math.PI * 2);
    ctx.fill();
  });
}

// Flippers: glowing capsules built for one flipper spec { len, r }. The
// texture is 4x world units, with the pivot point at (r + pad, halfHeight), so
// the image is placed at the pivot with setOrigin(0.55-ish) and rotated there.
const FLIPPER_PAD = 10;

export const flipperOrigin = (spec) => {
  const totalW = spec.len + spec.r * 2 + FLIPPER_PAD * 2;
  return {
    x: (spec.r + FLIPPER_PAD) / totalW,
    y: 0.5,
    w: totalW,
    h: spec.r * 2 + FLIPPER_PAD * 2
  };
};

export function flipperTexKey(side, color) {
  return `flipper-${side}-${colorHex(color)}`;
}

export function makeFlipperTextures(scene, colors) {
  const theme = normalizeTableColors(colors);
  const keys = { L: '', R: '' };
  const draw = (key, spec, color, hot) => {
    const o = flipperOrigin(spec);
    const W = Math.ceil(o.w * 4);
    const H = Math.ceil(o.h * 4);
    canvasOf(scene, key, W, H, (ctx) => {
      ctx.scale(4, 4);
      const x0 = spec.r + FLIPPER_PAD;
      const x1 = x0 + spec.len;
      const cy = o.h / 2;
      const r = spec.r;

      ctx.lineCap = 'round';

      // soft shadow cast onto the playfield
      ctx.save();
      ctx.strokeStyle = 'rgba(2,3,12,0.5)';
      ctx.lineWidth = r * 1.75;
      ctx.beginPath();
      ctx.moveTo(x0 + 2.5, cy + 5);
      ctx.lineTo(x1 + 2.5, cy + 5);
      ctx.stroke();
      ctx.restore();

      // neon glow
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
      ctx.strokeStyle = color;
      ctx.lineWidth = r * 2;
      ctx.beginPath();
      ctx.moveTo(x0, cy);
      ctx.lineTo(x1, cy);
      ctx.stroke();
      ctx.restore();

      // extruded dark underside
      ctx.strokeStyle = '#050718';
      ctx.lineWidth = r * 1.85;
      ctx.beginPath();
      ctx.moveTo(x0, cy + r * 0.28);
      ctx.lineTo(x1, cy + r * 0.28);
      ctx.stroke();

      // rounded body with cylindrical shading
      const grad = ctx.createLinearGradient(0, cy - r, 0, cy + r);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.16, hot);
      grad.addColorStop(0.5, color);
      grad.addColorStop(0.84, '#241148');
      grad.addColorStop(1, '#0d0722');
      ctx.strokeStyle = grad;
      ctx.lineWidth = r * 1.55;
      ctx.beginPath();
      ctx.moveTo(x0, cy);
      ctx.lineTo(x1, cy);
      ctx.stroke();

      // dark lower rim and bright top highlight give the capsule volume
      ctx.strokeStyle = 'rgba(4,5,22,0.5)';
      ctx.lineWidth = r * 0.2;
      ctx.beginPath();
      ctx.moveTo(x0 + 3, cy + r * 0.58);
      ctx.lineTo(x1 - 3, cy + r * 0.58);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.88)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(x0 + 3, cy - r * 0.32);
      ctx.lineTo(x1 - 3, cy - r * 0.32);
      ctx.stroke();

      // pivot cap, raised
      ctx.fillStyle = 'rgba(2,3,12,0.55)';
      ctx.beginPath();
      ctx.arc(x0 + 1.5, cy + 2.5, r * 0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0d1230';
      ctx.beginPath();
      ctx.arc(x0, cy, r * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x0, cy, r * 0.62, Math.PI * 1.05, Math.PI * 1.7);
      ctx.stroke();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x0, cy, r * 0.62, 0, Math.PI * 2);
      ctx.stroke();
      const cap = ctx.createRadialGradient(x0 - 1.5, cy - 1.5, 0.5, x0, cy, r * 0.26);
      cap.addColorStop(0, '#ffffff');
      cap.addColorStop(0.5, hot);
      cap.addColorStop(1, color);
      ctx.fillStyle = cap;
      ctx.beginPath();
      ctx.arc(x0, cy, r * 0.24, 0, Math.PI * 2);
      ctx.fill();
    });
  };

  keys.L = flipperTexKey('L', theme.flipperL);
  keys.R = flipperTexKey('R', theme.flipperR);
  draw(keys.L, TABLE.flippers.L, colorHex(theme.flipperL), colorHex(lightenColor(theme.flipperL, 0.62)));
  draw(keys.R, TABLE.flippers.R, colorHex(theme.flipperR), colorHex(lightenColor(theme.flipperR, 0.62)));
  return keys;
}
