// Exported game payload: the list of files a standalone game needs, the
// generated game-data.json / host-config.json, and the final assembly step
// that appends the packaged zip to the Windows player host and patches its
// icon. Pure JS so the same code runs in Pinball Maker and in Node (CI tests).

import { normaliseStartConfig, PLAYER_RESOLUTIONS } from '../playerBridge.js';
import { makeZip } from './zip.js';
import { patchExeIcons } from './peicon.js';

export const PAYLOAD_MAGIC = 'PINBALLGAME00001';
export const HOST_CONFIG_FILE = 'host-config.json';
export const GAME_DATA_FILE = 'game-data.json';
export const PLAYER_ENTRY = 'player/index.html';

// Every resource file the standalone player loads (besides the generated JSON
// files and the player HTML, which becomes the exe payload's index.html).
export const PAYLOAD_FILES = [
  'styles/main.css',
  'vendor/phaser.min.js',
  'vendor/symbols.js',
  'assets/backgrounds/03-Dragons-Realm.png',
  'assets/backgrounds/04-Neon-Metropolis.png',
  'assets/backgrounds/06-Haunted-Hollow.png',
  'assets/backgrounds/08-Egyptian-Sands.png',
  'assets/backgrounds/midnight-arcade-background.png',
  'src/art.js',
  'src/backgrounds.js',
  'src/ballart.js',
  'src/balls.js',
  'src/blockart.js',
  'src/blocks.js',
  'src/blockview.js',
  'src/chip.js',
  'src/customAudio.js',
  'src/decals.js',
  'src/gif.js',
  'src/haptics.js',
  'src/hud.js',
  'src/icons.js',
  'src/layout.js',
  'src/missions.js',
  'src/music.js',
  'src/palette.js',
  'src/physics.js',
  'src/pixelfont.js',
  'src/sfx.js',
  'src/targetart.js',
  'src/table.js',
  'src/theme.js',
  'src/uiart.js',
  'src/tableData.js',
  'src/playerBridge.js',
  'src/scenes/PlayScene.js',
  'src/scenes/LeaderboardScene.js',
  'player/player-main.js',
  'player/playerRuntime.js',
  'player/playerUi.js',
  'player/playerSelftest.js',
  'player/PlayerMenuScene.js',
  'player/PlayerSelectScene.js',
  'player/PlayerScoresScene.js',
  'player/PlayerOptionsScene.js',
  'player/PlayerHowToScene.js'
];

export function slugify(text, fallback = 'pinball') {
  const s = String(text || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return s || fallback;
}

function hash32(text) {
  let h = 2166136261 >>> 0;
  const s = String(text || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h >>> 0).toString(16).padStart(8, '0').slice(0, 6);
}

// Stable per-game folder / storage id so high scores survive rebuilding the
// same game with new tables or a new version.
export function makeGameId(title, developer) {
  const t = String(title || 'PINBALL GAME').trim();
  const d = String(developer || '').trim();
  return `${slugify(t)}-${hash32(`${t}|${d}`)}`;
}

export function sanitizeExeName(name) {
  let base = String(name || '')
    .replace(/\.exe$/i, '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 48);
  if (!base) base = 'Pinball Game';
  return base;
}

export function exeFileName(name) {
  return `${sanitizeExeName(name)}.exe`;
}

export function parseResolution(res) {
  const m = /^(\d{3,5})x(\d{3,5})$/.exec(String(res || ''));
  if (m) {
    const w = Math.max(640, Math.min(3840, parseInt(m[1], 10)));
    const h = Math.max(480, Math.min(2160, parseInt(m[2], 10)));
    return { width: w, height: h };
  }
  return { width: 1280, height: 720 };
}

export function resolveStartForExport(state) {
  let bg = state && typeof state.bg === 'string' ? state.bg : 'preset:grid';
  if (bg === 'custom') bg = state.customBg || 'preset:grid';
  return normaliseStartConfig({
    bg,
    logo: state ? state.logo : null,
    music: state ? state.music : 0,
    colours: state ? state.colours : 'neon',
    buttons: state ? state.buttons : 'neon'
  });
}

export function defaultTableDescription(layout) {
  const blocks = layout && Array.isArray(layout.blocks) ? layout.blocks.length : 0;
  const angle = layout && Number.isFinite(Number(layout.angle)) ? Number(layout.angle).toFixed(1) : '6.5';
  return `CUSTOM PINBALL TABLE · ${blocks} FEATURES · ${angle}° INCLINE`;
}

// Build the export configuration object from the export window's state and
// the chosen tables (each { id, name, description, thumb, updatedAt, layout }).
export function buildExportConfig(state, tables) {
  const title = String(state.title || '').trim() || 'MY PINBALL GAME';
  const developer = String(state.developer || '').trim();
  const version = String(state.version || '').trim() || '1.0.0';
  const exeName = sanitizeExeName(state.exeName || title);
  const res = parseResolution(PLAYER_RESOLUTIONS.includes(state.resolution) ? state.resolution : '1280x720');
  return {
    gameId: makeGameId(title, developer),
    title,
    developer,
    version,
    exeName,
    start: resolveStartForExport(state),
    window: {
      fullscreen: !!state.fullscreen,
      width: res.width,
      height: res.height,
      vsync: state.vsync !== false
    },
    tableIds: tables.map((t) => t.id)
  };
}

export function buildGameData(config, tables) {
  return {
    fmt: 'pinball-export-1',
    gameId: config.gameId,
    title: config.title,
    developer: config.developer,
    version: config.version,
    hostStorage: true,
    window: config.window,
    start: config.start,
    tables: (tables || []).map((t) => ({
      id: String(t.id),
      name: String(t.name || 'PINBALL TABLE'),
      description: String(t.description || defaultTableDescription(t.layout)),
      thumb: typeof t.thumb === 'string' ? t.thumb : null,
      updatedAt: Number.isFinite(Number(t.updatedAt)) ? Number(t.updatedAt) : Date.now(),
      layout: t.layout
    }))
  };
}

export function buildHostConfig(config) {
  return {
    gameId: config.gameId,
    title: config.title,
    width: config.window.width,
    height: config.window.height,
    fullscreen: !!config.window.fullscreen,
    vsync: config.window.vsync !== false
  };
}

// files: [{ name, data }] of the player resources (including the player's
// index.html under its original path). Returns the complete payload file list
// with index.html at the root and both generated JSON files added. Table
// pictures are written as their own small files so game-data.json stays small
// even with many GIFs; the player loads them before starting a table.
export function assemblePayloadFiles({ config, tables, files }) {
  const out = [];
  let sawIndex = false;
  for (const f of files) {
    const name = String(f.name).replace(/\\/g, '/').replace(/^\/+/, '');
    if (name === PLAYER_ENTRY) {
      out.push({ name: 'index.html', data: f.data });
      sawIndex = true;
    } else {
      out.push({ name, data: f.data });
    }
  }
  if (!sawIndex) throw new Error('The player entry page (player/index.html) is missing.');
  const mediaFiles = [];
  const encoder = new TextEncoder();
  const mediaTables = (tables || []).map((t, ti) => {
    const layout = t && t.layout;
    if (!layout || typeof layout !== 'object') return t;
    let changed = false;
    let bg = layout.bg;
    let bgMedia = layout.bgMedia;
    if (typeof bg === 'string' && bg.startsWith('data:image/')) {
      const name = `media/t${ti}-bg.txt`;
      mediaFiles.push({ name, data: encoder.encode(bg) });
      bg = null;
      bgMedia = name;
      changed = true;
    }
    let decals = layout.decals;
    if (Array.isArray(layout.decals) && layout.decals.length) {
      decals = layout.decals.map((d, di) => {
        if (!d || typeof d.src !== 'string' || !d.src.startsWith('data:image/')) return d;
        const name = `media/t${ti}-d${di}.txt`;
        mediaFiles.push({ name, data: encoder.encode(d.src) });
        changed = true;
        const copy = { ...d, media: name };
        delete copy.src;
        return copy;
      });
    }
    if (!changed) return t;
    return { ...t, layout: { ...layout, bg, bgMedia, decals } };
  });
  out.push(...mediaFiles);
  out.push({ name: GAME_DATA_FILE, data: encoder.encode(JSON.stringify(buildGameData(config, mediaTables))) });
  out.push({ name: HOST_CONFIG_FILE, data: encoder.encode(JSON.stringify(buildHostConfig(config))) });
  return out;
}

// Assemble the final executable: host + appended zip payload + trailer.
// iconDibs (optional): map of size -> DIB bytes from peicon.makeIconDib.
export function buildExecutable({ hostBytes, files, iconDibs = null }) {
  if (!hostBytes || hostBytes.length < 0x100) throw new Error('The Windows player host is missing.');
  const warnings = [];
  let host = new Uint8Array(hostBytes);
  let iconPatched = 0;
  let iconTotal = 0;
  if (iconDibs) {
    try {
      const res = patchExeIcons(hostBytes, iconDibs);
      host = res.bytes;
      iconPatched = res.patched;
      iconTotal = res.total;
      if (res.patched === 0) warnings.push('The custom icon did not fit the host icon slots; the default icon was kept.');
    } catch (e) {
      warnings.push(`The custom icon could not be applied (${e.message}); the default icon was kept.`);
    }
  }
  const zip = makeZip(files);
  const magicBytes = new TextEncoder().encode(PAYLOAD_MAGIC);
  if (magicBytes.length !== 16) throw new Error('Bad payload magic length');
  const out = new Uint8Array(host.length + zip.length + 8 + 16);
  out.set(host, 0);
  out.set(zip, host.length);
  const trailer = host.length + zip.length;
  const dv = new DataView(out.buffer);
  dv.setUint32(trailer, zip.length >>> 0, true);
  dv.setUint32(trailer + 4, Math.floor(zip.length / 4294967296) >>> 0, true);
  out.set(magicBytes, trailer + 8);
  return { bytes: out, warnings, iconPatched, iconTotal, payloadSize: zip.length };
}
