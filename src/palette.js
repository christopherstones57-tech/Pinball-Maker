// Colour tools for the game: a 256-colour choice palette (16 x 16), plus the
// per-table theme colours for flippers, plunger, outline and scoreboard.

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function hslToColor(h, s, l) {
  h = ((h % 1) + 1) % 1;
  s = clamp01(s);
  l = clamp01(l);
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h * 12) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return (f(0) << 16) | (f(8) << 8) | f(4);
}

function colorToHsl(color) {
  const r = ((color >> 16) & 255) / 255;
  const g = ((color >> 8) & 255) / 255;
  const b = (color & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  const d = max - min;
  if (d > 1e-6) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return [h, s, l];
}

export function colorHex(n) {
  return '#' + (n >>> 0).toString(16).padStart(6, '0').slice(-6);
}

export function lightenColor(color, k) {
  const r = (color >> 16) & 255;
  const g = (color >> 8) & 255;
  const b = color & 255;
  const mix = (c) => Math.round(c + (255 - c) * clamp01(k));
  return (mix(r) << 16) | (mix(g) << 8) | mix(b);
}

export function darkenColor(color, k) {
  const f = 1 - clamp01(k);
  const r = Math.round(((color >> 16) & 255) * f);
  const g = Math.round(((color >> 8) & 255) * f);
  const b = Math.round((color & 255) * f);
  return (r << 16) | (g << 8) | b;
}

export function mixColors(a, b, t) {
  const k = clamp01(t);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  return (
    (Math.round(ar + (br - ar) * k) << 16) |
    (Math.round(ag + (bg - ag) * k) << 8) |
    Math.round(ab + (bb - ab) * k)
  );
}

export function shiftHue(color, degrees) {
  const [h, s, l] = colorToHsl(color);
  return hslToColor(h + degrees / 360, s, l);
}

// 16 x 16 = 256 colours: column 0 is a black-to-white greyscale ramp, the
// other 15 columns step through the hue wheel and 16 shades each.
const palette = [];
for (let row = 0; row < 16; row++) {
  for (let col = 0; col < 16; col++) {
    if (col === 0) {
      const v = Math.round((row / 15) * 255);
      palette.push((v << 16) | (v << 8) | v);
    } else {
      const hue = ((col - 1) * 24) / 360;
      let s;
      let l;
      if (row < 8) {
        s = 1 - (row / 7) * 0.15;
        l = 0.12 + (row / 7) * 0.4;
      } else {
        s = 0.95 - ((row - 8) / 7) * 0.65;
        l = 0.56 + ((row - 8) / 7) * 0.38;
      }
      palette.push(hslToColor(hue, s, l));
    }
  }
}
export const PALETTE_256 = palette;

// --- per-table theme colours ----------------------------------------------

export const DEFAULT_TABLE_COLORS = {
  flipperL: 0x2ee6ff,
  flipperR: 0xff3fb4,
  plunger: 0xffb31f,
  outline: null,
  scoreboard: 0xffb31f
};

export const TABLE_COLOR_FIELDS = [
  { key: 'flipperL', label: 'LEFT FLIPPER' },
  { key: 'flipperR', label: 'RIGHT FLIPPER' },
  { key: 'plunger', label: 'PLUNGER' },
  { key: 'outline', label: 'TABLE OUTLINE', fallback: 0x2ee6ff },
  { key: 'scoreboard', label: 'SCOREBOARD' }
];

export function normalizeTableColors(input) {
  const src = input && typeof input === 'object' ? input : {};
  const number = (v) => (typeof v === 'number' && Number.isFinite(v) ? v & 0xffffff : null);
  const flipL = number(src.flipperL);
  const flipR = number(src.flipperR);
  const plunger = number(src.plunger);
  const scoreboard = number(src.scoreboard);
  return {
    flipperL: flipL === null ? DEFAULT_TABLE_COLORS.flipperL : flipL,
    flipperR: flipR === null ? DEFAULT_TABLE_COLORS.flipperR : flipR,
    plunger: plunger === null ? DEFAULT_TABLE_COLORS.plunger : plunger,
    outline: number(src.outline),
    scoreboard: scoreboard === null ? DEFAULT_TABLE_COLORS.scoreboard : scoreboard
  };
}

export function tableColorValue(colors, key) {
  const theme = normalizeTableColors(colors);
  if (key === 'outline') return theme.outline === null ? 0x2ee6ff : theme.outline;
  return theme[key];
}

// Three related accent colours derived from the scoreboard colour, used for
// the LED digits, combo meter, lane lights and pixel strip.
export function scoreboardPalette(color) {
  if (typeof color !== 'number' || !Number.isFinite(color)) {
    return [0xffb31f, 0xff3fb4, 0x2ee6ff];
  }
  const [, s] = colorToHsl(color);
  if (s < 0.08) {
    return [color, lightenColor(color, 0.32), darkenColor(color, 0.32)];
  }
  return [color, shiftHue(color, 70), shiftHue(color, -70)];
}
