// Ball physics: fixed sub-steps with segment collisions, round bumpers,
// angle-driven flippers and the plunger lane.

import { TABLE } from './table.js';
import { layoutSegments } from './tableData.js';

const GRAVITY = TABLE.gravity;
const BALL_R = TABLE.ballR;
const MAX_SPEED = TABLE.maxSpeed;
const MAX_STEP = 1 / 120;
const FLIPPER_SWING = 16;
const LANE_REST_Y = TABLE.lane.restY - BALL_R;

function normAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function closestPointOnSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((px - x1) * dx + (py - y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return { x: x1 + dx * t, y: y1 + dy * t };
}

export class PinballSim {
  constructor(layout) {
    this.layout = layout;
    this.segments = layoutSegments(layout);
    this.onBumperHit = null;
    this.onSlingHit = null;
    this.onFlipperHit = null;
    this.onDrain = null;

    this.ball = {
      x: TABLE.lane.spawnX,
      y: TABLE.lane.spawnY,
      vx: 0,
      vy: 0,
      inLane: true,
      active: true
    };

    this.plunger = 0;
    this.plungerHeld = false;
    this.plungerReleased = false;

    this.flippers = {
      L: { ...TABLE.flippers.L, angle: TABLE.flippers.L.rest, active: false, angVel: 0 },
      R: { ...TABLE.flippers.R, angle: TABLE.flippers.R.rest, active: false, angVel: 0 }
    };

    this.flash = layout.bumpers.map(() => 0);
    this.slingFlash = layout.slings.map(() => 0);
    this.paused = false;
  }

  resetBall() {
    const b = this.ball;
    b.x = TABLE.lane.spawnX;
    b.y = TABLE.lane.spawnY;
    b.vx = 0;
    b.vy = 0;
    b.inLane = true;
    b.active = true;

    this.plunger = 0;
    this.plungerHeld = false;
    this.plungerReleased = false;
    this.flippers.L.active = false;
    this.flippers.R.active = false;
    this.flash.fill(0);
    this.slingFlash.fill(0);
    this.paused = false;
  }

  setFlipper(side, active) {
    const f = this.flippers[side];
    if (f.active === active) return;
    f.active = active;

    if (active && this.onFlipperHit) {
      const tipX = f.px + Math.cos(f.angle) * f.len;
      const tipY = f.py + Math.sin(f.angle) * f.len;
      const hit = closestPointOnSegment(this.ball.x, this.ball.y, f.px, f.py, tipX, tipY);
      if (Math.hypot(this.ball.x - hit.x, this.ball.y - hit.y) < BALL_R + f.r + 70) {
        this.onFlipperHit(side);
      }
    }
  }

  update(dt) {
    if (this.paused) return;

    let remaining = Math.min(dt, 0.05);
    while (remaining > 0) {
      const step = Math.min(remaining, MAX_STEP);
      this.step(step);
      remaining -= step;
    }

    for (let i = 0; i < this.flash.length; i++) {
      if (this.flash[i] > 0) this.flash[i] = Math.max(0, this.flash[i] - dt * 3.2);
    }
    for (let i = 0; i < this.slingFlash.length; i++) {
      if (this.slingFlash[i] > 0) this.slingFlash[i] = Math.max(0, this.slingFlash[i] - dt * 4.5);
    }
  }

  step(dt) {
    this.stepFlippers(dt);

    const b = this.ball;
    if (!b.active) return;

    b.inLane = b.x > TABLE.lane.x0 - 2 && b.y > TABLE.lane.top - 10;

    // The plunger is a spring: holding it pulls the ball down the lane, and
    // letting go fires the ball with the pull it built up.
    if (b.inLane) {
      if (this.plungerHeld) {
        this.plunger = Math.min(1, this.plunger + dt * 2.2);
        b.vx = 0;
        b.vy = 0;
        b.y = LANE_REST_Y + this.plunger * TABLE.lane.retract;
      } else if (this.plunger > 0.04) {
        this.plungerReleased = true;
        b.vy = -(680 + this.plunger * 940);
        this.plunger = 0;
      } else {
        this.plunger = 0;
      }
    } else {
      this.plunger = 0;
    }

    b.vy += GRAVITY * dt;

    const sp = Math.hypot(b.vx, b.vy);
    if (sp > MAX_SPEED) {
      const k = MAX_SPEED / sp;
      b.vx *= k;
      b.vy *= k;
    }

    b.x += b.vx * dt;
    b.y += b.vy * dt;

    this.collideWalls(b);
    this.collideBumpers(b);
    this.collideFlippers(b);
    if (b.inLane) this.constrainLane(b);
    this.checkDrain(b);
  }

  stepFlippers(dt) {
    for (const side of ['L', 'R']) {
      const f = this.flippers[side];
      const goal = f.active ? f.up : f.rest;
      const diff = normAngle(goal - f.angle);
      const move = FLIPPER_SWING * dt;
      if (Math.abs(diff) > 1e-4) {
        const stepA = Math.sign(diff) * Math.min(Math.abs(diff), move);
        f.angle = normAngle(f.angle + stepA);
        f.angVel = stepA / dt;
      } else {
        f.angle = goal;
        f.angVel = 0;
      }
    }
  }

  collideWalls(b) {
    for (const seg of this.segments) this.collideSegment(b, seg);

    // round the end of the lane divider so the ball rolls off cleanly
    this.collideStaticCircle(b, TABLE.lane.x0, TABLE.lane.top, 5, 0.4);
  }

  collideSegment(b, seg) {
    const cp = closestPointOnSegment(b.x, b.y, seg.x1, seg.y1, seg.x2, seg.y2);
    let dx = b.x - cp.x;
    let dy = b.y - cp.y;
    const d = Math.hypot(dx, dy);
    if (d >= BALL_R || d < 1e-6) return;

    let nx = dx / d;
    let ny = dy / d;

    if (seg.kick) {
      // the slingshot rubber: only the face toward the playfield kicks
      const side = (b.x - seg.x1) * seg.nx + (b.y - seg.y1) * seg.ny;
      if (side < 0) return;
      b.x += seg.nx * (BALL_R - d);
      b.y += seg.ny * (BALL_R - d);
      const vn = b.vx * seg.nx + b.vy * seg.ny;
      if (vn < 0) {
        const impulse = 780 - vn * 1.1;
        b.vx += seg.nx * impulse;
        b.vy += seg.ny * impulse;
        if (this.slingFlash[seg.sling] <= 0.02 && this.onSlingHit) this.onSlingHit(seg.sling);
        this.slingFlash[seg.sling] = 1;
      }
      return;
    }

    if (seg.nx !== undefined && seg.nx * nx + seg.ny * ny < 0) {
      nx = -nx;
      ny = -ny;
    }

    b.x += nx * (BALL_R - d);
    b.y += ny * (BALL_R - d);

    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      const j = -(1 + (seg.e ?? 0.42)) * vn;
      b.vx += nx * j;
      b.vy += ny * j;
    }
  }

  collideStaticCircle(b, cx, cy, r, e) {
    const dx = b.x - cx;
    const dy = b.y - cy;
    const minD = BALL_R + r;
    const d = Math.hypot(dx, dy);
    if (d >= minD || d < 1e-6) return;
    const nx = dx / d;
    const ny = dy / d;
    b.x = cx + nx * minD;
    b.y = cy + ny * minD;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      const j = -(1 + e) * vn;
      b.vx += nx * j;
      b.vy += ny * j;
    }
  }

  collideBumpers(b) {
    this.layout.bumpers.forEach((bumper, i) => {
      const minD = BALL_R + bumper.r;
      const dx = b.x - bumper.x;
      const dy = b.y - bumper.y;
      const d = Math.hypot(dx, dy);
      if (d >= minD || d < 1e-6) return;

      const nx = dx / d;
      const ny = dy / d;
      b.x = bumper.x + nx * minD;
      b.y = bumper.y + ny * minD;

      const vn = b.vx * nx + b.vy * ny;
      if (vn < -30) {
        const j = -(1 + 0.55) * vn + 620;
        b.vx += nx * j;
        b.vy += ny * j;
        if (this.flash[i] <= 0.05) {
          this.flash[i] = 1;
          if (this.onBumperHit) this.onBumperHit(i);
        }
      } else if (this.flash[i] < 0.3) {
        this.flash[i] = 0.3;
      }
    });
  }

  collideFlippers(b) {
    for (const side of ['L', 'R']) {
      const f = this.flippers[side];
      const tipX = f.px + Math.cos(f.angle) * f.len;
      const tipY = f.py + Math.sin(f.angle) * f.len;
      const cp = closestPointOnSegment(b.x, b.y, f.px, f.py, tipX, tipY);

      let nx = b.x - cp.x;
      let ny = b.y - cp.y;
      const d = Math.hypot(nx, ny);
      const minD = BALL_R + f.r;
      if (d >= minD || d < 1e-6) continue;

      nx /= d;
      ny /= d;
      b.x = cp.x + nx * minD;
      b.y = cp.y + ny * minD;

      // velocity of the flipper surface at the contact point
      const svx = -f.angVel * (cp.y - f.py);
      const svy = f.angVel * (cp.x - f.px);
      const relN = (b.vx - svx) * nx + (b.vy - svy) * ny;

      if (relN < 0) {
        const e = f.active ? 0.6 : 0.32;
        const j = -(1 + e) * relN;
        b.vx += nx * j;
        b.vy += ny * j;
      }
    }
  }

  constrainLane(b) {
    const left = TABLE.lane.x0 + BALL_R;
    const right = TABLE.lane.x1 - BALL_R;

    if (b.x < left) {
      b.x = left;
      if (b.vx < 0) b.vx = -b.vx * 0.35;
    }
    if (b.x > right) {
      b.x = right;
      if (b.vx > 0) b.vx = -b.vx * 0.35;
    }

    const bottom = LANE_REST_Y + (this.plungerHeld ? this.plunger * TABLE.lane.retract : 0);
    if (!this.plungerHeld && b.y > bottom) {
      b.y = bottom;
      if (b.vy > 0) b.vy = 0;
      b.vx *= 0.85;
    }
  }

  checkDrain(b) {
    if (!b.inLane && b.y > 966) {
      b.active = false;
      if (this.onDrain) this.onDrain();
    }
  }
}
