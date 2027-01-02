// Shared state for exported standalone games. The player app sets player mode
// and its exported configuration here; scenes use it to switch between editor
// behaviour (Pinball Maker) and standalone game behaviour (start menu, table
// select, no table editor). In Pinball Maker itself player mode is off and
// nothing changes.

export const PLAYER_SCHEMES = {
  neon: {
    id: 'neon',
    name: 'NEON VIOLET',
    bg: 0x04051a,
    bg2: 0x0a0f36,
    panel: 0x0d0f2e,
    panel2: 0x151a44,
    accent: 0x2ee6ff,
    accent2: 0xff3fb4,
    warm: 0xffb31f,
    text: 0xffffff,
    dim: 0x8fa2ff,
    cssAccent: '#2ee6ff',
    cssAccent2: '#ff3fb4',
    cssText: '#ffffff',
    cssDim: '#8fa2ff'
  },
  sunset: {
    id: 'sunset',
    name: 'SUNSET ARCADE',
    bg: 0x120614,
    bg2: 0x2a0c24,
    panel: 0x1e0a20,
    panel2: 0x331030,
    accent: 0xffb31f,
    accent2: 0xff4f6d,
    warm: 0x4dffb8,
    text: 0xffffff,
    dim: 0xffb9a8,
    cssAccent: '#ffb31f',
    cssAccent2: '#ff4f6d',
    cssText: '#ffffff',
    cssDim: '#ffb9a8'
  },
  emerald: {
    id: 'emerald',
    name: 'EMERALD GRID',
    bg: 0x03120f,
    bg2: 0x082a24,
    panel: 0x07201c,
    panel2: 0x0d342d,
    accent: 0x4dffb8,
    accent2: 0x2ee6ff,
    warm: 0xffd24a,
    text: 0xffffff,
    dim: 0x8fe8cf,
    cssAccent: '#4dffb8',
    cssAccent2: '#2ee6ff',
    cssText: '#ffffff',
    cssDim: '#8fe8cf'
  },
  crimson: {
    id: 'crimson',
    name: 'CRIMSON CABINET',
    bg: 0x12040a,
    bg2: 0x2c0814,
    panel: 0x200711,
    panel2: 0x360d1c,
    accent: 0xff5470,
    accent2: 0xffb31f,
    warm: 0x2ee6ff,
    text: 0xffffff,
    dim: 0xffb0bd,
    cssAccent: '#ff5470',
    cssAccent2: '#ffb31f',
    cssText: '#ffffff',
    cssDim: '#ffb0bd'
  }
};

export const PLAYER_SCHEME_LIST = Object.values(PLAYER_SCHEMES);

export const PLAYER_BUTTON_STYLES = [
  { id: 'neon', name: 'NEON ROUNDED' },
  { id: 'arcade', name: 'ARCADE BLOCK' },
  { id: 'glass', name: 'GLASS PIXEL' }
];

export const PLAYER_BUTTON_STYLE_IDS = PLAYER_BUTTON_STYLES.map((b) => b.id);

export const PLAYER_BG_PRESETS = [
  { id: 'builtin:neon', name: 'NEON PINBALL' },
  { id: 'builtin:stonkies', name: 'STONKIES PINBALL' },
  { id: 'builtin:cyberpunk', name: 'NEON CITY' },
  { id: 'builtin:gothic', name: 'GOTHIC MOON' },
  { id: 'builtin:sphinx', name: 'DESERT SPHINX' },
  { id: 'builtin:arcade', name: 'CURSED ARCADE' },
  { id: 'builtin:dragon', name: 'DRAGON CASTLE' },
  { id: 'preset:grid', name: 'GRID CABINET' },
  { id: 'preset:stars', name: 'STARFIELD' }
];

export const PLAYER_RESOLUTIONS = ['1280x720', '1366x768', '1600x900', '1920x1080'];

export const PLAYER_MENU_ITEMS = [
  { id: 'play', label: 'PLAY GAME' },
  { id: 'select', label: 'SELECT TABLE' },
  { id: 'options', label: 'OPTIONS' },
  { id: 'scores', label: 'HIGH SCORES' },
  { id: 'howto', label: 'HOW TO PLAY' },
  { id: 'exit', label: 'EXIT GAME' }
];

let playerMode = false;
let playerConfig = null;

export function setPlayerMode(v) {
  playerMode = !!v;
}

export function isPlayerMode() {
  return playerMode;
}

export function setPlayerConfig(cfg) {
  playerConfig = cfg || null;
}

export function getPlayerConfig() {
  return playerConfig;
}

export function schemeFor(id) {
  return PLAYER_SCHEMES[id] || PLAYER_SCHEMES.neon;
}

// Fill in the defaults for a standalone game's start-screen / window settings.
export function normaliseStartConfig(start) {
  const s = start && typeof start === 'object' ? start : {};
  const bg = typeof s.bg === 'string' && s.bg ? s.bg : 'preset:grid';
  const scheme = PLAYER_SCHEMES[s.colours] ? s.colours : 'neon';
  const buttons = PLAYER_BUTTON_STYLE_IDS.includes(s.buttons) ? s.buttons : 'neon';
  const music = Number.isFinite(Number(s.music)) ? Math.max(0, Math.min(14, Math.round(Number(s.music)))) : 0;
  return {
    bg,
    logo: typeof s.logo === 'string' && s.logo.startsWith('data:image/') ? s.logo : null,
    music,
    colours: scheme,
    buttons
  };
}

// The game's display name in the player's own UI, shortened for tight headers.
export function playerGameTitle() {
  const cfg = getPlayerConfig();
  const t = cfg && cfg.title ? String(cfg.title).trim() : '';
  return (t || 'PINBALL').toUpperCase();
}
