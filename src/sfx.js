// Sound for custom blocks: each chosen sound is synthesised on the fly with
// the Web Audio API, so there are no audio files to load.

let ctx = null;

function audioContext() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    ctx = new AC();
  } catch (e) {
    ctx = null;
  }
  return ctx;
}

const PRESETS = {
  ping: { type: 'sine', f0: 880, f1: 1320, dur: 0.16, vol: 0.22 },
  buzz: { type: 'square', f0: 150, f1: 110, dur: 0.18, vol: 0.14 },
  zap: { type: 'sawtooth', f0: 720, f1: 110, dur: 0.2, vol: 0.16 },
  chime: { type: 'triangle', f0: 660, f1: 990, dur: 0.32, vol: 0.18 },
  thud: { type: 'sine', f0: 130, f1: 48, dur: 0.22, vol: 0.3 }
};

export function playCustomSound(id) {
  const p = PRESETS[id] || PRESETS.ping;
  const ac = audioContext();
  if (!ac) return;
  if (ac.state === 'suspended') ac.resume().catch(() => {});
  try {
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = p.type;
    osc.frequency.setValueAtTime(p.f0, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, p.f1), t + p.dur);
    gain.gain.setValueAtTime(p.vol, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + p.dur);
    osc.connect(gain).connect(ac.destination);
    osc.start(t);
    osc.stop(t + p.dur + 0.02);
  } catch (e) {
    // audio unavailable: play silently
  }
}
