// Built-in table backgrounds and the player's own background library.
// The five built-in backdrops are full-quality PNGs from assets/backgrounds
// that ship with the game and travel by reference in shared tables and
// exported games. Photos the player imports are baked to a compact JPEG and
// kept in this library under their own keys, so any table can pick one by
// reference without copying the whole image into every table slot. Animated
// GIFs are imported as animated picture layers instead (see decals.js).

export const MAX_LIBRARY_BACKGROUNDS = 8;
export const MAX_GIF_BYTES = 800 * 1024;
export const MAX_GIF_CHARS = 1200000;

export function isGifDataUrl(src) {
  return typeof src === 'string' && /^data:image\/gif[;,]/i.test(src);
}

export const BUILTIN_BACKGROUNDS = [
  { id: 'cyberpunk', ref: 'builtin:cyberpunk', name: 'NEON CITY', image: '04-Neon-Metropolis.png' },
  { id: 'gothic', ref: 'builtin:gothic', name: 'GOTHIC MOON', image: '06-Haunted-Hollow.png' },
  { id: 'sphinx', ref: 'builtin:sphinx', name: 'DESERT SPHINX', image: '08-Egyptian-Sands.png' },
  { id: 'arcade', ref: 'builtin:arcade', name: 'CURSED ARCADE', image: 'midnight-arcade-background.png' },
  { id: 'dragon', ref: 'builtin:dragon', name: 'DRAGON CASTLE', image: '03-Dragons-Realm.png' }
];

export const BUILTIN_BACKGROUND_IDS = BUILTIN_BACKGROUNDS.map((b) => b.id);

const LIB_KEY = 'pinballMaker.bgLibrary.v1';
const libBgKey = (id) => `pinballMaker.bgLibrary.item.${id}`;

function uid() {
  return 'b' + Date.now().toString(36) + Math.floor(Math.random() * 46656).toString(36);
}

function cleanName(name, fallback) {
  const s = String(name || '')
    .replace(/\.[a-z0-9]{1,5}$/i, '')
    .trim()
    .slice(0, 20);
  return s || fallback;
}

export function isBuiltinBg(bg) {
  return typeof bg === 'string' && bg.startsWith('builtin:') && BUILTIN_BACKGROUND_IDS.includes(bg.slice(8));
}

export function builtinBackground(bg) {
  return BUILTIN_BACKGROUNDS.find((b) => b.ref === bg) || null;
}

// URL of an illustrated built-in backdrop's original PNG, or null for a
// code-drawn built-in. Resolved from this module so exports and the desktop
// app find assets/backgrounds beside src/.
export function builtinBackgroundImage(bg) {
  const item = builtinBackground(bg);
  if (!item || !item.image) return null;
  return new URL(`../assets/backgrounds/${item.image}`, import.meta.url).href;
}

function readIndex() {
  try {
    const raw = window.localStorage.getItem(LIB_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data
      .filter((x) => x && typeof x.id === 'string')
      .map((x) => ({
        id: x.id,
        name: cleanName(x.name, 'MY BACKGROUND'),
        updatedAt: typeof x.updatedAt === 'number' ? x.updatedAt : 0
      }));
  } catch (e) {
    return [];
  }
}

function writeIndex(list) {
  try {
    window.localStorage.setItem(LIB_KEY, JSON.stringify(list));
    return true;
  } catch (e) {
    return false;
  }
}

export function listLibraryBackgrounds() {
  return readIndex();
}

export function getLibraryBackground(id) {
  try {
    return window.localStorage.getItem(libBgKey(id)) || null;
  } catch (e) {
    return null;
  }
}

// Save an imported background picture in the library. Returns { ok, id, name }
// or { ok: false, full } when the library is full and { ok: false, quota }
// when device storage is out of room.
export function addLibraryBackground(dataUrl, name) {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) return { ok: false };
  const list = readIndex();
  if (list.length >= MAX_LIBRARY_BACKGROUNDS) return { ok: false, full: true };
  const entry = {
    id: uid(),
    name: cleanName(name, `MY BACKGROUND ${list.length + 1}`),
    updatedAt: Date.now()
  };
  try {
    window.localStorage.setItem(libBgKey(entry.id), dataUrl);
  } catch (e) {
    return { ok: false, quota: true };
  }
  if (!writeIndex([...list, entry])) {
    try {
      window.localStorage.removeItem(libBgKey(entry.id));
    } catch (e) {
      // ignore
    }
    return { ok: false, quota: true };
  }
  return { ok: true, id: entry.id, name: entry.name };
}

export function removeLibraryBackground(id) {
  const list = readIndex();
  const next = list.filter((x) => x.id !== id);
  if (next.length === list.length) return false;
  writeIndex(next);
  try {
    window.localStorage.removeItem(libBgKey(id));
  } catch (e) {
    // ignore
  }
  return true;
}

// Resolve a layout's bg reference to an image data URL. Built-ins are drawn
// in code, so they keep their own reference (art.js checks for it).
export function resolveBgImage(bg) {
  if (typeof bg !== 'string' || !bg) return null;
  if (bg.startsWith('data:image/')) return bg;
  if (bg.startsWith('lib:')) return getLibraryBackground(bg.slice(4));
  return null;
}

export function backgroundName(bg) {
  if (!bg) return 'DEFAULT TABLE';
  const builtin = builtinBackground(bg);
  if (builtin) return builtin.name;
  if (bg.startsWith('lib:')) {
    const item = readIndex().find((x) => x.id === bg.slice(4));
    return item ? item.name : 'MY BACKGROUND';
  }
  return 'CUSTOM PHOTO';
}
