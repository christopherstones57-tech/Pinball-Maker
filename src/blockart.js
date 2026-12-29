// HD artwork for the built-in block library. Everything is drawn in code with
// the Canvas 2D API at 4x world units and cached as textures, in the same neon
// style as the bumpers, flippers and walls. Textures are keyed by the settings
// that change their look, so editing a block simply bakes a new variant.

import { BLOCK_TYPES, guidePoints, slingPoints, TARGET_HALF_H, TARGET_HALF_W } from './blocks.js';

const SS = 4; // supersampling: texture pixels per world unit

const hex = (n) => '#' + (n >>> 0).toString(16).padStart(6, '0').slice(-6);

function lighten(color, k) {
  const r = (color >> 16) & 255;
  const g = (color >> 8) & 255;
  const b = color & 255;
  const mix = (c) => Math.round(c + (255 - c) * k);
  return (mix(r) << 16) | (mix(g) << 8) | mix(b);
}

function bake(scene, key, w, h, draw) {
  if (scene.textures.exists(key)) return key;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(2, Math.ceil(w * SS));
  canvas.height = Math.max(2, Math.ceil(h * SS));
  const ctx = canvas.getContext('2d');
  ctx.scale(SS, SS);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  draw(ctx, w, h);
  scene.textures.addCanvas(key, canvas);
  return key;
}

function neonLine(ctx, pts, color, width = 5) {
  const trace = () => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  };
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = 12;
  ctx.strokeStyle = color;
  ctx.lineWidth = width + 4;
  trace();
  ctx.stroke();
  ctx.shadowBlur = 6;
  ctx.lineWidth = width;
  trace();
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = Math.max(1, width * 0.34);
  trace();
  ctx.stroke();
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

// --- slingshot -------------------------------------------------------------
// Baked in local coordinates (centroid at 0,0); the sprite supplies rotation.

export function makeSlingTexture(scene, s) {
  const key = `blk-sling-${s.color}-${s.flip ? 1 : 0}`;
  const pts = slingPoints({ ...s, x: 0, y: 0, rot: 0 });
  const pad = 16;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs) - pad;
  const minY = Math.min(...ys) - pad;
  const w = Math.max(...xs) - minX + pad;
  const h = Math.max(...ys) - minY + pad;
  const [A, B, C] = pts.map((p) => ({ x: p.x - minX, y: p.y - minY }));
  const col = hex(s.color ?? 0xff3fb4);
  const hot = hex(lighten(s.color ?? 0xff3fb4, 0.6));

  bake(scene, key, w, h, (ctx) => {
    const cx = (A.x + B.x + C.x) / 3;
    const cy = (A.y + B.y + C.y) / 3;

    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = 12;
    const body = ctx.createLinearGradient(A.x, A.y, B.x, B.y);
    body.addColorStop(0, '#241247');
    body.addColorStop(0.55, '#160b3a');
    body.addColorStop(1, '#0a0724');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(A.x, A.y);
    ctx.lineTo(B.x, B.y);
    ctx.lineTo(C.x, C.y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // neon frame
    neonLine(ctx, [A, B, C, A], col, 4);

    // the kicking rubber face A–C
    neonLine(ctx, [A, C], hot, 7);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(A.x, A.y);
    ctx.lineTo(C.x, C.y);
    ctx.stroke();

    // bolts
    for (const p of [A, B, C]) {
      ctx.fillStyle = '#0a1030';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 1.1;
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(cx, cy, 2.4, 0, Math.PI * 2);
    ctx.fill();
  });

  return { key, w, h, ox: -minX / w, oy: -minY / h };
}

// --- drop targets ----------------------------------------------------------

export function makeTargetTexture(scene, down) {
  const key = down ? 'blk-target-down' : 'blk-target-up';
  const w = TARGET_HALF_W * 2 + 16;
  const h = TARGET_HALF_H * 2 + 18;
  const col = '#ffb31f';
  const hot = '#ffe6a8';

  bake(scene, key, w, h, (ctx) => {
    const x = 8;
    const y = down ? 12 : 6;
    const tw = TARGET_HALF_W * 2;
    const th = TARGET_HALF_H * 2;

    // recessed socket the target sits in
    ctx.fillStyle = 'rgba(6,8,28,0.9)';
    roundRectPath(ctx, x - 3, 12, tw + 6, 8, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,179,31,0.4)';
    ctx.lineWidth = 1;
    ctx.stroke();

    if (down) {
      ctx.fillStyle = '#3a2a10';
      roundRectPath(ctx, x, y + 2, tw, th - 3, 3);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,179,31,0.55)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      return;
    }

    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = 9;
    const face = ctx.createLinearGradient(0, y, 0, y + th);
    face.addColorStop(0, hot);
    face.addColorStop(0.45, col);
    face.addColorStop(1, '#7a3d05');
    ctx.fillStyle = face;
    roundRectPath(ctx, x, y, tw, th, 3.5);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.1;
    roundRectPath(ctx, x + 0.8, y + 0.8, tw - 1.6, th - 1.6, 2.6);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + 3, y + 3);
    ctx.lineTo(x + tw - 3, y + 3);
    ctx.stroke();
  });

  return { key, w, h };
}

// --- spinner ---------------------------------------------------------------

export function makeSpinnerTextures(scene) {
  const fw = 56;
  const fh = 22;
  bake(scene, 'blk-spinner-frame', fw, fh, (ctx) => {
    const cy = fh / 2;
    // two posts and a thin axle between them
    ctx.strokeStyle = 'rgba(160,200,255,0.55)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(8, cy);
    ctx.lineTo(fw - 8, cy);
    ctx.stroke();
    for (const x of [8, fw - 8]) {
      ctx.save();
      ctx.shadowColor = '#4dffb8';
      ctx.shadowBlur = 7;
      const g = ctx.createLinearGradient(x, cy - 8, x, cy + 8);
      g.addColorStop(0, '#d6fff0');
      g.addColorStop(0.5, '#4dffb8');
      g.addColorStop(1, '#0d3a2c');
      ctx.fillStyle = g;
      roundRectPath(ctx, x - 3, cy - 8, 6, 16, 3);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 1;
      roundRectPath(ctx, x - 3, cy - 8, 6, 16, 3);
      ctx.stroke();
    }
  });

  const bw = 46;
  const bh = 14;
  bake(scene, 'blk-spinner-bar', bw, bh, (ctx) => {
    ctx.save();
    ctx.shadowColor = '#4dffb8';
    ctx.shadowBlur = 8;
    const g = ctx.createLinearGradient(0, 0, 0, bh);
    g.addColorStop(0, '#eafff6');
    g.addColorStop(0.4, '#4dffb8');
    g.addColorStop(1, '#0b3a2a');
    ctx.fillStyle = g;
    roundRectPath(ctx, 2, 3, bw - 4, bh - 6, 4);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.1;
    roundRectPath(ctx, 2.6, 3.6, bw - 5.2, bh - 7.2, 3.4);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(8, 5.6);
    ctx.lineTo(bw - 8, 5.6);
    ctx.stroke();
  });

  return { frameW: fw, frameH: fh, barW: bw, barH: bh };
}

// --- rollover lane ---------------------------------------------------------

export function makeRolloverTexture(scene, color, lit) {
  const key = `blk-rollover-${color}-${lit ? 'on' : 'off'}`;
  const w = 64;
  const h = 40;
  const col = hex(color);
  const hot = hex(lighten(color, 0.65));

  bake(scene, key, w, h, (ctx) => {
    const cx = w / 2;
    const cy = h / 2;
    const rx = 26;
    const ry = 13;

    if (lit) {
      const halo = ctx.createRadialGradient(cx, cy, 2, cx, cy, 32);
      halo.addColorStop(0, col);
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.65;
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
    }

    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = lit ? 12 : 5;
    ctx.fillStyle = lit ? hot : 'rgba(10,14,40,0.85)';
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = col;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx - 3, ry - 3, 0, 0, Math.PI * 2);
    ctx.stroke();

    // chevrons pointing along the lane
    ctx.strokeStyle = lit ? '#101736' : hot;
    ctx.lineWidth = 2.6;
    for (const off of [-7, 3]) {
      ctx.beginPath();
      ctx.moveTo(cx + off, cy - 5);
      ctx.lineTo(cx + off + 6, cy);
      ctx.lineTo(cx + off, cy + 5);
      ctx.stroke();
    }
  });

  return { key, w, h };
}

// --- ramp / lane guide -----------------------------------------------------

export function makeGuideTexture(scene, b) {
  const bendDeg = Math.round(((b.bend || 0) * 180) / Math.PI);
  const key = `blk-guide-${b.len}-${bendDeg}`;
  const pts = guidePoints(b);
  const pad = 14;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs) - pad;
  const minY = Math.min(...ys) - pad;
  const w = Math.max(4, Math.max(...xs) - minX + pad);
  const h = Math.max(4, Math.max(...ys) - minY + pad);
  const local = pts.map((p) => ({ x: p.x - minX, y: p.y - minY }));

  bake(scene, key, w, h, (ctx) => {
    // dark bed under the rail
    ctx.strokeStyle = 'rgba(8,10,34,0.9)';
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.moveTo(local[0].x, local[0].y);
    for (let i = 1; i < local.length; i++) ctx.lineTo(local[i].x, local[i].y);
    ctx.stroke();

    neonLine(ctx, local, '#2ee6ff', 5);

    // inner guide line
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(local[0].x, local[0].y + 4);
    for (let i = 1; i < local.length; i++) ctx.lineTo(local[i].x, local[i].y + 4);
    ctx.stroke();

    // end posts
    for (const p of [local[0], local[local.length - 1]]) {
      ctx.fillStyle = '#0a1030';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#2ee6ff';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  return { key, w, h, ox: -minX / w, oy: -minY / h };
}

// --- wall segment ----------------------------------------------------------

export function makeWallTexture(scene, b) {
  const key = `blk-wall-${b.len}`;
  const w = (b.len ?? 120) + 20;
  const h = 22;

  bake(scene, key, w, h, (ctx) => {
    const cy = h / 2;
    const x0 = 10;
    const x1 = w - 10;
    neonLine(ctx, [
      { x: x0, y: cy },
      { x: x1, y: cy }
    ], '#ff3fb4', 6);

    for (const x of [x0, x1]) {
      ctx.fillStyle = '#0a1030';
      ctx.beginPath();
      ctx.arc(x, cy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ff3fb4';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(x, cy, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  return { key, w, h };
}

// --- decorative light ------------------------------------------------------

export function makeLightTexture(scene, b) {
  const size = b.size ?? 10;
  const key = `blk-light-${b.color}-${size}`;
  const w = size * 2 + 30;
  const h = w;
  const col = hex(b.color);
  const hot = hex(lighten(b.color, 0.7));

  bake(scene, key, w, h, (ctx) => {
    const c = w / 2;
    const halo = ctx.createRadialGradient(c, c, 1, c, c, w / 2);
    halo.addColorStop(0, col);
    halo.addColorStop(0.45, col);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = 10;
    const bulb = ctx.createRadialGradient(c - size * 0.3, c - size * 0.35, 1, c, c, size);
    bulb.addColorStop(0, '#ffffff');
    bulb.addColorStop(0.35, hot);
    bulb.addColorStop(0.85, col);
    bulb.addColorStop(1, '#141036');
    ctx.fillStyle = bulb;
    ctx.beginPath();
    ctx.arc(c, c, size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(c, c, size - 0.6, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.ellipse(c - size * 0.32, c - size * 0.36, size * 0.26, size * 0.18, -0.6, 0, Math.PI * 2);
    ctx.fill();
  });

  return { key, w, h };
}

// Warm every texture a layout needs, so scene building never waits on art.
export function makeBlockTextures(scene, blocks) {
  makeSpinnerTextures(scene);
  makeTargetTexture(scene, false);
  makeTargetTexture(scene, true);
  for (const b of blocks) {
    const type = BLOCK_TYPES[b.type];
    if (!type) continue;
    if (b.type === 'sling') makeSlingTexture(scene, b);
    else if (b.type === 'rollover') {
      makeRolloverTexture(scene, b.color, false);
      makeRolloverTexture(scene, b.color, true);
    } else if (b.type === 'guide') makeGuideTexture(scene, b);
    else if (b.type === 'wall') makeWallTexture(scene, b);
    else if (b.type === 'light') makeLightTexture(scene, b);
  }
}
