// All artwork is drawn in code with the Canvas 2D API and registered as
// textures. Supersampled (2x) so it stays crisp on a phone screen.

import { TABLE, WALL_DEFS, LANE_GATE } from './table.js';
import { normalizeTableColors, colorHex, lightenColor } from './palette.js';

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

// The playfield backdrop: either the built-in neon artwork or the player's
// uploaded photo (cover-cropped into the 540 x 1920 playfield) with the neon
// walls, drain and lane marks kept on top so the table still plays clearly.
function drawBackdrop(ctx, photo, colors) {
  const theme = normalizeTableColors(colors);
  const W = TABLE.W;
  const H = TABLE.H;
  if (photo) {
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

// Returns the texture key to show now and, when a custom photo must still be
// decoded, calls onReady(key) once its texture exists.
export function applyTableBackdrop(scene, bg, onReady, colors) {
  const theme = normalizeTableColors(colors);
  const baseKey = makeTableBackdrop(scene, theme);
  if (!bg) return baseKey;

  const key = tableBgKey(bg, theme);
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
  img.src = bg;
  return baseKey;
}

export const bumperTexKey = (b) => `bumper-${b.color.toString(16)}-${b.r}`;
export const bumperTexSize = (r) => Math.ceil(r * 1.55 * 2 * 4); // texture 4x, halo to the edge

// Lighten a colour toward white, for the hot inner light of a bumper.
function lighten(color, k) {
  const r = (color >> 16) & 255;
  const g = (color >> 8) & 255;
  const b = color & 255;
  const mix = (c) => Math.round(c + (255 - c) * k);
  return (mix(r) << 16) | (mix(g) << 8) | mix(b);
}

export function makeBumperTexture(scene, b) {
  const key = bumperTexKey(b);
  const size = bumperTexSize(b.r);
  canvasOf(scene, key, size, size, (ctx) => {
    ctx.scale(4, 4);
    const c = size / 8;
    const R = b.r;
    const col = hex(b.color);
    const hot = hex(lighten(b.color, 0.62));

    // halo
    const halo = ctx.createRadialGradient(c, c, R * 0.86, c, c, R * 1.55);
    halo.addColorStop(0, col);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, size / 4, size / 4);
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
  });
  return key;
}

export function makeBumperTextures(scene, blocks) {
  for (const b of blocks) {
    if (b.type === 'bumper') makeBumperTexture(scene, b);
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
