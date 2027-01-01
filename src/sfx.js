// Web Audio SFX generator: every pinball sound is synthesized on the fly —
// oscillators with pitch, waveform, decay, sweep and a noise layer — so the
// game needs no audio files. Block sounds are editable per block in the Table
// Maker, and a master volume/mute setting is remembered on the device.

const SETTINGS_KEY = 'pinballMaker.sound.v1';

let ctx = null;
let master = null;
let noiseBuf = null;
let muted = false;
let volume = 0.7;
let settingsLoaded = false;
const listeners = new Set();

function loadSettings() {
  if (settingsLoaded) return;
  settingsLoaded = true;
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (typeof s.muted === 'boolean') muted = s.muted;
      if (typeof s.volume === 'number' && Number.isFinite(s.volume)) {
        volume = Math.max(0, Math.min(1, s.volume));
      }
    }
  } catch (e) {
    // storage unavailable: defaults stand
  }
}

function saveSettings() {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify({ muted, volume }));
  } catch (e) {
    // storage unavailable
  }
}

function notify() {
  for (const fn of listeners) fn({ muted, volume });
}

export function getAudioSettings() {
  loadSettings();
  return { muted, volume };
}

export function onAudioChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setMasterVolume(v) {
  loadSettings();
  volume = Math.max(0, Math.min(1, v));
  if (master) master.gain.value = muted ? 0 : volume;
  saveSettings();
  notify();
}

export function setMuted(m) {
  loadSettings();
  muted = !!m;
  if (master) master.gain.value = muted ? 0 : volume;
  saveSettings();
  notify();
}

export function toggleMuted() {
  loadSettings();
  setMuted(!muted);
  return muted;
}

function ensureAudio() {
  loadSettings();
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    ctx = new AC();
  } catch (e) {
    ctx = null;
    return null;
  }
  master = ctx.createGain();
  master.gain.value = muted ? 0 : volume;
  master.connect(ctx.destination);
  const len = Math.floor(ctx.sampleRate * 0.6);
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = noiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return ctx;
}

export function unlockAudio() {
  const ac = ensureAudio();
  if (ac && ac.state === 'suspended') ac.resume().catch(() => {});
}

// The shared Web Audio context and master bus, for the music engine to
// connect into so mute and master volume control everything together.
export function getAudioEngine() {
  const ac = ensureAudio();
  return ac ? { ctx: ac, master } : null;
}

// --- editable block sound parameters ---------------------------------------

export const SFX_WAVES = [
  { id: 'sine', label: 'SINE' },
  { id: 'square', label: 'SQR' },
  { id: 'sawtooth', label: 'SAW' },
  { id: 'triangle', label: 'TRI' }
];

const CUSTOM_SFX_PRESETS = {
  ping: { pitch: 880, wave: 'sine', decay: 0.16, sweep: 320, noise: 0.02 },
  buzz: { pitch: 150, wave: 'square', decay: 0.18, sweep: -40, noise: 0.1 },
  zap: { pitch: 720, wave: 'sawtooth', decay: 0.2, sweep: -500, noise: 0.15 },
  chime: { pitch: 660, wave: 'triangle', decay: 0.32, sweep: 240, noise: 0 },
  thud: { pitch: 130, wave: 'sine', decay: 0.22, sweep: -80, noise: 0.2 }
};

const BLOCK_SFX_DEFAULTS = {
  bumper: { pitch: 880, wave: 'sine', decay: 0.16, sweep: 320, noise: 0.02 },
  sling: { pitch: 420, wave: 'square', decay: 0.12, sweep: -160, noise: 0.15 },
  targets: { pitch: 640, wave: 'triangle', decay: 0.11, sweep: -200, noise: 0.2 },
  targetsMini: { pitch: 840, wave: 'triangle', decay: 0.08, sweep: 140, noise: 0.15 },
  targetSingle: { pitch: 380, wave: 'square', decay: 0.16, sweep: -160, noise: 0.2 },
  targetDrop: { pitch: 420, wave: 'square', decay: 0.16, sweep: -180, noise: 0.2 },
  jumpRamp: { pitch: 320, wave: 'sawtooth', decay: 0.24, sweep: 880, noise: 0.08 },
  jumpTarget: { pitch: 1040, wave: 'sine', decay: 0.3, sweep: 260, noise: 0.03 },
  targetStar: { pitch: 980, wave: 'sine', decay: 0.24, sweep: 420, noise: 0.04 },
  target: { pitch: 640, wave: 'triangle', decay: 0.11, sweep: -200, noise: 0.2 },
  spinner: { pitch: 1100, wave: 'sawtooth', decay: 0.2, sweep: 500, noise: 0.05 },
  rollover: { pitch: 660, wave: 'sine', decay: 0.3, sweep: 240, noise: 0 },
  guide: { pitch: 300, wave: 'triangle', decay: 0.09, sweep: 60, noise: 0.12 },
  wall: { pitch: 220, wave: 'triangle', decay: 0.08, sweep: -60, noise: 0.2 },
  light: { pitch: 1320, wave: 'sine', decay: 0.12, sweep: 120, noise: 0 },
  lightArrow: { pitch: 1320, wave: 'sine', decay: 0.12, sweep: 120, noise: 0 },
  lightShield: { pitch: 1180, wave: 'sine', decay: 0.14, sweep: 160, noise: 0 },
  lightRing: { pitch: 1480, wave: 'sine', decay: 0.16, sweep: 240, noise: 0 },
  lightChevrons: { pitch: 1320, wave: 'triangle', decay: 0.12, sweep: 180, noise: 0 },
  lightArc: { pitch: 1560, wave: 'sine', decay: 0.16, sweep: 320, noise: 0 },
  ramp: { pitch: 340, wave: 'triangle', decay: 0.1, sweep: 90, noise: 0.1 },
  rails: { pitch: 520, wave: 'triangle', decay: 0.14, sweep: 260, noise: 0.1 },
  loopL: { pitch: 520, wave: 'triangle', decay: 0.14, sweep: 260, noise: 0.1 },
  loopR: { pitch: 520, wave: 'triangle', decay: 0.14, sweep: 260, noise: 0.1 },
  uphillL: { pitch: 420, wave: 'triangle', decay: 0.22, sweep: 900, noise: 0.06 },
  uphillR: { pitch: 460, wave: 'triangle', decay: 0.22, sweep: 940, noise: 0.06 },
  crane: { pitch: 300, wave: 'sawtooth', decay: 0.28, sweep: 760, noise: 0.1 },
  custom: { pitch: 880, wave: 'sine', decay: 0.16, sweep: 320, noise: 0.02 }
};

export function defaultSfxFor(block) {
  if (!block) return { ...BLOCK_SFX_DEFAULTS.bumper };
  if (block.type === 'custom') {
    return { ...(CUSTOM_SFX_PRESETS[block.sound] || CUSTOM_SFX_PRESETS.ping) };
  }
  return { ...(BLOCK_SFX_DEFAULTS[block.type] || BLOCK_SFX_DEFAULTS.bumper) };
}

export function normalizeSfx(p, fallback) {
  const d = fallback || BLOCK_SFX_DEFAULTS.bumper;
  const src = p && typeof p === 'object' ? p : {};
  const wave = SFX_WAVES.some((w) => w.id === src.wave) ? src.wave : d.wave;
  const clamp = (v, lo, hi, def) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def;
  return {
    pitch: Math.round(clamp(src.pitch, 80, 2400, d.pitch)),
    wave,
    decay: Math.round(clamp(src.decay, 0.03, 0.8, d.decay) * 100) / 100,
    sweep: Math.round(clamp(src.sweep, -1200, 1600, d.sweep) / 10) * 10,
    noise: Math.round(clamp(src.noise, 0, 1, d.noise) * 100) / 100
  };
}

export function getSfx(block) {
  const def = defaultSfxFor(block);
  return normalizeSfx(block && block.sfx ? block.sfx : def, def);
}

export function ensureSfx(block) {
  const def = defaultSfxFor(block);
  block.sfx = normalizeSfx(block.sfx ? block.sfx : def, def);
  return block.sfx;
}

export function sfxWaves() {
  return SFX_WAVES;
}

export function sfxFields() {
  return [
    {
      kind: 'number',
      key: 'pitch',
      label: 'PITCH',
      min: 80,
      max: 2400,
      step: 20,
      suffix: ' Hz',
      get: (b) => getSfx(b).pitch,
      set: (b, v) => {
        ensureSfx(b).pitch = v;
      }
    },
    {
      kind: 'number',
      key: 'decay',
      label: 'DECAY',
      min: 0.03,
      max: 0.8,
      step: 0.01,
      decimals: 2,
      suffix: 's',
      get: (b) => getSfx(b).decay,
      set: (b, v) => {
        ensureSfx(b).decay = v;
      }
    },
    {
      kind: 'number',
      key: 'sweep',
      label: 'SWEEP',
      min: -1200,
      max: 1600,
      step: 40,
      suffix: ' Hz',
      get: (b) => getSfx(b).sweep,
      set: (b, v) => {
        ensureSfx(b).sweep = v;
      }
    },
    {
      kind: 'number',
      key: 'noise',
      label: 'NOISE',
      min: 0,
      max: 1,
      step: 0.05,
      decimals: 2,
      get: (b) => getSfx(b).noise,
      set: (b, v) => {
        ensureSfx(b).noise = v;
      }
    }
  ];
}

// --- synthesis -------------------------------------------------------------

export function playSynth(params, level = 1) {
  const p = normalizeSfx(params);
  const ac = ensureAudio();
  if (!ac) return;
  if (ac.state === 'suspended') ac.resume().catch(() => {});
  if (muted || volume <= 0.001) return;

  const t = ac.currentTime;
  const dur = p.decay;
  const peak = 0.32 * level;
  try {
    const osc = ac.createOscillator();
    osc.type = p.wave;
    osc.frequency.setValueAtTime(Math.max(20, p.pitch), t);
    if (p.sweep !== 0) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, p.pitch + p.sweep), t + dur);
    }
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.04);

    if (p.noise > 0.01 && noiseBuf) {
      const src = ac.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      const filt = ac.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = Math.min(6000, Math.max(200, p.pitch));
      filt.Q.value = 0.9;
      const ng = ac.createGain();
      const nDur = Math.min(dur, 0.35);
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak * 0.7 * p.noise), t + 0.005);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + nDur);
      src.connect(filt);
      filt.connect(ng);
      ng.connect(master);
      src.start(t);
      src.stop(t + nDur + 0.04);
    }
  } catch (e) {
    // audio graph unavailable: stay silent
  }
}

export function playBlockSound(block, level = 1) {
  if (!block) return;
  playSynth(getSfx(block), level);
}

const EVENT_SFX = {
  flipper: { pitch: 220, wave: 'square', decay: 0.07, sweep: -80, noise: 0.25 },
  plunger: { pitch: 140, wave: 'sawtooth', decay: 0.28, sweep: 900, noise: 0.15 },
  drain: { pitch: 300, wave: 'sine', decay: 0.55, sweep: -240, noise: 0.12 },
  bonus: { pitch: 880, wave: 'triangle', decay: 0.16, sweep: 440, noise: 0 },
  gameover: { pitch: 520, wave: 'triangle', decay: 0.35, sweep: -200, noise: 0.06 }
};

export function playSfx(name) {
  if (name === 'bonus') {
    playSynth(EVENT_SFX.bonus, 0.85);
    setTimeout(() => playSynth({ pitch: 1320, wave: 'triangle', decay: 0.2, sweep: 520, noise: 0 }, 0.85), 95);
    return;
  }
  if (name === 'multiball') {
    // Bright ascending fanfare to announce the extra balls.
    const notes = [523, 659, 784, 1047];
    notes.forEach((pitch, i) => {
      setTimeout(() => playSynth({ pitch, wave: 'square', decay: 0.15, sweep: 160, noise: 0.02 }, 0.55), i * 70);
    });
    setTimeout(() => playSynth({ pitch: 1318, wave: 'triangle', decay: 0.26, sweep: 280, noise: 0.04 }, 0.85), notes.length * 70);
    setTimeout(() => playSynth({ pitch: 1568, wave: 'triangle', decay: 0.3, sweep: 180, noise: 0.03 }, 0.75), notes.length * 70 + 90);
    return;
  }
  if (name === 'gameover') {
    playSynth(EVENT_SFX.gameover, 0.9);
    setTimeout(() => playSynth({ pitch: 330, wave: 'triangle', decay: 0.5, sweep: -190, noise: 0.05 }, 0.9), 190);
    setTimeout(() => playSynth({ pitch: 220, wave: 'triangle', decay: 0.65, sweep: -120, noise: 0.08 }, 0.85), 390);
    return;
  }
  if (name === 'tap') {
    // Short button blip for menu and leaderboard taps.
    playSynth({ pitch: 720, wave: 'square', decay: 0.045, sweep: 90, noise: 0.06 }, 0.42);
    return;
  }
  if (name === 'highscore') {
    // Bright fanfare when a score makes the table's high-score board.
    const notes = [659, 784, 988, 1319];
    notes.forEach((pitch, i) => {
      setTimeout(() => playSynth({ pitch, wave: 'square', decay: 0.14, sweep: 130, noise: 0.02 }, 0.55), i * 85);
    });
    setTimeout(() => {
      playSynth({ pitch: 1568, wave: 'triangle', decay: 0.32, sweep: 240, noise: 0.03 }, 0.85);
    }, notes.length * 85);
    return;
  }
  const p = EVENT_SFX[name];
  if (p) playSynth(p, name === 'flipper' ? 0.55 : 0.85);
}
