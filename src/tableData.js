// The editable table layouts: the blocks the player places in the Table Maker.
// Up to five tables are kept in localStorage, each with a name, a thumbnail
// preview, its block layout, its custom blocks and any other table settings.
// Each table's background photo lives under its own key so the table list
// stays small. Block shapes and settings live in blocks.js.

import {
  migrateLayout,
  BLOCK_TYPES,
  isBumperBlock,
  isLightBlock,
  isImageLight,
  imageLightSize,
  dropTargetSize,
  jumpRampSize,
  jumpTargetParts,
  slingPoints,
  guidePoints,
  rampPaths,
  railsPath,
  uphillPath,
  craneTip,
  localToWorld,
  SPINNER_RADIUS
} from './blocks.js';
import { TABLE_ANGLE } from './table.js';
import { normalizeTableColors, DEFAULT_TABLE_COLORS } from './palette.js';
import { normalizeMissions } from './missions.js';
import { normalizeDecals } from './decals.js';

export const GRID = 24;
export const MAX_TABLES = 5;

const STORE_KEY = 'pinballMaker.tables.v1';
const LEGACY_KEY = 'pinballMaker.activeTable.v1';
const LEGACY_BG_KEY = 'pinballMaker.activeBg.v1';
const bgKey = (id) => `pinballMaker.bg.${id}`;
const decalKey = (tableId, decalId) => `pinballMaker.decal.${tableId}.${decalId}`;

export function defaultLayout() {
  return {
    bg: null,
    angle: TABLE_ANGLE.default,
    colors: { ...DEFAULT_TABLE_COLORS },
    customBlocks: [],
    missions: [],
    decals: [],
    blocks: []
  };
}

export function cloneLayout(layout) {
  return JSON.parse(JSON.stringify(layout));
}

function uid() {
  return 't' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36);
}

function cleanName(name, fallback = 'MY TABLE') {
  const s = String(name || '').trim().slice(0, 24);
  return s || fallback;
}

// --- thumbnail preview -----------------------------------------------------
// A small JPEG of the table's block layout, stored with the table so the
// Tables screen can show every slot at a glance.

const hex = (n) => '#' + (n >>> 0).toString(16).padStart(6, '0').slice(-6);

function strokePath(ctx, pts, k) {
  if (!pts.length) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x * k, pts[0].y * k);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x * k, pts[i].y * k);
  ctx.stroke();
}

function drawThumbBlock(ctx, b, k) {
  const visible = b.type === 'custom' ? b.shape : isBumperBlock(b) ? 'bumper' : isLightBlock(b) ? 'light' : b.type;
  const color = b.color ?? (BLOCK_TYPES[b.type] && BLOCK_TYPES[b.type].tint) ?? 0xffffff;
  ctx.save();
  ctx.strokeStyle = hex(color);
  ctx.fillStyle = hex(color);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (visible === 'bumper' || visible === 'spinner' || visible === 'light') {
    let r = 24;
    if (b.type === 'custom') r = b.size ?? 24;
    else if (isBumperBlock(b)) r = b.r ?? 30;
    else if (isImageLight(b)) {
      const s = imageLightSize(b);
      r = Math.max(s.w, s.h) / 2;
    } else if (b.type === 'light') r = b.size ?? 10;
    else r = SPINNER_RADIUS;
    const rr = Math.max(1.5, r * k);
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(b.x * k, b.y * k, rr, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.beginPath();
    ctx.arc(b.x * k, b.y * k, Math.max(0.8, rr * 0.45), 0, Math.PI * 2);
    ctx.stroke();
  } else if (visible === 'sling') {
    const pts = slingPoints(b);
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.moveTo(pts[0].x * k, pts[0].y * k);
    ctx.lineTo(pts[1].x * k, pts[1].y * k);
    ctx.lineTo(pts[2].x * k, pts[2].y * k);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else if (visible === 'targets' || visible === 'target' || visible === 'targetsMini') {
    const half =
      visible === 'targetsMini'
        ? (Math.max(2, Math.min(5, Math.round(b.count ?? 3))) * 18) / 2
        : visible === 'targets'
          ? (Math.max(1, Math.round(b.count ?? 3)) * 26) / 2
          : (b.size ?? 40) / 2;
    ctx.save();
    ctx.translate(b.x * k, b.y * k);
    ctx.rotate(b.rot || 0);
    ctx.fillRect(-half * k, -3, half * 2 * k, 6);
    ctx.restore();
  } else if (visible === 'targetSingle') {
    const half = Math.max(24, Math.min(64, b.width ?? 44)) / 2;
    ctx.save();
    ctx.translate(b.x * k, b.y * k);
    ctx.rotate(b.rot || 0);
    ctx.fillRect(-half * k, -3, half * 2 * k, 6);
    ctx.restore();
  } else if (visible === 'targetDrop') {
    const { w, h } = dropTargetSize(b);
    ctx.save();
    ctx.translate(b.x * k, b.y * k);
    ctx.rotate(b.rot || 0);
    ctx.globalAlpha = 0.8;
    ctx.fillRect((-w / 2) * k, (-h / 2) * k, w * k, h * k);
    ctx.fillStyle = '#e01e28';
    ctx.globalAlpha = 1;
    ctx.fillRect((-w * 0.34) * k, (-h / 2 + h * 0.08) * k, w * 0.68 * k, h * 0.14 * k);
    ctx.restore();
  } else if (visible === 'jumpRamp') {
    const { len, w } = jumpRampSize(b);
    const pts = localToWorld(b, [
      { x: 0, y: 0 },
      { x: len, y: 0 }
    ]);
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2, w * k * 0.72);
    ctx.strokeStyle = 'rgba(176,196,210,0.55)';
    strokePath(ctx, pts, k);
  } else if (visible === 'jumpTarget') {
    const p = jumpTargetParts(b);
    const pts = localToWorld(b, [
      { x: -p.postX, y: p.postTopY },
      { x: -p.postX, y: p.postBottomY },
      { x: p.postX, y: p.postTopY },
      { x: p.postX, y: p.postBottomY },
      { x: 0, y: p.targetY }
    ]);
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1.2, p.postR * 2 * k);
    ctx.strokeStyle = 'rgba(205,214,221,0.85)';
    strokePath(ctx, [pts[0], pts[1]], k);
    strokePath(ctx, [pts[2], pts[3]], k);
    ctx.fillStyle = '#d72626';
    ctx.beginPath();
    ctx.arc(pts[4].x * k, pts[4].y * k, Math.max(1.5, p.targetR * k), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f4ebd7';
    ctx.beginPath();
    ctx.arc(pts[4].x * k, pts[4].y * k, Math.max(0.8, p.targetR * 0.55 * k), 0, Math.PI * 2);
    ctx.fill();
  } else if (visible === 'targetStar') {
    ctx.save();
    ctx.translate(b.x * k, b.y * k);
    ctx.rotate(b.rot || 0);
    ctx.beginPath();
    for (let j = 0; j < 10; j++) {
      const r = (j % 2 === 0 ? 15 : 7) * k;
      const a = -Math.PI / 2 + (j * Math.PI) / 5;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (j === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  } else if (visible === 'crane') {
    const tip = craneTip(b);
    ctx.lineWidth = 2.2;
    strokePath(ctx, [{ x: b.x, y: b.y }, tip], k);
    ctx.beginPath();
    ctx.arc(tip.x * k, tip.y * k, 9 * k, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(b.x * k, b.y * k, 5 * k, 0, Math.PI * 2);
    ctx.fill();
  } else if (visible === 'wall') {
    const half = (b.type === 'custom' ? b.size ?? 40 : b.len ?? 120) / 2;
    const pts = localToWorld(b, [
      { x: -half, y: 0 },
      { x: half, y: 0 }
    ]);
    ctx.lineWidth = 2.4;
    strokePath(ctx, pts, k);
  } else if (visible === 'guide') {
    ctx.lineWidth = 1.6;
    strokePath(ctx, localToWorld(b, guidePoints(b)), k);
  } else if (visible === 'ramp') {
    const { left, right } = rampPaths(b);
    ctx.lineWidth = 1.4;
    strokePath(ctx, localToWorld(b, left), k);
    strokePath(ctx, localToWorld(b, right), k);
  } else if (visible === 'rails' || visible === 'loopL' || visible === 'loopR') {
    ctx.lineWidth = 1.6;
    strokePath(ctx, localToWorld(b, railsPath(b)), k);
  } else if (visible === 'uphillL' || visible === 'uphillR') {
    ctx.lineWidth = 1.6;
    strokePath(ctx, localToWorld(b, uphillPath(b)), k);
  } else if (visible === 'rollover') {
    ctx.save();
    ctx.translate(b.x * k, b.y * k);
    ctx.rotate(b.rot || 0);
    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    ctx.ellipse(0, 0, 26 * k, 14 * k, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

export function buildThumbnail(layout) {
  try {
    const W = 144;
    const H = Math.round((W / 540) * 1920);
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const k = W / 540;

    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0a0d2e');
    bg.addColorStop(0.5, '#140c3a');
    bg.addColorStop(1, '#07061c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // dome arc and playfield frame
    ctx.strokeStyle = 'rgba(46,230,255,0.45)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(270 * k, 270 * k, 246 * k, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(120,140,255,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(24 * k, 270 * k);
    ctx.lineTo(24 * k, 1520 * k);
    ctx.lineTo(114 * k, 1832 * k);
    ctx.moveTo(516 * k, 270 * k);
    ctx.lineTo(516 * k, 1862 * k);
    ctx.stroke();

    // flippers
    ctx.strokeStyle = 'rgba(143,162,255,0.55)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(130 * k, 1818 * k);
    ctx.lineTo(220 * k, 1858 * k);
    ctx.moveTo(364 * k, 1818 * k);
    ctx.lineTo(274 * k, 1858 * k);
    ctx.stroke();

    for (const b of (layout && layout.blocks) || []) drawThumbBlock(ctx, b, k);

    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, W - 1, H - 1);

    return canvas.toDataURL('image/jpeg', 0.72);
  } catch (e) {
    return null;
  }
}

// --- storage ---------------------------------------------------------------

let cache = null;

// --- image storage ---------------------------------------------------------
// Imported GIFs and photos are far bigger than localStorage's ~5 MB quota, so
// they are kept in IndexedDB while the small table list stays in localStorage.
// hydrateTableImages() loads them into memory before the game boots, which
// keeps every table read synchronous for the rest of the app.

const IMG_DB_NAME = 'pinballMaker.images.v1';
const IMG_STORE_NAME = 'images';
const IMG_PREFIXES = ['pinballMaker.bg.', 'pinballMaker.decal.'];

let imageMem = new Map();
let imageStored = new Map();
let imageDb = null;
let imageDbTried = false;
let imageDbPromise = null;
let imageWriteChain = Promise.resolve();
let imageWriteOk = true;
let imageStorageMode = 'local';

function isTableImageKey(key) {
  return typeof key === 'string' && IMG_PREFIXES.some((p) => key.startsWith(p));
}

function openImageDb() {
  if (imageDbPromise) return imageDbPromise;
  imageDbPromise = new Promise((resolve) => {
    let done = false;
    const finish = (db) => {
      if (done) return;
      done = true;
      resolve(db);
    };
    try {
      if (typeof indexedDB === 'undefined') {
        finish(null);
        return;
      }
      const req = indexedDB.open(IMG_DB_NAME, 1);
      req.onupgradeneeded = () => {
        try {
          const db = req.result;
          if (!db.objectStoreNames.contains(IMG_STORE_NAME)) db.createObjectStore(IMG_STORE_NAME);
        } catch (e) {
          // createObjectStore is best-effort
        }
      };
      req.onsuccess = () => finish(req.result);
      req.onerror = () => finish(null);
      req.onblocked = () => finish(null);
    } catch (e) {
      finish(null);
    }
    setTimeout(() => finish(null), 2500);
  });
  return imageDbPromise;
}

function idbReadAll(db) {
  return new Promise((resolve) => {
    const out = new Map();
    try {
      const tx = db.transaction(IMG_STORE_NAME, 'readonly');
      const req = tx.objectStore(IMG_STORE_NAME).openCursor();
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur) {
          resolve(out);
          return;
        }
        if (typeof cur.value === 'string') out.set(String(cur.key), cur.value);
        cur.continue();
      };
      req.onerror = () => resolve(out);
    } catch (e) {
      resolve(out);
    }
  });
}

function idbWrite(entries, removals) {
  return new Promise((resolve) => {
    if (!imageDb) {
      resolve(false);
      return;
    }
    try {
      const tx = imageDb.transaction(IMG_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IMG_STORE_NAME);
      for (const [k, v] of entries) store.put(v, k);
      for (const k of removals) store.delete(k);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch (e) {
      resolve(false);
    }
  });
}

function legacyTableImages() {
  const out = new Map();
  try {
    const ls = window.localStorage;
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (!k || !isTableImageKey(k)) continue;
      const v = ls.getItem(k);
      if (v) out.set(k, v);
    }
  } catch (e) {
    // storage unavailable
  }
  return out;
}

function removeLegacyImages(keys) {
  try {
    for (const k of keys) window.localStorage.removeItem(k);
  } catch (e) {
    // ignore
  }
}

function readStoredImage(key) {
  if (imageMem.has(key)) return imageMem.get(key) || null;
  try {
    return window.localStorage.getItem(key) || null;
  } catch (e) {
    return null;
  }
}

// Resolve once every queued image save has finished; false means at least one
// picture could not be stored by the device.
export function flushTableImages() {
  return imageWriteChain.then(() => imageWriteOk).catch(() => false);
}

// Move the table images into IndexedDB and load them into memory. Called once
// before the game starts; safe to call when IndexedDB is unavailable.
export async function hydrateTableImages() {
  if (imageDbTried) return;
  imageDbTried = true;
  const legacy = legacyTableImages();
  imageDb = await openImageDb();
  if (!imageDb) {
    imageStorageMode = 'local';
    for (const [k, v] of legacy) imageMem.set(k, v);
    return;
  }
  const stored = await idbReadAll(imageDb);
  imageMem = stored;
  imageStored = new Map(stored);
  const migrated = [];
  for (const [k, v] of legacy) {
    if (!imageMem.has(k)) {
      imageMem.set(k, v);
      migrated.push([k, v]);
    }
  }
  if (migrated.length) {
    const ok = await idbWrite(migrated, []);
    if (ok) {
      for (const [k, v] of migrated) imageStored.set(k, v);
      removeLegacyImages(legacy.keys());
      imageStorageMode = 'idb';
    } else {
      imageStorageMode = 'local';
    }
  } else {
    removeLegacyImages(legacy.keys());
    imageStorageMode = 'idb';
  }
}

function readTable(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') return null;
  const rawLayout = raw.layout && typeof raw.layout === 'object' ? raw.layout : null;
  const migrated = migrateLayout(rawLayout) || defaultLayout();
  const layout = { ...(rawLayout || {}), ...migrated };
  if (!Array.isArray(layout.customBlocks)) layout.customBlocks = [];
  const angle = Number(layout.angle);
  layout.angle = Number.isFinite(angle)
    ? Math.max(TABLE_ANGLE.min, Math.min(TABLE_ANGLE.max, angle))
    : TABLE_ANGLE.default;
  layout.colors = normalizeTableColors(layout.colors);
  layout.missions = normalizeMissions(layout.missions);
  layout.bg = readStoredImage(bgKey(raw.id));
  const decalGeom = Array.isArray(rawLayout && rawLayout.decals) ? rawLayout.decals : [];
  const hydrated = [];
  for (const d of decalGeom) {
    if (!d || typeof d.id !== 'string') continue;
    const src = readStoredImage(decalKey(raw.id, d.id));
    if (src) hydrated.push({ ...d, src });
  }
  layout.decals = normalizeDecals(hydrated);
  return {
    id: raw.id,
    name: cleanName(raw.name),
    thumb: typeof raw.thumb === 'string' ? raw.thumb : null,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0,
    layout
  };
}

function readStore() {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.tables)) return null;
    const tables = data.tables.map(readTable).filter(Boolean).slice(0, MAX_TABLES);
    if (!tables.length) return null;
    const activeId = tables.some((t) => t.id === data.activeId) ? data.activeId : tables[0].id;
    return { activeId, tables };
  } catch (e) {
    return null;
  }
}

function migrateLegacy() {
  let layout = null;
  let bg = null;
  try {
    const raw = window.localStorage.getItem(LEGACY_KEY);
    if (raw) layout = migrateLayout(JSON.parse(raw));
    bg = window.localStorage.getItem(LEGACY_BG_KEY);
  } catch (e) {
    layout = null;
  }
  const l = layout || defaultLayout();
  if (!Array.isArray(l.customBlocks)) l.customBlocks = [];
  if (typeof l.angle !== 'number') l.angle = TABLE_ANGLE.default;
  l.colors = normalizeTableColors(l.colors);
  l.missions = normalizeMissions(l.missions);
  l.decals = normalizeDecals(l.decals);
  if (!l.bg) l.bg = bg || null;
  const id = uid();
  const table = { id, name: 'MY TABLE', thumb: buildThumbnail(l), updatedAt: Date.now(), layout: l };
  const store = { activeId: id, tables: [table] };
  persist(store);
  try {
    window.localStorage.removeItem(LEGACY_KEY);
    window.localStorage.removeItem(LEGACY_BG_KEY);
  } catch (e) {
    // legacy keys left behind harmlessly
  }
  return store;
}

function loadStore() {
  if (externalStore) return externalStore;
  if (cache) return cache;
  cache = readStore() || migrateLegacy();
  return cache;
}

// Writes the table list, then each table's photo under its own key. Returns
// { ok, bgSaved } so callers can tell a full storage apart from a big photo.
function persist(store) {
  if (externalStore) {
    cache = externalStore;
    return { ok: true, bgSaved: true };
  }
  const slim = {
    activeId: store.activeId,
    tables: store.tables.map((t) => {
      const { bg, decals, ...rest } = t.layout;
      const decalGeom = (decals || []).map(({ src, ...geom }) => geom);
      return {
        id: t.id,
        name: t.name,
        thumb: t.thumb || null,
        updatedAt: t.updatedAt || 0,
        layout: { ...rest, decals: decalGeom }
      };
    })
  };
  let ok = false;
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(slim));
    ok = true;
  } catch (e) {
    return { ok: false, bgSaved: false };
  }
  const desired = new Map();
  for (const t of store.tables) {
    if (typeof t.layout.bg === 'string' && t.layout.bg) desired.set(bgKey(t.id), t.layout.bg);
    for (const d of t.layout.decals || []) {
      if (d && typeof d.id === 'string' && typeof d.src === 'string' && d.src) {
        desired.set(decalKey(t.id, d.id), d.src);
      }
    }
  }
  const stale = [];
  for (const k of imageMem.keys()) {
    if (!desired.has(k)) stale.push(k);
  }
  for (const [k, v] of desired) imageMem.set(k, v);
  for (const k of stale) imageMem.delete(k);

  if (imageStorageMode === 'idb' && imageDb) {
    const writes = [];
    for (const [k, v] of desired) {
      if (imageStored.get(k) !== v) writes.push([k, v]);
    }
    const removals = stale.filter((k) => imageStored.has(k));
    for (const k of stale) imageStored.delete(k);
    if (writes.length || removals.length) {
      imageWriteChain = imageWriteChain.then(async () => {
        const saved = await idbWrite(writes, removals);
        if (saved) {
          for (const [k, v] of writes) {
            if (imageMem.get(k) === v) imageStored.set(k, v);
          }
          for (const k of removals) {
            if (!imageMem.has(k)) imageStored.delete(k);
          }
          // IndexedDB owns the new pictures now; drop their old localStorage copies.
          removeLegacyImages([...desired.keys(), ...stale]);
          imageWriteOk = true;
          return true;
        }
        // IndexedDB failed: keep a localStorage copy so the pictures survive.
        let localOk = true;
        for (const [k, v] of writes) {
          try {
            window.localStorage.setItem(k, v);
          } catch (e) {
            localOk = false;
          }
        }
        for (const k of removals) {
          try {
            window.localStorage.removeItem(k);
          } catch (e) {
            // ignore
          }
        }
        imageWriteOk = localOk;
        return false;
      });
    } else {
      // Everything is already in IndexedDB; old localStorage copies can go.
      removeLegacyImages([...desired.keys(), ...stale]);
      imageWriteOk = true;
    }
    cache = store;
    return { ok: true, bgSaved: true };
  }

  let bgSaved = true;
  removeLegacyImages(stale);
  for (const t of store.tables) {
    try {
      if (t.layout.bg) window.localStorage.setItem(bgKey(t.id), t.layout.bg);
      else window.localStorage.removeItem(bgKey(t.id));
    } catch (e) {
      bgSaved = false;
    }
    for (const d of t.layout.decals || []) {
      try {
        if (d.src) window.localStorage.setItem(decalKey(t.id, d.id), d.src);
      } catch (e) {
        bgSaved = false;
      }
    }
  }
  cache = store;
  return { ok: true, bgSaved };
}

// --- public api ------------------------------------------------------------

// Exported standalone games bring their tables with them instead of reading
// Pinball Maker's saved tables. The external store uses the same shape as the
// local one, so every reader below (active layout, active name, leaderboards)
// keeps working unchanged.
let externalStore = null;
let scoreAdapter = null;

export function setExternalTables(tables, activeId) {
  const list = (Array.isArray(tables) ? tables : [])
    .filter((t) => t && typeof t.id === 'string' && t.id)
    .map((t) => ({
      id: t.id,
      name: cleanName(t.name, 'PINBALL TABLE').slice(0, 40),
      thumb: typeof t.thumb === 'string' ? t.thumb : null,
      updatedAt: typeof t.updatedAt === 'number' ? t.updatedAt : Date.now(),
      layout: t.layout && typeof t.layout === 'object' ? cloneLayout(t.layout) : defaultLayout()
    }));
  if (!list.length) return false;
  const pick = list.some((t) => t.id === activeId) ? activeId : list[0].id;
  externalStore = { activeId: pick, tables: list };
  cache = externalStore;
  return true;
}

export function clearExternalTables() {
  externalStore = null;
  cache = null;
}

// An optional synchronous score store (the standalone game's host can keep
// high scores in a file on disk). Reads and writes go through this adapter.
export function setScoreAdapter(adapter) {
  scoreAdapter = adapter && typeof adapter === 'object' ? adapter : null;
}

export function listTables() {
  const store = loadStore();
  return store.tables.map((t) => {
    if (!t.thumb) t.thumb = buildThumbnail(t.layout);
    return {
      id: t.id,
      name: t.name,
      thumb: t.thumb,
      updatedAt: t.updatedAt,
      active: t.id === store.activeId,
      blockCount: t.layout.blocks.length,
      customCount: t.layout.customBlocks.length
    };
  });
}

export function getActiveTableId() {
  return loadStore().activeId;
}

export function getActiveTableName() {
  const store = loadStore();
  const t = store.tables.find((x) => x.id === store.activeId) || store.tables[0];
  return t.name;
}

// --- per-table high-score leaderboard ---------------------------------------
// Each table keeps a local top-ten board instead of a single high score.

export const MAX_SCORES = 10;
const scoresKey = (id) => `pinballMaker.leaderboard.v1.${id}`;
const legacyScoreKey = (id) => `pinballMaker.highscore.${id}`;

function cleanScoreInitials(v) {
  const s = String(v || '')
    .toUpperCase()
    .replace(/[^A-Z-]/g, '')
    .slice(0, 3);
  return (s || 'AAA').padEnd(3, 'A').slice(0, 3);
}

function normalizeScores(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((e) => e && typeof e === 'object' && Number.isFinite(Number(e.score)) && Number(e.score) > 0)
    .map((e) => ({
      initials: cleanScoreInitials(e.initials),
      score: Math.round(Number(e.score)),
      ball: typeof e.ball === 'string' ? e.ball : '',
      angle: Number.isFinite(Number(e.angle)) ? Number(e.angle) : TABLE_ANGLE.default,
      at: Number.isFinite(Number(e.at)) ? Number(e.at) : 0
    }))
    .sort((a, b) => b.score - a.score || a.at - b.at)
    .slice(0, MAX_SCORES);
}

function readScores(tableId) {
  if (scoreAdapter) {
    try {
      return normalizeScores(scoreAdapter.load(tableId));
    } catch (e) {
      return [];
    }
  }
  try {
    const raw = window.localStorage.getItem(scoresKey(tableId));
    if (raw === null) return null;
    return normalizeScores(JSON.parse(raw));
  } catch (e) {
    return null;
  }
}

function writeScores(tableId, list) {
  if (scoreAdapter) {
    try {
      scoreAdapter.save(tableId, list);
      return true;
    } catch (e) {
      return false;
    }
  }
  try {
    window.localStorage.setItem(scoresKey(tableId), JSON.stringify(list));
    return true;
  } catch (e) {
    return false;
  }
}

// The board for a table. A single legacy high score is moved onto the board
// once so an existing record is not lost.
export function loadLeaderboard(tableId) {
  const stored = readScores(tableId);
  if (stored) return stored;
  let legacy = 0;
  try {
    legacy = parseInt(window.localStorage.getItem(legacyScoreKey(tableId)), 10) || 0;
  } catch (e) {
    legacy = 0;
  }
  if (legacy > 0) {
    const seeded = normalizeScores([
      { initials: '---', score: legacy, ball: '', angle: TABLE_ANGLE.default, at: 0 }
    ]);
    writeScores(tableId, seeded);
    return seeded;
  }
  return [];
}

export function highScoreFor(tableId) {
  const list = loadLeaderboard(tableId);
  return list.length ? list[0].score : 0;
}

// The 0-based place a score would take on the board, or -1 when it does not
// make the top ten.
export function scoreRank(tableId, score) {
  const s = Math.floor(Number(score) || 0);
  if (s <= 0) return -1;
  const list = loadLeaderboard(tableId);
  if (list.length >= MAX_SCORES && s <= list[list.length - 1].score) return -1;
  const idx = list.findIndex((e) => s > e.score);
  return idx < 0 ? list.length : idx;
}

export function addLeaderboardScore(tableId, entry) {
  const list = loadLeaderboard(tableId);
  const score = Math.max(0, Math.round(Number(entry && entry.score) || 0));
  if (score <= 0) return { entries: list, rank: -1 };
  const item = {
    initials: cleanScoreInitials(entry.initials),
    score,
    ball: typeof entry.ball === 'string' ? entry.ball : '',
    angle: Number.isFinite(Number(entry.angle)) ? Number(entry.angle) : TABLE_ANGLE.default,
    at: Number.isFinite(Number(entry.at)) ? Number(entry.at) : Date.now()
  };
  const next = [...list, item].sort((a, b) => b.score - a.score || a.at - b.at).slice(0, MAX_SCORES);
  writeScores(tableId, next);
  return { entries: next, rank: next.indexOf(item), entry: item };
}

export function clearLeaderboard(tableId) {
  writeScores(tableId, []);
}

export function getTable(id) {
  const store = loadStore();
  const t = store.tables.find((x) => x.id === id);
  if (!t) return null;
  return { id: t.id, name: t.name, thumb: t.thumb, updatedAt: t.updatedAt, layout: cloneLayout(t.layout) };
}

export function loadActiveLayout() {
  const store = loadStore();
  const t = store.tables.find((x) => x.id === store.activeId) || store.tables[0];
  return cloneLayout(t.layout);
}

export function saveActiveLayout(layout) {
  return updateTableLayout(loadStore().activeId, layout);
}

export function updateTableLayout(id, layout) {
  const store = loadStore();
  const t = store.tables.find((x) => x.id === id);
  if (!t) return { ok: false, bgSaved: false };
  const next = cloneLayout(layout);
  if (!Array.isArray(next.customBlocks)) next.customBlocks = [];
  t.layout = next;
  t.thumb = buildThumbnail(next);
  t.updatedAt = Date.now();
  return persist(store);
}

export function setActiveTable(id) {
  const store = loadStore();
  if (!store.tables.some((t) => t.id === id)) return false;
  store.activeId = id;
  persist(store);
  return true;
}

export function createTable(name, layout) {
  const store = loadStore();
  if (store.tables.length >= MAX_TABLES) return { ok: false, full: true };
  const l = layout ? cloneLayout(layout) : defaultLayout();
  if (!Array.isArray(l.customBlocks)) l.customBlocks = [];
  const t = {
    id: uid(),
    name: cleanName(name, `TABLE ${store.tables.length + 1}`),
    thumb: buildThumbnail(l),
    updatedAt: Date.now(),
    layout: l
  };
  store.tables.push(t);
  const res = persist(store);
  if (!res.ok) {
    store.tables.pop();
    return { ok: false, full: false };
  }
  return { ok: true, full: false, id: t.id, name: t.name, bgSaved: res.bgSaved };
}

export function renameTable(id, name) {
  const store = loadStore();
  const t = store.tables.find((x) => x.id === id);
  if (!t) return { ok: false };
  const next = cleanName(name, t.name);
  if (next === t.name) return { ok: true };
  t.name = next;
  t.updatedAt = Date.now();
  const res = persist(store);
  return { ok: res.ok, name: next };
}

export function duplicateTable(id) {
  const store = loadStore();
  if (store.tables.length >= MAX_TABLES) return { ok: false, full: true };
  const src = store.tables.find((x) => x.id === id);
  if (!src) return { ok: false };
  const copyLayout = cloneLayout(src.layout);
  const t = {
    id: uid(),
    name: cleanName(`${src.name} COPY`, src.name),
    thumb: buildThumbnail(copyLayout),
    updatedAt: Date.now(),
    layout: copyLayout
  };
  store.tables.push(t);
  const res = persist(store);
  if (!res.ok) {
    store.tables.pop();
    return { ok: false, full: false };
  }
  return { ok: true, full: false, id: t.id, name: t.name };
}

export function deleteTable(id) {
  const store = loadStore();
  const idx = store.tables.findIndex((x) => x.id === id);
  if (idx < 0) return { ok: false };
  if (store.tables.length <= 1) return { ok: false, last: true };
  const prevActive = store.activeId;
  const [removed] = store.tables.splice(idx, 1);
  if (store.activeId === id) store.activeId = store.tables[0].id;
  const res = persist(store);
  if (!res.ok) {
    store.tables.splice(idx, 0, removed);
    store.activeId = prevActive;
    return { ok: false };
  }
  try {
    window.localStorage.removeItem(bgKey(removed.id));
    window.localStorage.removeItem(scoresKey(removed.id));
    window.localStorage.removeItem(legacyScoreKey(removed.id));
    for (const d of removed.layout.decals || []) {
      window.localStorage.removeItem(decalKey(removed.id, d.id));
    }
  } catch (e) {
    // ignore
  }
  return { ok: true, activeId: store.activeId };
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

export function clearDraft() {
  sessionDraft = null;
}
