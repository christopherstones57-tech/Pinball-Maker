// Extra built-in table backdrops drawn in code at playfield resolution
// (540 x 1920). They ship with the game, work in every exported game and can
// travel inside a shared table as builtin:<id> without embedding any picture.
// Each scene is painted with layered Canvas 2D gradients, silhouettes and
// glows to match the mood of its artwork: rainy neon city, moonlit gothic
// castle, sunset sphinx desert, dusty haunted arcade and a dragon over a
// mountain keep.

const W = 540;
const H = 1920;

function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function addStops(g, stops) {
  for (const [p, c] of stops) g.addColorStop(p, c);
  return g;
}

function vgrad(ctx, y0, y1, stops) {
  return addStops(ctx.createLinearGradient(0, y0, 0, y1), stops);
}

function hgrad(ctx, x0, x1, stops) {
  return addStops(ctx.createLinearGradient(x0, 0, x1, 0), stops);
}

function rgrad(ctx, x, y, r0, r1, stops) {
  return addStops(ctx.createRadialGradient(x, y, r0, x, y, r1), stops);
}

function rect(ctx, x, y, w, h, fill) {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
}

function poly(ctx, pts, fill) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
}

function ellipse(ctx, x, y, rx, ry, fill, stroke, lw) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw || 1;
    ctx.stroke();
  }
}

function glow(ctx, x, y, r, color, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = rgrad(ctx, x, y, 0, r, [
    [0, color],
    [0.45, color],
    [1, 'rgba(0,0,0,0)']
  ]);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function glowEllipse(ctx, x, y, rx, ry, color, alpha) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = rgrad(ctx, 0, 0, 0, rx, [
    [0, color],
    [0.4, color],
    [1, 'rgba(0,0,0,0)']
  ]);
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function line(ctx, x1, y1, x2, y2, style, width, cap) {
  ctx.save();
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  if (cap) ctx.lineCap = cap;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

function curve(ctx, pts, style, width, cap) {
  ctx.save();
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.lineCap = cap || 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i + 2 < pts.length; i += 3) {
    ctx.bezierCurveTo(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], pts[i + 2][0], pts[i + 2][1]);
  }
  for (let i = pts.length % 3 === 1 ? pts.length : 0; i < pts.length; i++) {
    if (i === 0) ctx.moveTo(pts[0][0], pts[0][1]);
    else ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.stroke();
  ctx.restore();
}

function nebula(ctx, rnd, n, y0, y1, colors, alpha) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * W;
    const y = y0 + rnd() * (y1 - y0);
    glow(ctx, x, y, 90 + rnd() * 150, colors[i % colors.length], alpha * (0.5 + rnd() * 0.6));
  }
}

function stars(ctx, rnd, n, y0, y1, alphaMax, color) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * W;
    const y = y0 + rnd() * (y1 - y0);
    const s = 1 + rnd() * 1.8;
    ctx.save();
    ctx.globalAlpha = 0.15 + rnd() * alphaMax;
    ctx.fillStyle = color || '#d7e6ff';
    ctx.fillRect(x, y, s, s);
    ctx.restore();
  }
}

function mistBand(ctx, y, h, color, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha;
  const g = ctx.createLinearGradient(0, y - h, 0, y + h);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.5, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, y - h, W, h * 2);
  ctx.restore();
}

function vignette(ctx, color, strength) {
  const g = ctx.createRadialGradient(W / 2, H * 0.48, 180, W / 2, H * 0.48, 1180);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.72, 'rgba(0,0,0,0)');
  g.addColorStop(1, color);
  ctx.save();
  ctx.globalAlpha = strength;
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function windowGrid(ctx, rnd, x, y, w, h, cols, rows, color, lit, litRate) {
  const cw = w / cols;
  const rh = h / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const on = rnd() < litRate;
      ctx.save();
      ctx.globalAlpha = on ? 0.55 + rnd() * 0.4 : 0.20;
      ctx.fillStyle = on ? lit : color;
      ctx.fillRect(x + c * cw + cw * 0.18, y + r * rh + rh * 0.2, Math.max(1.5, cw * 0.56), Math.max(1.5, rh * 0.52));
      ctx.restore();
    }
  }
}

function spireTower(ctx, rnd, x, top, w, baseY, edge, fillA, fillB, litRate) {
  const g = hgrad(ctx, x, x + w, [
    [0, fillA],
    [0.48, fillB],
    [1, fillA]
  ]);
  rect(ctx, x, top, w, baseY - top, g);
  if (rnd() < 0.7) rect(ctx, x + w * 0.34, top - 26, w * 0.32, 26, fillA);
  if (rnd() < 0.55) rect(ctx, x + w * 0.46, top - 62, Math.max(2, w * 0.08), 44, fillB);
  ctx.save();
  ctx.globalAlpha = 0.85;
  rect(ctx, x + w * 0.12, top + 8, 2.5, baseY - top - 24, edge);
  ctx.restore();
  windowGrid(ctx, rnd, x + 5, top + 16, w - 10, baseY - top - 34, Math.max(2, Math.round(w / 13)), Math.max(3, Math.round((baseY - top) / 17)), '#12173f', edge, litRate);
}

function neonStroke(ctx, trace, color, width, blur) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  trace(ctx);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.82)';
  ctx.lineWidth = Math.max(1, width * 0.34);
  ctx.beginPath();
  trace(ctx);
  ctx.stroke();
  ctx.restore();
}

function blossomCanopy(ctx, rnd, cx, cy, spread, count) {
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * spread;
    const x = cx + Math.cos(a) * d;
    const y = cy + Math.sin(a) * d * 0.62;
    const r = 12 + rnd() * 22;
    glow(ctx, x, y, r * 1.5, i % 4 === 0 ? '#ffd0ee' : i % 3 === 0 ? '#ff6fc4' : '#d83aa0', 0.5 + rnd() * 0.3);
  }
}

function rain(ctx, rnd, n, y0, y1, color, alphaMax) {
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const x = rnd() * (W + 60) - 10;
    const y = y0 + rnd() * (y1 - y0);
    const len = 14 + rnd() * 34;
    ctx.globalAlpha = 0.04 + rnd() * alphaMax;
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.8 + rnd() * 0.7;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - len * 0.12, y + len);
    ctx.stroke();
  }
  ctx.restore();
}

function pine(ctx, x, baseY, h, dark, mid, lit) {
  const w = h * 0.36;
  line(ctx, x - w * 0.05, baseY, x + w * 0.05, baseY, dark, Math.max(2, h * 0.06));
  for (let i = 0; i < 4; i++) {
    const t = i / 4;
    const y = baseY - h * (0.18 + t * 0.72);
    const half = w * (0.62 - t * 0.4);
    const th = h * 0.28;
    poly(ctx, [[x, y - th], [x - half, y], [x + half, y]], dark);
    if (mid) poly(ctx, [[x, y - th], [x - half * 0.3, y - th * 0.08], [x + half * 0.45, y - th * 0.06]], mid);
    if (lit && i > 0) poly(ctx, [[x, y - th], [x + half * 0.5, y - th * 0.12], [x + half, y]], lit);
  }
}

function leafSpray(ctx, rnd, x, y, spread, count, colors) {
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2;
    const d = rnd() * spread;
    const px = x + Math.cos(a) * d;
    const py = y + Math.sin(a) * d * 0.6;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rnd() * Math.PI);
    ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
    ctx.globalAlpha = 0.55 + rnd() * 0.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 4 + rnd() * 5, 1.8 + rnd() * 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function rock(ctx, x, y, w, h, top, bottom, moss) {
  const pts = [
    [x - w / 2, y + h * 0.4],
    [x - w * 0.42, y - h * 0.12],
    [x - w * 0.1, y - h * 0.5],
    [x + w * 0.22, y - h * 0.42],
    [x + w * 0.48, y + h * 0.05],
    [x + w * 0.36, y + h * 0.46],
    [x - w * 0.18, y + h * 0.52]
  ];
  poly(ctx, pts, vgrad(ctx, y - h * 0.5, y + h * 0.5, [
    [0, top],
    [1, bottom]
  ]));
  if (moss) {
    ctx.save();
    ctx.globalAlpha = 0.55;
    poly(ctx, [[x - w * 0.2, y - h * 0.42], [x + w * 0.15, y - h * 0.38], [x + w * 0.05, y - h * 0.12], [x - w * 0.26, y - h * 0.18]], moss);
    ctx.restore();
  }
}

// --- 1. Neon city in the rain -------------------------------------------

function drawCyberpunk(ctx) {
  const rnd = rng(77123);

  rect(
    ctx,
    0,
    0,
    W,
    1150,
    vgrad(ctx, 0, 1150, [
      [0, '#030817'],
      [0.22, '#07183e'],
      [0.48, '#151b58'],
      [0.72, '#401f6d'],
      [0.9, '#7a2a78'],
      [1, '#3a1756']
    ])
  );

  // storm clouds and distant lightning
  nebula(ctx, rnd, 16, 30, 520, ['#2a2a86', '#1b3c8c', '#5a2a8e'], 0.18);
  stars(ctx, rnd, 70, 0, 380, 0.5, '#bfe4ff');
  neonStroke(
    ctx,
    (c) => {
      c.moveTo(174, 44);
      c.lineTo(200, 106);
      c.lineTo(170, 120);
      c.lineTo(214, 172);
      c.lineTo(194, 190);
      c.lineTo(244, 250);
    },
    '#8af2ff',
    4.5,
    26
  );
  neonStroke(
    ctx,
    (c) => {
      c.moveTo(200, 106);
      c.lineTo(242, 90);
      c.lineTo(256, 116);
    },
    '#b9f8ff',
    2.4,
    14
  );
  neonStroke(
    ctx,
    (c) => {
      c.moveTo(214, 172);
      c.lineTo(164, 184);
      c.lineTo(152, 210);
    },
    '#b9f8ff',
    2,
    12
  );

  // far skyline
  for (let i = 0; i < 30; i++) {
    const w = 16 + rnd() * 42;
    const x = rnd() * (W + 50) - 25;
    const h = 110 + rnd() * 270;
    const y = 760 - h;
    rect(ctx, x, y, w, h + 120, vgrad(ctx, y, 780, [[0, '#211b5c'], [1, '#090c2d']]));
    for (let k = 0; k < 5; k++) {
      const wy = y + 8 + rnd() * (h - 20);
      ctx.save();
      ctx.globalAlpha = 0.4 + rnd() * 0.4;
      ctx.fillStyle = rnd() < 0.5 ? '#5fe9ff' : '#ff58b8';
      ctx.fillRect(x + 3 + rnd() * Math.max(1, w - 8), wy, 2.2, 2.8);
      ctx.restore();
    }
  }
  glow(ctx, 270, 760, 290, '#ff2e9d', 0.2);
  glow(ctx, 400, 720, 220, '#28d8ff', 0.14);

  // main tower cluster
  spireTower(ctx, rnd, 66, 280, 104, 780, '#46e8ff', '#0b1136', '#1a1e5c', 0.36);
  spireTower(ctx, rnd, 166, 340, 58, 780, '#ff51b8', '#0c1034', '#171a52', 0.34);
  spireTower(ctx, rnd, 382, 305, 72, 780, '#ff51b8', '#0b1136', '#181b56', 0.36);
  spireTower(ctx, rnd, 442, 380, 92, 780, '#46e8ff', '#0a0e30', '#171a52', 0.3);

  // central mega tower
  const towerGrad = hgrad(ctx, 236, 366, [
    [0, '#090e31'],
    [0.34, '#1c2164'],
    [0.52, '#2a2c7a'],
    [0.72, '#141a4e'],
    [1, '#090d2c']
  ]);
  rect(ctx, 236, 430, 128, 390, towerGrad);
  rect(ctx, 254, 250, 90, 190, towerGrad);
  rect(ctx, 272, 150, 54, 104, towerGrad);
  poly(ctx, [[288, 150], [299, 72], [310, 150]], '#161a50');
  rect(ctx, 297, 42, 4, 60, '#1e2362');
  windowGrid(ctx, rnd, 262, 264, 74, 158, 5, 12, '#10143e', '#ff58bd', 0.42);
  windowGrid(ctx, rnd, 246, 452, 108, 330, 7, 20, '#10143e', rnd() < 0.5 ? '#5fe9ff' : '#ff58bd', 0.34);
  ctx.save();
  ctx.shadowColor = '#ff3fb4';
  ctx.shadowBlur = 22;
  ctx.strokeStyle = '#ff45b8';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(300, 170);
  ctx.lineTo(300, 800);
  ctx.stroke();
  ctx.shadowColor = '#2ee6ff';
  ctx.strokeStyle = '#36e3ff';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(243, 450);
  ctx.lineTo(243, 700);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(357, 450);
  ctx.lineTo(357, 700);
  ctx.stroke();
  ctx.restore();

  // glowing halo ring around the central spire
  ctx.save();
  ctx.shadowColor = '#ff45b8';
  ctx.shadowBlur = 30;
  ctx.strokeStyle = '#ff49be';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.ellipse(302, 338, 180, 27, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,225,248,0.9)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.ellipse(302, 338, 180, 27, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
  glowEllipse(ctx, 302, 338, 230, 64, '#ff3fb4', 0.22);

  // elevated highway sweeping across the city
  const bridge = (yL, yM, yR, thick, color) => {
    const trace = (dy) => (c) => {
      c.moveTo(-20, yL + dy);
      c.bezierCurveTo(150, yM + dy - 26, 390, yM + dy - 12, 560, yR + dy);
    };
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#0a0d2d';
    ctx.lineWidth = thick;
    ctx.beginPath();
    trace(0)(ctx);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(92,120,220,0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    trace(-thick * 0.32)(ctx);
    ctx.stroke();
    ctx.shadowColor = color;
    ctx.shadowBlur = 18;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(3.5, thick * 0.11);
    ctx.beginPath();
    trace(thick * 0.4)(ctx);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,235,248,0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    trace(thick * 0.4)(ctx);
    ctx.stroke();
    ctx.restore();
  };
  // support columns behind the highway
  for (const sx of [60, 188, 346, 488]) {
    const topY = 600 - Math.abs(sx - 270) * 0.09;
    rect(ctx, sx - 6, topY, 12, 780 - topY, vgrad(ctx, topY, 780, [[0, '#10143c'], [1, '#070b26']]));
    rect(ctx, sx + 2, topY + 20, 2.4, 760 - topY, 'rgba(255,70,190,0.42)');
  }
  bridge(660, 560, 620, 48, '#ff3fb4');
  bridge(932, 862, 908, 20, '#2ee6ff');

  // glowing mist and street vanishing point
  mistBand(ctx, 790, 150, '#b03a9c', 0.28);
  glow(ctx, 270, 1010, 240, '#ff46b4', 0.42);
  glow(ctx, 270, 1010, 150, '#bfefff', 0.3);

  // mid-distance buildings lining the avenue
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const bw = 66 + i * 12;
      const bh = 210 - i * 22;
      const x = side < 0 ? 210 - bw - i * 14 : 330 + i * 14;
      const y = 1010 - bh;
      rect(ctx, x, y, bw, bh, vgrad(ctx, y, 1010, [[0, '#141743'], [1, '#070a26']]));
      windowGrid(ctx, rnd, x + 6, y + 12, bw - 12, bh - 30, 4, Math.round(bh / 24), '#0d1036', side < 0 ? '#ff58bd' : '#5fe9ff', 0.24);
      const edgeX = side < 0 ? x + bw - 3 : x + 3;
      rect(ctx, edgeX, y + 8, 3, bh - 22, side < 0 ? '#ff3fb4' : '#2ee6ff');
    }
  }

  // left foreground arcade tower and blossom tree
  rect(ctx, -20, 700, 212, 420, vgrad(ctx, 700, 1120, [[0, '#0c143c'], [1, '#050720']]));
  poly(ctx, [[-20, 720], [42, 676], [148, 668], [200, 712], [206, 758], [-20, 758]], '#080d2e');
  ctx.save();
  ctx.shadowColor = '#ff3fb4';
  ctx.shadowBlur = 16;
  ctx.strokeStyle = '#ff45b8';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(8, 726);
  ctx.quadraticCurveTo(110, 662, 198, 716);
  ctx.stroke();
  ctx.restore();
  windowGrid(ctx, rnd, 18, 772, 166, 178, 5, 3, '#251040', '#ff3fb4', 0.72);
  rect(ctx, 154, 720, 16, 190, vgrad(ctx, 720, 910, [[0, '#36e3ff'], [1, '#146c9e']]));
  glow(ctx, 162, 800, 40, '#36e3ff', 0.35);
  windowGrid(ctx, rnd, 26, 972, 124, 126, 3, 2, '#3a2410', '#ffb44d', 0.8);
  rect(ctx, 18, 962, 142, 8, '#ff7a2e');
  rect(ctx, 18, 1104, 146, 8, '#2ee6ff');
  curve(ctx, [[20, 760], [30, 712], [80, 678], [128, 684]], '#0c081c', 15);
  curve(ctx, [[128, 684], [170, 696], [182, 730], [146, 752]], '#0c081c', 8);
  blossomCanopy(ctx, rnd, 48, 636, 62, 46);
  blossomCanopy(ctx, rnd, 122, 662, 44, 26);

  // right foreground neon building
  rect(ctx, 420, 690, 140, 452, vgrad(ctx, 690, 1142, [[0, '#0b1238'], [1, '#050720']]));
  poly(ctx, [[410, 728], [470, 678], [560, 690], [560, 760], [410, 760]], '#070c2c');
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.shadowColor = '#2ee6ff';
    ctx.shadowBlur = 14;
    rect(ctx, 446 + i * 24, 748, 10, 150, '#2ee6ff');
    ctx.restore();
  }
  windowGrid(ctx, rnd, 436, 930, 96, 140, 3, 4, '#0b153a', '#36e3ff', 0.55);
  rect(ctx, 422, 1094, 128, 7, '#ff3fb4');
  curve(ctx, [[520, 990], [506, 930], [468, 892], [436, 878]], '#0c081c', 12);
  blossomCanopy(ctx, rnd, 492, 872, 56, 44);
  blossomCanopy(ctx, rnd, 448, 900, 34, 18);

  // wet street running to the horizon
  rect(
    ctx,
    0,
    1010,
    W,
    H - 1010,
    vgrad(ctx, 1010, H, [
      [0, '#2a1650'],
      [0.18, '#11102f'],
      [0.55, '#090a22'],
      [1, '#040515']
    ])
  );
  poly(ctx, [[0, 1360], [270, 1010], [0, 1010]], 'rgba(24,18,54,0.8)');
  poly(ctx, [[W, 1360], [270, 1010], [W, 1010]], 'rgba(20,16,48,0.8)');
  curve(ctx, [[270, 1010], [180, 1120], [70, 1230], [0, 1340]], 'rgba(120,160,255,0.22)', 2);
  curve(ctx, [[270, 1010], [360, 1120], [470, 1230], [540, 1340]], 'rgba(255,80,190,0.22)', 2);

  // reflections of neon signs on the wet road
  const reflect = (x, y0, y1, w, color, alpha) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = vgrad(ctx, y0, y1, [
      [0, color],
      [0.45, color],
      [1, 'rgba(0,0,0,0)']
    ]);
    ctx.beginPath();
    ctx.moveTo(x - w * 0.28, y0);
    ctx.lineTo(x + w * 0.28, y0);
    ctx.lineTo(x + w * 0.5, (y0 + y1) / 2);
    ctx.lineTo(x + w * 0.22, y1);
    ctx.lineTo(x - w * 0.22, y1);
    ctx.lineTo(x - w * 0.5, (y0 + y1) / 2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  reflect(270, 1020, 1760, 80, '#ff45b8', 0.35);
  reflect(270, 1030, 1420, 32, '#dff8ff', 0.3);
  for (let i = 0; i < 22; i++) {
    const x = 30 + rnd() * 480;
    const y0 = 1040 + rnd() * 260;
    const len = 170 + rnd() * 520;
    reflect(x, y0, Math.min(H, y0 + len), 20 + rnd() * 70, i % 3 === 0 ? '#2ee6ff' : i % 3 === 1 ? '#ff3fb4' : '#a45cff', 0.14 + rnd() * 0.18);
  }
  ctx.restore();

  // puddles and rain rings on the lower street
  for (let i = 0; i < 18; i++) {
    const x = 60 + rnd() * 420;
    const y = 1380 + rnd() * 470;
    const rx = 18 + rnd() * 34;
    const ry = rx * 0.22;
    const col = i % 2 ? 'rgba(120,238,255,' : 'rgba(255,95,195,';
    ctx.save();
    ctx.globalAlpha = 0.18 + rnd() * 0.2;
    ellipse(ctx, x, y, rx, ry, null, col + '0.9)', 1.4);
    ctx.globalAlpha *= 0.7;
    ellipse(ctx, x, y, rx * 0.62, ry * 0.62, null, col + '0.8)', 1);
    ctx.globalAlpha *= 0.7;
    ellipse(ctx, x, y, rx * 0.3, ry * 0.3, null, col + '0.7)', 1);
    ctx.restore();
  }
  for (let i = 0; i < 9; i++) {
    const x = 50 + rnd() * 440;
    const y = 1250 + rnd() * 560;
    glowEllipse(ctx, x, y, 46 + rnd() * 40, 14 + rnd() * 8, i % 2 ? '#2ee6ff' : '#ff3fb4', 0.16);
  }
  // sidewalk kerb glints
  line(ctx, 0, 1358, 270, 1012, 'rgba(255,90,195,0.4)', 2.2);
  line(ctx, 540, 1358, 270, 1012, 'rgba(60,225,255,0.4)', 2.2);

  // rain over the whole scene
  rain(ctx, rnd, 170, 0, H, '#c8ecff', 0.16);
  mistBand(ctx, 1230, 130, '#30245e', 0.22);
  glow(ctx, 270, 1010, 110, '#ffe3f7', 0.45);
  vignette(ctx, '#02030f', 0.62);
}

// --- 2. Haunted castle under the full moon ------------------------------

function deadBranch(ctx, x, y, angle, len, width, depth, rnd, color) {
  if (depth <= 0 || len < 8) return;
  const x2 = x + Math.cos(angle) * len;
  const y2 = y + Math.sin(angle) * len;
  const mx = (x + x2) / 2 + Math.cos(angle + 1.2) * len * 0.1;
  const my = (y + y2) / 2 + Math.sin(angle + 1.2) * len * 0.1;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(mx, my, x2, y2);
  ctx.stroke();
  ctx.restore();
  const n = rnd() < 0.65 ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const na = angle + (rnd() - 0.5) * 1.25 + (i - (n - 1) / 2) * 0.42;
    deadBranch(ctx, x2, y2, na, len * (0.58 + rnd() * 0.18), Math.max(1.2, width * 0.62), depth - 1, rnd, color);
  }
}

function drawGothic(ctx) {
  const rnd = rng(41318);

  rect(
    ctx,
    0,
    0,
    W,
    1100,
    vgrad(ctx, 0, 1100, [
      [0, '#100a22'],
      [0.28, '#22143f'],
      [0.55, '#39225e'],
      [0.78, '#2b3157'],
      [1, '#142a3a']
    ])
  );
  nebula(ctx, rnd, 16, 40, 700, ['#5a3a8e', '#3a2c78', '#6a3f7e'], 0.2);
  stars(ctx, rnd, 90, 0, 520, 0.55, '#e6dcff');

  // full moon with craters and halo
  glow(ctx, 372, 262, 250, '#a8f2df', 0.28);
  glow(ctx, 372, 262, 160, '#d6fff0', 0.35);
  const moon = ctx.createRadialGradient(338, 226, 12, 372, 262, 128);
  addStops(moon, [
    [0, '#fbfff4'],
    [0.45, '#d7f5e8'],
    [0.8, '#8fc8bd'],
    [1, '#4d8a8e']
  ]);
  ellipse(ctx, 372, 262, 122, 122, moon);
  for (let i = 0; i < 16; i++) {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * 92;
    const cx = 372 + Math.cos(a) * d;
    const cy = 262 + Math.sin(a) * d;
    const cr = 5 + rnd() * 20;
    ctx.save();
    ctx.globalAlpha = 0.10 + rnd() * 0.16;
    ellipse(ctx, cx, cy, cr, cr * (0.55 + rnd() * 0.4), '#3c7a78');
    ctx.restore();
  }
  ctx.save();
  ctx.globalAlpha = 0.3;
  ellipse(ctx, 300, 200, 90, 26, '#b8e6dc');
  ctx.restore();

  // thin clouds drifting over the moon
  for (let i = 0; i < 7; i++) {
    const y = 160 + rnd() * 260;
    glowEllipse(ctx, 120 + rnd() * 360, y, 130 + rnd() * 80, 22 + rnd() * 12, '#4b3b7a', 0.4);
  }

  // bats crossing the moon
  const bat = (x, y, s) => {
    ctx.save();
    ctx.fillStyle = '#0a0916';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x - s * 0.7, y - s * 0.75, x - s * 1.4, y - s * 0.12);
    ctx.quadraticCurveTo(x - s * 0.85, y - s * 0.28, x - s * 0.5, y + s * 0.18);
    ctx.quadraticCurveTo(x - s * 0.2, y - s * 0.14, x, y + s * 0.34);
    ctx.quadraticCurveTo(x + s * 0.2, y - s * 0.14, x + s * 0.5, y + s * 0.18);
    ctx.quadraticCurveTo(x + s * 0.85, y - s * 0.28, x + s * 1.4, y - s * 0.12);
    ctx.quadraticCurveTo(x + s * 0.7, y - s * 0.75, x, y);
    ctx.fill();
    ctx.restore();
  };
  bat(408, 220, 24);
  bat(458, 186, 14);
  bat(342, 340, 11);

  // distant misty cliffs
  poly(ctx, [[0, 760], [80, 700], [170, 730], [280, 690], [380, 730], [470, 700], [540, 750], [540, 1000], [0, 1000]], '#1a1b38');
  mistBand(ctx, 800, 130, '#6a7fa4', 0.24);

  // castle hill and gothic castle
  poly(ctx, [[18, 880], [62, 760], [120, 706], [190, 682], [300, 668], [372, 690], [430, 726], [492, 792], [540, 850], [540, 990], [0, 990]], vgrad(ctx, 668, 990, [[0, '#232746'], [1, '#0d1120']]));
  leafSpray(ctx, rnd, 90, 800, 80, 40, ['#20342f', '#2d4b3c', '#182a26']);
  leafSpray(ctx, rnd, 450, 800, 70, 30, ['#1c2a34', '#253b46', '#17222c']);

  const stone = vgrad(ctx, 300, 660, [[0, '#2b3249'], [0.5, '#1d2337'], [1, '#111524']]);
  const stoneLight = '#343d58';
  const roof = vgrad(ctx, 230, 480, [[0, '#2b2342'], [1, '#151326']]);

  // castle towers and keep
  rect(ctx, 288, 298, 54, 220, stone);
  poly(ctx, [[278, 304], [315, 226], [352, 304]], roof);
  line(ctx, 315, 226, 315, 200, '#1c1a30', 3);
  rect(ctx, 140, 382, 48, 240, stone);
  poly(ctx, [[132, 388], [164, 306], [196, 388]], roof);
  rect(ctx, 108, 492, 34, 150, stone);
  poly(ctx, [[102, 496], [125, 440], [148, 496]], roof);
  rect(ctx, 340, 428, 38, 222, stone);
  poly(ctx, [[334, 432], [359, 370], [384, 432]], roof);
  rect(ctx, 176, 446, 158, 224, stone);
  poly(ctx, [[168, 452], [212, 384], [255, 444], [302, 378], [348, 452]], roof);
  // battlements and stone lines
  for (const tx of [288, 140, 108, 340, 176, 312]) {
    for (let k = 0; k < 4; k++) rect(ctx, tx + k * 9, 442, 6, 9, stoneLight);
  }
  ctx.save();
  ctx.globalAlpha = 0.35;
  for (let y = 470; y < 660; y += 22) line(ctx, 182, y, 330, y, '#0a0d1a', 1.2);
  for (const x of [212, 256, 300]) line(ctx, x, 452, x, 660, '#0a0d1a', 1.2);
  ctx.restore();

  // glowing gothic windows and the great arched doorway
  const litWindow = (x, y, w, h, pointed) => {
    ctx.save();
    ctx.shadowColor = '#ffb347';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#ffc05c';
    ctx.beginPath();
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, y + w);
    if (pointed) {
      ctx.quadraticCurveTo(x, y, x + w / 2, y - w * 0.32);
      ctx.quadraticCurveTo(x + w, y, x + w, y + w);
    } else {
      ctx.arc(x + w / 2, y + w, w / 2, Math.PI, 0);
    }
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(40,20,10,0.8)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + w / 2, y - w * 0.22);
    ctx.lineTo(x + w / 2, y + h);
    ctx.moveTo(x, y + w + 4);
    ctx.lineTo(x + w, y + w + 4);
    ctx.stroke();
    ctx.restore();
  };
  litWindow(236, 482, 34, 78, true);
  litWindow(202, 510, 16, 38, true);
  litWindow(286, 514, 14, 34, true);
  litWindow(304, 350, 20, 58, true);
  litWindow(152, 424, 17, 42, true);
  litWindow(116, 526, 14, 32, true);
  litWindow(350, 476, 15, 40, true);
  ctx.save();
  ctx.shadowColor = '#ff9a3c';
  ctx.shadowBlur = 20;
  ctx.fillStyle = '#ffb045';
  ctx.beginPath();
  ctx.moveTo(264, 660);
  ctx.lineTo(264, 622);
  ctx.quadraticCurveTo(264, 598, 281, 588);
  ctx.quadraticCurveTo(298, 598, 298, 622);
  ctx.lineTo(298, 660);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(30,16,10,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(281, 590);
  ctx.lineTo(281, 660);
  ctx.stroke();
  ctx.restore();
  glow(ctx, 281, 626, 70, '#ff9a3c', 0.28);

  // hillside steps leading down from the door
  for (let i = 0; i < 17; i++) {
    const sx = 278 + i * 6.4;
    const sy = 664 + i * 9.4;
    const sw = 44 + i * 1.8;
    rect(ctx, sx - sw / 2, sy, sw, 7, vgrad(ctx, sy, sy + 7, [[0, '#3d4660'], [1, '#1a1e30']]));
    rect(ctx, sx - sw / 2, sy, sw, 1.4, 'rgba(160,195,190,0.3)');
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const sx = 278 + i * 27 + side * (36 + i * 7);
      const sy = 668 + i * 34;
      rect(ctx, sx - 5, sy - 20, 10, 26, '#1c2134');
      rect(ctx, sx - 7, sy - 24, 14, 6, '#2c334c');
    }
  }

  mistBand(ctx, 880, 140, '#7d9ab0', 0.28);
  mistBand(ctx, 1010, 120, '#6c8fa3', 0.22);

  // gnarled dead tree reaching in from the top left
  const branchColor = '#0a0815';
  curve(ctx, [[-10, 900], [40, 780], [58, 680], [112, 620]], branchColor, 34);
  curve(ctx, [[58, 680], [96, 600], [60, 520], [30, 440]], branchColor, 20);
  curve(ctx, [[112, 620], [118, 520], [86, 420], [44, 320]], branchColor, 22);
  curve(ctx, [[84, 410], [120, 300], [188, 236], [248, 160]], branchColor, 15);
  curve(ctx, [[116, 340], [160, 250], [212, 210], [286, 186]], branchColor, 12);
  curve(ctx, [[44, 320], [30, 220], [72, 140], [110, 60]], branchColor, 13);
  curve(ctx, [[72, 140], [126, 110], [170, 64], [202, 40]], branchColor, 8);
  deadBranch(ctx, 110, 62, -0.25, 92, 7, 4, rnd, branchColor);
  deadBranch(ctx, 248, 160, -0.55, 82, 7, 4, rnd, branchColor);
  deadBranch(ctx, 286, 186, 0.1, 74, 6, 4, rnd, branchColor);
  deadBranch(ctx, 202, 40, -0.9, 66, 5, 3, rnd, branchColor);
  deadBranch(ctx, 30, 444, -1.1, 70, 8, 4, rnd, branchColor);
  // hanging moss
  ctx.save();
  ctx.strokeStyle = 'rgba(78,112,108,0.5)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 22; i++) {
    const x = 30 + rnd() * 260;
    const y = 50 + rnd() * 230;
    const len = 16 + rnd() * 40;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 4, y + len * 0.5, x - 2, y + len);
    ctx.stroke();
  }
  ctx.restore();

  // gnarled branches on the right
  curve(ctx, [[550, 640], [514, 540], [472, 466], [430, 420]], branchColor, 15);
  curve(ctx, [[514, 540], [468, 550], [420, 524], [388, 492]], branchColor, 8);
  curve(ctx, [[472, 466], [480, 400], [450, 346], [414, 314]], branchColor, 9);
  deadBranch(ctx, 430, 420, -0.4, 54, 4, 3, rnd, branchColor);

  // towering stone arch bridge across the misty stream
  const bridgeTop = 1032;
  rect(ctx, 0, bridgeTop, W, 196, vgrad(ctx, bridgeTop, bridgeTop + 196, [[0, '#303a4d'], [0.35, '#222a3a'], [1, '#101622']]));
  // deck parapet
  rect(ctx, 0, bridgeTop - 16, W, 22, vgrad(ctx, bridgeTop - 16, bridgeTop + 6, [[0, '#3b465c'], [1, '#1b2130']]));
  for (let x = 18; x < W; x += 58) {
    rect(ctx, x, bridgeTop - 28, 22, 16, '#2d3648');
    rect(ctx, x + 2, bridgeTop - 31, 18, 5, '#42506a');
  }
  // stone courses
  ctx.save();
  ctx.globalAlpha = 0.35;
  for (let y = bridgeTop + 16; y < bridgeTop + 190; y += 24) {
    line(ctx, 0, y, W, y, '#0a0e18', 1.4);
    for (let x = (y % 48) * 0.5; x < W; x += 56) line(ctx, x, y, x, y + 24, '#0a0e18', 1.2);
  }
  ctx.restore();
  // arch opening with moonlit mist beyond
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(154, bridgeTop + 196);
  ctx.lineTo(154, bridgeTop + 126);
  ctx.arc(270, bridgeTop + 126, 116, Math.PI, 0);
  ctx.lineTo(386, bridgeTop + 196);
  ctx.closePath();
  ctx.fillStyle = vgrad(ctx, bridgeTop + 66, bridgeTop + 196, [[0, '#9fe0d4'], [0.45, '#3d7f85'], [1, '#102f3c']]);
  ctx.fill();
  ctx.strokeStyle = 'rgba(210,250,240,0.35)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
  glow(ctx, 270, bridgeTop + 150, 130, '#7fe6d6', 0.22);
  // moss on the bridge
  leafSpray(ctx, rnd, 70, bridgeTop + 20, 60, 34, ['#1d3b34', '#285046', '#162c28']);
  leafSpray(ctx, rnd, 470, bridgeTop + 40, 60, 30, ['#1d3b34', '#285046', '#162c28']);
  leafSpray(ctx, rnd, 270, bridgeTop + 12, 90, 26, ['#1a302c', '#22423a']);

  // misty stream winding from the arch to the bottom
  ctx.beginPath();
  ctx.moveTo(224, 1228);
  ctx.bezierCurveTo(176, 1330, 150, 1430, 168, 1540);
  ctx.bezierCurveTo(182, 1640, 132, 1760, 178, H + 10);
  ctx.lineTo(424, H + 10);
  ctx.bezierCurveTo(410, 1770, 398, 1650, 378, 1540);
  ctx.bezierCurveTo(354, 1430, 330, 1320, 316, 1228);
  ctx.closePath();
  ctx.fillStyle = vgrad(ctx, 1228, H, [
    [0, '#2a6a6a'],
    [0.3, '#154448'],
    [0.7, '#0c2c33'],
    [1, '#07181f']
  ]);
  ctx.fill();
  // moonlit water shimmer
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 40; i++) {
    const t = rnd();
    const y = 1250 + t * 640;
    const cx = 270 + Math.sin(t * 5) * 36 + (rnd() - 0.5) * 90;
    const w = 12 + rnd() * 54;
    ctx.globalAlpha = 0.05 + rnd() * 0.16;
    ellipse(ctx, cx, y, w, 2.2 + rnd() * 2, i % 3 === 0 ? '#d8fff2' : '#68d6c8');
  }
  for (let i = 0; i < 16; i++) {
    const y = 1300 + i * 34;
    ctx.globalAlpha = 0.13 - i * 0.004;
    ellipse(ctx, 268 + Math.sin(i * 0.8) * 18, y, 24 + i * 1.4, 4, '#e2fff6');
  }
  ctx.restore();

  // rocky mossy banks
  poly(ctx, [[0, 1230], [170, 1210], [196, 1330], [154, 1480], [188, 1640], [140, 1780], [178, H], [0, H]], vgrad(ctx, 1230, H, [[0, '#162622'], [1, '#09110f']]));
  poly(ctx, [[540, 1220], [360, 1210], [392, 1330], [420, 1480], [360, 1640], [430, 1800], [420, H], [540, H]], vgrad(ctx, 1220, H, [[0, '#152320'], [1, '#08100e']]));
  leafSpray(ctx, rnd, 70, 1320, 100, 80, ['#1f3b2d', '#2d523c', '#182c22']);
  leafSpray(ctx, rnd, 470, 1340, 100, 80, ['#1e382c', '#294c39', '#17291f']);

  // boulders in and along the water
  const boulders = [
    [130, 1420, 96, 74],
    [422, 1460, 110, 78],
    [96, 1640, 130, 92],
    [452, 1600, 128, 90],
    [206, 1740, 84, 52],
    [332, 1770, 98, 56],
    [150, 1860, 140, 80],
    [408, 1840, 150, 84]
  ];
  for (const [x, y, w, h] of boulders) rock(ctx, x, y, w, h, '#3a4a48', '#141d20', '#3e6044');

  // red-leaved bushes
  leafSpray(ctx, rnd, 74, 1230, 80, 60, ['#7a2334', '#9c2f3f', '#571a2a']);
  leafSpray(ctx, rnd, 468, 1250, 70, 50, ['#6e2130', '#932b3b', '#4c1726']);
  leafSpray(ctx, rnd, 118, 1560, 56, 34, ['#742436', '#952c3d']);
  leafSpray(ctx, rnd, 462, 1680, 54, 34, ['#6e2232', '#8f2c3c']);
  leafSpray(ctx, rnd, 104, 1830, 50, 28, ['#652133', '#832a3a']);

  // dead branches on the left and right mid ground
  curve(ctx, [[-10, 1500], [44, 1420], [86, 1350], [140, 1300]], branchColor, 14);
  curve(ctx, [[44, 1420], [80, 1440], [122, 1408], [152, 1372]], branchColor, 6);
  curve(ctx, [[86, 1350], [64, 1300], [82, 1240], [110, 1214]], branchColor, 7);
  curve(ctx, [[550, 1330], [498, 1250], [456, 1220], [418, 1200]], branchColor, 12);
  curve(ctx, [[498, 1250], [466, 1190], [470, 1140], [452, 1104]], branchColor, 6);

  mistBand(ctx, 1180, 90, '#8ed6cc', 0.16);
  mistBand(ctx, 1500, 100, '#5f9e9e', 0.14);
  mistBand(ctx, 1780, 90, '#406e78', 0.16);
  glow(ctx, 372, 262, 130, '#d6fff0', 0.14);
  vignette(ctx, '#070512', 0.65);
}

// --- 3. Sunset sphinx and desert dunes ----------------------------------

function drawPalm(ctx, rnd, x, baseY, h, lean) {
  const topX = x + lean;
  const topY = baseY - h;
  curve(ctx, [[x, baseY], [x + lean * 0.3, baseY - h * 0.4], [x + lean * 0.7, baseY - h * 0.75], [topX, topY]], '#3a2615', Math.max(6, h * 0.065));
  ctx.save();
  ctx.strokeStyle = '#7a5a30';
  ctx.lineWidth = 1.6;
  for (let i = 1; i < 8; i++) {
    const t = i / 8;
    const px = x + lean * t * t;
    const py = baseY - h * t;
    line(ctx, px - 5, py, px + 5, py - 3, 'rgba(150,110,60,0.55)', 1.4);
  }
  ctx.restore();
  const fronds = 9;
  for (let i = 0; i < fronds; i++) {
    const a = -Math.PI * 0.95 + (i / (fronds - 1)) * Math.PI * 0.9 + (rnd() - 0.5) * 0.16;
    const fl = h * (0.38 + rnd() * 0.16);
    const ex = topX + Math.cos(a) * fl;
    const ey = topY + Math.sin(a) * fl * 0.72 + fl * 0.28;
    const mx = topX + Math.cos(a) * fl * 0.5;
    const my = topY + Math.sin(a) * fl * 0.5 - fl * 0.16;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = i % 3 === 0 ? '#6f7a2e' : '#3e4a1c';
    ctx.lineWidth = Math.max(4, h * 0.045);
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.quadraticCurveTo(mx, my, ex, ey);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(210,170,72,0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(topX, topY);
    ctx.quadraticCurveTo(mx, my - 2, ex, ey);
    ctx.stroke();
    ctx.restore();
  }
  contextDots(ctx, rnd, topX, topY + 8, 12, 14, ['#7a5a20', '#4d3a16']);
}

function contextDots(ctx, rnd, x, y, spread, count, colors) {
  for (let i = 0; i < count; i++) {
    ctx.save();
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
    ctx.beginPath();
    ctx.arc(x + (rnd() - 0.5) * spread, y + (rnd() - 0.5) * spread * 0.7, 2 + rnd() * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawSphinx(ctx) {
  const rnd = rng(55021);

  rect(
    ctx,
    0,
    0,
    W,
    860,
    vgrad(ctx, 0, 860, [
      [0, '#2a060d'],
      [0.22, '#5a0d12'],
      [0.48, '#9c1c13'],
      [0.72, '#e04b1c'],
      [0.9, '#ff8b28'],
      [1, '#ffc566']
    ])
  );
  // dark sunset cloud bands
  for (let i = 0; i < 16; i++) {
    const y = 30 + rnd() * 360;
    const x = rnd() * W;
    glowEllipse(ctx, x, y, 120 + rnd() * 150, 14 + rnd() * 26, i % 3 === 0 ? '#5e1018' : '#7a1817', 0.42);
  }
  stars(ctx, rnd, 40, 0, 160, 0.3, '#ffd0a0');

  // sun and haze
  glow(ctx, 372, 306, 190, '#ffcf5a', 0.34);
  const sun = rgrad(ctx, 360, 290, 8, 78, [
    [0, '#fff8c8'],
    [0.55, '#ffe066'],
    [1, '#ff9e24']
  ]);
  ellipse(ctx, 372, 306, 76, 76, sun);

  // distant pyramids
  poly(ctx, [[308, 452], [422, 300], [542, 452]], vgrad(ctx, 300, 452, [[0, '#f0a24a'], [1, '#b35822']]));
  poly(ctx, [[422, 300], [542, 452], [452, 452]], 'rgba(92,36,12,0.34)');
  poly(ctx, [[236, 470], [326, 368], [430, 470]], vgrad(ctx, 368, 470, [[0, '#e08a3c'], [1, '#a54e1d']]));
  poly(ctx, [[326, 368], [430, 470], [352, 470]], 'rgba(92,36,12,0.3)');
  for (let i = 0; i < 20; i++) {
    line(ctx, 426 + i * 5, 310 + i * 6, 426 + i * 5 + 70, 310 + i * 6 + 12, 'rgba(120,50,18,0.22)', 1);
  }
  glow(ctx, 415, 452, 160, '#ffbf5c', 0.2);

  // far dunes behind the oasis
  ctx.beginPath();
  ctx.moveTo(0, 690);
  ctx.bezierCurveTo(110, 650, 180, 668, 270, 692);
  ctx.bezierCurveTo(360, 716, 450, 672, 540, 690);
  ctx.lineTo(540, 880);
  ctx.lineTo(0, 880);
  ctx.closePath();
  ctx.fillStyle = vgrad(ctx, 650, 880, [[0, '#e29644'], [0.55, '#c97a32'], [1, '#a45a22']]);
  ctx.fill();

  // sphinx slab of carved stone behind its shoulder
  rect(ctx, -10, 190, 92, 480, vgrad(ctx, 190, 670, [[0, '#d18b47'], [0.6, '#a96730'], [1, '#7b451f']]));
  rect(ctx, -10, 190, 92, 14, '#e8b06a');
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.strokeStyle = '#5f3214';
  ctx.lineWidth = 2.2;
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 2; col++) {
      const gx = 12 + col * 38;
      const gy = 226 + row * 36;
      if ((row + col) % 3 === 0) {
        ellipse(ctx, gx, gy, 8, 10, null, '#5f3214', 2);
        line(ctx, gx, gy - 5, gx, gy + 12, '#5f3214', 2);
      } else if ((row + col) % 3 === 1) {
        line(ctx, gx - 10, gy, gx + 10, gy, '#5f3214', 2.4);
        line(ctx, gx, gy - 12, gx, gy + 12, '#5f3214', 2.4);
        line(ctx, gx - 8, gy - 8, gx + 8, gy + 8, '#5f3214', 1.8);
      } else {
        ctx.beginPath();
        ctx.moveTo(gx - 10, gy + 10);
        ctx.quadraticCurveTo(gx - 2, gy - 14, gx + 12, gy - 2);
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  // great sphinx: haunch, body, front paws
  const sand = hgrad(ctx, 0, 360, [
    [0, '#8b4c21'],
    [0.35, '#c47c3c'],
    [0.72, '#e8aa60'],
    [0.9, '#ffd08c'],
    [1, '#c07a3a']
  ]);
  ctx.beginPath();
  ctx.moveTo(12, 654);
  ctx.lineTo(6, 470);
  ctx.bezierCurveTo(12, 392, 62, 342, 138, 344);
  ctx.bezierCurveTo(188, 346, 218, 388, 228, 446);
  ctx.lineTo(320, 534);
  ctx.lineTo(340, 602);
  ctx.lineTo(334, 654);
  ctx.closePath();
  ctx.fillStyle = sand;
  ctx.fill();
  // front legs stretched forward on the sand
  ctx.beginPath();
  ctx.moveTo(172, 562);
  ctx.quadraticCurveTo(246, 542, 320, 566);
  ctx.quadraticCurveTo(356, 580, 352, 616);
  ctx.lineTo(346, 654);
  ctx.lineTo(160, 654);
  ctx.closePath();
  ctx.fillStyle = hgrad(ctx, 160, 352, [[0, '#7e431d'], [0.55, '#c98040'], [0.88, '#f1b66d'], [1, '#b97032']]);
  ctx.fill();
  ctx.save();
  ctx.globalAlpha = 0.6;
  for (const tx of [316, 334]) {
    ctx.beginPath();
    ctx.moveTo(tx, 590);
    ctx.quadraticCurveTo(tx + 10, 614, tx, 646);
    ctx.strokeStyle = '#6b3816';
    ctx.lineWidth = 2.4;
    ctx.stroke();
  }
  ctx.restore();

  // carved chest panel and worn body lines
  ctx.save();
  ctx.globalAlpha = 0.5;
  poly(ctx, [[74, 404], [116, 396], [122, 592], [82, 602]], 'rgba(92,46,18,0.45)');
  ctx.strokeStyle = '#6a3816';
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const gy = 430 + i * 26;
    ellipse(ctx, 98, gy, 7, 8, null, '#633414', 1.8);
    line(ctx, 82, gy + 10, 114, gy + 10, '#633414', 1.6);
  }
  curve(ctx, [[32, 560], [90, 540], [150, 556], [194, 592]], 'rgba(100,52,20,0.55)', 2);
  curve(ctx, [[30, 480], [80, 456], [150, 462], [210, 500]], 'rgba(100,52,20,0.35)', 2);
  ctx.restore();

  // head with striped nemes headdress and pharaoh profile facing the sun
  const headdress = vgrad(ctx, 126, 400, [[0, '#d99a52'], [0.5, '#b27036'], [1, '#7d4720']]);
  ctx.beginPath();
  ctx.moveTo(112, 172);
  ctx.bezierCurveTo(150, 126, 210, 124, 232, 158);
  ctx.lineTo(236, 250);
  ctx.lineTo(204, 268);
  ctx.lineTo(196, 388);
  ctx.lineTo(100, 380);
  ctx.lineTo(86, 300);
  ctx.closePath();
  ctx.fillStyle = headdress;
  ctx.fill();
  // nemes stripes
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.strokeStyle = '#4f2a12';
  ctx.lineWidth = 4;
  for (let i = 0; i < 9; i++) {
    ctx.beginPath();
    ctx.moveTo(102 + i * 4, 178 + i * 4);
    ctx.quadraticCurveTo(150 + i * 3, 206 + i * 5, 196 - i * 2, 230 + i * 8);
    ctx.stroke();
  }
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(104 + i * 3, 316 + i * 9);
    ctx.quadraticCurveTo(150, 330 + i * 9, 198 - i * 2, 314 + i * 8);
    ctx.stroke();
  }
  ctx.restore();
  // brow band and uraeus cobra
  ctx.beginPath();
  ctx.moveTo(116, 166);
  ctx.quadraticCurveTo(172, 132, 230, 160);
  ctx.lineTo(230, 182);
  ctx.quadraticCurveTo(172, 154, 114, 188);
  ctx.closePath();
  ctx.fillStyle = '#e8b25f';
  ctx.fill();
  ctx.save();
  ctx.strokeStyle = '#5a3014';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(207, 152, 8, 12, -0.2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(212, 162);
  ctx.quadraticCurveTo(224, 148, 218, 136);
  ctx.stroke();
  ctx.restore();

  // face in profile
  const faceGrad = hgrad(ctx, 184, 254, [[0, '#b87438'], [0.45, '#e1a45c'], [0.86, '#ffd190'], [1, '#d18c44']]);
  ctx.beginPath();
  ctx.moveTo(182, 198);
  ctx.bezierCurveTo(196, 178, 228, 178, 238, 198);
  ctx.lineTo(244, 214);
  ctx.quadraticCurveTo(258, 230, 258, 244);
  ctx.lineTo(246, 250);
  ctx.lineTo(252, 260);
  ctx.quadraticCurveTo(250, 268, 240, 269);
  ctx.quadraticCurveTo(244, 280, 232, 285);
  ctx.quadraticCurveTo(222, 304, 200, 302);
  ctx.quadraticCurveTo(180, 292, 178, 262);
  ctx.closePath();
  ctx.fillStyle = faceGrad;
  ctx.fill();
  // eye, brow and mouth lines
  ctx.save();
  ctx.strokeStyle = '#4f2a12';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(202, 214);
  ctx.quadraticCurveTo(216, 208, 232, 216);
  ctx.stroke();
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(208, 228);
  ctx.quadraticCurveTo(220, 222, 232, 228);
  ctx.quadraticCurveTo(220, 236, 208, 228);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(230, 260);
  ctx.quadraticCurveTo(242, 260, 249, 262);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(218, 272);
  ctx.quadraticCurveTo(228, 278, 237, 276);
  ctx.stroke();
  ctx.restore();
  // ear and cheek plane
  ctx.save();
  ctx.globalAlpha = 0.6;
  ellipse(ctx, 190, 238, 9, 14, '#9e612e');
  ellipse(ctx, 202, 264, 10, 16, 'rgba(255,210,140,0.35)');
  ctx.restore();

  // oasis pool and palms at the middle distance
  glow(ctx, 300, 800, 190, '#ffbb5c', 0.22);
  ellipse(ctx, 300, 812, 168, 34, vgrad(ctx, 778, 846, [[0, '#63381e'], [0.36, '#2e4b42'], [0.7, '#1d4a4f'], [1, '#1a3a3c']]));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 12; i++) {
    ellipse(ctx, 356 + Math.sin(i * 1.4) * 12, 790 + i * 4.6, 16 + i * 2.6, 2.2, 'rgba(255,205,110,0.5)');
  }
  ctx.restore();
  for (const i of [0, 1, 2]) {
    leafSpray(ctx, rnd, 110 + i * 26, 760 + i * 10, 38, 20, ['#31502a', '#456a32', '#223e22']);
    leafSpray(ctx, rnd, 440 + i * 22, 758 + i * 8, 36, 18, ['#31502a', '#456a32', '#223e22']);
  }
  const palms = [
    [86, 792, 232, 28],
    [152, 772, 188, -18],
    [230, 764, 148, 14],
    [322, 758, 136, -12],
    [408, 782, 214, -34],
    [486, 806, 176, -16]
  ];
  for (let i = 0; i < palms.length; i++) {
    drawPalm(ctx, rnd, palms[i][0], palms[i][1], palms[i][2], palms[i][3]);
  }
  for (let i = 0; i < 16; i++) {
    rock(ctx, 70 + rnd() * 420, 802 + rnd() * 26, 18 + rnd() * 34, 10 + rnd() * 18, '#8b5a2e', '#4d2c14', null);
  }
  // small ruined pillars behind the palms
  for (const [px, py, ph] of [[344, 690, 58], [370, 704, 42], [396, 690, 50], [290, 700, 38]]) {
    rect(ctx, px, py, 15, ph, vgrad(ctx, py, py + ph, [[0, '#d9a05a'], [1, '#8e5729']]));
    rect(ctx, px - 3, py - 5, 21, 7, '#e6b36d');
  }

  // rolling foreground dunes
  const dune = (y, amp, phase, top, mid, bottom, crestColor) => {
    ctx.beginPath();
    ctx.moveTo(-20, H + 20);
    ctx.lineTo(-20, y + Math.sin(phase) * amp);
    ctx.bezierCurveTo(120, y - amp, 190, y + amp * 1.4, 300, y + amp * 0.25);
    ctx.bezierCurveTo(400, y - amp * 0.8, 470, y + amp * 0.6, 560, y - amp * 0.35);
    ctx.lineTo(560, H + 20);
    ctx.closePath();
    ctx.fillStyle = vgrad(ctx, y - amp, y + 520, [[0, top], [0.35, mid], [1, bottom]]);
    ctx.fill();
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = crestColor;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-20, y + Math.sin(phase) * amp);
    ctx.bezierCurveTo(120, y - amp, 190, y + amp * 1.4, 300, y + amp * 0.25);
    ctx.bezierCurveTo(400, y - amp * 0.8, 470, y + amp * 0.6, 560, y - amp * 0.35);
    ctx.stroke();
    ctx.restore();
  };
  dune(880, 48, 0.6, '#de8a3c', '#bc6729', '#8e461a', 'rgba(255,203,120,0.65)');
  dune(1040, 64, 2.4, '#d67e33', '#b35d23', '#7d3c15', 'rgba(255,195,110,0.55)');
  dune(1250, 82, 4.1, '#cb732d', '#a4511e', '#6e3212', 'rgba(255,185,98,0.5)');
  dune(1500, 96, 1.2, '#bf6827', '#93461a', '#5c2810', 'rgba(255,176,88,0.45)');
  dune(1770, 110, 3.4, '#b35f23', '#874018', '#4f2210', 'rgba(255,166,80,0.42)');

  // scattered rocks and ripples
  for (let i = 0; i < 22; i++) {
    const y = 920 + rnd() * 820;
    rock(ctx, 30 + rnd() * 480, y, 16 + rnd() * 46, 10 + rnd() * 26, '#a3622e', '#5c3116', null);
  }
  ctx.save();
  ctx.globalAlpha = 0.28;
  ctx.strokeStyle = '#ffcd88';
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 12; i++) {
    ctx.beginPath();
    ctx.moveTo(300 + i * 15, 1790 + i * 8);
    ctx.quadraticCurveTo(420 + i * 8, 1730 + i * 16, 540, 1740 + i * 18);
    ctx.stroke();
  }
  ctx.restore();
  for (let i = 0; i < 5; i++) {
    glowEllipse(ctx, 60 + rnd() * 420, 1140 + rnd() * 560, 140, 30, '#ffb85c', 0.12);
  }
  mistBand(ctx, 700, 60, '#ffc06a', 0.2);
  vignette(ctx, '#2a0a06', 0.5);
}

// --- 4. Dusty abandoned arcade ------------------------------------------

function drawOwlish(ctx, rnd) {
  const bronze = hgrad(ctx, 86, 208, [[0, '#4b331d'], [0.4, '#9c7742'], [0.7, '#d6ad66'], [1, '#5d4227']]);
  // body and head
  ellipse(ctx, 148, 394, 62, 80, bronze);
  ellipse(ctx, 148, 304, 52, 45, bronze);
  // ear tufts
  poly(ctx, [[104, 278], [118, 238], [136, 272]], '#8b6a3c');
  poly(ctx, [[160, 272], [178, 238], [192, 278]], '#8b6a3c');
  // folded wings
  ctx.save();
  ctx.strokeStyle = '#3b2a18';
  ctx.lineWidth = 3;
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(98 + i * 4, 352 + i * 8);
    ctx.quadraticCurveTo(80 + i * 2, 390 + i * 8, 96 + i * 5, 426 + i * 6);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(198 - i * 4, 352 + i * 8);
    ctx.quadraticCurveTo(216 - i * 2, 390 + i * 8, 200 - i * 5, 426 + i * 6);
    ctx.stroke();
  }
  ctx.restore();
  // feather plates on the breast
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 3 - (row % 2); col++) {
      const fx = 122 + col * 26 + (row % 2) * 12;
      const fy = 342 + row * 23;
      ctx.beginPath();
      ctx.arc(fx, fy, 12, 0.15, Math.PI - 0.15);
      ctx.strokeStyle = 'rgba(45,29,14,0.75)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(fx, fy + 2, 11, 0.2, Math.PI - 0.2);
      ctx.strokeStyle = 'rgba(240,205,140,0.5)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
  }
  // glowing mismatched eyes (amber left, cyan right)
  for (const side of [-1, 1]) {
    const ex = 148 + side * 22;
    const ey = 300;
    ellipse(ctx, ex, ey, 21, 21, '#1a1009', '#c9a25e', 3);
    ctx.save();
    ctx.shadowColor = side < 0 ? '#ffb02e' : '#5ff2ff';
    ctx.shadowBlur = 16;
    ellipse(ctx, ex, ey, 13, 13, side < 0 ? '#ffd35e' : '#a8fbff');
    ctx.restore();
    ellipse(ctx, ex, ey, 4.5, 11, '#160c06');
    ellipse(ctx, ex - 4, ey - 5, 3, 3, 'rgba(255,255,255,0.8)');
  }
  // beak and brow plates
  poly(ctx, [[136, 316], [160, 316], [148, 340]], '#c9973f');
  poly(ctx, [[144, 320], [153, 320], [148, 338]], '#f1c66e');
  ctx.save();
  ctx.strokeStyle = '#e6ba72';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(104, 276);
  ctx.quadraticCurveTo(126, 294, 143, 282);
  ctx.moveTo(153, 282);
  ctx.quadraticCurveTo(172, 294, 192, 276);
  ctx.stroke();
  ctx.restore();
  // chest medallion
  ellipse(ctx, 148, 392, 15, 15, '#2e2012', '#cba35e', 3);
  ellipse(ctx, 148, 392, 6, 6, '#e8c471');
  // mechanical legs and clawed feet
  for (const lx of [128, 168]) {
    rect(ctx, lx - 4, 462, 8, 54, '#6e5330');
    ellipse(ctx, lx, 488, 8, 8, '#c79e5a', '#3a2915', 2);
    for (let t = -1; t <= 1; t++) {
      curve(ctx, [[lx, 514], [lx + t * 12, 522], [lx + t * 16, 532]], '#b68c4d', 5);
    }
  }
}

function drawDeerDoll(ctx, rnd) {
  // branching antlers
  const antler = (x, y, dir) => {
    ctx.save();
    ctx.strokeStyle = '#b89658';
    ctx.lineCap = 'round';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + dir * 12, y - 46, x + dir * 8, y - 86);
    ctx.stroke();
    ctx.lineWidth = 3;
    for (let i = 0; i < 3; i++) {
      const t = 0.25 + i * 0.25;
      const bx = x + dir * 12 * t + dir * 4;
      const by = y - 86 * t;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.quadraticCurveTo(bx + dir * 20, by - 10, bx + dir * 24, by - 28);
      ctx.stroke();
    }
    ctx.restore();
  };
  antler(286, 292, -1);
  antler(300, 292, 1);
  // body resting on the stage
  ctx.beginPath();
  ctx.moveTo(246, 472);
  ctx.bezierCurveTo(252, 420, 308, 396, 350, 430);
  ctx.bezierCurveTo(368, 446, 368, 494, 340, 512);
  ctx.lineTo(262, 518);
  ctx.bezierCurveTo(242, 512, 240, 488, 246, 472);
  ctx.closePath();
  ctx.fillStyle = hgrad(ctx, 240, 370, [[0, '#cfc8b8'], [0.55, '#eee9dc'], [1, '#8f8c83']]);
  ctx.fill();
  // folded legs
  curve(ctx, [[260, 506], [242, 516], [230, 530], [238, 542]], '#dcd6c8', 12);
  curve(ctx, [[296, 512], [286, 532], [274, 544], [258, 540]], '#d2ccbe', 11);
  curve(ctx, [[252, 462], [264, 492], [280, 502], [298, 494]], '#b6b1a6', 3);
  // neck
  ctx.beginPath();
  ctx.moveTo(274, 420);
  ctx.quadraticCurveTo(264, 358, 282, 330);
  ctx.lineTo(308, 330);
  ctx.quadraticCurveTo(318, 380, 316, 432);
  ctx.closePath();
  ctx.fillStyle = hgrad(ctx, 262, 318, [[0, '#b9b4a8'], [0.55, '#ece7da'], [1, '#9c988e']]);
  ctx.fill();
  // head and ears
  ctx.save();
  ctx.translate(294, 318);
  ctx.rotate(-0.12);
  ellipse(ctx, 0, 0, 26, 31, hgrad(ctx, -26, 26, [[0, '#c3beb2'], [0.5, '#f0ebdf'], [1, '#a09c92']]));
  poly(ctx, [[-18, -20], [-42, -38], [-26, -8]], '#d9d4c8');
  poly(ctx, [[18, -20], [42, -38], [26, -8]], '#d9d4c8');
  ellipse(ctx, -9, -2, 4, 6, '#1a1410');
  ellipse(ctx, 11, -2, 4, 6, '#1a1410');
  ellipse(ctx, -10, -4, 1.4, 2, 'rgba(255,255,255,0.7)');
  ellipse(ctx, 10, -4, 1.4, 2, 'rgba(255,255,255,0.7)');
  ellipse(ctx, 2, 12, 5, 4, '#3a2c26');
  ctx.restore();
  // floral garland collar and painted wreath
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * Math.PI * 2;
    const fx = 294 + Math.cos(a) * 24;
    const fy = 368 + Math.sin(a) * 13;
    const cols = ['#b23a45', '#3d7a6b', '#d9b25a', '#7d3a55', '#e6e0d2'];
    ellipse(ctx, fx, fy, 5.5, 5.5, cols[i % cols.length]);
  }
  for (const [fx, fy, col] of [[278, 306, '#3d7a6b'], [310, 304, '#b23a45'], [294, 288, '#d9b25a']]) {
    ellipse(ctx, fx, fy, 4.5, 4.5, col);
  }
  // painted saddle cloth on the back
  poly(ctx, [[318, 444], [356, 440], [348, 484], [312, 490]], '#2c4c48');
  ctx.save();
  ctx.strokeStyle = '#c9a45c';
  ctx.lineWidth = 2;
  line(ctx, 320, 450, 352, 446, '#c9a45c', 2);
  ellipse(ctx, 334, 466, 8, 8, null, '#c9a45c', 2);
  ctx.restore();
  // mechanical joints
  for (const [jx, jy] of [[252, 468], [342, 470], [292, 352]]) {
    ellipse(ctx, jx, jy, 6, 6, '#8a857a', '#3a342c', 2);
  }
  // faint cracks
  ctx.save();
  ctx.globalAlpha = 0.4;
  ctx.strokeStyle = '#5a554c';
  ctx.lineWidth = 1.2;
  curve(ctx, [[300, 440], [310, 460], [298, 476], [306, 492]], '#5a554c', 1.2);
  curve(ctx, [[272, 480], [288, 486], [278, 500], [292, 508]], '#5a554c', 1.2);
  ctx.restore();
}

function drawArcade(ctx) {
  const rnd = rng(99231);

  rect(ctx, 0, 0, W, H, vgrad(ctx, 0, H, [[0, '#18070f'], [0.32, '#2a0b14'], [0.68, '#16070d'], [1, '#090409']]));

  // stage alcove curtain
  rect(ctx, 46, 55, 448, 490, vgrad(ctx, 55, 545, [[0, '#101a2c'], [0.55, '#162238'], [1, '#0a0e1c']]));
  for (let i = 0; i < 10; i++) {
    const x = 62 + i * 44;
    line(ctx, x, 68, x + Math.sin(i * 1.7) * 8, 530, i % 2 === 0 ? 'rgba(42,58,84,0.5)' : 'rgba(6,8,16,0.45)', 5);
  }
  // star appliqués on the backdrop
  for (const [sx, sy, sr] of [[96, 158, 10], [430, 140, 9], [458, 332, 8], [80, 360, 8], [402, 214, 6]]) {
    ctx.save();
    ctx.fillStyle = 'rgba(197,157,79,0.6)';
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 === 0 ? sr : sr * 0.42;
      const px = sx + Math.cos(a) * rr;
      const py = sy + Math.sin(a) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // spotlight beams
  const beam = (x0, x1, y1, color, alpha) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = vgrad(ctx, 55, y1, [[0, color], [1, 'rgba(0,0,0,0)']]);
    ctx.beginPath();
    ctx.moveTo(x0 - 9, 58);
    ctx.lineTo(x0 + 9, 58);
    ctx.lineTo(x1 + 86, y1);
    ctx.lineTo(x1 - 86, y1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };
  beam(172, 158, 520, '#cfe4ff', 0.17);
  beam(260, 292, 520, '#8fd8ff', 0.15);
  beam(360, 376, 520, '#ffd2c2', 0.12);
  for (const lx of [160, 258, 368]) {
    ellipse(ctx, lx, 58, 15, 8, '#0a0810');
    ellipse(ctx, lx, 62, 8, 5, 'rgba(255,240,210,0.8)');
  }

  // stage floor and painted stars
  ctx.beginPath();
  ctx.moveTo(42, 512);
  ctx.quadraticCurveTo(270, 574, 498, 512);
  ctx.lineTo(486, 566);
  ctx.quadraticCurveTo(270, 632, 54, 566);
  ctx.closePath();
  ctx.fillStyle = vgrad(ctx, 512, 632, [[0, '#4c1e26'], [0.5, '#2e1018'], [1, '#190810']]);
  ctx.fill();
  ctx.save();
  ctx.strokeStyle = '#c49a54';
  ctx.globalAlpha = 0.65;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(52, 520);
  ctx.quadraticCurveTo(270, 580, 488, 520);
  ctx.stroke();
  ctx.restore();
  for (let i = 0; i < 5; i++) {
    const sx = 108 + i * 82;
    const sy = 548 + Math.sin((i + 1) * 0.9) * 14;
    ctx.save();
    ctx.fillStyle = 'rgba(194,151,78,0.5)';
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 5;
      const rr = k % 2 === 0 ? 11 : 4.6;
      const px = sx + Math.cos(a) * rr;
      const py = sy + Math.sin(a) * rr;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // fringed stage skirt
  for (let i = 0; i < 16; i++) {
    const x = 64 + i * 28;
    poly(ctx, [[x, 574], [x + 24, 568], [x + 12, 610]], i % 2 ? '#3a121a' : '#2a0b13');
    line(ctx, x + 12, 606, x + 12, 618, '#b38b4a', 2);
  }

  // mechanical owl and deer doll on the stage
  drawOwlish(ctx, rnd);
  drawDeerDoll(ctx, rnd);
  // black cat silhouette on the right of the stage
  ctx.save();
  ctx.fillStyle = '#07060b';
  ctx.beginPath();
  ctx.moveTo(452, 512);
  ctx.quadraticCurveTo(438, 448, 456, 392);
  ctx.quadraticCurveTo(444, 358, 452, 342);
  ctx.lineTo(458, 356);
  ctx.lineTo(470, 342);
  ctx.lineTo(474, 362);
  ctx.quadraticCurveTo(486, 398, 478, 434);
  ctx.quadraticCurveTo(500, 452, 494, 512);
  ctx.closePath();
  ctx.fill();
  curve(ctx, [[492, 496], [514, 484], [512, 444], [494, 448]], '#07060b', 8);
  ctx.restore();
  glow(ctx, 461, 386, 12, '#ffe36e', 0.6);
  glow(ctx, 476, 386, 12, '#ffe36e', 0.6);
  ellipse(ctx, 461, 386, 2.8, 3.8, '#ffe36e');
  ellipse(ctx, 476, 386, 2.8, 3.8, '#ffe36e');

  // velvet curtains framing the stage
  const drapes = (side) => {
    ctx.save();
    ctx.beginPath();
    if (side < 0) {
      ctx.moveTo(0, 0);
      ctx.lineTo(118, 0);
      ctx.quadraticCurveTo(92, 60, 70, 130);
      ctx.quadraticCurveTo(82, 270, 62, 390);
      ctx.quadraticCurveTo(74, 470, 46, 566);
      ctx.lineTo(0, 590);
    } else {
      ctx.moveTo(W, 0);
      ctx.lineTo(W - 116, 0);
      ctx.quadraticCurveTo(W - 88, 62, W - 68, 132);
      ctx.quadraticCurveTo(W - 80, 272, W - 62, 392);
      ctx.quadraticCurveTo(W - 72, 472, W - 44, 566);
      ctx.lineTo(W, 590);
    }
    ctx.closePath();
    ctx.fillStyle = vgrad(ctx, 0, 590, [[0, '#5e1423'], [0.45, '#7b1d2d'], [1, '#360a15']]);
    ctx.fill();
    ctx.strokeStyle = 'rgba(30,5,10,0.6)';
    ctx.lineWidth = 4;
    for (let i = 0; i < 4; i++) {
      const off = side < 0 ? 18 + i * 22 : W - 18 - i * 22;
      ctx.beginPath();
      ctx.moveTo(off, 10);
      ctx.quadraticCurveTo(off + side * -10, 280, off + side * -12, 560);
      ctx.stroke();
    }
    ctx.restore();
  };
  drapes(-1);
  drapes(1);
  // gold tie-backs
  for (const side of [-1, 1]) {
    const tx = side < 0 ? 54 : W - 54;
    ctx.save();
    ctx.strokeStyle = '#c49a54';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(tx, 392, 22, 8, side < 0 ? 0.35 : -0.35, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  // scalloped valance across the top with gold fringe
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(W, 62);
  for (let i = 4; i >= 0; i--) {
    const x1 = (i + 1) * (W / 5);
    const x0 = i * (W / 5);
    ctx.quadraticCurveTo((x0 + x1) / 2, 118 + (i % 2) * 14, x0, 62);
  }
  ctx.closePath();
  ctx.fillStyle = vgrad(ctx, 0, 116, [[0, '#701a2b'], [0.55, '#4b101c'], [1, '#28070f']]);
  ctx.fill();
  ctx.save();
  ctx.strokeStyle = 'rgba(20,4,8,0.55)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 5; i++) {
    const cx = (i + 0.5) * (W / 5);
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath();
      ctx.moveTo(cx + k * 12, 6);
      ctx.quadraticCurveTo(cx + k * 17, 56, cx + k * 13, 98);
      ctx.stroke();
    }
  }
  ctx.restore();
  for (let i = 0; i <= 10; i++) {
    const fx = i * (W / 10);
    const fy = 104 - Math.abs((i % 2.5) - 1.25) * 9;
    line(ctx, fx, fy, fx, fy + 11, '#c49a54', 2.4);
  }
  line(ctx, 0, 62, W, 62, 'rgba(196,154,84,0.35)', 2);

  // arcade hall floor: checker tiles in perspective
  const vpY = 690;
  const rows = 12;
  const yAt = (i) => vpY + (H + 40 - vpY) * Math.pow(i / rows, 2.1);
  const cellW = (y) => 20 + (y - vpY) * 0.082;
  for (let i = 0; i < rows; i++) {
    const y0 = yAt(i);
    const y1 = yAt(i + 1);
    const w0 = cellW(y0);
    const w1 = cellW(y1);
    for (let k = -7; k < 7; k++) {
      const xa0 = 270 + k * w0;
      const xb0 = 270 + (k + 1) * w0;
      const xa1 = 270 + k * w1;
      const xb1 = 270 + (k + 1) * w1;
      const light = (i + k + 20) % 2 === 0;
      poly(
        ctx,
        [[xa0, y0], [xb0, y0], [xb1, y1], [xa1, y1]],
        light ? '#3c1a24' : '#231019'
      );
    }
  }
  ctx.save();
  ctx.globalAlpha = 0.22;
  ctx.fillStyle = hgrad(ctx, 0, W, [[0, '#7a1a2a'], [0.35, '#2a0c14'], [0.65, '#16243e'], [1, '#101a30']]);
  ctx.fillRect(0, 610, W, H - 610);
  ctx.restore();
  // back wall strip and doorway behind the hall
  rect(ctx, 0, 590, W, 150, vgrad(ctx, 590, 740, [[0, '#1d0a12'], [1, '#0d050a']]));
  glow(ctx, 270, 700, 130, '#394d7a', 0.28);
  rect(ctx, 224, 616, 92, 120, vgrad(ctx, 616, 736, [[0, '#060a12'], [1, '#0d1624']]));
  rect(ctx, 228, 616, 4, 120, '#6b2030');
  rect(ctx, 308, 616, 4, 120, '#6b2030');
  // carpet runner down the centre
  ctx.save();
  ctx.globalAlpha = 0.55;
  poly(ctx, [[228, 740], [312, 740], [382, H], [158, H]], vgrad(ctx, 740, H, [[0, '#3b1018'], [0.45, '#571823'], [1, '#2a0b12']]));
  ctx.restore();
  line(ctx, 228, 740, 158, H, 'rgba(196,154,84,0.35)', 2);
  line(ctx, 312, 740, 382, H, 'rgba(196,154,84,0.35)', 2);

  // arcade cabinets along both walls
  const cabinet = (x, y, w, h, screenCol, flip) => {
    const s = flip ? -1 : 1;
    rect(ctx, x, y, w, h, vgrad(ctx, y, y + h, [[0, '#4b1a23'], [0.55, '#2c0e15'], [1, '#14060b']]));
    rect(ctx, flip ? x : x - 8, y + 6, 8, h - 6, '#1a0810');
    rect(ctx, x + 4, y + 6, w - 8, h * 0.16, '#1d0a12');
    // glowing marquee
    ctx.save();
    ctx.shadowColor = screenCol;
    ctx.shadowBlur = 14;
    rect(ctx, x + w * 0.15, y + h * 0.05, w * 0.7, h * 0.09, screenCol);
    ctx.restore();
    // screen
    rect(ctx, x + w * 0.16, y + h * 0.2, w * 0.68, h * 0.3, vgrad(ctx, y + h * 0.2, y + h * 0.5, [[0, '#0a1220'], [1, screenCol]]));
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = '#04070e';
    ctx.lineWidth = 1.5;
    for (let k = 1; k < 5; k++) line(ctx, x + w * 0.16, y + h * (0.2 + k * 0.06), x + w * 0.84, y + h * (0.2 + k * 0.06), '#04070e', 1.2);
    ctx.restore();
    // control deck and buttons
    poly(ctx, [[x, y + h * 0.56], [x + w, y + h * 0.54], [x + w + 4 * s, y + h * 0.64], [x, y + h * 0.65]], '#2a0c14');
    for (let k = 0; k < 3; k++) {
      ellipse(ctx, x + w * (0.3 + k * 0.2), y + h * 0.59, 4, 4, ['#ff5b5b', '#ffd35e', '#5ff2ff'][k]);
    }
    line(ctx, x + w * 0.2, y + h * 0.6, x + w * 0.2, y + h * 0.54, '#d9d6d0', 3);
    rect(ctx, x + 5, y + h * 0.68, w - 10, h * 0.26, '#12060c');
    ctx.save();
    ctx.globalAlpha = 0.5;
    line(ctx, x + w * 0.5, y + h * 0.7, x + w * 0.5, y + h * 0.92, '#401820', 5);
    ctx.restore();
  };
  cabinet(18, 790, 84, 190, '#7fe6ff', false);
  cabinet(38, 704, 66, 150, '#ff7777', false);
  cabinet(W - 98, 792, 82, 190, '#ff8b8b', true);
  cabinet(W - 102, 706, 64, 150, '#7fe6ff', true);
  // purple kick glow on the left wall
  ctx.save();
  ctx.shadowColor = '#ff3f6c';
  ctx.shadowBlur = 18;
  ctx.strokeStyle = '#ff4a72';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 742);
  ctx.quadraticCurveTo(52, 756, 108, 792);
  ctx.stroke();
  ctx.restore();

  // party table, hat and floating balloons on the right
  for (const [bx, by, col] of [[438, 642, '#b99b5c'], [466, 664, '#9a3f4d'], [452, 690, '#3e5c5c']]) {
    ellipse(ctx, bx, by, 21, 26, col);
    ellipse(ctx, bx - 6, by - 8, 6, 8, 'rgba(255,255,255,0.25)');
    line(ctx, bx, by + 26, 430, 902, 'rgba(40,26,24,0.7)', 1.2);
  }
  ellipse(ctx, 424, 902, 60, 16, vgrad(ctx, 886, 918, [[0, '#3a1820'], [1, '#1b0a10']]));
  rect(ctx, 418, 908, 12, 86, '#1f0c12');
  ellipse(ctx, 424, 996, 38, 10, '#17090f');
  poly(ctx, [[398, 898], [404, 846], [432, 898]], '#b23a45');
  line(ctx, 409, 866, 424, 894, '#eadfc8', 3);
  line(ctx, 418, 888, 414, 874, '#eadfc8', 2);
  // chairs around the table
  for (const [cx, cy] of [[376, 936], [478, 944]]) {
    rect(ctx, cx - 16, cy - 26, 32, 58, '#33111b');
    ellipse(ctx, cx, cy - 26, 16, 7, '#5a1a27');
  }

  // foreground worn red booths
  const booth = (x, y, w, h, flip) => {
    ctx.save();
    rect(ctx, x, y, w, h, vgrad(ctx, y, y + h, [[0, '#5e1824'], [0.5, '#41101a'], [1, '#21080f']]));
    ellipse(ctx, x + w * 0.5, y, w * 0.5, 24, '#6d1d2b');
    rect(ctx, x + (flip ? 0 : 12), y + h * 0.36, w - 12, h * 0.32, '#4f1420');
    ellipse(ctx, x + (flip ? 4 : w - 4), y + h * 0.5, 22, 46, '#641b29');
    ctx.save();
    ctx.strokeStyle = 'rgba(20,4,8,0.65)';
    ctx.lineWidth = 3;
    for (let k = 1; k < 4; k++) line(ctx, x + k * (w / 4), y + 20, x + k * (w / 4) - 6, y + h - 12, 'rgba(20,4,8,0.5)', 3);
    ctx.restore();
    // torn seam patch
    ctx.save();
    poly(ctx, [[x + w * 0.28, y + h * 0.62], [x + w * 0.45, y + h * 0.58], [x + w * 0.4, y + h * 0.74], [x + w * 0.26, y + h * 0.7]], 'rgba(92,72,50,0.75)');
    ctx.restore();
    ctx.restore();
  };
  booth(-8, 1360, 120, 300, false);
  booth(W - 112, 1230, 120, 320, true);

  // tipped paper cup and spilled soda
  ctx.save();
  ctx.translate(366, 1300);
  ctx.rotate(0.95);
  ctx.beginPath();
  ctx.moveTo(-15, -20);
  ctx.lineTo(15, -20);
  ctx.lineTo(11, 22);
  ctx.lineTo(-11, 22);
  ctx.closePath();
  ctx.fillStyle = '#d9c9b4';
  ctx.fill();
  ctx.fillStyle = '#a8323f';
  ctx.beginPath();
  ctx.moveTo(-14, -6);
  ctx.lineTo(14, -6);
  ctx.lineTo(12, 8);
  ctx.lineTo(-12, 8);
  ctx.closePath();
  ctx.fill();
  ellipse(ctx, 0, -20, 15, 5, '#3a1816');
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = 0.65;
  ellipse(ctx, 398, 1322, 34, 16, '#3a1b18');
  ellipse(ctx, 420, 1336, 22, 8, '#24100f');
  ctx.restore();

  // scattered stars and streamers on the floor
  for (let i = 0; i < 24; i++) {
    const sx = 40 + rnd() * 460;
    const sy = 780 + rnd() * 1020;
    ctx.save();
    ctx.globalAlpha = 0.25 + rnd() * 0.4;
    ctx.fillStyle = i % 3 === 0 ? '#c9a45c' : i % 3 === 1 ? '#9c2c3c' : '#5f9ea0';
    ctx.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = -Math.PI / 2 + (k * Math.PI) / 5;
      const rr = k % 2 === 0 ? 5 + rnd() * 3 : 2.2;
      const px = sx + Math.cos(a) * rr;
      const py = sy + Math.sin(a) * rr;
      if (k === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.save();
  ctx.strokeStyle = 'rgba(160,60,74,0.45)';
  ctx.lineWidth = 2.4;
  for (let i = 0; i < 6; i++) {
    const sx = 80 + rnd() * 380;
    const sy = 1250 + rnd() * 420;
    curve(ctx, [[sx, sy], [sx + 30, sy - 20], [sx + 46, sy + 18], [sx + 74, sy + 4]], 'rgba(160,60,74,0.45)', 2.4);
  }
  ctx.restore();

  // dim drifting dust and colored pools
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  glow(ctx, 90, 1110, 260, '#a02a3c', 0.18);
  glow(ctx, 270, 1180, 220, '#3e6b9c', 0.16);
  glow(ctx, 450, 1410, 190, '#6d2434', 0.12);
  ctx.restore();
  for (let i = 0; i < 40; i++) {
    ctx.save();
    ctx.globalAlpha = 0.08 + rnd() * 0.16;
    ctx.fillStyle = '#ffe9c9';
    ctx.fillRect(rnd() * W, 100 + rnd() * 1400, 2, 2);
    ctx.restore();
  }
  vignette(ctx, '#050208', 0.68);
}

// --- 5. Dragon above the mountain keep ----------------------------------

function drawDragon(ctx) {
  const rnd = rng(31837);

  rect(
    ctx,
    0,
    0,
    W,
    1050,
    vgrad(ctx, 0, 1050, [
      [0, '#2c2148'],
      [0.22, '#5a2f58'],
      [0.45, '#a3484b'],
      [0.68, '#e8783a'],
      [0.86, '#ffb250'],
      [1, '#ffd88a']
    ])
  );
  // sunset clouds
  for (let i = 0; i < 22; i++) {
    const y = 40 + rnd() * 480;
    const x = rnd() * W;
    glowEllipse(ctx, x, y, 120 + rnd() * 130, 18 + rnd() * 30, i % 3 === 0 ? '#ff9a5c' : i % 3 === 1 ? '#b84a6a' : '#6e3a74', 0.35);
  }
  // sun low on the right
  glow(ctx, 432, 318, 190, '#ffdd88', 0.4);
  ellipse(ctx, 432, 318, 52, 52, rgrad(ctx, 420, 304, 5, 60, [[0, '#fffbe0'], [0.55, '#ffe07a'], [1, '#ff9f35']]));
  // distant snowy peaks
  poly(ctx, [[250, 520], [320, 398], [352, 452], [392, 410], [470, 540]], vgrad(ctx, 398, 540, [[0, '#8e7a88'], [0.45, '#5a566c'], [1, '#3a3a52']]));
  poly(ctx, [[320, 398], [352, 452], [336, 466], [304, 450]], 'rgba(255,240,220,0.72)');
  poly(ctx, [[392, 410], [420, 450], [400, 460], [378, 442]], 'rgba(255,238,210,0.65)');
  poly(ctx, [[40, 560], [120, 470], [166, 520], [212, 486], [280, 570]], vgrad(ctx, 470, 570, [[0, '#6a5c72'], [1, '#36364c']]));
  poly(ctx, [[120, 470], [146, 508], [128, 518], [106, 504]], 'rgba(255,235,210,0.55)');

  // dragon wings (drawn behind the body)
  const membrane = (pts, bonePts, tipPts, lit) => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    ctx.closePath();
    ctx.fillStyle = lit
      ? vgrad(ctx, 50, 420, [[0, '#9fc46e'], [0.45, '#3f7f55'], [1, '#193a2e']])
      : vgrad(ctx, 100, 420, [[0, '#7da35c'], [0.5, '#2f6647'], [1, '#16302a']]);
    ctx.globalAlpha = 0.94;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.save();
    ctx.strokeStyle = '#12281f';
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    for (const tip of tipPts) {
      ctx.beginPath();
      ctx.moveTo(bonePts[bonePts.length - 1][0], bonePts[bonePts.length - 1][1]);
      ctx.lineTo(tip[0], tip[1]);
      ctx.stroke();
    }
    ctx.strokeStyle = '#1b3d2e';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(bonePts[0][0], bonePts[0][1]);
    for (let i = 1; i < bonePts.length; i++) {
      const mx = (bonePts[i - 1][0] + bonePts[i][0]) / 2 + 10;
      const my = (bonePts[i - 1][1] + bonePts[i][1]) / 2 - 8;
      ctx.quadraticCurveTo(mx, my, bonePts[i][0], bonePts[i][1]);
    }
    ctx.stroke();
    ctx.strokeStyle = '#e0a14e';
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    ctx.lineTo(pts[2][0], pts[2][1]);
    ctx.stroke();
    ctx.restore();
  };
  // left wing sweeping up to the top left corner
  membrane(
    [[236, 316], [176, 254], [118, 120], [62, 40], [112, 68], [130, 62], [146, 104], [166, 88], [188, 156], [212, 144]],
    [[236, 316], [176, 254], [118, 120], [62, 40]],
    [[112, 68], [146, 104], [188, 156]],
    true
  );
  // right wing reaching toward the sun
  membrane(
    [[250, 324], [306, 256], [372, 206], [438, 176], [402, 206], [416, 230], [372, 232], [364, 266], [326, 286], [286, 330]],
    [[250, 324], [306, 256], [372, 206], [438, 176]],
    [[402, 206], [364, 266], [326, 286]],
    true
  );

  // rocky perch for the dragon
  poly(
    ctx,
    [[0, 470], [40, 436], [112, 420], [188, 424], [252, 440], [310, 482], [338, 552], [300, 618], [210, 648], [90, 664], [0, 640]],
    vgrad(ctx, 420, 664, [[0, '#6f6357'], [0.42, '#4b423c'], [1, '#241f24']])
  );
  ctx.save();
  ctx.globalAlpha = 0.72;
  poly(ctx, [[8, 476], [58, 440], [130, 428], [196, 432], [248, 448], [292, 486], [272, 514], [188, 482], [96, 492], [18, 512]], '#5e7d3c');
  ctx.restore();
  leafSpray(ctx, rnd, 100, 450, 66, 40, ['#5b7d3e', '#7d9a4c', '#3d582e']);
  leafSpray(ctx, rnd, 262, 484, 44, 24, ['#5b7d3e', '#7d9a4c']);

  // dragon body, tail, legs, neck and head
  const greenDark = '#122e25';
  const greenMid = '#2e6644';
  const greenLight = '#79ab5e';
  // curling tail around the crag
  curve(ctx, [[92, 430], [34, 430], [12, 462], [-4, 506]], '#1c4634', 24);
  curve(ctx, [[92, 430], [34, 430], [12, 462], [-4, 506]], '#3d7b52', 12);
  // haunch and torso
  ellipse(ctx, 126, 414, 64, 58, hgrad(ctx, 62, 190, [[0, '#183a2c'], [0.5, '#2e6a46'], [1, '#5f9756']]));
  ctx.beginPath();
  ctx.moveTo(96, 412);
  ctx.bezierCurveTo(112, 340, 178, 314, 232, 334);
  ctx.bezierCurveTo(272, 350, 278, 408, 250, 440);
  ctx.bezierCurveTo(206, 466, 140, 462, 96, 442);
  ctx.closePath();
  ctx.fillStyle = hgrad(ctx, 90, 280, [[0, '#163a2c'], [0.48, '#2e6946'], [0.82, '#6b9e55'], [1, '#8cb45e']]);
  ctx.fill();
  // belly plates
  ctx.beginPath();
  ctx.moveTo(150, 442);
  ctx.bezierCurveTo(190, 430, 224, 422, 254, 408);
  ctx.bezierCurveTo(250, 438, 208, 462, 154, 456);
  ctx.closePath();
  ctx.fillStyle = '#cbb06d';
  ctx.fill();
  ctx.save();
  ctx.strokeStyle = 'rgba(90,64,32,0.6)';
  ctx.lineWidth = 2.2;
  for (let i = 0; i < 7; i++) {
    const t = i / 7;
    const bx = 162 + t * 82;
    const by = 446 - t * 26;
    line(ctx, bx, by, bx - 4, by + 14, 'rgba(90,64,32,0.55)', 2);
  }
  ctx.restore();
  // scales on the flank
  ctx.save();
  ctx.strokeStyle = 'rgba(12,34,24,0.55)';
  ctx.lineWidth = 1.6;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 5; col++) {
      ctx.beginPath();
      ctx.arc(120 + col * 22 + (row % 2) * 11, 376 + row * 18, 9, 0.1, Math.PI - 0.1);
      ctx.stroke();
    }
  }
  ctx.restore();
  // front leg and claws gripping the rock
  curve(ctx, [[208, 398], [232, 428], [246, 452], [252, 468]], '#2b6044', 24);
  for (let i = -1; i <= 1; i++) {
    curve(ctx, [[250, 464], [258 + i * 12, 468], [268 + i * 14, 476]], '#d8caa0', 5);
  }
  // spikes along the back and neck
  for (let i = 0; i < 7; i++) {
    const sx = 108 + i * 22;
    const sy = 352 - Math.sin(i * 0.5) * 22;
    poly(ctx, [[sx, sy], [sx + 8, sy - 22 - i * 2], [sx + 18, sy - 2]], i % 2 ? '#d98d3e' : '#e6b25a');
  }
  // long neck curving to the head
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#173a2c';
  ctx.lineWidth = 52;
  ctx.beginPath();
  ctx.moveTo(214, 360);
  ctx.bezierCurveTo(264, 340, 274, 268, 310, 224);
  ctx.stroke();
  ctx.strokeStyle = hgrad(ctx, 250, 340, [[0, '#285f41'], [0.65, '#4d8a55'], [1, '#8eb55f']]);
  ctx.lineWidth = 40;
  ctx.beginPath();
  ctx.moveTo(214, 360);
  ctx.bezierCurveTo(264, 340, 274, 268, 310, 224);
  ctx.stroke();
  ctx.strokeStyle = '#cbb06d';
  ctx.lineWidth = 12;
  ctx.globalAlpha = 0.85;
  ctx.beginPath();
  ctx.moveTo(238, 382);
  ctx.bezierCurveTo(284, 354, 286, 286, 322, 244);
  ctx.stroke();
  ctx.restore();
  for (let i = 0; i < 5; i++) {
    const t = i / 5;
    const sx = 252 + t * 52;
    const sy = 330 - t * 92;
    poly(ctx, [[sx, sy], [sx - 12, sy - 20], [sx + 6, sy - 8]], '#dd9344');
  }
  // head facing right
  ctx.beginPath();
  ctx.moveTo(292, 198);
  ctx.bezierCurveTo(302, 170, 340, 166, 360, 180);
  ctx.lineTo(396, 196);
  ctx.quadraticCurveTo(414, 204, 408, 218);
  ctx.lineTo(384, 224);
  ctx.lineTo(366, 236);
  ctx.lineTo(338, 246);
  ctx.quadraticCurveTo(310, 248, 294, 226);
  ctx.closePath();
  ctx.fillStyle = hgrad(ctx, 288, 412, [[0, '#2e6644'], [0.55, '#5e9656'], [1, '#a7c46a']]);
  ctx.fill();
  // lower jaw and teeth
  ctx.beginPath();
  ctx.moveTo(330, 238);
  ctx.lineTo(382, 226);
  ctx.lineTo(372, 246);
  ctx.lineTo(342, 256);
  ctx.closePath();
  ctx.fillStyle = '#3f7a4c';
  ctx.fill();
  ctx.save();
  ctx.fillStyle = '#f3ead0';
  for (let i = 0; i < 5; i++) {
    const tx = 352 + i * 10;
    const ty = 224 - i * 1.4;
    poly(ctx, [[tx, ty], [tx + 4, ty + 9], [tx + 8, ty - 1]], '#f3ead0');
  }
  ctx.restore();
  // eye, nostril and brow
  glow(ctx, 352, 196, 16, '#ffd75e', 0.6);
  ellipse(ctx, 352, 196, 4.2, 5.4, '#ffd75e');
  ellipse(ctx, 353, 196, 1.5, 4, '#1a1208');
  ellipse(ctx, 398, 206, 2.8, 1.8, '#173224');
  curve(ctx, [[334, 184], [350, 178], [366, 186]], '#163426', 4);
  // horns swept back
  curve(ctx, [[318, 180], [286, 146], [268, 106], [276, 76]], '#e3d4ac', 10);
  curve(ctx, [[330, 174], [308, 132], [306, 96], [322, 70]], '#cdbb8e', 7);
  ctx.save();
  ctx.strokeStyle = 'rgba(90,64,32,0.5)';
  ctx.lineWidth = 1.6;
  for (let i = 0; i < 5; i++) {
    line(ctx, 292 - i * 3, 140 - i * 12, 302 - i * 3, 142 - i * 12, 'rgba(90,64,32,0.5)', 1.6);
  }
  ctx.restore();
  // chin tendrils and cheek frill
  curve(ctx, [[336, 250], [324, 272], [302, 282], [288, 306]], '#8c5a2c', 3);
  curve(ctx, [[350, 252], [344, 274], [324, 292], [318, 314]], '#a36c36', 2.6);
  poly(ctx, [[300, 214], [276, 206], [290, 230]], '#d98d3e');
  // warm rim light from the setting sun
  ctx.save();
  ctx.globalAlpha = 0.45;
  curve(ctx, [[336, 176], [366, 180], [396, 196], [406, 214]], '#ffd27e', 4);
  curve(ctx, [[252, 340], [286, 290], [306, 240]], '#ffd27e', 3);
  ctx.restore();

  // distant cliffs and the mountain keep
  poly(ctx, [[330, 780], [356, 620], [398, 566], [462, 548], [524, 590], [540, 680], [540, 900], [300, 900]], vgrad(ctx, 548, 900, [[0, '#54525c'], [0.5, '#353a44'], [1, '#1c2630']]));
  poly(ctx, [[360, 588], [404, 552], [468, 540], [520, 574], [500, 596], [432, 586], [388, 604]], '#5f7c4a');
  // castle walls and towers
  const keep = vgrad(ctx, 500, 700, [[0, '#9b8c78'], [0.5, '#6e675f'], [1, '#363840']]);
  const keepLit = hgrad(ctx, 380, 470, [[0, '#6e675f'], [0.55, '#9b8c78'], [1, '#d9b98c']]);
  rect(ctx, 392, 540, 76, 140, keep);
  rect(ctx, 380, 560, 26, 116, keepLit);
  rect(ctx, 450, 584, 24, 104, keepLit);
  rect(ctx, 412, 492, 40, 60, keepLit);
  for (const [tx, ty, tw, th] of [[380, 528, 26, 10], [412, 478, 40, 12], [450, 564, 24, 10], [392, 532, 76, 10]]) {
    rect(ctx, tx, ty, tw, th, '#857a6c');
    for (let k = 0; k < Math.floor(tw / 10); k++) rect(ctx, tx + 2 + k * 10, ty - 6, 6, 8, '#9b8c78');
  }
  // roofs and flags
  for (const [fx, fy, fw] of [[432, 448, 25], [394, 492, 18], [462, 540, 16]]) {
    poly(ctx, [[fx - fw, fy + 34], [fx, fy], [fx + fw, fy + 34]], '#4a4050');
    line(ctx, fx, fy, fx, fy - 22, '#2a2228', 2.4);
    poly(ctx, [[fx, fy - 22], [fx + 18, fy - 16], [fx, fy - 9]], '#b5353c');
  }
  // warm windows
  ctx.save();
  ctx.shadowColor = '#ffbe5c';
  ctx.shadowBlur = 10;
  for (const [wx, wy] of [[398, 574], [420, 550], [440, 600], [466, 616], [402, 624]]) {
    rect(ctx, wx, wy, 5, 9, '#ffd27a');
  }
  ctx.restore();

  // stone viaduct bridging the cliffs
  rect(ctx, 120, 704, 260, 34, vgrad(ctx, 704, 738, [[0, '#8a7c6c'], [1, '#4e4a4a']]));
  for (let i = 0; i < 4; i++) {
    const px = 136 + i * 60;
    rect(ctx, px, 704, 20, 116, vgrad(ctx, 704, 820, [[0, '#7d7164'], [1, '#3b3c44']]));
    rect(ctx, px - 4, 696, 28, 12, '#948576');
  }
  for (let i = 0; i < 3; i++) {
    const ax = 156 + i * 60;
    ctx.beginPath();
    ctx.moveTo(ax, 738);
    ctx.quadraticCurveTo(ax + 6, 706, ax + 20, 702);
    ctx.quadraticCurveTo(ax + 34, 706, ax + 40, 738);
    ctx.lineTo(ax + 40, 790);
    ctx.quadraticCurveTo(ax + 20, 748, ax, 790);
    ctx.closePath();
    ctx.fillStyle = 'rgba(26,30,38,0.55)';
    ctx.fill();
  }
  // left watchtower with banner
  rect(ctx, 84, 672, 38, 146, keepLit);
  rect(ctx, 78, 660, 50, 14, '#8a7c6c');
  for (let k = 0; k < 5; k++) rect(ctx, 80 + k * 10, 654, 6, 8, '#9b8c78');
  poly(ctx, [[78, 660], [103, 618], [128, 660]], '#4a4050');
  line(ctx, 103, 618, 103, 596, '#2a2228', 3);
  poly(ctx, [[103, 596], [132, 606], [103, 618]], '#b5353c');
  ctx.save();
  ctx.shadowColor = '#ffbe5c';
  ctx.shadowBlur = 10;
  rect(ctx, 98, 706, 8, 14, '#ffd27a');
  ctx.restore();

  // cliffs, waterfalls and pine forests below the keep
  poly(ctx, [[0, 760], [70, 730], [140, 752], [200, 790], [260, 860], [300, 960], [240, 1040], [150, 1080], [0, 1080]], vgrad(ctx, 730, 1080, [[0, '#5c5a52'], [0.45, '#3a4138'], [1, '#1c2624']]));
  poly(ctx, [[540, 760], [470, 736], [410, 780], [370, 860], [350, 960], [400, 1060], [480, 1120], [540, 1140]], vgrad(ctx, 736, 1140, [[0, '#5a5a54'], [0.45, '#374438'], [1, '#182422']]));
  // misty far valley floor
  rect(ctx, 0, 980, W, 360, vgrad(ctx, 980, 1340, [[0, '#324a3e'], [0.45, '#233a34'], [1, '#142422']]));
  for (let i = 0; i < 6; i++) {
    glowEllipse(ctx, 60 + rnd() * 420, 980 + i * 44, 190, 30, '#9fc7c8', 0.12);
  }
  // waterfalls pouring from the keep cliffs
  const fall = (x, y0, y1, w) => {
    ctx.save();
    ctx.fillStyle = vgrad(ctx, y0, y1, [[0, 'rgba(236,250,255,0.92)'], [0.5, 'rgba(160,220,232,0.75)'], [1, 'rgba(120,180,200,0.12)']]);
    ctx.beginPath();
    ctx.moveTo(x - w * 0.35, y0);
    ctx.lineTo(x + w * 0.35, y0);
    ctx.lineTo(x + w, y1);
    ctx.lineTo(x - w, y1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1.4;
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.moveTo(x + k * w * 0.22, y0 + 6);
      ctx.quadraticCurveTo(x + k * w * 0.3, (y0 + y1) * 0.55, x + k * w * 0.55, y1 - 8);
      ctx.stroke();
    }
    ctx.restore();
    glow(ctx, x, y1, w * 1.6, '#cdefff', 0.2);
  };
  fall(478, 720, 890, 18);
  fall(268, 836, 1000, 14);
  fall(312, 1060, 1180, 9);
  fall(104, 892, 1010, 10);

  // rows of pines along the ledges
  const pineRow = (list) => {
    for (const [px, py, ph] of list) pine(ctx, px, py, ph, '#17322a', '#28513a', '#497a4a');
  };
  pineRow([
    [42, 870, 86],
    [96, 864, 70],
    [150, 882, 94],
    [204, 920, 82],
    [248, 964, 74],
    [54, 1020, 104],
    [118, 1038, 88],
    [426, 900, 86],
    [458, 884, 72],
    [506, 916, 96],
    [392, 980, 88],
    [336, 1052, 78],
    [490, 1060, 104],
    [544, 1014, 96]
  ]);

  // foreground river valley
  rect(ctx, 0, 1240, W, H - 1240, vgrad(ctx, 1240, H, [[0, '#1e3a30'], [0.5, '#152e28'], [1, '#0b1a18']]));
  // winding river with the sun's reflection
  ctx.beginPath();
  ctx.moveTo(388, 1236);
  ctx.bezierCurveTo(360, 1350, 336, 1440, 280, 1540);
  ctx.bezierCurveTo(220, 1650, 118, 1760, 124, H + 12);
  ctx.lineTo(256, H + 12);
  ctx.bezierCurveTo(258, 1770, 350, 1668, 400, 1560);
  ctx.bezierCurveTo(436, 1470, 408, 1350, 420, 1236);
  ctx.closePath();
  ctx.fillStyle = vgrad(ctx, 1236, H, [[0, '#c88a54'], [0.28, '#7f8a80'], [0.6, '#3c5c5c'], [1, '#1a3234']]);
  ctx.fill();
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 34; i++) {
    const t = rnd();
    const y = 1280 + t * 600;
    const cx = 380 - t * 180 + (rnd() - 0.5) * 60;
    const w = 10 + rnd() * 42;
    ctx.globalAlpha = 0.12 + rnd() * 0.28;
    ellipse(ctx, cx, y, w, 2 + rnd() * 2.6, i % 3 === 0 ? '#fff0c2' : '#ffc676');
  }
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = 'rgba(240,255,255,0.35)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 8; i++) {
    const y = 1360 + i * 64;
    const x = 386 - i * 24;
    ctx.beginPath();
    ctx.moveTo(x - 18, y);
    ctx.quadraticCurveTo(x - 4, y + 14, x + 15, y + 8);
    ctx.stroke();
  }
  ctx.restore();

  // rocky banks
  poly(ctx, [[0, 1220], [120, 1210], [176, 1290], [168, 1420], [212, 1520], [150, 1600], [186, 1740], [138, 1840], [150, H], [0, H]], vgrad(ctx, 1210, H, [[0, '#33483a'], [0.5, '#223a30'], [1, '#12211e']]));
  poly(ctx, [[540, 1200], [420, 1210], [384, 1280], [402, 1400], [368, 1520], [404, 1640], [330, 1740], [300, 1840], [256, H], [540, H]], vgrad(ctx, 1200, H, [[0, '#304638'], [0.5, '#20382e'], [1, '#101f1c']]));
  // pines and boulders framing the river
  pine(ctx, 48, 1480, 180, '#122a22', '#224434', '#3d6840');
  pine(ctx, 104, 1560, 150, '#142c24', '#244736', '#416d44');
  pine(ctx, 26, 1680, 200, '#102620', '#1e3d30', '#39623c');
  pine(ctx, 508, 1470, 190, '#122a22', '#224434', '#3d6840');
  pine(ctx, 446, 1556, 160, '#142c24', '#244736', '#416d44');
  pine(ctx, 516, 1700, 210, '#102620', '#1e3d30', '#39623c');
  pine(ctx, 372, 1360, 120, '#1a342b', '#2a4c3a');
  const boulders = [
    [128, 1640, 112, 80],
    [424, 1580, 116, 84],
    [92, 1830, 150, 96],
    [404, 1800, 150, 96],
    [258, 1720, 70, 44],
    [290, 1872, 100, 62],
    [180, 1712, 74, 48]
  ];
  for (const [x, y, w, h] of boulders) rock(ctx, x, y, w, h, '#57635c', '#232e2c', '#54773f');
  // wildflowers and grass on the banks
  leafSpray(ctx, rnd, 80, 1420, 80, 46, ['#6b4f9e', '#8f72c9', '#c8a7ff', '#3d6a44']);
  leafSpray(ctx, rnd, 456, 1400, 80, 44, ['#6b4f9e', '#8f72c9', '#c8a7ff', '#3d6a44']);
  leafSpray(ctx, rnd, 70, 1720, 76, 40, ['#7a5cae', '#a98ae0', '#3f6d46']);
  leafSpray(ctx, rnd, 470, 1660, 76, 40, ['#7a5cae', '#a98ae0', '#3f6d46']);
  leafSpray(ctx, rnd, 180, 1880, 70, 34, ['#8f72c9', '#c8a7ff', '#3f6d46']);
  leafSpray(ctx, rnd, 350, 1890, 70, 34, ['#8f72c9', '#c8a7ff', '#3f6d46']);

  mistBand(ctx, 760, 70, '#f2c49a', 0.16);
  mistBand(ctx, 1040, 90, '#b9d2d0', 0.16);
  mistBand(ctx, 1320, 80, '#8bb0aa', 0.14);
  mistBand(ctx, 1610, 70, '#5f8e88', 0.12);
  glow(ctx, 432, 318, 120, '#ffe3a0', 0.16);
  vignette(ctx, '#0c1414', 0.55);
}

export function drawExtraBuiltinBackdrop(ctx, id) {
  if (id === 'cyberpunk') drawCyberpunk(ctx);
  else if (id === 'gothic') drawGothic(ctx);
  else if (id === 'sphinx') drawSphinx(ctx);
  else if (id === 'arcade') drawArcade(ctx);
  else if (id === 'dragon') drawDragon(ctx);
}
