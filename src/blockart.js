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
  TARGET_HALF_W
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
    else if (b.type === 'rails' || b.type === 'loopL' || b.type === 'loopR') makeRailsTexture(scene, b);
    else if (b.type === 'uphillL' || b.type === 'uphillR') makeUphillTexture(scene, b);
    else if (b.type === 'crane') makeCraneTextures(scene, b);
    else if (b.type === 'wall') makeWallTexture(scene, b);
    else if (b.type === 'light') makeLightTexture(scene, b);
  }
}
