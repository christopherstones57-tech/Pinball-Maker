// The table's fixed geometry and physics constants. Everything is in world
// units: a 540 x 1920 portrait playfield (two screens high) with the launch
// lane on the right. Bumpers and other blocks are editable, and live in a
// layout (see tableData.js).

// Table incline: gravity and playfield speeds scale with the chosen angle so
// a flatter table plays slower and a steeper table plays faster.
export const TABLE_ANGLE = {
  min: 3,
  max: 10,
  default: 6.5,
  ref: 6.5
};

export const TABLE = {
  W: 540,
  H: 1920,
  ballR: 11,
  gravity: 1500,
  maxSpeed: 2600,
  drainY: 1900,

  lane: {
    x0: 470,
    x1: 516,
    top: 430,
    restY: 1862,
    retract: 18,
    spawnX: 493,
    spawnY: 1851
  },

  flippers: {
    L: { px: 130, py: 1818, len: 98, r: 12, rest: 0.46, up: -0.52 },
    R: { px: 364, py: 1818, len: 98, r: 12, rest: Math.PI - 0.46, up: Math.PI + 0.52 }
  }
};

// One-way gate across the top of the launch lane: the ball pushes it open on
// the way up and it stops the ball dropping back down to the plunger.
export const LANE_GATE = {
  x1: TABLE.lane.x0,
  y1: TABLE.lane.top + 3,
  x2: TABLE.lane.x1,
  y2: TABLE.lane.top - 11
};

// Walls: the dome arc over the top, the left side and right outlane, the launch
// lane walls, and the lower diagonals. Drawn from this list and collided from
// WALL_SEGMENTS, so the art and the physics always agree.
export const WALL_DEFS = [
  { kind: 'arc', cx: 270, cy: 270, r: 246, a0: Math.PI, a1: Math.PI * 2, n: 44, e: 0.45, color: 0x2ee6ff },
  { pts: [[516, 270], [516, 1862]], e: 0.42, color: 0xff3fb4 },
  { pts: [[470, 1862], [470, 430]], e: 0.42, color: 0xff3fb4 },
  { pts: [[470, 1520], [404, 1720], [378, 1832]], e: 0.42, color: 0x9a6bff },
  { pts: [[24, 270], [24, 1520], [90, 1720], [114, 1832]], e: 0.42, color: 0x2ee6ff }
];

export const WALL_SEGMENTS = [];

for (const def of WALL_DEFS) {
  if (def.kind === 'arc') {
    let px = def.cx + Math.cos(def.a0) * def.r;
    let py = def.cy + Math.sin(def.a0) * def.r;
    for (let i = 1; i <= def.n; i++) {
      const a = def.a0 + (def.a1 - def.a0) * (i / def.n);
      const x = def.cx + Math.cos(a) * def.r;
      const y = def.cy + Math.sin(a) * def.r;
      WALL_SEGMENTS.push({ x1: px, y1: py, x2: x, y2: y, e: def.e });
      px = x;
      py = y;
    }
  } else {
    for (let i = 0; i + 1 < def.pts.length; i++) {
      WALL_SEGMENTS.push({
        x1: def.pts[i][0],
        y1: def.pts[i][1],
        x2: def.pts[i + 1][0],
        y2: def.pts[i + 1][1],
        e: def.e
      });
    }
  }
}
