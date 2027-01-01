// HD artwork for the built-in block library. Everything is drawn in code with
// the Canvas 2D API at 4x world units and cached as textures, in the same neon
// style as the bumpers, flippers and walls. Textures are keyed by the settings
// that change their look, so editing a block simply bakes a new variant.

import {
  BLOCK_TYPES,
  guidePoints,
  slingPoints,
  rampPaths,
  railsPath,
  uphillPath,
  UPHILL_WIDTH,
  UPHILL_OPENING,
  TARGET_HALF_H,
  TARGET_HALF_W,
  jumpRampSize,
  jumpTargetParts,
  isLightBlock,
  isImageLight,
  imageLightSize,
  imageLightGlyphs
} from './blocks.js';

const SS = 4; // supersampling: texture pixels per world unit

const hex = (n) => '#' + (n >>> 0).toString(16).padStart(6, '0').slice(-6);

function lighten(color, k) {
  const r = (color >> 16) & 255;
  const g = (color >> 8) & 255;
  const b = color & 255;
  const mix = (c) => Math.round(c + (255 - c) * k);
  return (mix(r) << 16) | (mix(g) << 8) | mix(b);
}

function shade(color, k) {
  const r = (color >> 16) & 255;
  const g = (color >> 8) & 255;
  const b = color & 255;
  const mix = (c) => Math.max(0, Math.min(255, Math.round(c * (1 - k))));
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

export function makeTargetTexture(scene, down, color = 0xffb31f, halfW = TARGET_HALF_W, style = 'bar') {
  const tw = Math.max(8, halfW * 2);
  const star = style === 'star';
  const key = star ? `blk-target-star-${color}-${down ? 'd' : 'u'}` : `blk-target-${color}-${tw}-${down ? 'd' : 'u'}`;
  const w = tw + 16;
  const h = star ? 54 : TARGET_HALF_H * 2 + 18;
  const col = hex(color);
  const hot = hex(lighten(color, 0.65));

  bake(scene, key, w, h, (ctx) => {
    if (star) {
      const cx = w / 2;
      const cy = down ? 30 : 26;
      ctx.fillStyle = 'rgba(6,8,28,0.9)';
      ctx.beginPath();
      ctx.ellipse(cx, 36, tw * 0.55, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      const pathStar = () => {
        ctx.beginPath();
        for (let k = 0; k < 10; k++) {
          const r = k % 2 === 0 ? 19 : 8.5;
          const a = -Math.PI / 2 + (k * Math.PI) / 5;
          const px = cx + Math.cos(a) * r;
          const py = cy + Math.sin(a) * r;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      };
      if (down) {
        ctx.save();
        ctx.globalAlpha = 0.45;
        ctx.fillStyle = '#161a3a';
        pathStar();
        ctx.fill();
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
        return;
      }
      ctx.save();
      ctx.shadowColor = col;
      ctx.shadowBlur = 12;
      const face = ctx.createLinearGradient(cx, cy - 18, cx, cy + 18);
      face.addColorStop(0, hot);
      face.addColorStop(0.5, col);
      face.addColorStop(1, '#1b1a34');
      ctx.fillStyle = face;
      pathStar();
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.2;
      pathStar();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(cx, cy, 2.6, 0, Math.PI * 2);
      ctx.fill();
      return;
    }

    const x = 8;
    const y = down ? 12 : 6;
    const th = TARGET_HALF_H * 2;

    // recessed socket the target sits in
    ctx.fillStyle = 'rgba(6,8,28,0.9)';
    roundRectPath(ctx, x - 3, 12, tw + 6, 8, 3);
    ctx.fill();
    ctx.save();
    ctx.globalAlpha = 0.4;
    ctx.strokeStyle = col;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();

    if (down) {
      ctx.fillStyle = '#161a3a';
      roundRectPath(ctx, x, y + 2, tw, th - 3, 3);
      ctx.fill();
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = 9;
    const face = ctx.createLinearGradient(0, y, 0, y + th);
    face.addColorStop(0, hot);
    face.addColorStop(0.45, col);
    face.addColorStop(1, '#1b1a34');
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

export function makeSpinnerTextures(scene, color = 0x4dffb8) {
  const fw = 56;
  const fh = 22;
  const col = hex(color);
  const hot = hex(lighten(color, 0.65));
  const frameKey = `blk-spinner-frame-${color}`;
  const barKey = `blk-spinner-bar-${color}`;
  bake(scene, frameKey, fw, fh, (ctx) => {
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
      ctx.shadowColor = col;
      ctx.shadowBlur = 7;
      const g = ctx.createLinearGradient(x, cy - 8, x, cy + 8);
      g.addColorStop(0, hot);
      g.addColorStop(0.5, col);
      g.addColorStop(1, '#141638');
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
  bake(scene, barKey, bw, bh, (ctx) => {
    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = 8;
    const g = ctx.createLinearGradient(0, 0, 0, bh);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.4, col);
    g.addColorStop(1, '#141638');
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

  return { frameKey, barKey, frameW: fw, frameH: fh, barW: bw, barH: bh };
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
  const color = b.color ?? 0x2ee6ff;
  const col = hex(color);
  const key = `blk-guide-${b.len}-${bendDeg}-${color}`;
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

    neonLine(ctx, local, col, 5);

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
      ctx.strokeStyle = col;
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
  const color = b.color ?? 0xff3fb4;
  const col = hex(color);
  const key = `blk-wall-${b.len}-${color}`;
  const w = (b.len ?? 120) + 20;
  const h = 22;

  bake(scene, key, w, h, (ctx) => {
    const cy = h / 2;
    const x0 = 10;
    const x1 = w - 10;
    neonLine(ctx, [
      { x: x0, y: cy },
      { x: x1, y: cy }
    ], col, 6);

    for (const x of [x0, x1]) {
      ctx.fillStyle = '#0a1030';
      ctx.beginPath();
      ctx.arc(x, cy, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = col;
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

const RING_LIGHT_COLORS = [
  '#ff6fb5',
  '#ff4f6a',
  '#b04a2a',
  '#8f8a2e',
  '#46b84a',
  '#2a9a6a',
  '#2fd3cb',
  '#2b9fe0',
  '#2e58d6',
  '#3a2ba8',
  '#7a2bb0',
  '#c24fd0'
];

const ARC_LIGHT_COLORS = [
  '#63f2ff',
  '#35c9d6',
  '#2493a5',
  '#1b5f73',
  '#143a4a',
  '#1b5f73',
  '#2493a5',
  '#35c9d6',
  '#63f2ff'
];

function polyPath(g, pts, cx, cy) {
  g.beginPath();
  g.moveTo(cx + pts[0].x, cy + pts[0].y);
  for (let i = 1; i < pts.length; i++) g.lineTo(cx + pts[i].x, cy + pts[i].y);
  g.closePath();
}

function drawImageGlyph(g, pts, cx, cy, color, w, h) {
  const grad = g.createLinearGradient(cx - w * 0.5, cy - h * 0.5, cx + w * 0.5, cy + h * 0.5);
  grad.addColorStop(0, hex(lighten(color, 0.5)));
  grad.addColorStop(0.48, hex(lighten(color, 0.12)));
  grad.addColorStop(1, hex(shade(color, 0.52)));
  polyPath(g, pts, cx, cy);
  g.save();
  g.shadowColor = hex(color);
  g.shadowBlur = 7;
  g.fillStyle = grad;
  g.fill();
  g.restore();

  // subtle pixel dither so the insert reads like a retro light-up graphic
  g.save();
  polyPath(g, pts, cx, cy);
  g.clip();
  g.fillStyle = 'rgba(255,255,255,0.12)';
  const step = 3;
  for (let yy = cy - h / 2; yy < cy + h / 2; yy += step) {
    for (let xx = cx - w / 2; xx < cx + w / 2; xx += step) {
      if ((Math.round(xx / step) + Math.round(yy / step)) % 2 === 0) g.fillRect(xx, yy, 1.4, 1.4);
    }
  }
  g.restore();

  polyPath(g, pts, cx, cy);
  g.lineJoin = 'miter';
  g.strokeStyle = 'rgba(4,9,8,0.95)';
  g.lineWidth = 3.2;
  g.stroke();

  g.save();
  polyPath(g, pts, cx, cy);
  g.clip();
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.lineWidth = 1.3;
  polyPath(g, pts, cx, cy);
  g.stroke();
  g.restore();
}

function drawLightDot(g, x, y, r, colorHex) {
  g.beginPath();
  g.arc(x, y, r + 1.4, 0, Math.PI * 2);
  g.fillStyle = 'rgba(4,9,10,0.95)';
  g.fill();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = colorHex;
  g.fill();
  g.beginPath();
  g.arc(x - r * 0.28, y - r * 0.3, Math.max(0.7, r * 0.34), 0, Math.PI * 2);
  g.fillStyle = 'rgba(255,255,255,0.55)';
  g.fill();
  g.beginPath();
  g.arc(x, y, Math.max(0.6, r - 0.5), 0.35, 2.2);
  g.strokeStyle = 'rgba(0,0,0,0.3)';
  g.lineWidth = 1;
  g.stroke();
}

function drawImageLightArt(g, b, cx, cy, col, w, h) {
  const glyphs = imageLightGlyphs(b);
  if (b.type === 'lightArrow' || b.type === 'lightShield') {
    for (const gl of glyphs) {
      if (gl.kind === 'poly') drawImageGlyph(g, gl.pts, cx, cy, col, w, h);
    }
    return;
  }
  if (b.type === 'lightChevrons') {
    const fills = [lighten(col, 0.35), shade(col, 0.62), shade(col, 0.34), lighten(col, 0.2)];
    for (const gl of glyphs) {
      if (gl.kind !== 'poly') continue;
      drawImageGlyph(g, gl.pts, cx, cy, fills[gl.index % fills.length], w, h);
    }
    return;
  }
  if (b.type === 'lightRing') {
    for (const gl of glyphs) {
      if (gl.kind !== 'circle') continue;
      drawLightDot(g, cx + gl.cx, cy + gl.cy, gl.r, RING_LIGHT_COLORS[gl.index % RING_LIGHT_COLORS.length]);
    }
    return;
  }
  if (b.type === 'lightArc') {
    for (const gl of glyphs) {
      if (gl.kind !== 'circle') continue;
      drawLightDot(g, cx + gl.cx, cy + gl.cy, gl.r, ARC_LIGHT_COLORS[gl.index % ARC_LIGHT_COLORS.length]);
    }
  }
}

function makeImageLightTexture(scene, b) {
  const size = imageLightSize(b);
  const pad = 12;
  const w = size.w;
  const h = size.h;
  const tw = Math.max(20, w + pad * 2);
  const th = Math.max(20, h + pad * 2);
  const key = `blk-imgl-${b.type}-${w}x${h}`;
  const col = typeof b.color === 'number' ? b.color : BLOCK_TYPES[b.type]?.tint ?? 0xffb31f;
  const colHex = hex(col);

  bake(scene, key, tw, th, (ctx, W, H) => {
    const cx = W / 2;
    const cy = H / 2;
    const halo = ctx.createRadialGradient(cx, cy, 1, cx, cy, Math.max(W, H) * 0.55);
    halo.addColorStop(0, colHex);
    halo.addColorStop(0.55, colHex);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();

    // Render the insert at low resolution, then scale it up crisp so it has
    // the chunky pixel look of the attached light graphics.
    const pix = 2.2;
    const lw = Math.max(10, Math.round(W / pix));
    const lh = Math.max(10, Math.round(H / pix));
    const low = document.createElement('canvas');
    low.width = lw;
    low.height = lh;
    const lc = low.getContext('2d');
    lc.scale(lw / W, lh / H);
    drawImageLightArt(lc, b, cx, cy, col, w, h);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(low, 0, 0, W, H);
  });

  return { key, w: tw, h: th };
}

export function makeLightTexture(scene, b) {
  if (isImageLight(b)) return makeImageLightTexture(scene, b);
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

// --- custom blocks ---------------------------------------------------------
// Each custom shape is baked in the player's chosen colour, size and glow
// strength, so a saved custom block looks the same everywhere it is placed.

export function makeCustomTextures(scene, b) {
  const color = b.color ?? 0x2ee6ff;
  const size = Math.max(8, Math.round(b.size ?? 30));
  const glow = Math.max(0, Math.min(1, b.glow ?? 0.5));
  const gk = Math.round(glow * 10);
  const col = hex(color);
  const hot = hex(lighten(color, 0.65));
  const haloAlpha = 0.12 + 0.55 * glow;
  const blur = 3 + 13 * glow;

  if (b.shape === 'bumper') {
    return { kind: 'bumper' };
  }

  if (b.shape === 'target') {
    const w = size + 16;
    const h = TARGET_HALF_H * 2 + 18;
    const upKey = `blk-ctarget-${color}-${size}-${gk}-u`;
    const downKey = `blk-ctarget-${color}-${size}-${gk}-d`;
    for (const [key, down] of [
      [upKey, false],
      [downKey, true]
    ]) {
      bake(scene, key, w, h, (ctx) => {
        const x = 8;
        const y = down ? 12 : 6;
        const tw = size;
        const th = TARGET_HALF_H * 2;

        ctx.fillStyle = 'rgba(6,8,28,0.9)';
        roundRectPath(ctx, x - 3, 12, tw + 6, 8, 3);
        ctx.fill();
        ctx.strokeStyle = col;
        ctx.globalAlpha = 0.4;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.globalAlpha = 1;

        if (down) {
          ctx.fillStyle = '#1b1d3c';
          roundRectPath(ctx, x, y + 2, tw, th - 3, 3);
          ctx.fill();
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.2;
          roundRectPath(ctx, x, y + 2, tw, th - 3, 3);
          ctx.stroke();
          return;
        }

        ctx.save();
        ctx.shadowColor = col;
        ctx.shadowBlur = blur;
        const face = ctx.createLinearGradient(0, y, 0, y + th);
        face.addColorStop(0, hot);
        face.addColorStop(0.45, col);
        face.addColorStop(1, '#141638');
        ctx.fillStyle = face;
        roundRectPath(ctx, x, y, tw, th, 3.5);
        ctx.fill();
        ctx.restore();

        ctx.strokeStyle = 'rgba(255,255,255,0.85)';
        ctx.lineWidth = 1.1;
        roundRectPath(ctx, x + 0.8, y + 0.8, tw - 1.6, th - 1.6, 2.6);
        ctx.stroke();
      });
    }
    return { kind: 'target', upKey, downKey, w, h };
  }

  if (b.shape === 'wall') {
    const w = size + 20;
    const h = 22;
    const key = `blk-cwall-${color}-${size}-${gk}`;
    bake(scene, key, w, h, (ctx) => {
      const cy = h / 2;
      const x0 = 10;
      const x1 = w - 10;
      ctx.save();
      ctx.shadowColor = col;
      ctx.shadowBlur = blur;
      ctx.strokeStyle = col;
      ctx.lineCap = 'round';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(x0, cy);
      ctx.lineTo(x1, cy);
      ctx.stroke();
      ctx.restore();
      neonLine(
        ctx,
        [
          { x: x0, y: cy },
          { x: x1, y: cy }
        ],
        col,
        6
      );
      for (const x of [x0, x1]) {
        ctx.fillStyle = '#0a1030';
        ctx.beginPath();
        ctx.arc(x, cy, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.arc(x, cy, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    return { kind: 'wall', key, w, h };
  }

  if (b.shape === 'spinner') {
    const fw = size * 2 + 16;
    const fh = Math.max(18, size);
    const frameKey = `blk-cspinner-frame-${color}-${size}-${gk}`;
    const barKey = `blk-cspinner-bar-${color}-${size}-${gk}`;
    const bw = size * 2;
    const bh = Math.max(10, Math.round(size * 0.58));

    bake(scene, frameKey, fw, fh, (ctx) => {
      const cy = fh / 2;
      ctx.strokeStyle = 'rgba(160,200,255,0.55)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(8, cy);
      ctx.lineTo(fw - 8, cy);
      ctx.stroke();
      for (const x of [8, fw - 8]) {
        ctx.save();
        ctx.shadowColor = col;
        ctx.shadowBlur = blur;
        const g = ctx.createLinearGradient(x, cy - 8, x, cy + 8);
        g.addColorStop(0, hot);
        g.addColorStop(0.5, col);
        g.addColorStop(1, '#141638');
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

    bake(scene, barKey, bw, bh, (ctx) => {
      ctx.save();
      ctx.shadowColor = col;
      ctx.shadowBlur = blur;
      const g = ctx.createLinearGradient(0, 0, 0, bh);
      g.addColorStop(0, hot);
      g.addColorStop(0.4, col);
      g.addColorStop(1, '#141638');
      ctx.fillStyle = g;
      roundRectPath(ctx, 2, 3, bw - 4, bh - 6, 4);
      ctx.fill();
      ctx.restore();
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1.1;
      roundRectPath(ctx, 2.6, 3.6, bw - 5.2, bh - 7.2, 3.4);
      ctx.stroke();
    });
    return { kind: 'spinner', frameKey, barKey, frameW: fw, frameH: fh, barW: bw, barH: bh };
  }

  // light
  const w = size * 2 + 30;
  const h = w;
  const key = `blk-clight-${color}-${size}-${gk}`;
  bake(scene, key, w, h, (ctx) => {
    const c = w / 2;
    const halo = ctx.createRadialGradient(c, c, 1, c, c, w / 2);
    halo.addColorStop(0, col);
    halo.addColorStop(0.45, col);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = haloAlpha;
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = blur;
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
  });
  return { kind: 'light', key, w, h };
}

// --- ramp builder ----------------------------------------------------------
// Two parallel rails around a curved lane, drawn with cross slats so it reads
// as a ramp the ball can roll along.

export function makeRampTexture(scene, b) {
  const bendDeg = Math.round(((b.bend || 0) * 180) / Math.PI);
  const width = b.width ?? 44;
  const color = b.color ?? 0x2ee6ff;
  const col = hex(color);
  const key = `blk-ramp-${b.len}-${bendDeg}-${width}-${color}`;
  const { left, right, center } = rampPaths(b);
  const all = [...left, ...right];
  const pad = 14;
  const xs = all.map((p) => p.x);
  const ys = all.map((p) => p.y);
  const minX = Math.min(...xs) - pad;
  const minY = Math.min(...ys) - pad;
  const w = Math.max(8, Math.max(...xs) - minX + pad);
  const h = Math.max(8, Math.max(...ys) - minY + pad);
  const L = left.map((p) => ({ x: p.x - minX, y: p.y - minY }));
  const R = right.map((p) => ({ x: p.x - minX, y: p.y - minY }));
  const C = center.map((p) => ({ x: p.x - minX, y: p.y - minY }));

  bake(scene, key, w, h, (ctx) => {
    // lane bed
    ctx.strokeStyle = 'rgba(8,12,40,0.85)';
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(C[0].x, C[0].y);
    for (let i = 1; i < C.length; i++) ctx.lineTo(C[i].x, C[i].y);
    ctx.stroke();

    // cross slats along the lane
    ctx.strokeStyle = col;
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = 2;
    for (let i = 0; i < L.length; i++) {
      if (i % 2 !== 0) continue;
      ctx.beginPath();
      ctx.moveTo(L[i].x, L[i].y);
      ctx.lineTo(R[i].x, R[i].y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // the two neon rails
    neonLine(ctx, L, col, 4);
    neonLine(ctx, R, col, 4);

    // end posts
    for (const p of [C[0], C[C.length - 1]]) {
      ctx.fillStyle = '#0a1030';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
  });

  return { key, w, h, ox: -minX / w, oy: -minY / h };
}

// --- rails builder with loops ----------------------------------------------

export function makeRailsTexture(scene, b) {
  const loops = Math.max(1, Math.round(b.loops ?? 1));
  const radius = b.radius ?? 46;
  const len = b.len ?? 90;
  const dir = b.type === 'loopL' ? -1 : 1;
  const color = typeof b.color === 'number' ? b.color : b.type === 'loopL' ? 0x2ee6ff : 0xff3fb4;
  const col = hex(color);
  const key = `blk-rails-${dir}-${color}-${loops}-${radius}-${len}`;
  const pts = railsPath(b);
  const pad = 20;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs) - pad;
  const minY = Math.min(...ys) - pad;
  const w = Math.max(8, Math.max(...xs) - minX + pad);
  const h = Math.max(8, Math.max(...ys) - minY + pad);
  const local = pts.map((p) => ({ x: p.x - minX, y: p.y - minY }));

  // two parallel rails offset either side of the track centre line
  const railGap = 4;
  const leftRail = [];
  const rightRail = [];
  for (let i = 0; i < local.length; i++) {
    const prev = local[Math.max(0, i - 1)];
    const next = local[Math.min(local.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const l = Math.hypot(dx, dy) || 1;
    const nx = -dy / l;
    const ny = dx / l;
    leftRail.push({ x: local[i].x + nx * railGap, y: local[i].y + ny * railGap });
    rightRail.push({ x: local[i].x - nx * railGap, y: local[i].y - ny * railGap });
  }

  bake(scene, key, w, h, (ctx) => {
    // dark bed under the track
    ctx.strokeStyle = 'rgba(10,8,34,0.9)';
    ctx.lineWidth = 15;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(local[0].x, local[0].y);
    for (let i = 1; i < local.length; i++) ctx.lineTo(local[i].x, local[i].y);
    ctx.stroke();

    // cross ties between the two rails
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.5;
    for (let i = 1; i < local.length; i += 2) {
      ctx.beginPath();
      ctx.moveTo(leftRail[i].x, leftRail[i].y);
      ctx.lineTo(rightRail[i].x, rightRail[i].y);
      ctx.stroke();
    }

    neonLine(ctx, leftRail, col, 2.6);
    neonLine(ctx, rightRail, col, 2.6);

    // loop hubs
    for (let k = 0; k < loops; k++) {
      const hx = dir * (len + (2 * k + 1) * radius) - minX;
      const hy = -minY;
      ctx.fillStyle = hex(color);
      ctx.globalAlpha = 0.26;
      ctx.beginPath();
      ctx.arc(hx, hy, radius * 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = hex(lighten(color, 0.55));
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(hx, hy, radius * 0.18, 0, Math.PI * 2);
      ctx.stroke();
    }

    // end posts
    for (const p of [local[0], local[local.length - 1]]) {
      ctx.fillStyle = '#0a1030';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = col;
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

// --- uphill loop ramps -----------------------------------------------------

export function makeUphillTexture(scene, b) {
  const len = b.len ?? 150;
  const R = b.radius ?? 46;
  const loops = Math.max(1, Math.round(b.loops ?? 1));
  const dir = b.type === 'uphillL' ? -1 : 1;
  const width = UPHILL_WIDTH;
  const color = typeof b.color === 'number' ? b.color : b.type === 'uphillL' ? 0x2ee6ff : 0xff3fb4;
  const col = hex(color);
  const key = `blk-uphill-${dir}-${color}-${len}-${R}-${loops}`;
  const pts = uphillPath(b);
  const pad = 22;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const minX = Math.min(...xs, -16) - pad;
  const minY = Math.min(...ys, -UPHILL_OPENING - 6) - pad;
  const w = Math.max(8, Math.max(...xs, 46) - minX + pad);
  const h = Math.max(8, Math.max(...ys, UPHILL_OPENING + 6) - minY + pad);
  const loc = (x, y) => ({ x: x - minX, y: y - minY });
  const a = loc(0, 0);
  const e = loc(len, 0);
  const exit = loc(len + 34, 0);
  const cx = e.x;
  const cy = e.y + dir * R;
  const loopPts = [];
  const steps = 40;
  for (let i = 0; i <= steps; i++) {
    const ang = dir < 0 ? Math.PI / 2 - (i / steps) * Math.PI * 2 : -Math.PI / 2 + (i / steps) * Math.PI * 2;
    loopPts.push({ x: cx + Math.cos(ang) * R, y: cy + Math.sin(ang) * R });
  }
  const hot = hex(lighten(color, 0.55));

  bake(scene, key, w, h, (ctx) => {
    // ramp bed, cross slats and side rails
    ctx.strokeStyle = 'rgba(10,8,34,0.92)';
    ctx.lineWidth = width + 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(e.x, e.y);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.5;
    for (let x = 12; x < len - 8; x += 16) {
      ctx.beginPath();
      ctx.moveTo(a.x + x, a.y - width / 2 + 3);
      ctx.lineTo(a.x + x, a.y + width / 2 - 3);
      ctx.stroke();
    }
    // boost chevrons pointing up the ramp
    ctx.strokeStyle = hot;
    ctx.lineWidth = 2.6;
    for (let x = 18; x < len - 10; x += 28) {
      ctx.beginPath();
      ctx.moveTo(a.x + x - 6, a.y - 7);
      ctx.lineTo(a.x + x + 3, a.y);
      ctx.lineTo(a.x + x - 6, a.y + 7);
      ctx.stroke();
    }
    neonLine(ctx, [{ x: a.x, y: a.y - width / 2 }, { x: e.x, y: e.y - width / 2 }], col, 2.6);
    neonLine(ctx, [{ x: a.x, y: a.y + width / 2 }, { x: e.x, y: e.y + width / 2 }], col, 2.6);

    // wide open funnel mouth so the ramp is easy to aim at
    const mouthPts = [];
    for (let k = 0; k <= 8; k++) {
      const t = k / 8;
      const mx = a.x - 12 + (46 + 12) * t;
      const my = a.y - width / 2 - (UPHILL_OPENING - width / 2) * Math.pow(1 - t, 1.7);
      mouthPts.push({ x: mx, y: my });
    }
    const mouthPts2 = mouthPts.map((p) => ({ x: p.x, y: a.y * 2 - p.y }));
    ctx.fillStyle = 'rgba(10,8,34,0.55)';
    ctx.beginPath();
    ctx.moveTo(mouthPts[0].x, mouthPts[0].y);
    for (const p of mouthPts) ctx.lineTo(p.x, p.y);
    for (let k = mouthPts2.length - 1; k >= 0; k--) ctx.lineTo(mouthPts2[k].x, mouthPts2[k].y);
    ctx.closePath();
    ctx.fill();
    neonLine(ctx, mouthPts, col, 2.4);
    neonLine(ctx, mouthPts2, col, 2.4);
    for (const sgn of [-1, 1]) {
      ctx.fillStyle = hot;
      ctx.beginPath();
      ctx.arc(a.x - 12, a.y + sgn * UPHILL_OPENING, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    // loop track with twin rails
    ctx.strokeStyle = 'rgba(10,8,34,0.9)';
    ctx.lineWidth = 11;
    ctx.beginPath();
    ctx.moveTo(loopPts[0].x, loopPts[0].y);
    for (let i = 1; i < loopPts.length; i++) ctx.lineTo(loopPts[i].x, loopPts[i].y);
    ctx.stroke();
    const outer = [];
    const inner = [];
    for (const p of loopPts) {
      const dx = p.x - cx;
      const dy = p.y - cy;
      const d = Math.hypot(dx, dy) || 1;
      outer.push({ x: p.x + (dx / d) * 4, y: p.y + (dy / d) * 4 });
      inner.push({ x: p.x - (dx / d) * 4, y: p.y - (dy / d) * 4 });
    }
    neonLine(ctx, outer, col, 2.2);
    neonLine(ctx, inner, col, 2.2);

    // loop hub
    ctx.fillStyle = col;
    ctx.globalAlpha = 0.24;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.2 + 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = hot;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.16, 0, Math.PI * 2);
    ctx.stroke();

    // exit lip arrow
    ctx.strokeStyle = hot;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(exit.x - 8, exit.y - 7);
    ctx.lineTo(exit.x + 1, exit.y);
    ctx.lineTo(exit.x - 8, exit.y + 7);
    ctx.stroke();

    // entry mouth
    ctx.fillStyle = '#0a1030';
    ctx.beginPath();
    ctx.arc(a.x, a.y, 5.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(a.x, a.y, 2, 0, Math.PI * 2);
    ctx.fill();
  });

  return { key, w, h, ox: -minX / w, oy: -minY / h };
}

// --- magnet crane -----------------------------------------------------------

export function makeCraneTextures(scene, b) {
  const len = b.len ?? 120;
  const color = typeof b.color === 'number' ? b.color : 0xffb31f;
  const col = hex(color);
  const hot = hex(lighten(color, 0.55));
  const baseKey = `blk-crane-base-${color}`;
  const armKey = `blk-crane-arm-${color}-${len}`;
  const bs = 64;

  bake(scene, baseKey, bs, bs, (ctx) => {
    const cx = bs / 2;
    const cy = bs / 2;
    // pedestal
    ctx.fillStyle = 'rgba(8,10,36,0.95)';
    roundRectPath(ctx, cx - 22, cy + 4, 44, 16, 6);
    ctx.fill();
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.4;
    roundRectPath(ctx, cx - 22, cy + 4, 44, 16, 6);
    ctx.stroke();
    // warning stripes
    ctx.strokeStyle = hot;
    ctx.lineWidth = 2;
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.moveTo(cx + k * 12 - 6, cy + 16);
      ctx.lineTo(cx + k * 12 + 4, cy + 6);
      ctx.stroke();
    }
    // pivot hub
    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#12142f';
    ctx.beginPath();
    ctx.arc(cx, cy, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = col;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(cx, cy, 20, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = hot;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = hot;
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();
  });

  const pad = 16;
  const aw = len + pad * 2;
  const ah = 46;
  bake(scene, armKey, aw, ah, (ctx) => {
    const y = ah / 2;
    const x0 = pad;
    const x1 = pad + len;
    // arm beam with truss braces
    ctx.strokeStyle = 'rgba(8,10,36,0.95)';
    ctx.lineWidth = 15;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 1.6;
    for (let x = x0 + 12; x < x1 - 8; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x, y - 5);
      ctx.lineTo(x + 8, y + 5);
      ctx.stroke();
    }
    neonLine(ctx, [{ x: x0, y: y - 6 }, { x: x1, y: y - 6 }], col, 2.4);
    neonLine(ctx, [{ x: x0, y: y + 6 }, { x: x1, y: y + 6 }], col, 2.4);
    // magnet head
    ctx.save();
    ctx.shadowColor = col;
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#12142f';
    ctx.beginPath();
    ctx.arc(x1, y, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = col;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(x1, y, 15, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = hot;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x1, y, 8, 0.2, Math.PI - 0.2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x1, y, 8, Math.PI + 0.2, Math.PI * 2 - 0.2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(x1, y, 2.6, 0, Math.PI * 2);
    ctx.fill();
  });

  return { baseKey, armKey, armW: aw, armH: ah, armOx: pad / aw, armOy: 0.5 };
}

// --- stainless jump ramp ---------------------------------------------------
// A brushed steel half-pipe ramp in local coordinates: the mouth at x=0, the
// riding lane toward +x and the flared launch lip at x=len.

export function makeJumpRampTexture(scene, b) {
  const { len, w } = jumpRampSize(b);
  const key = `blk-jumpr-${len}-${w}`;
  const half = w / 2;
  const minX = -20;
  const maxX = len + 22;
  const minY = -half - 18;
  const maxY = half + 18;
  const ow = maxX - minX;
  const oh = maxY - minY;

  bake(scene, key, ow, oh, (ctx) => {
    ctx.translate(-minX, -minY);

    const entryHalf = half * 0.92;
    const waistHalf = half * 0.72;
    const exitHalf = half * 0.86;
    const bodyPath = () => {
      ctx.beginPath();
      ctx.moveTo(0, -entryHalf);
      ctx.bezierCurveTo(len * 0.28, -waistHalf, len * 0.72, -waistHalf, len, -exitHalf);
      ctx.quadraticCurveTo(len + 10, -exitHalf - half * 0.04, len + 17, -exitHalf - half * 0.12);
      ctx.quadraticCurveTo(len + 20, -exitHalf + half * 0.03, len + 9, -exitHalf * 0.72);
      ctx.lineTo(len + 9, exitHalf * 0.72);
      ctx.quadraticCurveTo(len + 20, exitHalf - half * 0.03, len + 17, exitHalf + half * 0.12);
      ctx.quadraticCurveTo(len + 10, exitHalf + half * 0.04, len, exitHalf);
      ctx.bezierCurveTo(len * 0.72, waistHalf, len * 0.28, waistHalf, 0, entryHalf);
      ctx.quadraticCurveTo(-8, entryHalf, -8, entryHalf * 0.55);
      ctx.lineTo(-8, -entryHalf * 0.55);
      ctx.quadraticCurveTo(-8, -entryHalf, 0, -entryHalf);
      ctx.closePath();
    };

    // soft dark edge behind the steel plate
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = '#3f464d';
    bodyPath();
    ctx.fill();
    ctx.restore();

    // brushed steel: bright centre, darker rolled edges
    const steel = ctx.createLinearGradient(0, -half, 0, half);
    steel.addColorStop(0, '#4d545c');
    steel.addColorStop(0.1, '#8f989f');
    steel.addColorStop(0.3, '#e9eef3');
    steel.addColorStop(0.47, '#cfd7de');
    steel.addColorStop(0.62, '#f9fbfd');
    steel.addColorStop(0.82, '#9aa3ac');
    steel.addColorStop(1, '#4a5158');
    ctx.fillStyle = steel;
    bodyPath();
    ctx.fill();

    // longitudinal sheen along the ramp
    ctx.save();
    bodyPath();
    ctx.clip();
    const sheen = ctx.createLinearGradient(0, 0, len + 16, 0);
    sheen.addColorStop(0, 'rgba(255,255,255,0)');
    sheen.addColorStop(0.42, 'rgba(255,255,255,0.18)');
    sheen.addColorStop(0.68, 'rgba(255,255,255,0.42)');
    sheen.addColorStop(0.84, 'rgba(255,255,255,0.14)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(-8, -half - 2, len + 32, w + 4);
    ctx.strokeStyle = 'rgba(40,46,52,0.18)';
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 16; i++) {
      const y = -half + ((i + 0.5) / 16) * w;
      ctx.beginPath();
      ctx.moveTo(-6, y);
      ctx.lineTo(len + 18, y);
      ctx.stroke();
    }
    ctx.restore();

    // raised steel side rails
    for (const sgn of [-1, 1]) {
      const rail = () => {
        ctx.beginPath();
        ctx.moveTo(4, sgn * entryHalf * 0.84);
        ctx.bezierCurveTo(len * 0.28, sgn * waistHalf * 0.88, len * 0.72, sgn * waistHalf * 0.88, len - 4, sgn * exitHalf * 0.86);
      };
      ctx.strokeStyle = 'rgba(28,32,37,0.85)';
      ctx.lineWidth = Math.max(5, half * 0.12);
      ctx.lineCap = 'round';
      rail();
      ctx.stroke();
      ctx.strokeStyle = sgn < 0 ? '#d5dce2' : '#9aa3ab';
      ctx.lineWidth = Math.max(3, half * 0.07);
      rail();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.72)';
      ctx.lineWidth = Math.max(1, half * 0.024);
      rail();
      ctx.stroke();
      // rail end caps
      for (const [rx, ry] of [
        [4, sgn * entryHalf * 0.84],
        [len - 4, sgn * exitHalf * 0.86]
      ]) {
        const rg = ctx.createRadialGradient(rx - 1, ry - 1, 0.5, rx, ry, half * 0.1);
        rg.addColorStop(0, '#ffffff');
        rg.addColorStop(0.55, '#aeb7bf');
        rg.addColorStop(1, '#4f565e');
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(rx, ry, half * 0.08, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // outer bevel line
    ctx.strokeStyle = 'rgba(22,26,30,0.62)';
    ctx.lineWidth = 1.8;
    bodyPath();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, -entryHalf * 0.96);
    ctx.bezierCurveTo(len * 0.28, -waistHalf * 0.96, len * 0.72, -waistHalf * 0.96, len - 2, -exitHalf * 0.96);
    ctx.stroke();

    // entry flange and two corner screws
    const plate = ctx.createLinearGradient(0, half * 0.4, 0, half);
    plate.addColorStop(0, '#a7afb7');
    plate.addColorStop(0.5, '#78818a');
    plate.addColorStop(1, '#9aa3ab');
    ctx.fillStyle = plate;
    roundRectPath(ctx, -7, -half * 0.86, len * 0.14 + 11, w * 0.86, 4);
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,34,39,0.6)';
    ctx.lineWidth = 1.2;
    roundRectPath(ctx, -7, -half * 0.86, len * 0.14 + 11, w * 0.86, 4);
    ctx.stroke();
    for (const sgn of [-1, 1]) {
      const sx = 2;
      const sy = sgn * half * 0.7;
      const sr = Math.max(2.4, half * 0.12);
      const sg = ctx.createRadialGradient(sx - sr * 0.3, sy - sr * 0.35, 0.5, sx, sy, sr);
      sg.addColorStop(0, '#ffffff');
      sg.addColorStop(0.45, '#c4ccd3');
      sg.addColorStop(1, '#5b636b');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(25,28,32,0.8)';
      ctx.lineWidth = sr * 0.2;
      ctx.beginPath();
      ctx.arc(sx, sy, sr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = sr * 0.34;
      ctx.beginPath();
      ctx.moveTo(sx - sr * 0.52, sy);
      ctx.lineTo(sx + sr * 0.52, sy);
      ctx.moveTo(sx, sy - sr * 0.52);
      ctx.lineTo(sx, sy + sr * 0.52);
      ctx.stroke();
    }

    // bright launch lip at the top end
    const lip = ctx.createLinearGradient(len - 8, 0, len + 16, 0);
    lip.addColorStop(0, 'rgba(255,255,255,0.08)');
    lip.addColorStop(0.55, 'rgba(255,255,255,0.55)');
    lip.addColorStop(1, 'rgba(255,255,255,0.1)');
    ctx.save();
    bodyPath();
    ctx.clip();
    ctx.fillStyle = lip;
    ctx.fillRect(len - 8, -half * 1.06, 30, w * 1.12);
    ctx.restore();
  });

  return { key, w: ow, h: oh, ox: -minX / ow, oy: -minY / oh };
}

// --- jump ramp bullseye target ---------------------------------------------
// Chrome posts and cross bar carrying a hung red-and-cream bullseye. The baked
// texture matches the solid post capsules and target circle used by physics.

function chromeGradX(ctx, x, r) {
  const g = ctx.createLinearGradient(x - r, 0, x + r, 0);
  g.addColorStop(0, '#454c53');
  g.addColorStop(0.2, '#aeb7bf');
  g.addColorStop(0.42, '#fbfdff');
  g.addColorStop(0.62, '#b7c0c8');
  g.addColorStop(0.84, '#646c74');
  g.addColorStop(1, '#353b42');
  return g;
}

function chromeGradY(ctx, y, r) {
  const g = ctx.createLinearGradient(0, y - r, 0, y + r);
  g.addColorStop(0, '#f4f7fa');
  g.addColorStop(0.24, '#c4ccd4');
  g.addColorStop(0.52, '#8a939c');
  g.addColorStop(0.78, '#d7dee5');
  g.addColorStop(1, '#4d545c');
  return g;
}

export function makeJumpTargetTextures(scene, b) {
  const p = jumpTargetParts(b);
  const { w, h } = p;
  const key = `blk-jumpt-${Math.round(w)}`;

  bake(scene, key, w, h, (ctx) => {
    const cx = w / 2;
    const cy = h / 2;
    const postR = p.postR;
    const postTop = cy + p.postTopY;
    const postBottom = cy + p.postBottomY;
    const barY = postTop;
    const targetCx = cx;
    const targetCy = cy + p.targetY;
    const targetR = p.targetR;

    // chrome post shafts
    for (const sgn of [-1, 1]) {
      const px = cx + sgn * p.postX;
      ctx.strokeStyle = chromeGradX(ctx, px, postR);
      ctx.lineWidth = postR * 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px, postTop);
      ctx.lineTo(px, postBottom - postR * 0.5);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(20,24,28,0.35)';
      ctx.lineWidth = postR * 0.26;
      ctx.beginPath();
      ctx.moveTo(px + postR * 0.7, postTop + postR);
      ctx.lineTo(px + postR * 0.7, postBottom - postR * 0.5);
      ctx.stroke();
    }

    // top cross bar
    const barH = postR * 1.35;
    ctx.fillStyle = chromeGradY(ctx, barY, barH / 2);
    roundRectPath(ctx, cx - p.postX - postR * 1.1, barY - barH / 2, (p.postX + postR * 1.1) * 2, barH, barH * 0.3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(24,28,33,0.62)';
    ctx.lineWidth = Math.max(0.9, postR * 0.18);
    roundRectPath(ctx, cx - p.postX - postR * 1.1, barY - barH / 2, (p.postX + postR * 1.1) * 2, barH, barH * 0.3);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = Math.max(0.7, postR * 0.14);
    ctx.beginPath();
    ctx.moveTo(cx - p.postX + postR, barY - barH * 0.22);
    ctx.lineTo(cx + p.postX - postR, barY - barH * 0.22);
    ctx.stroke();

    // post mounting feet
    for (const sgn of [-1, 1]) {
      const px = cx + sgn * p.postX;
      const footW = postR * 3.4;
      const footH = postR * 1.5;
      const fy = postBottom - footH * 0.15;
      const fg = ctx.createLinearGradient(0, fy - footH / 2, 0, fy + footH / 2);
      fg.addColorStop(0, '#e5e9ed');
      fg.addColorStop(0.45, '#a4adb5');
      fg.addColorStop(1, '#5c646c');
      ctx.fillStyle = fg;
      roundRectPath(ctx, px - footW / 2, fy - footH / 2, footW, footH, footH * 0.32);
      ctx.fill();
      ctx.strokeStyle = 'rgba(26,30,35,0.68)';
      ctx.lineWidth = Math.max(0.8, postR * 0.16);
      roundRectPath(ctx, px - footW / 2, fy - footH / 2, footW, footH, footH * 0.32);
      ctx.stroke();
      // foot screw
      const sr = postR * 0.38;
      ctx.fillStyle = '#cfd6dd';
      ctx.beginPath();
      ctx.arc(px, fy + footH * 0.02, sr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(25,28,32,0.75)';
      ctx.lineWidth = sr * 0.22;
      ctx.beginPath();
      ctx.arc(px, fy + footH * 0.02, sr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(px - sr * 0.45, fy + footH * 0.02);
      ctx.lineTo(px + sr * 0.45, fy + footH * 0.02);
      ctx.moveTo(px, fy + footH * 0.02 - sr * 0.45);
      ctx.lineTo(px, fy + footH * 0.02 + sr * 0.45);
      ctx.stroke();
    }

    // centre spring bracket
    const bracketTop = barY + barH * 0.3;
    const bracketH = postR * 2.1;
    const bracketW = targetR * 1.55;
    ctx.fillStyle = chromeGradY(ctx, bracketTop + bracketH / 2, bracketH / 2);
    roundRectPath(ctx, cx - bracketW / 2, bracketTop, bracketW, bracketH, postR * 0.45);
    ctx.fill();
    ctx.strokeStyle = 'rgba(26,30,35,0.65)';
    ctx.lineWidth = Math.max(0.9, postR * 0.16);
    roundRectPath(ctx, cx - bracketW / 2, bracketTop, bracketW, bracketH, postR * 0.45);
    ctx.stroke();
    // bracket side ears and screws
    for (const sgn of [-1, 1]) {
      const ex = cx + sgn * bracketW * 0.38;
      const sr = postR * 0.33;
      ctx.fillStyle = '#d5dce2';
      ctx.beginPath();
      ctx.arc(ex, bracketTop + bracketH * 0.34, sr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(25,28,32,0.75)';
      ctx.lineWidth = sr * 0.22;
      ctx.beginPath();
      ctx.arc(ex, bracketTop + bracketH * 0.34, sr, 0, Math.PI * 2);
      ctx.stroke();
    }
    // spring coil
    const coilW = targetR * 0.78;
    const coilH = postR * 1.15;
    const coilY = bracketTop + bracketH * 0.62;
    ctx.fillStyle = '#3a4047';
    roundRectPath(ctx, cx - coilW / 2, coilY - coilH / 2, coilW, coilH, coilH * 0.3);
    ctx.fill();
    for (let i = 0; i < 10; i++) {
      const x = cx - coilW / 2 + ((i + 0.5) / 10) * coilW;
      ctx.strokeStyle = i % 2 ? 'rgba(230,235,240,0.85)' : 'rgba(140,148,156,0.75)';
      ctx.lineWidth = coilW * 0.055;
      ctx.beginPath();
      ctx.moveTo(x, coilY - coilH * 0.42);
      ctx.lineTo(x, coilY + coilH * 0.42);
      ctx.stroke();
    }

    // cream hanger plate behind the bullseye
    const plateTop = coilY + coilH * 0.2;
    const plateH = Math.max(0, targetCy - plateTop + targetR * 0.25);
    const pg = ctx.createLinearGradient(0, plateTop, 0, plateTop + plateH);
    pg.addColorStop(0, '#f6eedb');
    pg.addColorStop(0.55, '#e5dcc6');
    pg.addColorStop(1, '#c7bda6');
    ctx.fillStyle = pg;
    roundRectPath(ctx, targetCx - targetR * 0.78, plateTop, targetR * 1.56, plateH, targetR * 0.25);
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,82,66,0.5)';
    ctx.lineWidth = Math.max(0.7, postR * 0.12);
    roundRectPath(ctx, targetCx - targetR * 0.78, plateTop, targetR * 1.56, plateH, targetR * 0.25);
    ctx.stroke();

    // bullseye disc: red outer rim with alternating cream and red rings
    const drawDisc = (x, y, r, fill) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    };
    // shadow under the disc
    drawDisc(targetCx + targetR * 0.06, targetCy + targetR * 0.1, targetR * 1.04, 'rgba(0,0,0,0.35)');
    drawDisc(targetCx, targetCy, targetR, '#c51f26');
    drawDisc(targetCx, targetCy, targetR * 0.79, '#f4ebd7');
    drawDisc(targetCx, targetCy, targetR * 0.58, '#cb2027');
    drawDisc(targetCx, targetCy, targetR * 0.39, '#f4ebd7');
    drawDisc(targetCx, targetCy, targetR * 0.19, '#c51f26');
    // glossy highlight and dark rim
    const gloss = ctx.createRadialGradient(
      targetCx - targetR * 0.34,
      targetCy - targetR * 0.4,
      targetR * 0.05,
      targetCx,
      targetCy,
      targetR
    );
    gloss.addColorStop(0, 'rgba(255,255,255,0.45)');
    gloss.addColorStop(0.55, 'rgba(255,255,255,0.04)');
    gloss.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = gloss;
    ctx.beginPath();
    ctx.arc(targetCx, targetCy, targetR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(70,12,16,0.65)';
    ctx.lineWidth = Math.max(0.9, postR * 0.18);
    ctx.beginPath();
    ctx.arc(targetCx, targetCy, targetR, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = Math.max(0.7, postR * 0.12);
    ctx.beginPath();
    ctx.arc(targetCx, targetCy, targetR * 0.93, Math.PI * 1.05, Math.PI * 1.55);
    ctx.stroke();

    // chrome ball caps on the post tops
    for (const sgn of [-1, 1]) {
      const px = cx + sgn * p.postX;
      const bx = px;
      const by = barY - postR * 0.1;
      const br = postR * 1.35;
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.arc(bx + br * 0.1, by + br * 0.2, br, 0, Math.PI * 2);
      ctx.fill();
      const bg = ctx.createRadialGradient(bx - br * 0.34, by - br * 0.38, br * 0.05, bx, by, br);
      bg.addColorStop(0, '#ffffff');
      bg.addColorStop(0.25, '#e7ecf0');
      bg.addColorStop(0.58, '#aeb7bf');
      bg.addColorStop(0.85, '#687079');
      bg.addColorStop(1, '#353b42');
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(25,29,34,0.6)';
      ctx.lineWidth = Math.max(0.7, postR * 0.14);
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.ellipse(bx - br * 0.35, by - br * 0.42, br * 0.28, br * 0.16, -0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  return { key, w, h, targetY: p.targetY, targetR: p.targetR };
}

// Warm every texture a layout needs, so scene building never waits on art.
export function makeBlockTextures(scene, blocks) {
  makeSpinnerTextures(scene);
  makeTargetTexture(scene, false);
  makeTargetTexture(scene, true);
  for (const b of blocks) {
    const type = BLOCK_TYPES[b.type];
    if (!type) continue;
    if (b.type === 'custom') makeCustomTextures(scene, b);
    else if (b.type === 'sling') makeSlingTexture(scene, b);
    else if (b.type === 'targets' || b.type === 'targetsMini' || b.type === 'targetSingle') {
      const halfW = b.type === 'targetSingle' ? Math.max(24, Math.min(64, b.width ?? 44)) / 2 : b.type === 'targetsMini' ? 7 : TARGET_HALF_W;
      makeTargetTexture(scene, false, b.color ?? 0xffb31f, halfW, 'bar');
      makeTargetTexture(scene, true, b.color ?? 0xffb31f, halfW, 'bar');
    } else if (b.type === 'targetStar') {
      makeTargetTexture(scene, false, b.color ?? 0xffe066, 15, 'star');
      makeTargetTexture(scene, true, b.color ?? 0xffe066, 15, 'star');
    } else if (b.type === 'spinner') makeSpinnerTextures(scene, b.color ?? 0x4dffb8);
    else if (b.type === 'rollover') {
      makeRolloverTexture(scene, b.color, false);
      makeRolloverTexture(scene, b.color, true);
    } else if (b.type === 'guide') makeGuideTexture(scene, b);
    else if (b.type === 'ramp') makeRampTexture(scene, b);
    else if (b.type === 'jumpRamp') makeJumpRampTexture(scene, b);
    else if (b.type === 'jumpTarget') makeJumpTargetTextures(scene, b);
    else if (b.type === 'rails' || b.type === 'loopL' || b.type === 'loopR') makeRailsTexture(scene, b);
    else if (b.type === 'uphillL' || b.type === 'uphillR') makeUphillTexture(scene, b);
    else if (b.type === 'crane') makeCraneTextures(scene, b);
    else if (b.type === 'wall') makeWallTexture(scene, b);
    else if (isLightBlock(b)) makeLightTexture(scene, b);
  }
}
