// The built-in block library. Every placeable block type is registered here
// with its default settings, the fields shown in its settings panel, and the
// geometry used for drawing, selection and physics. Pure data and maths — no
// Phaser objects — so the physics, the play scene and the Table Maker all
// share exactly the same shapes.

import { TABLE } from './table.js';

export const BUMPER_COLORS = [0x2ee6ff, 0xff3fb4, 0xffb31f, 0x4dffb8, 0x9a6bff];
export const SLING_COLOR = 0xff3fb4;

export const TARGET_SPACING = 26;
export const TARGET_HALF_H = 5;
export const TARGET_HALF_W = 10;
export const SPINNER_RADIUS = 22;
export const ROLLOVER_A = 26;
export const ROLLOVER_B = 14;

const DEG = Math.PI / 180;

// A slingshot's local shape, centred on its centroid: A–B–C with A–C the
// kicking rubber face and C the inner corner. flip mirrors it for the right
// side of the table; scale and rot transform it in slingPoints().
const SLING_LOCAL = [
  [-42, -64],
  [-8.3, 38],
  [50.3, 26]
];

export function slingPoints(s) {
  const c = Math.cos(s.rot || 0);
  const sn = Math.sin(s.rot || 0);
  const k = s.scale ?? 1;
  const f = s.flip ? -1 : 1;
  return SLING_LOCAL.map(([lx, ly]) => {
    const x = lx * f * k;
    const y = ly * k;
    return { x: s.x + x * c - y * sn, y: s.y + x * sn + y * c };
  });
}

export function isSlingHit(s, x, y, pad = 0) {
  const [A, B, C] = slingPoints(s);
  const sign = (p, q) => (x - q.x) * (p.y - q.y) - (p.x - q.x) * (y - q.y);
  const d1 = sign(A, B);
  const d2 = sign(B, C);
  const d3 = sign(C, A);
  const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
  if (!(hasNeg && hasPos)) return true;
  if (!pad) return false;

  const cx = (A.x + B.x + C.x) / 3;
  const cy = (A.y + B.y + C.y) / 3;
  const dist = Math.hypot(x - cx, y - cy);
  const r = Math.max(
    Math.hypot(A.x - cx, A.y - cy),
    Math.hypot(B.x - cx, B.y - cy),
    Math.hypot(C.x - cx, C.y - cy)
  );
  return dist < r + pad;
}

// The ramp/lane guide is a curved rail: it starts at the block's position,
// heads along +x in local space and turns by `bend` radians over its length.
export function guidePoints(b) {
  const len = b.len ?? 120;
  const bend = b.bend ?? 0;
  const n = Math.max(2, Math.round(len / 14));
  const pts = [{ x: 0, y: 0 }];
  let x = 0;
  let y = 0;
  let a = 0;
  for (let i = 0; i < n; i++) {
    a += bend / n;
    x += Math.cos(a) * (len / n);
    y += Math.sin(a) * (len / n);
    pts.push({ x, y });
  }
  return pts;
}

export function localToWorld(b, pts) {
  const c = Math.cos(b.rot || 0);
  const s = Math.sin(b.rot || 0);
  return pts.map((p) => ({ x: b.x + p.x * c - p.y * s, y: b.y + p.x * s + p.y * c }));
}

export function targetOffsets(b) {
  const count = Math.max(1, Math.round(b.count ?? 3));
  const out = [];
  for (let i = 0; i < count; i++) out.push((i - (count - 1) / 2) * TARGET_SPACING);
  return out;
}

function num(key, label, min, max, step, extra = {}) {
  return { kind: 'number', key, label, min, max, step, ...extra };
}

function angleField() {
  return {
    kind: 'number',
    key: 'rot',
    label: 'ANGLE',
    min: -180,
    max: 180,
    step: 15,
    suffix: '°',
    get: (b) => Math.round((b.rot || 0) / DEG),
    set: (b, v) => {
      b.rot = v * DEG;
    }
  };
}

function colorField(label = 'COLOUR') {
  return { kind: 'color', key: 'color', label, colors: BUMPER_COLORS };
}

// Each type: palette icon, defaults, settings fields, rotation support and
// geometry helpers. `hit` and `bounds` are used by the editor; the physics
// builds its collision shapes from the same helpers below.
export const BLOCK_TYPES = {
  bumper: {
    label: 'ROUND BUMPER',
    short: 'BUMPER',
    icon: 'circle-dot',
    tint: 0x2ee6ff,
    rotatable: false,
    defaults: (n) => ({ r: 30, bounce: 0.55, points: 100, color: BUMPER_COLORS[n % BUMPER_COLORS.length] }),
    fields: [
      num('r', 'RADIUS', 24, 56, 4),
      num('bounce', 'BOUNCE', 0.2, 1, 0.05, { decimals: 2 }),
      num('points', 'POINTS', 10, 500, 10),
      colorField('FLASH')
    ],
    hit: (b, x, y, pad) => Math.hypot(x - b.x, y - b.y) <= b.r + pad,
    bounds: (b) => ({ x: b.x - b.r, y: b.y - b.r, w: b.r * 2, h: b.r * 2 })
  },

  sling: {
    label: 'SLINGSHOT',
    short: 'SLING',
    icon: 'triangle',
    tint: 0xff3fb4,
    rotatable: true,
    defaults: () => ({ rot: 0, scale: 1, kick: 780, points: 50, color: SLING_COLOR }),
    fields: [angleField(), num('kick', 'KICK', 400, 1600, 50), num('points', 'POINTS', 10, 500, 10)],
    hit: (b, x, y, pad) => isSlingHit(b, x, y, pad),
    bounds: (b) => {
      const pts = slingPoints(b);
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const x0 = Math.min(...xs);
      const y0 = Math.min(...ys);
      return { x: x0, y: y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0 };
    }
  },

  targets: {
    label: 'DROP TARGETS',
    short: 'TARGETS',
    icon: 'rows-3',
    tint: 0xffb31f,
    rotatable: true,
    defaults: () => ({ rot: 0, count: 3, points: 100, resetDelay: 2 }),
    fields: [
      num('count', 'COUNT', 1, 5, 1),
      num('points', 'POINTS', 10, 500, 10),
      num('resetDelay', 'RESET S', 0.5, 5, 0.5, { decimals: 1 }),
      angleField()
    ],
    hit: (b, x, y, pad) => {
      const c = Math.cos(b.rot || 0);
      const s = Math.sin(b.rot || 0);
      const lx = (x - b.x) * c + (y - b.y) * s;
      const ly = -(x - b.x) * s + (y - b.y) * c;
      const half = (Math.max(1, Math.round(b.count ?? 3)) * TARGET_SPACING) / 2;
      return Math.abs(lx) <= half + pad && Math.abs(ly) <= TARGET_HALF_H + pad;
    },
    bounds: (b) => {
      const half = (Math.max(1, Math.round(b.count ?? 3)) * TARGET_SPACING) / 2;
      const c = Math.cos(b.rot || 0);
      const s = Math.sin(b.rot || 0);
      const w = Math.abs(c) * half * 2 + Math.abs(s) * TARGET_HALF_H * 2;
      const h = Math.abs(s) * half * 2 + Math.abs(c) * TARGET_HALF_H * 2;
      return { x: b.x - w / 2, y: b.y - h / 2, w, h };
    }
  },

  spinner: {
    label: 'SPINNER',
    short: 'SPINNER',
    icon: 'fan',
    tint: 0x4dffb8,
    rotatable: true,
    defaults: () => ({ rot: 0, spinSpeed: 1, points: 50 }),
    fields: [num('spinSpeed', 'SPIN', 0.5, 3, 0.25, { decimals: 2 }), num('points', 'POINTS', 10, 500, 10), angleField()],
    hit: (b, x, y, pad) => Math.hypot(x - b.x, y - b.y) <= SPINNER_RADIUS + pad,
    bounds: (b) => ({
      x: b.x - SPINNER_RADIUS,
      y: b.y - SPINNER_RADIUS,
      w: SPINNER_RADIUS * 2,
      h: SPINNER_RADIUS * 2
    })
  },

  rollover: {
    label: 'ROLLOVER LANE',
    short: 'ROLLOVER',
    icon: 'circle-arrow-up',
    tint: 0x9a6bff,
    rotatable: true,
    defaults: () => ({ rot: 0, points: 100, color: 0x9a6bff }),
    fields: [num('points', 'POINTS', 10, 500, 10), colorField('LIGHT'), angleField()],
    hit: (b, x, y, pad) => {
      const c = Math.cos(b.rot || 0);
      const s = Math.sin(b.rot || 0);
      const lx = (x - b.x) * c + (y - b.y) * s;
      const ly = -(x - b.x) * s + (y - b.y) * c;
      return (lx * lx) / ((ROLLOVER_A + pad) ** 2) + (ly * ly) / ((ROLLOVER_B + pad) ** 2) <= 1;
    },
    bounds: (b) => ({ x: b.x - ROLLOVER_A, y: b.y - ROLLOVER_A, w: ROLLOVER_A * 2, h: ROLLOVER_A * 2 })
  },

  guide: {
    label: 'RAMP GUIDE',
    short: 'GUIDE',
    icon: 'spline',
    tint: 0x2ee6ff,
    rotatable: true,
    defaults: () => ({ rot: 0, len: 120, bend: 45 * DEG }),
    fields: [
      num('len', 'LENGTH', 60, 220, 10),
      {
        kind: 'number',
        key: 'bend',
        label: 'BEND',
        min: -90,
        max: 90,
        step: 15,
        suffix: '°',
        get: (b) => Math.round((b.bend || 0) / DEG),
        set: (b, v) => {
          b.bend = v * DEG;
        }
      },
      angleField()
    ],
    hit: (b, x, y, pad) => {
      const c = Math.cos(b.rot || 0);
      const s = Math.sin(b.rot || 0);
      const lx = (x - b.x) * c + (y - b.y) * s;
      const ly = -(x - b.x) * s + (y - b.y) * c;
      return distToPolyline(lx, ly, guidePoints(b)) <= 8 + pad;
    },
    bounds: (b) => {
      const pts = localToWorld(b, guidePoints(b));
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const x0 = Math.min(...xs);
      const y0 = Math.min(...ys);
      return { x: x0, y: y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0 };
    }
  },

  wall: {
    label: 'WALL SEGMENT',
    short: 'WALL',
    icon: 'fence',
    tint: 0xff3fb4,
    rotatable: true,
    defaults: () => ({ rot: 0, len: 120, bounce: 0.42 }),
    fields: [num('len', 'LENGTH', 40, 240, 10), num('bounce', 'BOUNCE', 0.2, 1, 0.05, { decimals: 2 }), angleField()],
    hit: (b, x, y, pad) => {
      const c = Math.cos(b.rot || 0);
      const s = Math.sin(b.rot || 0);
      const lx = (x - b.x) * c + (y - b.y) * s;
      const ly = -(x - b.x) * s + (y - b.y) * c;
      const half = (b.len ?? 120) / 2;
      return Math.abs(lx) <= half + pad && Math.abs(ly) <= 5 + pad;
    },
    bounds: (b) => {
      const half = (b.len ?? 120) / 2;
      const c = Math.cos(b.rot || 0);
      const s = Math.sin(b.rot || 0);
      const w = Math.abs(c) * half * 2 + Math.abs(s) * 10;
      const h = Math.abs(s) * half * 2 + Math.abs(c) * 10;
      return { x: b.x - w / 2, y: b.y - h / 2, w, h };
    }
  },

  light: {
    label: 'DECOR LIGHT',
    short: 'LIGHT',
    icon: 'lightbulb',
    tint: 0xffb31f,
    rotatable: false,
    defaults: (n) => ({ size: 10, blink: 0, color: BUMPER_COLORS[n % BUMPER_COLORS.length] }),
    fields: [num('size', 'SIZE', 6, 18, 2), num('blink', 'BLINK', 0, 2, 0.25, { decimals: 2 }), colorField()],
    hit: (b, x, y, pad) => Math.hypot(x - b.x, y - b.y) <= (b.size ?? 10) + pad,
    bounds: (b) => {
      const r = (b.size ?? 10) + 6;
      return { x: b.x - r, y: b.y - r, w: r * 2, h: r * 2 };
    }
  }
};

export const BLOCK_KINDS = Object.keys(BLOCK_TYPES);

export function distToPolyline(x, y, pts) {
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy || 1;
    let t = ((x - a.x) * dx + (y - a.y) * dy) / len2;
    t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t));
    if (d < best) best = d;
  }
  return best;
}

export function makeBlock(kind, x, y, index = 0) {
  const type = BLOCK_TYPES[kind];
  const b = { type: kind, x, y, ...type.defaults(index) };
  if (kind === 'sling') b.flip = x > TABLE.W / 2;
  return b;
}

// Collision segments contributed by a block, in world coordinates. Drop
// targets are stateful and live in the simulation instead; bumpers are
// circles; spinners, rollovers and lights are triggers, not solid.
export function blockSegments(b) {
  const segs = [];

  if (b.type === 'sling') {
    const [A, B, C] = slingPoints(b);
    const cx = (A.x + B.x + C.x) / 3;
    const cy = (A.y + B.y + C.y) / 3;
    const edge = (p, q, extra) => {
      const dx = q.x - p.x;
      const dy = q.y - p.y;
      const len = Math.hypot(dx, dy) || 1;
      let nx = -dy / len;
      let ny = dx / len;
      const mx = (p.x + q.x) / 2;
      const my = (p.y + q.y) / 2;
      if ((mx - cx) * nx + (my - cy) * ny < 0) {
        nx = -nx;
        ny = -ny;
      }
      segs.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y, nx, ny, ...extra });
    };
    edge(A, C, { kick: true, kickPower: b.kick ?? 780 });
    edge(C, B, { e: 0.35 });
    edge(A, B, { e: 0.35 });
  } else if (b.type === 'wall') {
    const half = (b.len ?? 120) / 2;
    const [p, q] = localToWorld(b, [
      { x: -half, y: 0 },
      { x: half, y: 0 }
    ]);
    segs.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y, e: b.bounce ?? 0.42 });
  } else if (b.type === 'guide') {
    const pts = localToWorld(b, guidePoints(b));
    for (let i = 0; i + 1 < pts.length; i++) {
      segs.push({ x1: pts[i].x, y1: pts[i].y, x2: pts[i + 1].x, y2: pts[i + 1].y, e: 0.35 });
    }
  }

  return segs;
}

// Layouts are stored as { bg, blocks: [...] }. Older saves kept separate
// bumpers/slings arrays; migrate those so nothing is lost.
export function migrateLayout(layout) {
  if (!layout || typeof layout !== 'object') return null;

  if (Array.isArray(layout.blocks)) {
    const blocks = layout.blocks.filter((b) => b && BLOCK_TYPES[b.type] && typeof b.x === 'number' && typeof b.y === 'number');
    return { bg: typeof layout.bg === 'string' ? layout.bg : null, blocks };
  }

  if (Array.isArray(layout.bumpers) && Array.isArray(layout.slings)) {
    const blocks = [];
    layout.bumpers.forEach((b) => {
      if (typeof b.x !== 'number' || typeof b.y !== 'number' || typeof b.r !== 'number') return;
      blocks.push({
        type: 'bumper',
        x: b.x,
        y: b.y,
        r: b.r,
        bounce: b.bounce ?? 0.55,
        points: b.points ?? 100,
        color: b.color ?? 0x2ee6ff
      });
    });
    layout.slings.forEach((s) => {
      if (typeof s.x !== 'number' || typeof s.y !== 'number') return;
      blocks.push({
        type: 'sling',
        x: s.x,
        y: s.y,
        rot: s.rot || 0,
        flip: !!s.flip,
        scale: s.scale ?? 1,
        kick: s.kick ?? 780,
        points: s.points ?? 50,
        color: s.color ?? SLING_COLOR
      });
    });
    return { bg: typeof layout.bg === 'string' ? layout.bg : null, blocks };
  }

  return null;
}
