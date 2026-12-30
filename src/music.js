// Procedural music: fifteen original tunes synthesised with Web Audio, ranging
// from happy hardcore through hard dance, punk, rock and metal to thrash. Each
// tune is composed on the fly into long sections with evolving riffs, melodies
// and drum fills, so it is never a short loop played over and over.

import { getAudioEngine, getAudioSettings, onAudioChange } from './sfx.js';
import {
  loadCustomAudio,
  saveCustomAudio,
  isSupportedAudioFile,
  audioMimeFor,
  audioTrackName,
  MAX_AUDIO_BYTES
} from './customAudio.js';

const MUSIC_KEY = 'pinballMaker.music.v1';

// The fifteen selectable tunes, in order from happy hardcore to thrash metal.
export const MUSIC_TRACKS = [
  { name: 'SUNRISE RAVE', genre: 'HAPPY HARDCORE', bpm: 178, root: 48, scale: 'major', style: 'rave', seed: 101 },
  { name: 'BUBBLEGUM RUSH', genre: 'HAPPY HARDCORE', bpm: 186, root: 53, scale: 'major', style: 'rave', seed: 202 },
  { name: 'RAINBOW HOOVER', genre: 'UK HARDCORE', bpm: 172, root: 57, scale: 'major', style: 'rave', seed: 303 },
  { name: 'CANDY KICK', genre: 'HAPPY GABBER', bpm: 198, root: 55, scale: 'major', style: 'rave', seed: 404 },
  { name: 'BREAKBEAT BLAST', genre: 'BREAKBEAT HARDCORE', bpm: 166, root: 50, scale: 'major', style: 'rave', seed: 505 },
  { name: 'NEON STOMP', genre: 'HARDSTYLE', bpm: 150, root: 52, scale: 'minor', style: 'hardstyle', seed: 606 },
  { name: 'TURBO ARCADE', genre: 'EUROBEAT', bpm: 160, root: 57, scale: 'minor', style: 'eurobeat', seed: 707 },
  { name: 'SKATE OR DIE', genre: 'SKATE PUNK', bpm: 196, root: 50, scale: 'major', style: 'punk', seed: 808 },
  { name: 'MIDNIGHT HIGHWAY', genre: 'HARD ROCK', bpm: 138, root: 52, scale: 'minor', style: 'rock', seed: 909 },
  { name: 'STEEL THUNDER', genre: 'HEAVY METAL', bpm: 152, root: 52, scale: 'minor', style: 'metal', seed: 1010 },
  { name: 'IRON FIST', genre: 'SPEED METAL', bpm: 205, root: 57, scale: 'minor', style: 'thrash', seed: 1111 },
  { name: 'RUST ENGINE', genre: 'GROOVE METAL', bpm: 146, root: 50, scale: 'phrygian', style: 'metal', seed: 1212 },
  { name: 'BONE CRUSHER', genre: 'THRASH METAL', bpm: 190, root: 52, scale: 'phrygian', style: 'thrash', seed: 1313 },
  { name: 'TOXIC STORM', genre: 'THRASH METAL', bpm: 210, root: 50, scale: 'minor', style: 'thrash', seed: 1414 },
  { name: 'FINAL RIOT', genre: 'THRASH METAL', bpm: 200, root: 52, scale: 'phrygian', style: 'thrash', seed: 1515 }
];

const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10]
};

// Rest positions (in scale degrees) and frequency helper.
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
function noteAt(track, degree, octave = 0) {
  const sc = SCALES[track.scale] || SCALES.minor;
  const oct = Math.floor(degree / 7);
  const idx = ((degree % 7) + 7) % 7;
  return track.root + sc[idx] + oct * 12 + octave * 12;
}

// Lead notes stay in a sane register (around E3 to G6) so a solo or a chord
// change can never push a tune into piercing or glitchy high frequencies.
function leadMidi(track, degree, octave, maxMidi = 91) {
  let m = noteAt(track, degree, octave);
  while (m > maxMidi) m -= 12;
  while (m < 50) m += 12;
  return m;
}

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- settings and listeners -------------------------------------------------

let playing = true;
let trackIndex = 0;
let selectedCustom = false;
let customTrack = null;
let customTrackSeq = 0;
let customAudio = null;
let customAudioKey = '';
let customAudioUrl = null;
let settingsLoaded = false;
const listeners = new Set();

function loadMusicSettings() {
  if (settingsLoaded) return;
  settingsLoaded = true;
  try {
    const raw = window.localStorage.getItem(MUSIC_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      if (typeof s.playing === 'boolean') playing = s.playing;
      if (typeof s.track === 'number' && Number.isFinite(s.track)) {
        trackIndex = Math.max(0, Math.min(MUSIC_TRACKS.length - 1, Math.round(s.track)));
      }
      if (typeof s.custom === 'boolean') selectedCustom = s.custom;
    }
  } catch (e) {
    // storage unavailable: defaults stand
  }
}

function saveMusicSettings() {
  try {
    window.localStorage.setItem(MUSIC_KEY, JSON.stringify({ playing, track: trackIndex, custom: selectedCustom }));
  } catch (e) {
    // storage unavailable
  }
}

function notifyMusic() {
  const info = getMusicSettings();
  for (const fn of listeners) fn(info);
}

export function onMusicChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getMusicSettings() {
  loadMusicSettings();
  const hasCustom = !!customTrack;
  const useCustom = selectedCustom && hasCustom;
  const count = MUSIC_TRACKS.length + (hasCustom ? 1 : 0);
  const idx = useCustom ? MUSIC_TRACKS.length : trackIndex;
  const t = useCustom ? { name: customTrack.name, genre: 'IMPORTED AUDIO' } : MUSIC_TRACKS[trackIndex];
  return {
    trackIndex: idx,
    track: idx + 1,
    count,
    name: t.name,
    genre: t.genre,
    playing,
    hasCustom
  };
}

// --- engine -----------------------------------------------------------------

let engine = null;
let scheduler = null;
let song = null;
let barIdx = 0;
let nextBarTime = 0;
let songCycle = 0;
let noiseBuf = null;
let distCurve = null;
const LOOKAHEAD = 1.0;

// Drums are pre-rendered into small PCM buffers once, so each hit only needs a
// buffer source and a gain — far lighter on phones than many live oscillators.
function makeDrumBuffers(ac) {
  const sr = ac.sampleRate;
  const build = (dur, fn) => {
    const len = Math.max(1, Math.floor(sr * dur));
    const buf = ac.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    let hpPrev = 0;
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr;
      const n = Math.random() * 2 - 1;
      const hp = n - hpPrev;
      hpPrev = n;
      lp = lp * 0.7 + n * 0.3;
      const val = fn(t, n, hp, lp);
      data[i] = val;
    }
    return buf;
  };
  const decay = (t, d) => Math.exp(-t / d);
  const kick = build(0.34, (t, n) => {
    const phase = 2 * Math.PI * (46 * t + 115 * 0.035 * (1 - Math.exp(-t / 0.035)));
    return Math.sin(phase) * decay(t, 0.1) * 0.95 + n * 0.14 * decay(t, 0.004);
  });
  const snare = build(0.26, (t, n, hp, lp) => {
    const phase = 2 * Math.PI * (120 * t + 70 * 0.03 * (1 - Math.exp(-t / 0.03)));
    const body = Math.sin(phase) * 0.38 * decay(t, 0.05);
    const noise = (hp * 0.45 + n * 0.3 + lp * 0.25) * decay(t, 0.07) * 0.75;
    return Math.tanh((body + noise) * 1.25) * 0.85;
  });
  const clap = build(0.22, (t, n, hp) => {
    let amp = 0;
    for (const d of [0, 0.011, 0.022]) {
      if (t >= d) amp = Math.max(amp, Math.exp(-(t - d) / 0.017));
    }
    if (t > 0.028) amp = Math.max(amp, Math.exp(-(t - 0.028) / 0.055));
    return (hp * 0.55 + n * 0.2) * amp * 0.75;
  });
  const hat = build(0.06, (t, n, hp) => hp * decay(t, 0.012) * 0.55);
  const ohat = build(0.26, (t, n, hp) => hp * decay(t, 0.065) * 0.5);
  const ride = build(0.34, (t, n, hp, lp) => (hp * 0.4 + lp * 0.15) * decay(t, 0.11) * 0.5);
  const crash = build(1.0, (t, n, hp) => hp * decay(t, 0.28) * 0.55);
  const tom = build(0.26, (t) => {
    const phase = 2 * Math.PI * (72 * t + 100 * 0.03 * (1 - Math.exp(-t / 0.03)));
    return Math.sin(phase) * decay(t, 0.075) * 0.9;
  });
  return { kick, snare, clap, hat, ohat, ride, crash, tom };
}

function ensureEngine() {
  const raw = getAudioEngine();
  if (!raw) return null;
  if (engine && engine.ac === raw.ctx) return engine;
  const ac = raw.ctx;
  if (!distCurve) {
    distCurve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      distCurve[i] = Math.tanh(x * 3.4);
    }
  }
  const gain = ac.createGain();
  gain.gain.value = 0.0001;
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.knee.value = 14;
  comp.ratio.value = 6;
  comp.attack.value = 0.004;
  comp.release.value = 0.18;
  gain.connect(comp);
  comp.connect(raw.master);
  if (!noiseBuf) {
    const len = Math.floor(ac.sampleRate * 1.2);
    noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }
  engine = { ac, gain, master: raw.master, drums: makeDrumBuffers(ac) };
  renewBus();
  return engine;
}

// Every tune plays through its own fresh bus. Swapping the bus silences any
// notes queued for the previous track instantly, so switching tunes is clean.
function attachBus(ac, gain) {
  const bus = ac.createGain();
  bus.gain.value = 1;
  bus.connect(gain);
  const distIn = ac.createGain();
  distIn.gain.value = 1;
  const shaper = ac.createWaveShaper();
  shaper.curve = distCurve;
  shaper.oversample = '2x';
  distIn.connect(shaper);
  shaper.connect(bus);
  return { bus, distIn, shaper };
}

function renewBus() {
  if (!engine) return;
  if (engine.bus) {
    try {
      engine.bus.disconnect();
    } catch (e) {
      // already disconnected
    }
  }
  const nodes = attachBus(engine.ac, engine.gain);
  engine.bus = nodes.bus;
  engine.distIn = nodes.distIn;
  engine.shaper = nodes.shaper;
}

function setGainTarget(on) {
  if (!engine) return;
  const t = engine.ac.currentTime;
  engine.gain.gain.cancelScheduledValues(t);
  engine.gain.gain.setTargetAtTime(on ? 0.34 : 0.0001, t, 0.04);
}

function syncCustomVolume() {
  if (!customAudio) return;
  const { muted, volume } = getAudioSettings();
  customAudio.volume = Math.max(0, Math.min(1, (muted ? 0 : volume) * 0.5));
}
onAudioChange(() => syncCustomVolume());

function disposeCustomAudio() {
  if (customAudio) {
    try {
      customAudio.pause();
      customAudio.removeAttribute('src');
    } catch (e) {
      // already stopped
    }
  }
  if (customAudioUrl) {
    URL.revokeObjectURL(customAudioUrl);
    customAudioUrl = null;
  }
  customAudio = null;
  customAudioKey = '';
}

function ensureCustomAudio() {
  if (!customTrack) return null;
  if (customAudio && customAudioKey === customTrack.key) return customAudio;
  disposeCustomAudio();
  try {
    const blob = new Blob([customTrack.data], { type: customTrack.type || 'audio/mpeg' });
    customAudioUrl = URL.createObjectURL(blob);
    const audio = new Audio();
    audio.preload = 'auto';
    audio.loop = true;
    audio.src = customAudioUrl;
    customAudio = audio;
    customAudioKey = customTrack.key;
    syncCustomVolume();
    return audio;
  } catch (e) {
    return null;
  }
}

function startCustom() {
  if (!selectedCustom || !customTrack) return;
  const audio = ensureCustomAudio();
  if (!audio) return;
  syncCustomVolume();
  try {
    const p = audio.play();
    if (p && p.catch) p.catch(() => {});
  } catch (e) {
    // autoplay waits for the next user gesture
  }
}

function stopCustom() {
  if (!customAudio) return;
  try {
    customAudio.pause();
  } catch (e) {
    // already stopped
  }
}

function verifyAudioPlayable(data, type) {
  return new Promise((resolve) => {
    let audio = null;
    let url = null;
    let done = false;
    const finish = (ok) => {
      if (done) return;
      done = true;
      if (audio) {
        try {
          audio.onloadedmetadata = null;
          audio.oncanplay = null;
          audio.onerror = null;
          audio.removeAttribute('src');
        } catch (e) {
          // ignore
        }
      }
      if (url) URL.revokeObjectURL(url);
      resolve(ok);
    };
    try {
      const blob = new Blob([data], { type: type || 'audio/mpeg' });
      url = URL.createObjectURL(blob);
      audio = new Audio();
      audio.preload = 'metadata';
      audio.onloadedmetadata = () => finish(true);
      audio.oncanplay = () => finish(true);
      audio.onerror = () => finish(false);
      audio.src = url;
    } catch (e) {
      finish(false);
      return;
    }
    setTimeout(() => finish(!!audio && audio.readyState >= 1), 7000);
  });
}

export async function importCustomMusic(file) {
  loadMusicSettings();
  if (!file) return { ok: false, error: 'No audio file was chosen.' };
  if (!isSupportedAudioFile(file)) return { ok: false, error: 'Choose a WAV, OGG, MP4 or MP3 audio file.' };
  if (file.size > MAX_AUDIO_BYTES) return { ok: false, error: 'That audio file is too large (maximum 30 MB).' };
  let data;
  try {
    data = await file.arrayBuffer();
  } catch (e) {
    return { ok: false, error: 'Could not read that audio file.' };
  }
  const type = audioMimeFor(file);
  const playable = await verifyAudioPlayable(data, type);
  if (!playable) return { ok: false, error: 'This device could not play that audio file.' };
  const name = audioTrackName(file.name);
  await saveCustomAudio({ name, type, data });
  disposeCustomAudio();
  customTrack = { name, type, data, key: ++customTrackSeq };
  selectedCustom = true;
  playing = true;
  saveMusicSettings();
  stopScheduler();
  startCustom();
  notifyMusic();
  return { ok: true, name };
}

function startScheduler() {
  stopCustom();
  const eng = ensureEngine();
  if (!eng || scheduler) return;
  const ac = eng.ac;
  if (ac.state === 'suspended') ac.resume().catch(() => {});
  renewBus();
  song = buildSong(MUSIC_TRACKS[trackIndex], songCycle);
  barIdx = 0;
  nextBarTime = ac.currentTime + 0.1;
  setGainTarget(true);
  scheduler = setInterval(tickScheduler, 60);
}

function stopScheduler() {
  if (scheduler) {
    clearInterval(scheduler);
    scheduler = null;
  }
  setGainTarget(false);
  song = null;
}

function restartPlaying() {
  if (!playing) {
    stopScheduler();
    stopCustom();
    return;
  }
  if (selectedCustom && customTrack) {
    stopScheduler();
    startCustom();
    return;
  }
  stopCustom();
  const eng = ensureEngine();
  if (!eng) return;
  if (eng.ac.state === 'suspended') eng.ac.resume().catch(() => {});
  if (!scheduler) {
    startScheduler();
  } else {
    song = buildSong(MUSIC_TRACKS[trackIndex], songCycle);
    barIdx = 0;
    nextBarTime = eng.ac.currentTime + 0.08;
  }
}

function tickScheduler() {
  if (!engine || !playing) return;
  const ac = engine.ac;
  if (ac.state !== 'running') return;
  if (!song) {
    song = buildSong(MUSIC_TRACKS[trackIndex], songCycle);
    barIdx = 0;
    nextBarTime = ac.currentTime + 0.08;
  }
  const track = MUSIC_TRACKS[trackIndex];
  const barDur = (60 / track.bpm) * 4;
  if (nextBarTime < ac.currentTime - 0.08) {
    renewBus();
    nextBarTime = ac.currentTime + 0.06;
  }
  const horizon = ac.currentTime + LOOKAHEAD;
  let guard = 0;
  while (nextBarTime < horizon && guard++ < 4) {
    try {
      scheduleBar(engine, song[barIdx], nextBarTime, 60 / track.bpm / 4);
    } catch (e) {
      // a single bad bar must never stall the rest of the tune
    }
    nextBarTime += barDur;
    barIdx++;
    if (barIdx >= song.length) {
      songCycle++;
      song = buildSong(track, songCycle);
      barIdx = 0;
    }
  }
}

export function unlockMusic() {
  loadMusicSettings();
  if (!playing) {
    stopScheduler();
    stopCustom();
    return;
  }
  if (selectedCustom && customTrack) {
    stopScheduler();
    startCustom();
    return;
  }
  stopCustom();
  const eng = ensureEngine();
  if (!eng) return;
  if (eng.ac.state === 'suspended') eng.ac.resume().catch(() => {});
  if (!scheduler) startScheduler();
}

export function setMusicPlaying(on) {
  loadMusicSettings();
  playing = !!on;
  saveMusicSettings();
  if (playing) {
    unlockMusic();
  } else {
    stopScheduler();
    stopCustom();
  }
  notifyMusic();
}

export function toggleMusic() {
  const next = !getMusicSettings().playing;
  setMusicPlaying(next);
  return next;
}

export function setMusicTrack(i) {
  loadMusicSettings();
  const hasCustom = !!customTrack;
  const n = MUSIC_TRACKS.length + (hasCustom ? 1 : 0);
  const idx = ((Math.round(i) % n) + n) % n;
  if (hasCustom && idx === MUSIC_TRACKS.length) {
    selectedCustom = true;
  } else {
    selectedCustom = false;
    trackIndex = Math.min(idx, MUSIC_TRACKS.length - 1);
    songCycle = 0;
  }
  saveMusicSettings();
  if (playing) {
    if (selectedCustom) {
      stopScheduler();
      startCustom();
    } else {
      stopCustom();
      const eng = ensureEngine();
      if (eng && eng.ac.state === 'suspended') eng.ac.resume().catch(() => {});
      if (!scheduler) startScheduler();
      else {
        const ac = engine.ac;
        renewBus();
        song = buildSong(MUSIC_TRACKS[trackIndex], songCycle);
        barIdx = 0;
        nextBarTime = ac.currentTime + 0.06;
      }
    }
  } else {
    stopScheduler();
    stopCustom();
  }
  notifyMusic();
}

export function nextMusicTrack() {
  setMusicTrack(getMusicSettings().trackIndex + 1);
}

export function prevMusicTrack() {
  setMusicTrack(getMusicSettings().trackIndex - 1);
}

// --- composition ------------------------------------------------------------

const MAJOR_PROGS = [
  [0, 4, 5, 3],
  [0, 5, 3, 4],
  [5, 3, 0, 4],
  [0, 3, 4, 4],
  [0, 5, 6, 4]
];
const MINOR_PROGS = [
  [0, 5, 2, 6],
  [0, 3, 4, 0],
  [5, 6, 0, 0],
  [0, 6, 5, 4],
  [0, 2, 5, 4],
  [0, 6, 3, 4]
];

function isElectronic(track) {
  return track.style === 'rave' || track.style === 'hardstyle' || track.style === 'eurobeat';
}

function sectionPlan(track) {
  if (isElectronic(track)) {
    return [
      { type: 'intro', bars: 8 },
      { type: 'verse', bars: 16 },
      { type: 'chorus', bars: 16 },
      { type: 'verse', bars: 16 },
      { type: 'break', bars: 8 },
      { type: 'chorus', bars: 16 },
      { type: 'bridge', bars: 12 },
      { type: 'chorus', bars: 16 },
      { type: 'solo', bars: 16 },
      { type: 'chorus', bars: 16 },
      { type: 'outro', bars: 8 }
    ];
  }
  return [
    { type: 'intro', bars: 8 },
    { type: 'verse', bars: 16 },
    { type: 'chorus', bars: 16 },
    { type: 'verse', bars: 16 },
    { type: 'chorus', bars: 16 },
    { type: 'bridge', bars: 12 },
    { type: 'solo', bars: 16 },
    { type: 'verse', bars: 16 },
    { type: 'chorus', bars: 16 },
    { type: 'solo', bars: 12 },
    { type: 'chorus', bars: 16 },
    { type: 'outro', bars: 8 }
  ];
}

function pickProg(track, type, rng) {
  let pool = track.scale === 'major' ? MAJOR_PROGS : MINOR_PROGS;
  if (type === 'bridge' || type === 'break') {
    pool = track.scale === 'major' ? [MINOR_PROGS[1], [0, 5, 3, 4]] : [MINOR_PROGS[0], MINOR_PROGS[3]];
  }
  return pool[Math.floor(rng() * pool.length)].slice();
}

function buildSong(track, cycle = 0) {
  const rng = mulberry32((track.seed * 2654435761 + cycle * 7919 + 17) >>> 0);
  const bars = [];
  const plan = sectionPlan(track);
  for (let si = 0; si < plan.length; si++) {
    const sec = plan[si];
    sec.prog = pickProg(track, sec.type, rng);
    sec.index = si;
    sec.motifs = [];
    sec.soloSeed = Math.floor(rng() * 1e9);
    for (let i = 0; i < sec.bars; i++) {
      bars.push(buildBar(track, sec, i, rng));
    }
  }
  return bars;
}

function pushDrum(bar, s, inst, v = 1) {
  bar.drums.push({ s, inst, v });
}

function chordDegAt(sec, bar) {
  return sec.prog[bar % sec.prog.length];
}

function powerNotes(track, deg) {
  const root = noteAt(track, deg, 0) - 12;
  return [root, root + 7, root + 12];
}

function triadNotes(track, deg, octave) {
  return [0, 2, 4].map((k) => noteAt(track, deg + k, octave));
}

function makeMelody(track, chordDeg, octave, rng, density) {
  const out = [];
  const tones = [0, 2, 4, 7, 9];
  let deg = chordDeg;
  for (let s = 0; s < 16; s += 2) {
    if (rng() > density) continue;
    if (rng() < 0.55) {
      deg = chordDeg + tones[Math.floor(rng() * tones.length)] + (rng() < 0.22 ? 7 : 0);
    } else {
      deg += (rng() < 0.5 ? -1 : 1) * (rng() < 0.3 ? 2 : 1);
    }
    const long = rng() < 0.14;
    out.push({
      s,
      m: leadMidi(track, deg, octave),
      deg,
      octave,
      d: long ? 3.5 : 1.8,
      v: 0.62 + rng() * 0.32,
      inst: 'lead'
    });
  }
  return out;
}

function makeSoloBar(track, chordDeg, octave, rng, bassRiff) {
  const out = [];
  const stepSize = rng() < 0.55 ? 1 : 2;
  let deg = chordDeg + 7;
  for (let s = 0; s < 16; s += stepSize) {
    const run = rng() < 0.72;
    deg += run ? (rng() < 0.55 ? 1 : -1) : (rng() < 0.5 ? 2 : -2);
    if (deg > chordDeg + 15) deg -= 7;
    if (deg < chordDeg + 2) deg += 7;
    out.push({
      s,
      m: leadMidi(track, deg, octave, 93),
      d: stepSize === 1 ? 0.9 : 1.7,
      v: 0.6 + rng() * 0.35,
      inst: 'guitar'
    });
  }
  if (rng() < 0.25 && !bassRiff) {
    out.push({ s: 14, m: leadMidi(track, chordDeg + 14, octave, 93), d: 1.8, v: 0.7, inst: 'guitar' });
  }
  return out;
}

function buildBar(track, sec, i, rng) {
  const bar = { drums: [], bass: [], chords: [], lead: [], arp: [] };
  const chordDeg = chordDegAt(sec, i);
  const type = sec.type;
  const first = i === 0;
  const last = i === sec.bars - 1;
  const fillBar = last || (sec.bars >= 16 && i % 16 === 15);

  if (isElectronic(track)) {
    buildElectronicBar(track, sec, i, rng, bar, chordDeg, type, first, last, fillBar);
  } else {
    buildBandBar(track, sec, i, rng, bar, chordDeg, type, first, last, fillBar);
  }
  return bar;
}

function buildElectronicBar(track, sec, i, rng, bar, chordDeg, type, first, last, fillBar) {
  const style = track.style;
  const full = type === 'verse' || type === 'chorus' || type === 'solo' || type === 'outro';
  const build = type === 'break' && i >= sec.bars / 2;
  const quiet = type === 'intro' ? i < 4 : type === 'break' ? i < 4 : false;
  const isChorus = type === 'chorus' || type === 'solo';

  if (first || i % 8 === 0) pushDrum(bar, 0, 'crash', 0.75);

  if (quiet) {
    // intro / breakdown shimmer: pads, arps and a light hat
    const padNotes = triadNotes(track, chordDeg, 0);
    bar.chords.push({ s: 0, notes: padNotes, d: 14, v: 0.45, inst: 'pad' });
    for (let s = 0; s < 16; s += 2) {
      pushDrum(bar, s, 'hat', 0.35 + 0.15 * (s % 4 === 2 ? 1 : 0));
      const note = noteAt(track, chordDeg + [0, 2, 4, 7][s / 2 % 4], 1);
      bar.arp.push({ s, m: note, d: 1.2, v: 0.42, inst: 'pluck' });
    }
    if (type === 'break') {
      bar.lead.push(...makeMelody(track, chordDeg, 1, rng, 0.45).map((n) => ({ ...n, v: n.v * 0.65 })));
    }
    return;
  }

  if (build) {
    // snare roll build-up into the drop
    const n = type === 'break' ? (i - sec.bars / 2 + 1) / (sec.bars / 2) : 0.5;
    const hits = n > 0.6 ? 16 : 8;
    for (let k = 0; k < hits; k++) {
      const s = hits === 16 ? k : k * 2;
      pushDrum(bar, s, 'snare', 0.35 + 0.55 * n + (k % 2 === 0 ? 0.08 : 0));
    }
    bar.bass.push({ s: 0, m: noteAt(track, chordDeg, -1), d: 15, v: 0.55, inst: 'bass' });
    bar.chords.push({ s: 0, notes: triadNotes(track, chordDeg, 0), d: 14, v: 0.5, inst: 'stab' });
    return;
  }

  if (!full && type !== 'bridge') {
    // intro / outro mostly beat with no lead
  }

  // four-on-the-floor kick and snare / clap backbeat
  for (let b = 0; b < 4; b++) pushDrum(bar, b * 4, 'kick', 1);
  if (style === 'rave' && isChorus && rng() < 0.35) pushDrum(bar, 14, 'kick', 0.8);
  pushDrum(bar, 4, 'clap', 0.85);
  pushDrum(bar, 12, 'clap', 0.9);
  if (style === 'hardstyle' || style === 'eurobeat') {
    pushDrum(bar, 4, 'snare', 0.55);
    pushDrum(bar, 12, 'snare', 0.6);
  }
  for (let s = 0; s < 16; s += 2) pushDrum(bar, s, s % 4 === 2 ? 'ohat' : 'hat', s % 4 === 2 ? 0.6 : 0.5);
  if (isChorus) {
    for (let s = 1; s < 16; s += 2) pushDrum(bar, s, 'hat', 0.28);
  }

  // electronic bass: offbeat stabs, or rolling sixteenths in the chorus
  const bassInst = style === 'hardstyle' ? 'hardbass' : style === 'rave' ? 'ravebass' : 'bass';
  const bassRoot = noteAt(track, chordDeg, -1);
  if (isChorus && style === 'eurobeat') {
    for (let s = 0; s < 16; s += 2) {
      bar.bass.push({ s, m: bassRoot + (s % 4 === 2 ? 7 : 0), d: 1.6, v: 0.8, inst: bassInst });
    }
  } else {
    for (const s of [2, 6, 10, 14]) {
      bar.bass.push({ s, m: bassRoot + (style === 'hardstyle' ? -12 : 0), d: 1.6, v: 0.95, inst: bassInst });
    }
    if (type === 'chorus' && rng() < 0.5) {
      bar.bass.push({ s: 15, m: bassRoot + 12, d: 0.8, v: 0.55, inst: bassInst });
    }
  }

  // chords / stabs / hoover / piano
  const chordInst = style === 'hardstyle' || style === 'eurobeat' ? 'stab' : track.seed % 2 === 0 ? 'hoover' : 'piano';
  if (chordInst === 'piano') {
    for (const s of [0, 3, 6, 10, 12]) {
      if (rng() < 0.8) {
        const notes = triadNotes(track, chordDeg, rng() < 0.3 ? 1 : 0);
        bar.chords.push({ s, notes, d: 1.6, v: 0.6 + rng() * 0.2, inst: 'piano' });
      }
    }
  } else {
    bar.chords.push({ s: 0, notes: triadNotes(track, chordDeg, 0), d: 6, v: 0.62, inst: chordInst });
    bar.chords.push({ s: 8, notes: triadNotes(track, chordDeg, 0), d: 5, v: 0.55, inst: chordInst });
    if (isChorus) bar.chords.push({ s: 14, notes: triadNotes(track, chordDeg + 4, 0), d: 1.5, v: 0.45, inst: chordInst });
  }

  // arpeggio in choruses and solos
  if (isChorus || type === 'bridge') {
    for (let s = 0; s < 16; s++) {
      if (s % 2 === 1 && rng() < 0.4) continue;
      const seq = [0, 2, 4, 7, 4, 2];
      const n = noteAt(track, chordDeg + seq[s % seq.length], 1);
      bar.arp.push({ s, m: n, d: 0.9, v: 0.42, inst: 'pluck' });
    }
  }

  // lead melody: 2-bar motifs that follow the chord progression
  if (type === 'intro' || type === 'outro') {
    if (i >= sec.bars / 2 && rng() < 0.7) {
      bar.lead.push(...makeMelody(track, chordDeg, 1, rng, 0.35).map((n) => ({ ...n, v: n.v * 0.6 })));
    }
  } else if (type === 'solo') {
    bar.lead.push(...makeMelody(track, chordDeg, 2, rng, 0.85));
    bar.lead.push(...makeMelody(track, chordDeg, 1, rng, 0.35).map((n) => ({ ...n, v: n.v * 0.5, inst: 'pluck' })));
  } else if (type === 'chorus' || type === 'verse' || type === 'bridge') {
    const slot = i % 2 === 0 ? Math.floor(i / 2) : Math.floor((i - 1) / 2);
    if (i % 2 === 0 || !sec.motifs[slot]) {
      const dens = type === 'chorus' ? 0.78 : type === 'bridge' ? 0.5 : 0.55;
      sec.motifs[slot] = makeMelody(track, chordDeg, 1, rng, dens);
      bar.lead.push(...sec.motifs[slot]);
    } else {
      const prevDeg = chordDegAt(sec, i - 1);
      const shift = chordDeg - prevDeg;
      bar.lead.push(
        ...sec.motifs[slot].map((n) => ({
          ...n,
          deg: n.deg + shift,
          m: leadMidi(track, n.deg + shift, n.octave ?? 1)
        }))
      );
    }
  }

  if (fillBar) {
    for (let k = 0; k < 4; k++) pushDrum(bar, 12 + k, 'snare', 0.55 + k * 0.1);
  }
}

function buildBandBar(track, sec, i, rng, bar, chordDeg, type, first, last, fillBar) {
  const style = track.style;
  const isThrash = style === 'thrash';
  const isMetal = style === 'metal' || isThrash;
  const isPunk = style === 'punk';
  const isRock = style === 'rock';
  const isChorus = type === 'chorus' || type === 'solo';
  const isSolo = type === 'solo';
  const isBridge = type === 'bridge';
  const isIntro = type === 'intro';
  const isOutro = type === 'outro';
  const isVerse = type === 'verse';
  const notes = powerNotes(track, chordDeg);
  const bassRoot = noteAt(track, chordDeg, -1);
  const palm = chordDeg + 7;

  if (first || (sec.bars >= 16 && i % 8 === 0)) pushDrum(bar, 0, 'crash', 0.8);

  // --- drums ---
  if (isThrash) {
    const doubleTime = isChorus || isSolo || (isVerse && i % 4 >= 2);
    if (doubleTime) {
      for (let s = 0; s < 16; s++) pushDrum(bar, s, 'kick', s % 2 === 0 ? 0.95 : 0.65);
    } else {
      for (const s of [0, 2, 4, 6, 8, 10, 12, 14]) pushDrum(bar, s, 'kick', 0.85);
    }
    pushDrum(bar, 4, 'snare', 1);
    pushDrum(bar, 12, 'snare', 1);
    for (let s = 0; s < 16; s += 2) pushDrum(bar, s, 'hat', 0.5);
  } else if (isMetal) {
    if (isChorus || isSolo) {
      for (let s = 0; s < 16; s += 2) pushDrum(bar, s, 'kick', 0.9);
    } else {
      for (const s of [0, 3, 6, 8, 11, 14]) pushDrum(bar, s, 'kick', 0.82);
    }
    pushDrum(bar, 4, 'snare', 0.95);
    pushDrum(bar, 12, 'snare', 0.95);
    for (let s = 0; s < 16; s += 2) pushDrum(bar, s, s % 4 === 2 ? 'ride' : 'hat', s % 4 === 2 ? 0.55 : 0.45);
  } else if (isPunk) {
    for (const s of [0, 4, 8, 12]) pushDrum(bar, s, 'kick', 0.9);
    if (i % 2 === 1) pushDrum(bar, 14, 'kick', 0.6);
    pushDrum(bar, 4, 'snare', 0.95);
    pushDrum(bar, 12, 'snare', 0.95);
    for (let s = 0; s < 16; s += 2) pushDrum(bar, s, 'hat', 0.55);
  } else {
    // rock beat with variations
    for (const s of [0, 6, 8, 10]) pushDrum(bar, s, 'kick', 0.85);
    if (isChorus && rng() < 0.6) pushDrum(bar, 14, 'kick', 0.65);
    pushDrum(bar, 4, 'snare', 0.95);
    pushDrum(bar, 12, 'snare', 0.95);
    for (let s = 0; s < 16; s += 2) pushDrum(bar, s, s % 4 === 2 ? 'ride' : 'hat', 0.5);
  }

  if (isBridge && i < sec.bars / 2) {
    // half-time heavy bridge
    bar.drums.length = 0;
    pushDrum(bar, 0, 'kick', 0.9);
    pushDrum(bar, 8, 'snare', 0.95);
    pushDrum(bar, 10, 'kick', 0.7);
    for (let s = 0; s < 16; s += 4) pushDrum(bar, s, 'ride', 0.5);
  }

  if (fillBar) {
    const fillHits = isThrash ? 8 : 4;
    for (let k = 0; k < fillHits; k++) {
      const s = 16 - fillHits + k;
      pushDrum(bar, s, k % 3 === 2 ? 'tom' : 'snare', 0.6 + (k / fillHits) * 0.4);
    }
  }

  // --- guitars and bass ---
  const guitarDur = isThrash ? 0.85 : 1.4;
  const chords = bar.chords;
  const bass = bar.bass;

  if (isPunk) {
    if (isIntro && i < sec.bars / 2) {
      for (let s = 0; s < 16; s += 4) chords.push({ s, notes, d: 3.2, v: 0.4, inst: 'power' });
      for (let s = 0; s < 16; s += 4) bass.push({ s, m: bassRoot, d: 3, v: 0.6, inst: 'bass' });
    } else {
      for (let s = 0; s < 16; s += 2) {
        const accent = s % 4 === 0;
        chords.push({
          s,
          notes: s === 8 && i % 4 === 3 ? powerNotes(track, palm) : notes,
          d: 1.5,
          v: accent ? 0.8 : 0.62,
          inst: 'power'
        });
        bass.push({ s, m: bassRoot + (s % 4 === 0 ? 0 : 0), d: 1.5, v: 0.75, inst: 'bass' });
      }
    }
  } else if (isRock) {
    if (isBridge && i < sec.bars / 2) {
      chords.push({ s: 0, notes, d: 7, v: 0.75, inst: 'power' });
      chords.push({ s: 8, notes: powerNotes(track, palm), d: 6, v: 0.7, inst: 'power' });
      bass.push({ s: 0, m: bassRoot, d: 7, v: 0.8, inst: 'bass' });
      bass.push({ s: 8, m: noteAt(track, palm, -1), d: 6, v: 0.75, inst: 'bass' });
    } else if (isChorus || isIntro || isOutro) {
      for (let s = 0; s < 16; s += 2) {
        chords.push({ s, notes, d: 1.4, v: s % 4 === 0 ? 0.75 : 0.58, inst: 'power' });
        bass.push({ s, m: bassRoot, d: 1.4, v: 0.75, inst: 'bass' });
      }
    } else {
      // syncopated rock riff
      const riff = [0, 2, 3, 6, 8, 10, 11, 14];
      for (const s of riff) {
        chords.push({ s, notes, d: 1.2, v: s % 4 === 0 ? 0.8 : 0.6, inst: 'power' });
        bass.push({ s, m: bassRoot, d: 1.2, v: 0.75, inst: 'bass' });
      }
    }
  } else if (isMetal) {
    if (isBridge && i < sec.bars / 2) {
      // slow crushing chords
      chords.push({ s: 0, notes, d: 8, v: 0.85, inst: 'power' });
      chords.push({ s: 8, notes: powerNotes(track, palm), d: 7, v: 0.8, inst: 'power' });
      bass.push({ s: 0, m: bassRoot, d: 8, v: 0.85, inst: 'bass' });
      bass.push({ s: 8, m: noteAt(track, palm, -1), d: 7, v: 0.8, inst: 'bass' });
    } else if (isThrash) {
      // relentless palm-muted sixteenths with open accents
      const accent = sec.index % 2 === 0 ? [0, 4, 8, 12] : [0, 3, 6, 10, 12, 14];
      for (let s = 0; s < 16; s++) {
        const open = accent.includes(s);
        chords.push({
          s,
          notes: open ? notes : [notes[0] - 0, notes[0] + 7],
          d: open ? 1.6 : guitarDur,
          v: open ? 0.78 : 0.48 + (s % 2 === 0 ? 0.08 : 0),
          inst: open ? 'power' : 'mute'
        });
        if (s % 2 === 0 || isChorus) bass.push({ s, m: bassRoot, d: 0.9, v: open ? 0.8 : 0.55, inst: 'bass' });
      }
    } else {
      // gallop riff (eighth + two sixteenths)
      const gallop = [0, 2, 3, 4, 6, 7, 8, 10, 11, 12, 14, 15];
      for (const s of gallop) {
        const accent = s % 4 === 0;
        chords.push({
          s,
          notes: accent ? notes : [notes[0], notes[0] + 7],
          d: accent ? 1.5 : guitarDur,
          v: accent ? 0.78 : 0.5,
          inst: accent ? 'power' : 'mute'
        });
        bass.push({ s, m: bassRoot, d: 1.0, v: accent ? 0.8 : 0.58, inst: 'bass' });
      }
    }
  }

  if (isPunk || isRock) {
    if (isBridge && i >= sec.bars / 2) {
      chords.push({ s: 0, notes, d: 6, v: 0.7, inst: 'power' });
    }
  }

  // --- lead guitar ---
  if (isSolo || (isMetal && isChorus && rng() < 0.4) || (isRock && isChorus && rng() < 0.3) || (isPunk && isChorus && rng() < 0.35)) {
    const octave = isMetal ? 2 : 2;
    bar.lead.push(...makeSoloBar(track, chordDeg, octave, rng, isMetal));
  } else if ((isVerse || isIntro) && isMetal && i % 4 === 3 && rng() < 0.5) {
    // little high harmonic lick between riffs
    bar.lead.push({ s: 12, m: leadMidi(track, chordDeg + 7, 2), d: 2.6, v: 0.55, inst: 'guitar' });
  }

  if (isOutro && i >= sec.bars / 2) {
    bar.chords.length = 0;
    bar.bass.length = 0;
    bar.chords.push({ s: 0, notes, d: 15, v: 0.7, inst: 'power' });
    bar.bass.push({ s: 0, m: bassRoot, d: 15, v: 0.75, inst: 'bass' });
  }
}

// --- synthesis voices -------------------------------------------------------

function envGain(ac, dest, t, peak, attack, hold, release) {
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  g.gain.setValueAtTime(Math.max(0.0002, peak), t + attack + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
  g.connect(dest);
  return g;
}

function noiseBurst(ac, dest, t, peak, dur, filterType, freq, q = 1) {
  if (!noiseBuf) return;
  const src = ac.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ac.createBiquadFilter();
  f.type = filterType;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = envGain(ac, dest, t, peak, 0.003, 0.001, dur);
  src.connect(f);
  f.connect(g);
  const off = Math.random() * 0.6;
  src.start(t, off);
  src.stop(t + dur + 0.05);
}

const DRUM_GAIN = {
  kick: 0.95,
  snare: 0.62,
  clap: 0.5,
  hat: 0.3,
  ohat: 0.32,
  ride: 0.26,
  crash: 0.4,
  tom: 0.62
};

function playDrum(eng, inst, t, v) {
  const buf = eng.drums && eng.drums[inst];
  if (!buf) return;
  try {
    const ac = eng.ac;
    const src = ac.createBufferSource();
    src.buffer = buf;
    const g = ac.createGain();
    g.gain.value = Math.max(0, Math.min(1.25, v)) * (DRUM_GAIN[inst] ?? 0.6);
    src.connect(g);
    g.connect(eng.bus);
    src.start(t);
    src.stop(t + buf.duration + 0.02);
    src.onended = () => {
      try {
        src.disconnect();
        g.disconnect();
      } catch (e) {
        // already gone
      }
    };
  } catch (e) {
    // voice dropped
  }
}

function playBassNote(eng, inst, midi, t, dur, v) {
  const ac = eng.ac;
  const bus = eng.bus;
  const f = mtof(midi);
  const len = Math.max(0.05, dur);
  try {
    const o = ac.createOscillator();
    o.type = inst === 'ravebass' ? 'square' : 'sawtooth';
    o.frequency.value = f;
    const filt = ac.createBiquadFilter();
    filt.type = 'lowpass';
    filt.Q.value = inst === 'hardbass' ? 6 : 1.4;
    filt.frequency.setValueAtTime(inst === 'hardbass' ? 1600 : inst === 'ravebass' ? 900 : 620, t);
    filt.frequency.exponentialRampToValueAtTime(150, t + Math.min(len, 0.22));
    const g = ac.createGain();
    const peak = 0.24 * v;
    const hold = Math.max(0.02, len * 0.55);
    const rel = Math.max(0.04, len * 0.34);
    const end = t + 0.006 + hold + rel;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.006);
    g.gain.setValueAtTime(peak, t + 0.006 + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    o.connect(filt);
    filt.connect(g);
    g.connect(bus);
    o.start(t);
    o.stop(end + 0.03);
    o.onended = () => {
      try {
        o.disconnect();
        filt.disconnect();
        g.disconnect();
      } catch (e) {
        // already gone
      }
    };
  } catch (e) {
    // voice dropped
  }
}

function playChord(eng, inst, notes, t, dur, v) {
  const ac = eng.ac;
  const dest = inst === 'power' || inst === 'mute' ? eng.distIn : eng.bus;
  const len = Math.max(0.05, dur);
  try {
    if (inst === 'power' || inst === 'mute') {
      const muted = inst === 'mute';
      const gainPeak = (muted ? 0.15 : 0.19) * v;
      const hold = muted ? 0.012 : Math.min(0.12, len * 0.3);
      const rel = muted ? Math.min(0.07, Math.max(0.02, len * 0.5)) : Math.min(0.1, Math.max(0.04, len * 0.4));
      const end = t + 0.004 + hold + rel;
      const g = envGain(ac, dest, t, gainPeak, 0.004, hold, rel);
      const use = muted ? notes.slice(0, 2) : notes;
      for (const m of use) {
        const o = ac.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = mtof(m);
        o.connect(g);
        o.start(t);
        o.stop(end + 0.02);
      }
      if (!muted) noiseBurst(ac, dest, t, 0.05 * v, 0.018, 'bandpass', 2400, 1);
    } else if (inst === 'pad') {
      const g = ac.createGain();
      const padDur = Math.max(0.9, Math.min(2.4, len * 1.2));
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.08 * v, t + 0.25);
      g.gain.setValueAtTime(0.08 * v, t + Math.max(0.3, padDur - 0.4));
      g.gain.linearRampToValueAtTime(0.0001, t + padDur);
      const filt = ac.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 900;
      for (const m of notes) {
        for (const det of [-7, 7]) {
          const o = ac.createOscillator();
          o.type = 'sawtooth';
          o.frequency.value = mtof(m);
          o.detune.value = det;
          o.connect(filt);
          o.start(t);
          o.stop(t + padDur + 0.06);
        }
      }
      filt.connect(g);
      g.connect(eng.bus);
    } else {
      const peak = (inst === 'piano' ? 0.12 : inst === 'hoover' ? 0.11 : 0.1) * v;
      const hold = Math.min(0.16, len * 0.3);
      const rel = inst === 'piano' ? 0.22 : 0.16;
      const end = t + 0.008 + hold + rel;
      const g = envGain(ac, eng.bus, t, peak, 0.008, hold, rel);
      const filt = ac.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(inst === 'hoover' ? 2600 : 2400, t);
      if (inst === 'hoover') filt.frequency.exponentialRampToValueAtTime(420, t + Math.min(0.45, len));
      for (const m of notes) {
        const o = ac.createOscillator();
        o.type = inst === 'piano' ? 'triangle' : 'sawtooth';
        o.frequency.value = mtof(m);
        if (inst === 'piano') {
          const o2 = ac.createOscillator();
          o2.type = 'square';
          o2.frequency.value = mtof(m + 12);
          const g2 = ac.createGain();
          g2.gain.value = 0.25;
          o2.connect(g2);
          g2.connect(filt);
          o2.start(t);
          o2.stop(end + 0.03);
        }
        o.connect(filt);
        o.start(t);
        o.stop(end + 0.03);
      }
      filt.connect(g);
    }
  } catch (e) {
    // voice dropped
  }
}

function playLead(eng, inst, midi, t, dur, v) {
  const ac = eng.ac;
  const guitar = inst === 'guitar';
  const dest = guitar ? eng.distIn : eng.bus;
  const len = Math.max(0.05, dur);
  const f = mtof(midi);
  try {
    const o = ac.createOscillator();
    o.type = inst === 'pluck' ? 'triangle' : guitar ? 'sawtooth' : 'square';
    o.frequency.value = f;
    const filt = ac.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.setValueAtTime(guitar ? 3400 : inst === 'pluck' ? 3000 : 3800, t);
    filt.frequency.exponentialRampToValueAtTime(guitar ? 1500 : 1900, t + Math.min(0.25, len));
    const peak = (guitar ? 0.19 : inst === 'pluck' ? 0.12 : 0.15) * v;
    const hold = Math.max(0.01, len * 0.5);
    const rel = Math.min(0.09, Math.max(0.025, len * 0.4));
    const end = t + 0.006 + hold + rel;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.006);
    g.gain.setValueAtTime(peak, t + 0.006 + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    o.connect(filt);
    filt.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(end + 0.02);
    o.onended = () => {
      try {
        o.disconnect();
        filt.disconnect();
        g.disconnect();
      } catch (e) {
        // already gone
      }
    };
  } catch (e) {
    // voice dropped
  }
}

function scheduleBar(eng, bar, t0, stepDur) {
  if (!bar) return;
  for (const d of bar.drums) playDrum(eng, d.inst, t0 + d.s * stepDur, d.v);
  for (const c of bar.chords) playChord(eng, c.inst, c.notes, t0 + c.s * stepDur, c.d * stepDur, c.v);
  for (const b of bar.bass) playBassNote(eng, b.inst, b.m, t0 + b.s * stepDur, b.d * stepDur, b.v);
  for (const l of bar.lead) playLead(eng, l.inst, l.m, t0 + l.s * stepDur, l.d * stepDur * 0.92, l.v);
  for (const a of bar.arp) playLead(eng, a.inst, a.m, t0 + a.s * stepDur, a.d * stepDur * 0.8, a.v);
}

// Load a previously imported audio track, if any, and keep it in step with the
// saved music selection.
async function initCustomMusic() {
  loadMusicSettings();
  const rec = await loadCustomAudio();
  if (rec && rec.data) {
    customTrack = {
      name: audioTrackName(rec.name || 'imported audio'),
      type: rec.type || 'audio/mpeg',
      data: rec.data,
      key: ++customTrackSeq
    };
    if (selectedCustom) {
      if (playing) restartPlaying();
      else stopCustom();
    }
    notifyMusic();
  } else if (selectedCustom) {
    selectedCustom = false;
    saveMusicSettings();
    notifyMusic();
  }
}

// Start following the first user gesture, so the chosen tune begins as soon as
// the browser lets audio run.
function armUnlock() {
  if (typeof window === 'undefined') return;
  const go = () => {
    loadMusicSettings();
    if (playing) unlockMusic();
  };
  window.addEventListener('pointerdown', go, { passive: true });
  window.addEventListener('touchstart', go, { passive: true });
  window.addEventListener('keydown', go);
}
initCustomMusic();
armUnlock();
