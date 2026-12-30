// The selectable pinballs: each has its own HD look, a physics personality
// and stat values for the picker. The player's choice is remembered on the
// device.

export const BALLS = [
  {
    id: 'steel',
    name: 'CLASSIC STEEL',
    glow: 0x7fe8ff,
    stats: { speed: 0.5, bounce: 0.5 },
    physics: { gravity: 1, bounce: 1, maxSpeed: 1 }
  },
  {
    id: 'chrome',
    name: 'CHROME',
    glow: 0xdff6ff,
    stats: { speed: 0.55, bounce: 0.7 },
    physics: { gravity: 1, bounce: 1.15, maxSpeed: 1 }
  },
  {
    id: 'neon',
    name: 'NEON ORB',
    glow: 0x53ffe1,
    glowScale: 96,
    glowAlpha: 0.55,
    stats: { speed: 0.5, bounce: 0.55 },
    physics: { gravity: 0.92, bounce: 1.05, maxSpeed: 1.05 }
  },
  {
    id: 'gold',
    name: 'GOLDEN BALL',
    glow: 0xffd75e,
    stats: { speed: 0.65, bounce: 0.45 },
    physics: { gravity: 1.06, bounce: 0.9, maxSpeed: 1.05 }
  },
  {
    id: 'rubber',
    name: 'RUBBER BALL',
    glow: 0xff7a8a,
    stats: { speed: 0.45, bounce: 0.95 },
    physics: { gravity: 0.95, bounce: 1.55, maxSpeed: 0.95 }
  },
  {
    id: 'iron',
    name: 'HEAVY IRON',
    glow: 0x9fb4d8,
    stats: { speed: 0.9, bounce: 0.2 },
    physics: { gravity: 1.2, bounce: 0.6, maxSpeed: 1.12 }
  },
  {
    id: 'comet',
    name: 'COMET BALL',
    glow: 0xffa53d,
    glowScale: 88,
    trail: 'spark',
    stats: { speed: 0.85, bounce: 0.35 },
    physics: { gravity: 1.05, bounce: 0.85, maxSpeed: 1.15 }
  },
  {
    id: 'rainbow',
    name: 'RAINBOW BALL',
    glow: 0xffffff,
    glowScale: 86,
    stats: { speed: 0.6, bounce: 0.75 },
    physics: { gravity: 1, bounce: 1.2, maxSpeed: 1.05 }
  }
];

export const DEFAULT_BALL = 'steel';
const STORAGE_KEY = 'pinballMaker.ball.v1';

export function getBall(id) {
  return BALLS.find((b) => b.id === id) || BALLS[0];
}

export function loadBallId() {
  try {
    const id = window.localStorage.getItem(STORAGE_KEY);
    return BALLS.some((b) => b.id === id) ? id : DEFAULT_BALL;
  } catch (e) {
    return DEFAULT_BALL;
  }
}

export function saveBallId(id) {
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch (e) {
    // storage unavailable: the choice lasts this session
  }
}
