// The editable table layout: the bumpers and slingshots the player places in
// the Table Maker. Also builds the collision segments for a layout and
// persists the active table in localStorage.

import { WALL_SEGMENTS } from './table.js';

export const GRID = 24;
const STORAGE_KEY = 'pinballMaker.activeTable.v1';
const BG_KEY = 'pinballMaker.activeBg.v1';

export const BUMPER_COLORS = [0x2ee6ff, 0xff3fb4, 0xffb31f, 0x4dffb8, 0x9a6bff];
export const SLING_COLOR = 0xff3fb4;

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

export function defaultLayout() {
  return {
    bg: null,
    bumpers: [
      { x: 150, y: 400, r: 30, points: 100, color: 0x2ee6ff },
      { x: 344, y: 400, r: 30, points: 100, color: 0xff3fb4 },
      { x: 247, y: 285, r: 32, points: 150, color: 0xffb31f }
    ],
    slings: [
      { x: 93.7, y: 708, rot: 0, flip: false, scale: 1, points: 50, color: 0xff3fb4 },
      { x: 400.3, y: 708, rot: 0, flip: true, scale: 1, points: 50, color: 0x2ee6ff }
    ]
  };
}

export function cloneLayout(layout) {
  return JSON.parse(JSON.stringify(layout));
}

// Collision segments for a layout: the fixed walls plus each slingshot as a
// closed solid triangle whose A–C face kicks.
export function layoutSegments(layout) {
  const segs = WALL_SEGMENTS.map((s) => ({ ...s }));

  layout.slings.forEach((s, index) => {
    const [A, B, C] = slingPoints(s);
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

    edge(A, C, { kick: true, sling: index });
    edge(C, B, { e: 0.35 });
    edge(A, B, { e: 0.35 });
  });

  return segs;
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

function validLayout(layout) {
  return (
    layout &&
    Array.isArray(layout.bumpers) &&
    Array.isArray(layout.slings) &&
    layout.bumpers.every((b) => typeof b.x === 'number' && typeof b.y === 'number' && typeof b.r === 'number') &&
    layout.slings.every((s) => typeof s.x === 'number' && typeof s.y === 'number')
  );
}

export function loadActiveLayout() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultLayout();
    const parsed = JSON.parse(raw);
    if (validLayout(parsed)) {
      if (typeof parsed.bg !== 'string') parsed.bg = null;
      if (!parsed.bg) parsed.bg = window.localStorage.getItem(BG_KEY) || null;
      return parsed;
    }
  } catch (e) {
    // storage unavailable or corrupt: fall back to the built-in layout
  }
  return defaultLayout();
}

// The photo is stored under its own key (it can be a few hundred KB), while
// the layout JSON stays small. Returns { ok, bgSaved }.
export function saveActiveLayout(layout) {
  let ok = false;
  let bgSaved = true;
  try {
    const { bg, ...rest } = layout;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(rest));
    ok = true;
    if (bg) {
      try {
        window.localStorage.setItem(BG_KEY, bg);
      } catch (e) {
        bgSaved = false;
      }
    } else {
      window.localStorage.removeItem(BG_KEY);
    }
  } catch (e) {
    ok = false;
  }
  return { ok, bgSaved };
}

// A session draft: what the Table Maker is editing, kept in memory so a live
// preview returns to the editor with the unsaved edits intact.
let sessionDraft = null;

export function setDraft(layout) {
  sessionDraft = cloneLayout(layout);
}

export function getDraft() {
  return sessionDraft ? cloneLayout(sessionDraft) : null;
}
