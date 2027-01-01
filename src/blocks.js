// The built-in block library. Every placeable block type is registered here
// with its default settings, the fields shown in its settings panel, and the
// geometry used for drawing, selection and physics. Pure data and maths — no
// Phaser objects — so the physics, the play scene and the Table Maker all
// share exactly the same shapes.

import { TABLE } from './table.js';

export const BUMPER_COLORS = [0x2ee6ff, 0xff3fb4, 0xffb31f, 0x4dffb8, 0x9a6bff];
export const SLING_COLOR = 0xff3fb4;

// Built-in retro bumper caps, one block type per finish so they sit in the
// Table Maker palette beside the neon round bumper.
const CLASSIC_BUMPER_DEFS = [
  { kind: 'bumperRed', label: 'RED BUMPER', short: 'RED', color: 0xe6212b },
  { kind: 'bumperPurple', label: 'PURPLE BUMPER', short: 'PURPLE', color: 0x8c2bd6 },
  { kind: 'bumperAmber', label: 'AMBER BUMPER', short: 'AMBER', color: 0xf2a900 },
  { kind: 'bumperBlue', label: 'BLUE BUMPER', short: 'BLUE', color: 0x2440dc }
];

export const BUMPER_KINDS = ['bumper', ...CLASSIC_BUMPER_DEFS.map((d) => d.kind)];

export function isBumperBlock(b) {
  return !!b && BUMPER_KINDS.includes(b.type);
}

// Built-in pixel insert lights: each is a playfield light-up graphic with its
// own artwork. The ball rolls over them to flash them, and their visible edges
// can optionally be made solid (like the picture outliner) per light.
const IMAGE_LIGHT_DEFS = [
  {
    kind: 'lightArrow',
    label: 'ARROW LIGHT',
    short: 'ARROW',
    icon: 'arrow-up',
    tint: 0x2ecc4c,
    color: 0x2ecc4c,
    size: 34,
    min: 18,
    max: 64,
    step: 2,
    aspect: 1,
    rotatable: true
  },
  {
    kind: 'lightShield',
    label: 'SHIELD LIGHT',
    short: 'SHIELD',
    icon: 'shield',
    tint: 0x9a3bbf,
    color: 0x9a3bbf,
    size: 32,
    min: 18,
    max: 64,
    step: 2,
    aspect: 1,
    rotatable: true
  },
  {
    kind: 'lightRing',
    label: 'RING LIGHTS',
    short: 'RING',
    icon: 'circle-dot',
    tint: 0xff5bb0,
    color: 0xff5bb0,
    size: 52,
    min: 28,
    max: 84,
    step: 2,
    aspect: 1,
    rotatable: false
  },
  {
    kind: 'lightChevrons',
    label: 'CHEVRON LIGHTS',
    short: 'CHEVRONS',
    icon: 'chevrons-right',
    tint: 0x2ecc5a,
    color: 0x2ecc5a,
    size: 60,
    min: 32,
    max: 96,
    step: 2,
    aspect: 0.42,
    rotatable: true
  },
  {
    kind: 'lightArc',
    label: 'ARC LIGHTS',
    short: 'ARC',
    icon: 'orbit',
    tint: 0x2ee6ff,
    color: 0x2ee6ff,
    size: 60,
    min: 34,
    max: 96,
    step: 2,
    aspect: 0.34,
    rotatable: true
  }
];

export const LIGHT_KINDS = ['light', ...IMAGE_LIGHT_DEFS.map((d) => d.kind)];

export function isLightBlock(b) {
  return !!b && LIGHT_KINDS.includes(b.type);
}

export function isImageLight(b) {
  return !!b && IMAGE_LIGHT_DEFS.some((d) => d.kind === b.type);
}

export function imageLightSize(b) {
  const def = b && IMAGE_LIGHT_DEFS.find((d) => d.kind === b.type);
  if (!def) return null;
  const s = Math.max(def.min, Math.min(def.max, b.size ?? def.size));
  const w = Math.round(s);
  const h = def.aspect === 1 ? w : Math.max(14, Math.round(w * def.aspect));
  return { w, h };
}

// Glyphs describe the visible shape of an image light in local coordinates,
// shared by the artwork and by the optional solid-edge outline.
export function imageLightGlyphs(b) {
  const size = imageLightSize(b);
  if (!size) return [];
  const { w, h } = size;
  const out = [];
  if (b.type === 'lightArrow') {
    out.push({
      kind: 'poly',
      pts: [
        { x: 0, y: -0.5 * h },
        { x: 0.46 * w, y: -0.04 * h },
        { x: 0.17 * w, y: -0.04 * h },
        { x: 0.17 * w, y: 0.5 * h },
        { x: -0.17 * w, y: 0.5 * h },
        { x: -0.17 * w, y: -0.04 * h },
        { x: -0.46 * w, y: -0.04 * h }
      ]
    });
  } else if (b.type === 'lightShield') {
    out.push({
      kind: 'poly',
      pts: [
        { x: -0.44 * w, y: -0.44 * h },
        { x: 0.44 * w, y: -0.44 * h },
        { x: 0.48 * w, y: 0.08 * h },
        { x: 0.32 * w, y: 0.34 * h },
        { x: 0, y: 0.5 * h },
        { x: -0.32 * w, y: 0.34 * h },
        { x: -0.48 * w, y: 0.08 * h }
      ]
    });
  } else if (b.type === 'lightRing') {
    const n = 12;
    const ringR = Math.min(w, h) * 0.36;
    const dotR = Math.min(w, h) * 0.105;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (i * Math.PI * 2) / n;
      out.push({ kind: 'circle', cx: Math.cos(a) * ringR, cy: Math.sin(a) * ringR, r: dotR, index: i, count: n });
    }
  } else if (b.type === 'lightChevrons') {
    const n = 4;
    const cw = w / n;
    for (let i = 0; i < n; i++) {
      const cx = (i - (n - 1) / 2) * cw;
      out.push({
        kind: 'poly',
        index: i,
        count: n,
        pts: [
          { x: cx - 0.38 * cw, y: -0.46 * h },
          { x: cx + 0.02 * cw, y: -0.46 * h },
          { x: cx + 0.42 * cw, y: 0 },
          { x: cx + 0.02 * cw, y: 0.46 * h },
          { x: cx - 0.38 * cw, y: 0.46 * h },
          { x: cx - 0.02 * cw, y: 0 }
        ]
      });
    }
  } else if (b.type === 'lightArc') {
    const n = 9;
    const dotR = Math.min(Math.min(w, h) * 0.17, w * 0.055);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const a = Math.PI + t * Math.PI;
      out.push({
        kind: 'circle',
        cx: Math.cos(a) * w * 0.42,
        cy: Math.sin(a) * h * 0.42 + h * 0.12,
        r: dotR,
        index: i,
        count: n
      });
    }
  }
  return out;
}

// World-space collision segments for the visible silhouette of an image light.
export function imageLightOutlineSegments(b) {
  const glyphs = imageLightGlyphs(b);
  if (!glyphs.length) return [];
  const c = Math.cos(b.rot || 0);
  const s = Math.sin(b.rot || 0);
  const segs = [];
  const addPoly = (pts) => {
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      const ax = p.x * c - p.y * s;
      const ay = p.x * s + p.y * c;
      const bx = q.x * c - q.y * s;
      const by = q.x * s + q.y * c;
      segs.push({ x1: b.x + ax, y1: b.y + ay, x2: b.x + bx, y2: b.y + by, e: 0.55 });
    }
  };
  for (const g of glyphs) {
    if (g.kind === 'poly') {
      addPoly(g.pts);
    } else {
      const pts = [];
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI * 2) / 8;
        pts.push({ x: g.cx + Math.cos(a) * g.r, y: g.cy + Math.sin(a) * g.r });
      }
      addPoly(pts);
    }
  }
  return segs;
}

function imageLightHit(b, x, y, pad = 0) {
  const size = imageLightSize(b);
  if (!size) return false;
  const c = Math.cos(b.rot || 0);
  const s = Math.sin(b.rot || 0);
  const lx = (x - b.x) * c + (y - b.y) * s;
  const ly = -(x - b.x) * s + (y - b.y) * c;
  return Math.abs(lx) <= size.w / 2 + pad && Math.abs(ly) <= size.h / 2 + pad;
}

function imageLightBounds(b) {
  const size = imageLightSize(b);
  if (!size) return { x: b.x, y: b.y, w: 0, h: 0 };
  return orientedRect(b, -size.w / 2, -size.h / 2, size.w / 2, size.h / 2);
}

export const TARGET_SPACING = 26;
export const TARGET_HALF_H = 5;
export const TARGET_HALF_W = 10;
export const DROP_TARGET_ASPECT = 2;
export const JUMP_TARGET_ASPECT = 70 / 120;

export function jumpRampSize(b) {
  return {
    len: Math.max(90, Math.min(220, b.len ?? 140)),
    w: Math.max(44, Math.min(84, b.width ?? 64))
  };
}

export function jumpRampPath(b) {
  const { len } = jumpRampSize(b);
  return [
    { x: 0, y: 0 },
    { x: len, y: 0 }
  ];
}

// The two side rails of a jump ramp, sampled along the same tapered curve as
// its artwork so the ball cannot roll through the sides of the ramp.
export function jumpRampSidePaths(b) {
  const { len, w } = jumpRampSize(b);
  const half = w / 2;
  const entryHalf = half * 0.9;
  const waistHalf = half * 0.72;
  const exitHalf = half * 0.86;
  const top = [];
  const bottom = [];
  const samples = 8;
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const u = 1 - t;
    const y =
      u * u * u * entryHalf +
      3 * u * u * t * waistHalf +
      3 * u * t * t * waistHalf +
      t * t * t * exitHalf;
    const x = t * len;
    top.push({ x, y: -y });
    bottom.push({ x, y });
  }
  return { left: top, right: bottom };
}

export function jumpTargetSize(b) {
  const w = Math.max(64, Math.min(140, b.width ?? 96));
  return { w, h: w * JUMP_TARGET_ASPECT };
}

export function jumpTargetParts(b) {
  const { w, h } = jumpTargetSize(b);
  return {
    w,
    h,
    postX: w * 0.4,
    postR: Math.max(4, w * 0.045),
    postTopY: -h * 0.3,
    postBottomY: h * 0.36,
    targetY: h * 0.115,
    targetR: w * 0.145
  };
}

// Display size of the PNG drop-target block, keeping the artwork's 1:2 aspect.
export function dropTargetSize(b) {
  const w = Math.max(20, Math.min(56, b.width ?? 30));
  return { w, h: w * DROP_TARGET_ASPECT };
}

export const SPINNER_RADIUS = 22;
export const ROLLOVER_A = 26;
export const ROLLOVER_B = 14;

// Custom blocks: the player designs their own block on top of one of these
// shapes, then places it from the Table Maker palette like a built-in.
export const CUSTOM_COLORS = [...BUMPER_COLORS, 0xff7a1f, 0xff5a7a, 0x7fe8ff];
export const CUSTOM_SOUNDS = [
  { id: 'ping', label: 'PING' },
  { id: 'buzz', label: 'BUZZ' },
  { id: 'zap', label: 'ZAP' },
  { id: 'chime', label: 'CHIME' },
  { id: 'thud', label: 'THUD' }
];
export const CUSTOM_SHAPES = {
  bumper: {
    label: 'BUMPER',
    icon: 'circle-dot',
    rotatable: false,
    defaultSize: 30,
    sizeLabel: 'RADIUS',
    size: { min: 24, max: 56, step: 4 }
  },
  target: {
    label: 'TARGET',
    icon: 'rows-3',
    rotatable: true,
    defaultSize: 40,
    sizeLabel: 'WIDTH',
    size: { min: 20, max: 70, step: 5 }
  },
  wall: {
    label: 'WALL',
    icon: 'fence',
    rotatable: true,
    defaultSize: 120,
    sizeLabel: 'LENGTH',
    size: { min: 60, max: 240, step: 10 }
  },
  spinner: {
    label: 'SPINNER',
    icon: 'fan',
    rotatable: true,
    defaultSize: 24,
    sizeLabel: 'RADIUS',
    size: { min: 16, max: 36, step: 2 }
  },
  light: {
    label: 'LIGHT',
    icon: 'lightbulb',
    rotatable: false,
    defaultSize: 12,
    sizeLabel: 'SIZE',
    size: { min: 8, max: 24, step: 2 }
  }
};
export const CUSTOM_SHAPE_KINDS = Object.keys(CUSTOM_SHAPES);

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

// The ramp builder: a curved lane with two parallel rails, width apart.
export function rampPaths(b) {
  const pts = guidePoints(b);
  const half = (b.width ?? 44) / 2;
  const left = [];
  const right = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const l = Math.hypot(dx, dy) || 1;
    const nx = -dy / l;
    const ny = dx / l;
    left.push({ x: pts[i].x + nx * half, y: pts[i].y + ny * half });
    right.push({ x: pts[i].x - nx * half, y: pts[i].y - ny * half });
  }
  return { left, right, center: pts };
}

// The rails builder: a lead-in straight that turns into one or more chained
// loop-the-loop rails. LEFT LOOP mirrors the whole track so its loop curls to
// the left of the anchor; the loop rails and RIGHT LOOP curl to the right.
export function railsPath(b) {
  const len = b.len ?? 90;
  const R = b.radius ?? 46;
  const loops = Math.max(1, Math.round(b.loops ?? 1));
  const pts = [{ x: 0, y: 0 }];
  if (len > 0) {
    const n = Math.max(2, Math.round(len / 12));
    for (let i = 1; i <= n; i++) pts.push({ x: (len * i) / n, y: 0 });
  }
  const steps = 24;
  for (let k = 0; k < loops; k++) {
    const cx = len + (2 * k + 1) * R;
    for (let i = 1; i <= steps; i++) {
      const a = Math.PI + (i / steps) * Math.PI * 2;
      pts.push({ x: cx + Math.cos(a) * R, y: Math.sin(a) * R });
    }
  }
  if (b.type === 'loopL') {
    for (const p of pts) p.x = -p.x;
  }
  return pts;
}

function railsHit(b, x, y, pad) {
  const c = Math.cos(b.rot || 0);
  const s = Math.sin(b.rot || 0);
  const lx = (x - b.x) * c + (y - b.y) * s;
  const ly = -(x - b.x) * s + (y - b.y) * c;
  return distToPolyline(lx, ly, railsPath(b)) <= 12 + pad;
}

function railsBounds(b) {
  const pts = localToWorld(b, railsPath(b));
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  return { x: x0, y: y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0 };
}

// Uphill loop ramps: a straight ramp climbing forward from the anchor, tangent
// to a loop that curls to the left (uphillL) or right (uphillR) of the track,
// with a short exit lip beyond the loop.
export const UPHILL_WIDTH = 38;
export const UPHILL_OPENING = 48;

function uphillDir(b) {
  return b.type === 'uphillL' ? -1 : 1;
}

export function uphillPath(b) {
  const len = b.len ?? 150;
  const R = b.radius ?? 46;
  const loops = Math.max(1, Math.round(b.loops ?? 1));
  const dir = uphillDir(b);
  const pts = [{ x: 0, y: 0 }];
  const n = Math.max(2, Math.round(len / 12));
  for (let i = 1; i <= n; i++) pts.push({ x: (len * i) / n, y: 0 });
  const steps = 28;
  const total = steps * loops;
  for (let i = 1; i <= total; i++) {
    const a = dir < 0 ? Math.PI / 2 - (i / steps) * Math.PI * 2 : -Math.PI / 2 + (i / steps) * Math.PI * 2;
    pts.push({ x: len + Math.cos(a) * R, y: dir * R + Math.sin(a) * R });
  }
  pts.push({ x: len + 34, y: 0 });
  return pts;
}

export function uphillLoopCenter(b) {
  const len = b.len ?? 150;
  const R = b.radius ?? 46;
  return localToWorld(b, [{ x: len, y: uphillDir(b) * R }])[0];
}

function uphillHit(b, x, y, pad) {
  const c = Math.cos(b.rot || 0);
  const s = Math.sin(b.rot || 0);
  const lx = (x - b.x) * c + (y - b.y) * s;
  const ly = -(x - b.x) * s + (y - b.y) * c;
  if (lx >= -18 && lx <= 44 && Math.abs(ly) <= UPHILL_OPENING) return true;
  return distToPolyline(lx, ly, uphillPath(b)) <= Math.max(12, UPHILL_WIDTH / 2) + pad;
}

function uphillBounds(b) {
  const pts = localToWorld(
    b,
    uphillPath(b).concat([
      { x: -16, y: -UPHILL_OPENING },
      { x: -16, y: UPHILL_OPENING },
      { x: 46, y: -UPHILL_OPENING },
      { x: 46, y: UPHILL_OPENING }
    ])
  );
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  return { x: x0, y: y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0 };
}

// Drop-target variants share one geometry helper: normal banks, mini banks,
// one wide target and a round star target.
export function targetSpec(b) {
  if (b.type === 'custom' && b.shape === 'target') {
    return { offsets: [0], halfW: customSize(b) / 2, halfH: TARGET_HALF_H };
  }
  if (b.type === 'targetDrop') {
    const { w } = dropTargetSize(b);
    return { offsets: [0], halfW: w / 2, halfH: TARGET_HALF_H };
  }
  if (b.type === 'targetSingle') {
    const w = Math.max(24, Math.min(64, b.width ?? 44));
    return { offsets: [0], halfW: w / 2, halfH: TARGET_HALF_H };
  }
  if (b.type === 'targetStar') return { offsets: [0], halfW: 15, halfH: 15 };
  if (b.type === 'targetsMini') {
    const count = Math.max(2, Math.min(5, Math.round(b.count ?? 3)));
    const spacing = 18;
    const offsets = [];
    for (let i = 0; i < count; i++) offsets.push((i - (count - 1) / 2) * spacing);
    return { offsets, halfW: 7, halfH: TARGET_HALF_H };
  }
  return { offsets: targetOffsets(b), halfW: TARGET_HALF_W, halfH: TARGET_HALF_H };
}

function targetBankHit(b, x, y, pad) {
  const spec = targetSpec(b);
  const c = Math.cos(b.rot || 0);
  const s = Math.sin(b.rot || 0);
  const lx = (x - b.x) * c + (y - b.y) * s;
  const ly = -(x - b.x) * s + (y - b.y) * c;
  return spec.offsets.some((off) => Math.abs(lx - off) <= spec.halfW + pad && Math.abs(ly) <= spec.halfH + pad);
}

function targetBankBounds(b) {
  const spec = targetSpec(b);
  const maxOff = Math.max(...spec.offsets.map((o) => Math.abs(o)));
  const half = maxOff + spec.halfW;
  const c = Math.cos(b.rot || 0);
  const s = Math.sin(b.rot || 0);
  const w = Math.abs(c) * half * 2 + Math.abs(s) * spec.halfH * 2;
  const h = Math.abs(s) * half * 2 + Math.abs(c) * spec.halfH * 2;
  return { x: b.x - w / 2, y: b.y - h / 2, w, h };
}

function dropTargetHit(b, x, y, pad) {
  const c = Math.cos(b.rot || 0);
  const s = Math.sin(b.rot || 0);
  const lx = (x - b.x) * c + (y - b.y) * s;
  const ly = -(x - b.x) * s + (y - b.y) * c;
  const { w, h } = dropTargetSize(b);
  return Math.abs(lx) <= w / 2 + pad && Math.abs(ly) <= h / 2 + pad;
}

function dropTargetBounds(b) {
  const { w, h } = dropTargetSize(b);
  const c = Math.cos(b.rot || 0);
  const s = Math.sin(b.rot || 0);
  const bw = Math.abs(c) * w + Math.abs(s) * h;
  const bh = Math.abs(s) * w + Math.abs(c) * h;
  return { x: b.x - bw / 2, y: b.y - bh / 2, w: bw, h: bh };
}

function orientedRect(b, x0, y0, x1, y1) {
  const c = Math.cos(b.rot || 0);
  const s = Math.sin(b.rot || 0);
  const corners = [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1]
  ].map(([lx, ly]) => ({ x: b.x + lx * c - ly * s, y: b.y + lx * s + ly * c }));
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const mx = Math.min(...xs);
  const my = Math.min(...ys);
  return { x: mx, y: my, w: Math.max(...xs) - mx, h: Math.max(...ys) - my };
}

function jumpRampHit(b, x, y, pad) {
  const { len, w } = jumpRampSize(b);
  const c = Math.cos(b.rot || 0);
  const s = Math.sin(b.rot || 0);
  const lx = (x - b.x) * c + (y - b.y) * s;
  const ly = -(x - b.x) * s + (y - b.y) * c;
  return lx >= -16 - pad && lx <= len + 14 + pad && Math.abs(ly) <= w / 2 + 10 + pad;
}

function jumpRampBounds(b) {
  const { len, w } = jumpRampSize(b);
  return orientedRect(b, -16, -w / 2 - 10, len + 14, w / 2 + 10);
}

function jumpTargetHit(b, x, y, pad) {
  const { w, h } = jumpTargetSize(b);
  const c = Math.cos(b.rot || 0);
  const s = Math.sin(b.rot || 0);
  const lx = (x - b.x) * c + (y - b.y) * s;
  const ly = -(x - b.x) * s + (y - b.y) * c;
  return Math.abs(lx) <= w / 2 + pad && Math.abs(ly) <= h / 2 + pad;
}

function jumpTargetBounds(b) {
  const { w, h } = jumpTargetSize(b);
  return orientedRect(b, -w / 2, -h / 2, w / 2, h / 2);
}

// Magnet crane: the pivot sits at the block position, the arm reaches out
// along its rotation and the magnet tip at the far end grabs the ball.
export function craneTip(b, angle = b.rot || 0) {
  const len = b.len ?? 120;
  return { x: b.x + Math.cos(angle) * len, y: b.y + Math.sin(angle) * len };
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

export function railsLoopFields() {
  return [
    num('loops', 'LOOPS', 1, 3, 1),
    num('radius', 'SIZE', 34, 80, 4),
    num('len', 'LEAD-IN', 40, 200, 10),
    colorField(),
    angleField()
  ];
}

export function uphillFields() {
  return [
    num('loops', 'LOOPS', 1, 3, 1),
    num('radius', 'LOOP SIZE', 34, 72, 4),
    num('len', 'RAMP LENGTH', 80, 220, 10),
    num('points', 'POINTS', 100, 1000, 50),
    colorField(),
    angleField()
  ];
}

function classicBumper(def) {
  return {
    label: def.label,
    short: def.short,
    icon: 'circle-dot',
    tint: def.color,
    rotatable: false,
    defaults: () => ({ r: 30, bounce: 0.55, points: 100, color: def.color, style: 'classic' }),
    fields: [
      num('r', 'RADIUS', 24, 56, 4),
      num('bounce', 'BOUNCE', 0.2, 1, 0.05, { decimals: 2 }),
      num('points', 'POINTS', 10, 500, 10),
      colorField('COLOUR')
    ],
    hit: (b, x, y, pad) => Math.hypot(x - b.x, y - b.y) <= b.r + pad,
    bounds: (b) => ({ x: b.x - b.r, y: b.y - b.r, w: b.r * 2, h: b.r * 2 })
  };
}

function imageLightBlock(def) {
  const fields = [
    num('size', 'SIZE', def.min, def.max, def.step),
    num('solid', 'EDGES SOLID', 0, 1, 1, {
      get: (b) => (b.solid ? 1 : 0),
      set: (b, v) => {
        b.solid = v >= 0.5;
      },
      format: (v) => (v >= 0.5 ? 'ON' : 'OFF')
    }),
    num('blink', 'BLINK', 0, 2, 0.25, { decimals: 2 })
  ];
  if (def.rotatable) fields.push(angleField());
  return {
    label: def.label,
    short: def.short,
    icon: def.icon,
    tint: def.tint,
    rotatable: !!def.rotatable,
    defaults: () => ({ rot: 0, size: def.size, solid: false, blink: 0, color: def.color }),
    fields,
    hit: imageLightHit,
    bounds: imageLightBounds
  };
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

  bumperRed: classicBumper(CLASSIC_BUMPER_DEFS[0]),
  bumperPurple: classicBumper(CLASSIC_BUMPER_DEFS[1]),
  bumperAmber: classicBumper(CLASSIC_BUMPER_DEFS[2]),
  bumperBlue: classicBumper(CLASSIC_BUMPER_DEFS[3]),

  sling: {
    label: 'SLINGSHOT',
    short: 'SLING',
    icon: 'triangle',
    tint: 0xff3fb4,
    rotatable: true,
    defaults: () => ({ rot: 0, scale: 1, kick: 780, points: 50, color: SLING_COLOR }),
    fields: [angleField(), num('kick', 'KICK', 400, 1600, 50), num('points', 'POINTS', 10, 500, 10), colorField()],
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
    defaults: () => ({ rot: 0, count: 3, points: 100, resetDelay: 2, color: 0xffb31f }),
    fields: [
      num('count', 'COUNT', 1, 5, 1),
      num('points', 'POINTS', 10, 500, 10),
      num('resetDelay', 'RESET S', 0.5, 5, 0.5, { decimals: 1 }),
      colorField(),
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

  targetsMini: {
    label: 'MINI TARGETS',
    short: 'MINI',
    icon: 'rows-3',
    tint: 0xff7a9a,
    rotatable: true,
    defaults: () => ({ rot: 0, count: 3, points: 50, resetDelay: 1, color: 0xff7a9a }),
    fields: [
      num('count', 'COUNT', 2, 5, 1),
      num('points', 'POINTS', 10, 300, 10),
      num('resetDelay', 'RESET S', 0.5, 5, 0.5, { decimals: 1 }),
      colorField(),
      angleField()
    ],
    hit: (b, x, y, pad) => targetBankHit(b, x, y, pad),
    bounds: targetBankBounds
  },

  targetSingle: {
    label: 'BIG DROP TARGET',
    short: 'BIG TARGET',
    icon: 'target',
    tint: 0xffb31f,
    rotatable: true,
    defaults: () => ({ rot: 0, width: 44, points: 250, resetDelay: 2.5, color: 0xffb31f }),
    fields: [
      num('width', 'WIDTH', 24, 64, 4),
      num('points', 'POINTS', 50, 1000, 50),
      num('resetDelay', 'RESET S', 0.5, 5, 0.5, { decimals: 1 }),
      colorField(),
      angleField()
    ],
    hit: (b, x, y, pad) => targetBankHit(b, x, y, pad),
    bounds: targetBankBounds
  },

  targetDrop: {
    label: 'DROP TARGET',
    short: 'DROP',
    icon: 'target',
    tint: 0xe6212b,
    rotatable: true,
    defaults: () => ({ rot: 0, width: 30, points: 250, resetDelay: 2.5 }),
    fields: [
      num('width', 'WIDTH', 20, 56, 4),
      num('points', 'POINTS', 50, 1000, 50),
      num('resetDelay', 'RESET S', 0.5, 5, 0.5, { decimals: 1 }),
      angleField()
    ],
    hit: dropTargetHit,
    bounds: dropTargetBounds
  },

  jumpTarget: {
    label: 'JUMP TARGET',
    short: 'JUMP TARGET',
    icon: 'target',
    tint: 0xd72626,
    rotatable: true,
    defaults: () => ({ rot: 0, width: 96, points: 2500 }),
    fields: [
      num('width', 'WIDTH', 64, 140, 8),
      num('points', 'POINTS', 500, 10000, 500),
      angleField()
    ],
    hit: jumpTargetHit,
    bounds: jumpTargetBounds
  },

  targetStar: {
    label: 'STAR TARGET',
    short: 'STAR TARGET',
    icon: 'star',
    tint: 0xffe066,
    rotatable: true,
    defaults: () => ({ rot: 0, points: 300, resetDelay: 2, color: 0xffe066 }),
    fields: [
      num('points', 'POINTS', 50, 1000, 50),
      num('resetDelay', 'RESET S', 0.5, 5, 0.5, { decimals: 1 }),
      colorField(),
      angleField()
    ],
    hit: (b, x, y, pad) => targetBankHit(b, x, y, pad),
    bounds: targetBankBounds
  },

  crane: {
    label: 'MAGNET CRANE',
    short: 'CRANE',
    icon: 'magnet',
    tint: 0xffb31f,
    rotatable: true,
    defaults: () => ({ rot: Math.PI / 2, len: 120, swing: 140 * DEG, points: 500, color: 0xffb31f }),
    fields: [
      num('len', 'ARM LENGTH', 70, 180, 10),
      {
        kind: 'number',
        key: 'swing',
        label: 'SWING',
        min: -170,
        max: 170,
        step: 10,
        suffix: '°',
        get: (b) => Math.round((b.swing ?? 140 * DEG) / DEG),
        set: (b, v) => {
          b.swing = v * DEG;
        }
      },
      num('points', 'POINTS', 100, 1000, 50),
      colorField(),
      angleField()
    ],
    hit: (b, x, y, pad) => {
      const len = b.len ?? 120;
      const c = Math.cos(b.rot || 0);
      const s = Math.sin(b.rot || 0);
      const dx = x - b.x;
      const dy = y - b.y;
      const lx = dx * c + dy * s;
      const ly = -dx * s + dy * c;
      return (
        Math.hypot(lx, ly) <= 26 + pad ||
        (lx >= 0 && lx <= len && Math.abs(ly) <= 12 + pad) ||
        Math.hypot(lx - len, ly) <= 18 + pad
      );
    },
    bounds: (b) => {
      const len = b.len ?? 120;
      const c = Math.cos(b.rot || 0);
      const s = Math.sin(b.rot || 0);
      const xs = [0, c * len];
      const ys = [0, s * len];
      const r = 26;
      const x0 = Math.min(b.x + xs[0], b.x + xs[1]) - r;
      const y0 = Math.min(b.y + ys[0], b.y + ys[1]) - r;
      return {
        x: x0,
        y: y0,
        w: Math.max(b.x + xs[0], b.x + xs[1]) - x0 + r,
        h: Math.max(b.y + ys[0], b.y + ys[1]) - y0 + r
      };
    }
  },

  spinner: {
    label: 'SPINNER',
    short: 'SPINNER',
    icon: 'fan',
    tint: 0x4dffb8,
    rotatable: true,
    defaults: () => ({ rot: 0, spinSpeed: 1, points: 50, color: 0x4dffb8 }),
    fields: [
      num('spinSpeed', 'SPIN', 0.5, 3, 0.25, { decimals: 2 }),
      num('points', 'POINTS', 10, 500, 10),
      colorField(),
      angleField()
    ],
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
    defaults: () => ({ rot: 0, len: 120, bend: 45 * DEG, color: 0x2ee6ff }),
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
      colorField(),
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
    defaults: () => ({ rot: 0, len: 120, bounce: 0.42, color: 0xff3fb4 }),
    fields: [num('len', 'LENGTH', 40, 240, 10), num('bounce', 'BOUNCE', 0.2, 1, 0.05, { decimals: 2 }), colorField(), angleField()],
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
  },

  lightArrow: imageLightBlock(IMAGE_LIGHT_DEFS[0]),
  lightShield: imageLightBlock(IMAGE_LIGHT_DEFS[1]),
  lightRing: imageLightBlock(IMAGE_LIGHT_DEFS[2]),
  lightChevrons: imageLightBlock(IMAGE_LIGHT_DEFS[3]),
  lightArc: imageLightBlock(IMAGE_LIGHT_DEFS[4]),

  ramp: {
    label: 'RAMP',
    short: 'RAMP',
    icon: 'route',
    tint: 0x2ee6ff,
    rotatable: true,
    defaults: () => ({ rot: 0, len: 140, bend: 0, width: 44, bounce: 0.35, color: 0x2ee6ff }),
    fields: [
      num('len', 'LENGTH', 80, 220, 10),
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
      num('width', 'WIDTH', 28, 64, 4),
      num('bounce', 'RAILS', 0.2, 1, 0.05, { decimals: 2 }),
      colorField(),
      angleField()
    ],
    hit: (b, x, y, pad) => {
      const c = Math.cos(b.rot || 0);
      const s = Math.sin(b.rot || 0);
      const lx = (x - b.x) * c + (y - b.y) * s;
      const ly = -(x - b.x) * s + (y - b.y) * c;
      return distToPolyline(lx, ly, guidePoints(b)) <= (b.width ?? 44) / 2 + pad;
    },
    bounds: (b) => {
      const { left, right } = rampPaths(b);
      const pts = localToWorld(b, [...left, ...right]);
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const x0 = Math.min(...xs);
      const y0 = Math.min(...ys);
      return { x: x0, y: y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0 };
    }
  },

  jumpRamp: {
    label: 'JUMP RAMP',
    short: 'JUMP RAMP',
    icon: 'route',
    tint: 0xbfd6e6,
    rotatable: true,
    defaults: () => ({ rot: -Math.PI / 2, len: 140, width: 64, points: 300 }),
    fields: [
      num('len', 'LENGTH', 90, 220, 10),
      num('width', 'WIDTH', 44, 84, 4),
      num('points', 'POINTS', 50, 1000, 50),
      angleField()
    ],
    hit: jumpRampHit,
    bounds: jumpRampBounds
  },

  rails: {
    label: 'LOOP RAILS',
    short: 'LOOP RAILS',
    icon: 'infinity',
    tint: 0xff3fb4,
    rotatable: true,
    defaults: () => ({ rot: 0, loops: 1, radius: 46, len: 90, color: 0xff3fb4 }),
    fields: railsLoopFields(),
    hit: railsHit,
    bounds: railsBounds
  },

  loopL: {
    label: 'LEFT LOOP',
    short: 'LOOP L',
    icon: 'rotate-ccw',
    tint: 0x2ee6ff,
    rotatable: true,
    defaults: () => ({ rot: 0, loops: 1, radius: 46, len: 90, color: 0x2ee6ff }),
    fields: railsLoopFields(),
    hit: railsHit,
    bounds: railsBounds
  },

  loopR: {
    label: 'RIGHT LOOP',
    short: 'LOOP R',
    icon: 'rotate-cw',
    tint: 0xff3fb4,
    rotatable: true,
    defaults: () => ({ rot: 0, loops: 1, radius: 46, len: 90, color: 0xff3fb4 }),
    fields: railsLoopFields(),
    hit: railsHit,
    bounds: railsBounds
  },

  uphillL: {
    label: 'UPHILL LOOP L',
    short: 'UPHILL L',
    icon: 'iteration-ccw',
    tint: 0x2ee6ff,
    rotatable: true,
    defaults: () => ({ rot: -Math.PI / 2, loops: 1, radius: 46, len: 150, points: 500, color: 0x2ee6ff }),
    fields: uphillFields(),
    hit: uphillHit,
    bounds: uphillBounds
  },

  uphillR: {
    label: 'UPHILL LOOP R',
    short: 'UPHILL R',
    icon: 'iteration-cw',
    tint: 0xff3fb4,
    rotatable: true,
    defaults: () => ({ rot: -Math.PI / 2, loops: 1, radius: 46, len: 150, points: 500, color: 0xff3fb4 }),
    fields: uphillFields(),
    hit: uphillHit,
    bounds: uphillBounds
  },

  custom: {
    label: 'CUSTOM BLOCK',
    short: 'CUSTOM',
    icon: 'box',
    tint: 0xffffff,
    rotatable: false,
    defaults: () => ({
      shape: 'bumper',
      name: 'CUSTOM',
      color: 0x2ee6ff,
      glow: 0.6,
      size: 30,
      bounce: 0.55,
      points: 100,
      sound: 'ping'
    }),
    fields: [],
    hit: (b, x, y, pad) => customHit(b, x, y, pad),
    bounds: (b) => customBounds(b)
  }
};

export const BLOCK_KINDS = Object.keys(BLOCK_TYPES);
export const BUILTIN_KINDS = BLOCK_KINDS.filter((k) => k !== 'custom');

// --- custom block geometry -------------------------------------------------

export function customSize(b) {
  const shape = CUSTOM_SHAPES[b.shape] || CUSTOM_SHAPES.bumper;
  const s = b.size ?? shape.defaultSize;
  return Math.max(shape.size.min, Math.min(shape.size.max, s));
}

function customLocal(b, x, y) {
  const c = Math.cos(b.rot || 0);
  const s = Math.sin(b.rot || 0);
  return { lx: (x - b.x) * c + (y - b.y) * s, ly: -(x - b.x) * s + (y - b.y) * c };
}

export function customHit(b, x, y, pad = 0) {
  const size = customSize(b);
  if (b.shape === 'target') {
    const { lx, ly } = customLocal(b, x, y);
    return Math.abs(lx) <= size / 2 + pad && Math.abs(ly) <= TARGET_HALF_H + pad;
  }
  if (b.shape === 'wall') {
    const { lx, ly } = customLocal(b, x, y);
    return Math.abs(lx) <= size / 2 + pad && Math.abs(ly) <= 5 + pad;
  }
  return Math.hypot(x - b.x, y - b.y) <= size + pad;
}

export function customBounds(b) {
  const size = customSize(b);
  if (b.shape === 'target') {
    const half = size / 2;
    const c = Math.cos(b.rot || 0);
    const s = Math.sin(b.rot || 0);
    const w = Math.abs(c) * half * 2 + Math.abs(s) * TARGET_HALF_H * 2;
    const h = Math.abs(s) * half * 2 + Math.abs(c) * TARGET_HALF_H * 2;
    return { x: b.x - w / 2, y: b.y - h / 2, w, h };
  }
  if (b.shape === 'wall') {
    const half = size / 2;
    const c = Math.cos(b.rot || 0);
    const s = Math.sin(b.rot || 0);
    const w = Math.abs(c) * half * 2 + Math.abs(s) * 10;
    const h = Math.abs(s) * half * 2 + Math.abs(c) * 10;
    return { x: b.x - w / 2, y: b.y - h / 2, w, h };
  }
  const r = size + (b.shape === 'light' ? 6 : 0);
  return { x: b.x - r, y: b.y - r, w: r * 2, h: r * 2 };
}

export function isBlockRotatable(b) {
  if (b.type === 'custom') return !!(CUSTOM_SHAPES[b.shape] && CUSTOM_SHAPES[b.shape].rotatable);
  return !!(BLOCK_TYPES[b.type] && BLOCK_TYPES[b.type].rotatable);
}

export function blockFields(b) {
  if (b.type !== 'custom') return BLOCK_TYPES[b.type].fields;
  const out = [num('points', 'POINTS', 10, 500, 10)];
  if (b.shape === 'bumper' || b.shape === 'wall' || b.shape === 'target') {
    out.push(num('bounce', 'BOUNCE', 0.2, 1, 0.05, { decimals: 2 }));
  }
  if (CUSTOM_SHAPES[b.shape] && CUSTOM_SHAPES[b.shape].rotatable) out.push(angleField());
  return out;
}

export function blockLabel(b) {
  if (b.type === 'custom') return String(b.name || 'CUSTOM').toUpperCase();
  return BLOCK_TYPES[b.type] ? BLOCK_TYPES[b.type].label : 'BLOCK';
}

export function makeCustomDef(c) {
  const shape = CUSTOM_SHAPES[c.shape] ? c.shape : 'bumper';
  const sound = CUSTOM_SOUNDS.some((s) => s.id === c.sound) ? c.sound : 'ping';
  return {
    id: 'cb' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36),
    name: (c.name || '').trim().slice(0, 20) || `CUSTOM ${CUSTOM_SHAPES[shape].label}`,
    shape,
    color: c.color,
    glow: c.glow,
    size: c.size,
    bounce: c.bounce,
    points: c.points,
    sound
  };
}

export function makeCustomBlock(def, x, y) {
  return {
    type: 'custom',
    x,
    y,
    rot: 0,
    defId: def.id,
    name: def.name,
    shape: def.shape,
    color: def.color,
    glow: def.glow,
    size: def.size,
    bounce: def.bounce,
    points: def.points,
    sound: def.sound
  };
}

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
  } else if (b.type === 'custom' && b.shape === 'wall') {
    const half = customSize(b) / 2;
    const [p, q] = localToWorld(b, [
      { x: -half, y: 0 },
      { x: half, y: 0 }
    ]);
    segs.push({ x1: p.x, y1: p.y, x2: q.x, y2: q.y, e: b.bounce ?? 0.42 });
  } else if (b.type === 'ramp') {
    const { left, right } = rampPaths(b);
    for (const path of [left, right]) {
      const pts = localToWorld(b, path);
      for (let i = 0; i + 1 < pts.length; i++) {
        segs.push({ x1: pts[i].x, y1: pts[i].y, x2: pts[i + 1].x, y2: pts[i + 1].y, e: b.bounce ?? 0.35 });
      }
    }
  } else if (b.type === 'jumpRamp') {
    const { left, right } = jumpRampSidePaths(b);
    for (const path of [left, right]) {
      const pts = localToWorld(b, path);
      for (let i = 0; i + 1 < pts.length; i++) {
        segs.push({ x1: pts[i].x, y1: pts[i].y, x2: pts[i + 1].x, y2: pts[i + 1].y, e: 0.32 });
      }
    }
  } else if (b.type === 'rails' || b.type === 'loopL' || b.type === 'loopR') {
    const pts = localToWorld(b, railsPath(b));
    for (let i = 0; i + 1 < pts.length; i++) {
      segs.push({ x1: pts[i].x, y1: pts[i].y, x2: pts[i + 1].x, y2: pts[i + 1].y, e: 0.35 });
    }
  } else if (isImageLight(b) && b.solid) {
    for (const seg of imageLightOutlineSegments(b)) segs.push(seg);
  }

  return segs;
}

function cleanCustomDefs(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((d) => d && typeof d.id === 'string' && CUSTOM_SHAPES[d.shape])
    .map((d) => ({
      id: d.id,
      name: String(d.name || 'CUSTOM').slice(0, 20),
      shape: d.shape,
      color: typeof d.color === 'number' ? d.color : 0x2ee6ff,
      glow: typeof d.glow === 'number' ? Math.max(0, Math.min(1, d.glow)) : 0.6,
      size: typeof d.size === 'number' ? d.size : CUSTOM_SHAPES[d.shape].defaultSize,
      bounce: typeof d.bounce === 'number' ? d.bounce : 0.55,
      points: typeof d.points === 'number' ? d.points : 100,
      sound: CUSTOM_SOUNDS.some((s) => s.id === d.sound) ? d.sound : 'ping'
    }));
}

const validBlock = (b) =>
  b &&
  typeof b.x === 'number' &&
  typeof b.y === 'number' &&
  (b.type === 'custom' ? !!CUSTOM_SHAPES[b.shape] : !!BLOCK_TYPES[b.type]);

// Layouts are stored as { bg, blocks: [...], customBlocks: [...] }. Older
// saves kept separate bumpers/slings arrays; migrate those so nothing is lost.
export function migrateLayout(layout) {
  if (!layout || typeof layout !== 'object') return null;

  if (Array.isArray(layout.blocks)) {
    const blocks = layout.blocks.filter(validBlock);
    return { bg: typeof layout.bg === 'string' ? layout.bg : null, blocks, customBlocks: cleanCustomDefs(layout.customBlocks) };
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
    return { bg: typeof layout.bg === 'string' ? layout.bg : null, blocks, customBlocks: [] };
  }

  return null;
}
