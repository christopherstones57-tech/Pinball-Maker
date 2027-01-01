// Export settings: what the player chose in the EXPORT AS WINDOWS GAME window.
// Kept in localStorage so the next export remembers titles, chosen tables and
// start-screen design.

import {
  PLAYER_RESOLUTIONS,
  PLAYER_BG_PRESETS,
  PLAYER_SCHEMES,
  PLAYER_BUTTON_STYLE_IDS,
  normaliseStartConfig
} from '../playerBridge.js';
import { slugify } from './payload.js';

const KEY = 'pinballMaker.export.v1';

export function defaultExportState(tables) {
  const selected = {};
  for (const t of tables || []) selected[t.id] = true;
  return {
    title: '',
    developer: '',
    version: '1.0.0',
    exeName: '',
    exeNameTouched: false,
    icon: null,
    selected,
    descriptions: {},
    activeDescId: (tables && tables[0] && tables[0].id) || null,
    bg: 'preset:grid',
    customBg: null,
    logo: null,
    music: 0,
    colours: 'neon',
    buttons: 'neon',
    fullscreen: false,
    resolution: '1280x720',
    vsync: true
  };
}

export function loadExportState(tables) {
  const base = defaultExportState(tables);
  let saved = null;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) saved = JSON.parse(raw);
  } catch (e) {
    saved = null;
  }
  if (!saved || typeof saved !== 'object') return base;

  const state = { ...base };
  for (const k of [
    'title',
    'developer',
    'version',
    'exeName',
    'icon',
    'customBg',
    'logo',
    'bg',
    'music',
    'colours',
    'buttons',
    'fullscreen',
    'resolution',
    'vsync',
    'activeDescId'
  ]) {
    if (saved[k] !== undefined && saved[k] !== null) state[k] = saved[k];
  }
  state.exeNameTouched = !!saved.exeNameTouched;
  if (typeof state.title !== 'string') state.title = '';
  if (typeof state.developer !== 'string') state.developer = '';
  if (typeof state.version !== 'string' || !state.version.trim()) state.version = '1.0.0';
  if (!PLAYER_RESOLUTIONS.includes(state.resolution)) state.resolution = '1280x720';
  if (!PLAYER_SCHEMES[state.colours]) state.colours = 'neon';
  if (!PLAYER_BUTTON_STYLE_IDS.includes(state.buttons)) state.buttons = 'neon';
  if (!PLAYER_BG_PRESETS.some((b) => b.id === state.bg) && state.bg !== 'custom') state.bg = 'preset:grid';
  state.music = Math.max(0, Math.min(14, Math.round(Number(state.music) || 0)));
  state.fullscreen = !!state.fullscreen;
  state.vsync = state.vsync !== false;
  if (typeof state.icon !== 'string' || !state.icon.startsWith('data:image/')) state.icon = null;
  if (typeof state.customBg !== 'string' || !state.customBg.startsWith('data:image/')) state.customBg = null;
  if (typeof state.logo !== 'string' || !state.logo.startsWith('data:image/')) state.logo = null;

  // keep only tables that still exist, defaulting new ones to selected
  const selected = {};
  const descriptions = {};
  for (const t of tables || []) {
    selected[t.id] = saved.selected && typeof saved.selected === 'object' ? saved.selected[t.id] !== false : true;
    const d = saved.descriptions && typeof saved.descriptions === 'object' ? saved.descriptions[t.id] : '';
    if (typeof d === 'string' && d.trim()) descriptions[t.id] = d.slice(0, 120);
  }
  state.selected = selected;
  state.descriptions = descriptions;
  if (!state.activeDescId || !(tables || []).some((t) => t.id === state.activeDescId)) {
    state.activeDescId = (tables && tables[0] && tables[0].id) || null;
  }
  return state;
}

export function saveExportState(state) {
  if (!state) return;
  try {
    const copy = { ...state };
    delete copy.dirHandle;
    window.localStorage.setItem(KEY, JSON.stringify(copy));
  } catch (e) {
    // storage may be full because of embedded images; the session keeps them
  }
}

export function suggestedTitle(tables) {
  const first = tables && tables[0] && tables[0].name ? String(tables[0].name).trim() : '';
  if (!first) return 'MY PINBALL GAME';
  const base = first.replace(/\s+/g, ' ').trim();
  return base.length > 24 ? `${base.slice(0, 24)} PINBALL` : `${base} PINBALL`;
}

export function suggestedExeName(title) {
  const slug = slugify(title || 'Pinball Game', 'pinball-game');
  return slug
    .split('-')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
    .slice(0, 40) || 'Pinball Game';
}

// Configuration passed to the PlayerMenuScene preview in the editor.
export function buildPreviewConfig(state, tables) {
  const title = String(state.title || '').trim() || suggestedTitle(tables);
  const developer = String(state.developer || '').trim();
  const version = String(state.version || '').trim() || '1.0.0';
  const start = normaliseStartConfig({
    bg: state.bg === 'custom' ? state.customBg || 'preset:grid' : state.bg,
    logo: state.logo,
    music: state.music,
    colours: state.colours,
    buttons: state.buttons
  });
  const list = (tables || [])
    .filter((t) => state.selected[t.id])
    .map((t) => ({
      id: t.id,
      name: t.name,
      description: (state.descriptions[t.id] || '').trim() || 'CUSTOM PINBALL TABLE',
      thumb: t.thumb || null
    }));
  if (!list.length && tables && tables.length) {
    list.push({
      id: tables[0].id,
      name: tables[0].name,
      description: 'CUSTOM PINBALL TABLE',
      thumb: tables[0].thumb || null
    });
  }
  return {
    title,
    developer,
    version,
    start,
    tables: list,
    window: { fullscreen: !!state.fullscreen, vsync: state.vsync !== false }
  };
}
