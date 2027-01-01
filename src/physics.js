// Ball physics: fixed sub-steps with segment collisions, round bumpers,
// angle-driven flippers, the plunger lane, and the trigger blocks (drop
// targets, spinners, rollover lanes and decorative lights).
//
// Every block gets a runtime state in this.rt[i]: a hit flash plus whatever
// the type needs (spinner angle, target up/down, rollover lit). The view
// layer reads those states to draw the blocks.

import { TABLE, TABLE_ANGLE, WALL_SEGMENTS, LANE_GATE } from './table.js';
import {
  blockSegments,
  targetOffsets,
  localToWorld,
  customSize,
  isBumperBlock,
  uphillPath,
  jumpRampPath,
  jumpRampSize,
  jumpTargetParts,
  dropTargetSize,
  isLightBlock,
  isImageLight,
  imageLightSize,
  UPHILL_WIDTH,
  UPHILL_OPENING,
  targetSpec,
  SPINNER_RADIUS,
  ROLLOVER_A,
  ROLLOVER_B,
  TARGET_HALF_H,
  TARGET_HALF_W
} from './blocks.js';

const GRAVITY = TABLE.gravity;
const BALL_R = TABLE.ballR;
const MAX_SPEED = TABLE.maxSpeed;
const MAX_STEP = 1 / 240;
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
  constructor(layout, ballDef = null) {
    this.layout = layout;
    this.blocks = layout.blocks || [];
    this.time = 0;
    this.gravityMul = 1;
    this.bounceMul = 1;
    this.speedMul = 1;
    this.angleScale = 1;
    this.angleSpeed = 1;
    this.angle = TABLE_ANGLE.default;
    if (ballDef) this.setBall(ballDef);
    this.setAngle(layout.angle ?? TABLE_ANGLE.default);

    this.onBumperHit = null;
    this.onSlingHit = null;
    this.onFlipperHit = null;
    this.onDrain = null;
    this.onTargetHit = null;
    this.onSpinnerScore = null;
    this.onRolloverHit = null;
    this.onBlockHit = null;
    this.onLightHit = null;
    this.onRampLoop = null;
    this.onJumpRamp = null;
    this.onJumpTargetHit = null;
    this.onCraneRelease = null;

    // Solid segments: fixed walls plus slingshots, wall blocks and guides.
    this.segments = WALL_SEGMENTS.map((s) => ({ ...s }));
    this.blocks.forEach((b, i) => {
      for (const seg of blockSegments(b)) this.segments.push({ ...seg, block: i });
    });

    // Solid picture layers: the traced outline of an outlined GIF or image
    // becomes part of the playfield walls, following its size and rotation.
    for (const d of Array.isArray(layout.decals) ? layout.decals : []) {
      if (!d || !d.solid || !Array.isArray(d.outline)) continue;
      const c = Math.cos(d.rot || 0);
      const s = Math.sin(d.rot || 0);
      for (const seg of d.outline) {
        if (
          !seg ||
          !Number.isFinite(seg.x1) ||
          !Number.isFinite(seg.y1) ||
          !Number.isFinite(seg.x2) ||
          !Number.isFinite(seg.y2)
        ) {
          continue;
        }
        const ax = seg.x1 * d.w;
        const ay = seg.y1 * d.h;
        const bx = seg.x2 * d.w;
        const by = seg.y2 * d.h;
        this.segments.push({
          x1: d.x + ax * c - ay * s,
          y1: d.y + ax * s + ay * c,
          x2: d.x + bx * c - by * s,
          y2: d.y + bx * s + by * c,
          e: 0.55
        });
      }
    }

    // Guided uphill loop ramps: the ball is captured at the ramp mouth and
    // rides the track up and around its loop before leaving at the exit lip.
    this.uphill = [];
    this.blocks.forEach((b, i) => {
      if (b.type !== 'uphillL' && b.type !== 'uphillR') return;
      const pts = localToWorld(b, uphillPath(b));
      const cum = [0];
      for (let k = 1; k < pts.length; k++) {
        cum.push(cum[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y));
      }
      const len = b.len ?? 150;
      const steps = 28;
      const rampIdx = Math.max(2, Math.round(len / 12));
      const rampLen = cum[rampIdx] ?? len;
      const loopLen = (cum[rampIdx + steps] ?? cum[cum.length - 1]) - rampLen;
      this.uphill.push({
        i,
        b,
        pts,
        cum,
        total: cum[cum.length - 1],
        rampLen,
        loopLen,
        loops: Math.max(1, Math.round(b.loops ?? 1))
      });
    });

    // Magnet cranes: idle until the ball reaches the magnet tip, then the arm
    // swings it across and drops it.
    this.cranes = [];
    this.blocks.forEach((b, i) => {
      if (b.type !== 'crane') return;
      this.cranes.push({ i, b, state: 'idle', t: 0, angle: b.rot ?? Math.PI / 2, cooldown: 0 });
    });
    this.craneRide = null;

    // Guided jump ramps: a straight rail the ball climbs and launches off.
    this.jumpRamps = [];
    this.blocks.forEach((b, i) => {
      if (b.type !== 'jumpRamp') return;
      const pts = localToWorld(b, jumpRampPath(b));
      const cum = [0];
      for (let k = 1; k < pts.length; k++) {
        cum.push(cum[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y));
      }
      this.jumpRamps.push({ i, b, pts, cum, total: cum[cum.length - 1], jump: true });
    });

    // Jump ramp bullseye targets: two solid post capsules and a solid disc.
    this.jumpTargets = [];
    this.blocks.forEach((b, i) => {
      if (b.type !== 'jumpTarget') return;
      const p = jumpTargetParts(b);
      const pts = localToWorld(b, [
        { x: -p.postX, y: p.postTopY },
        { x: -p.postX, y: p.postBottomY },
        { x: p.postX, y: p.postTopY },
        { x: p.postX, y: p.postBottomY },
        { x: 0, y: p.targetY }
      ]);
      this.jumpTargets.push({
        i,
        b,
        posts: [
          { x1: pts[0].x, y1: pts[0].y, x2: pts[1].x, y2: pts[1].y, r: p.postR },
          { x1: pts[2].x, y1: pts[2].y, x2: pts[3].x, y2: pts[3].y, r: p.postR }
        ],
        target: { x: pts[4].x, y: pts[4].y, r: p.targetR }
      });
    });

    // Per-block runtime state.
    this.rt = this.blocks.map((b) => {
      const rt = { flash: 0 };
      const shape = b.type === 'custom' ? b.shape : b.type;
      if (shape === 'spinner') {
        rt.angle = 0;
        rt.vel = 0;
        rt.spinMult = 1;
      } else if (shape === 'rollover' || (shape === 'light' && b.type === 'custom')) {
        rt.lit = false;
        rt.litUntil = 0;
        rt.inside = false;
      } else if (
        shape === 'targets' ||
        shape === 'target' ||
        shape === 'targetSingle' ||
        shape === 'targetStar' ||
        shape === 'targetsMini' ||
        shape === 'targetDrop'
      ) {
        const spec = targetSpec(b);
        rt.targets = spec.offsets.map((off) => {
          const [p, q] = localToWorld(b, [
            { x: off - spec.halfW, y: 0 },
            { x: off + spec.halfW, y: 0 }
          ]);
          return {
            x1: p.x,
            y1: p.y,
            x2: q.x,
            y2: q.y,
            halfH: spec.halfH,
            up: true,
            downUntil: 0,
            flash: 0
          };
        });
      } else if (b.type === 'crane') {
        rt.armT = 0;
        rt.craneActive = 0;
      }
      return rt;
    });

    this.balls = [];
    this.ball = this.makeBall(true);
    this.balls.push(this.ball);

    this.plunger = 0;
    this.plungerHeld = false;
    this.plungerReleased = false;

    this.flippers = {
      L: { ...TABLE.flippers.L, angle: TABLE.flippers.L.rest, active: false, angVel: 0, stuck: 0 },
      R: { ...TABLE.flippers.R, angle: TABLE.flippers.R.rest, active: false, angVel: 0, stuck: 0 }
    };

    this.paused = false;
  }

  // Each pinball has its own physics personality: gravity, bounce and top
  // speed multipliers.
  setBall(ballDef) {
    const p = (ballDef && ballDef.physics) || {};
    this.gravityMul = p.gravity ?? 1;
    this.bounceMul = p.bounce ?? 1;
    this.speedMul = p.maxSpeed ?? 1;
  }

  makeBall(inLane = false) {
    return {
      x: inLane ? TABLE.lane.spawnX : 0,
      y: inLane ? TABLE.lane.spawnY : 0,
      vx: 0,
      vy: 0,
      inLane: !!inLane,
      active: true,
      ride: null,
      idleTime: 0,
      flipperIdle: 0,
      jumpAir: 0
    };
  }

  // Launch an extra ball from the top of the plunger lane into the playfield.
  spawnExtraBall() {
    if (!this.balls.some((b) => b.active)) return null;
    const b = this.makeBall(false);
    b.x = TABLE.lane.spawnX + (Math.random() - 0.5) * 6;
    b.y = TABLE.lane.top - 18;
    b.vx = (-170 - Math.random() * 60) * this.angleSpeed;
    b.vy = -(1540 + Math.random() * 160) * this.angleSpeed;
    this.balls.push(b);
    return b;
  }

  // Table incline: gravity scales with sin(angle) and all fixed speeds scale
  // with its square root, so every angle keeps the same table geometry and
  // bounce feel but plays slower (lower angle) or faster (higher angle).
  setAngle(deg) {
    const a = Math.max(TABLE_ANGLE.min, Math.min(TABLE_ANGLE.max, Number.isFinite(deg) ? deg : TABLE_ANGLE.default));
    this.angle = a;
    const rad = (a * Math.PI) / 180;
    const ref = (TABLE_ANGLE.ref * Math.PI) / 180;
    this.angleScale = Math.sin(rad) / Math.sin(ref);
    this.angleSpeed = Math.sqrt(this.angleScale);
  }

  resetBall() {
    const b = this.makeBall(true);
    this.balls = [b];
    this.ball = b;

    this.plunger = 0;
    this.plungerHeld = false;
    this.plungerReleased = false;
    this.flippers.L.active = false;
    this.flippers.R.active = false;
    this.flippers.L.stuck = 0;
    this.flippers.R.stuck = 0;
    this.craneRide = null;
    for (const cr of this.cranes) {
      cr.state = 'idle';
      cr.t = 0;
      cr.angle = cr.b.rot ?? Math.PI / 2;
      cr.cooldown = 0;
      const rtc = this.rt[cr.i];
      if (rtc) {
        rtc.armT = 0;
        rtc.craneActive = 0;
      }
    }
    for (const rt of this.rt) {
      rt.flash = 0;
      if (rt.targets) {
        for (const t of rt.targets) {
          t.up = true;
          t.flash = 0;
          t.downUntil = 0;
        }
      }
      if (rt.angle !== undefined) {
        rt.angle = 0;
        rt.vel = 0;
      }
      if (rt.litUntil !== undefined) {
        rt.lit = false;
        rt.litUntil = 0;
        rt.inside = false;
      }
    }
    this.paused = false;
  }

  setFlipper(side, active) {
    const f = this.flippers[side];
    if (f.active === active) return;
    f.active = active;

    if (active && this.onFlipperHit) {
      const tipX = f.px + Math.cos(f.angle) * f.len;
      const tipY = f.py + Math.sin(f.angle) * f.len;
      for (const ball of this.balls) {
        if (!ball.active || ball.ride) continue;
        const hit = closestPointOnSegment(ball.x, ball.y, f.px, f.py, tipX, tipY);
        if (Math.hypot(ball.x - hit.x, ball.y - hit.y) < BALL_R + f.r + 70) {
          this.onFlipperHit(side);
          break;
        }
      }
    }
  }

  // Tilt nudge: a quick shove of the table gives every ball a small kick.
  nudge(side = 1) {
    for (const b of this.balls) {
      if (!b.active) continue;
      b.vx += side * 180 * this.angleSpeed;
      b.vy -= 80 * this.angleSpeed;
    }
  }

  update(dt) {
    if (this.paused) return;
    this.time += dt;

    let remaining = Math.min(dt, 0.12);
    let guard = 0;
    let topSpeed = 0;
    for (const ball of this.balls) {
      if (!ball.active) continue;
      let speed = Math.hypot(ball.vx, ball.vy);
      if (ball.inLane && !this.plungerHeld && this.plunger > 0.04) {
        speed = Math.max(speed, 3300 * this.angleSpeed);
      }
      if (speed > topSpeed) topSpeed = speed;
    }
    while (remaining > 1e-6 && guard++ < 240) {
      // Keep each substep shorter than half the fastest ball's radius of
      // travel so a fast shot can never tunnel through a wall, target or rail.
      const limit = Math.min(MAX_STEP, (BALL_R * 0.45) / Math.max(120, topSpeed));
      const step = Math.min(remaining, limit);
      this.step(step);
      remaining -= step;
    }

    // Anti-stuck failsafe: a ball lingering almost motionless on the table,
    // especially around the flippers, is knocked free so it can never stay
    // balanced on top of a flipper.
    for (const ball of this.balls) {
      if (!ball.active) continue;
      const heldByCrane = this.craneRide && this.craneRide.ball === ball;
      const idleOk = !ball.ride && !heldByCrane && !ball.inLane;
      const spNow = Math.hypot(ball.vx, ball.vy);
      if (idleOk && spNow < 30) {
        ball.idleTime = (ball.idleTime || 0) + dt;
        if (ball.idleTime > 0.4) {
          const side = Math.random() < 0.5 ? -1 : 1;
          ball.vx += side * 160;
          ball.vy -= 130;
          ball.idleTime = 0;
        }
      } else {
        ball.idleTime = 0;
      }
      if (idleOk && ball.y > 1690 && ball.x > 40 && ball.x < 500 && spNow < 90) {
        ball.flipperIdle = (ball.flipperIdle || 0) + dt;
        if (ball.flipperIdle > 0.3) {
          const towardCenter = ball.x < TABLE.W / 2 ? 1 : -1;
          ball.vx += towardCenter * 230;
          ball.vy -= 230;
          ball.flipperIdle = 0;
        }
      } else {
        ball.flipperIdle = 0;
      }
    }

    // hit flashes and per-block animation state
    this.blocks.forEach((b, i) => {
      const rt = this.rt[i];
      const shape = b.type === 'custom' ? b.shape : b.type;
      if (rt.flash > 0) rt.flash = Math.max(0, rt.flash - dt * 3.4);

      if (shape === 'targets' || shape === 'target' || shape === 'targetDrop') {
        for (const t of rt.targets) {
          if (t.flash > 0) t.flash = Math.max(0, t.flash - dt * 4);
          if (!t.up && this.time >= t.downUntil) {
            t.up = true;
            t.flash = 0.7;
            rt.flash = Math.max(rt.flash, 0.6);
          }
        }
      } else if (shape === 'spinner') {
        rt.vel *= Math.exp(-dt * 1.3);
        if (rt.vel < 0.05) {
          rt.vel = 0;
          rt.spinMult = 1;
        }
        const prev = rt.angle;
        rt.angle += rt.vel * dt;
        const turns = Math.floor(rt.angle / Math.PI) - Math.floor(prev / Math.PI);
        if (turns > 0 && rt.vel > 1.5) {
          rt.flash = 1;
          if (this.onSpinnerScore) {
            this.onSpinnerScore(
              i,
              Math.round((b.points ?? 50) * Math.min(turns, 4) * (rt.spinMult || 1))
            );
          }
        }
      } else if (shape === 'rollover' || (b.type === 'custom' && shape === 'light')) {
        rt.lit = this.time < rt.litUntil;
      }
    });
  }

  step(dt) {
    this.stepFlippers(dt);
    this.updateCranes(dt);

    for (const b of this.balls) {
      if (!b.active) continue;

      if (b.ride) {
        this.updateRide(b, b.ride, dt);
        continue;
      }
      if (b.jumpAir > 0) b.jumpAir = Math.max(0, b.jumpAir - dt);
      if (this.craneRide && this.craneRide.ball === b) continue;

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
          b.vy = -(1000 + this.plunger * 1600) * this.angleSpeed;
          this.plunger = 0;
        } else {
          this.plunger = 0;
        }
      } else if (!this.balls.some((o) => o.active && o.inLane)) {
        this.plunger = 0;
      }

      b.vy += GRAVITY * this.gravityMul * this.angleScale * dt;

      const maxSpeed = MAX_SPEED * this.speedMul * this.angleSpeed;
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > maxSpeed) {
        const k = maxSpeed / sp;
        b.vx *= k;
        b.vy *= k;
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (this.checkJumpRampCapture(b)) continue;
      if (this.checkUphillCapture(b)) continue;
      if (this.checkCraneGrab(b)) continue;
      this.collideWalls(b);
      this.collideJumpTargets(b);
      this.collideTargets(b);
      this.collideBumpers(b);
      this.collideFlippers(b, dt);
      this.collideLaneGate(b);
      this.triggers(b);
      if (b.inLane) this.constrainLane(b);
      this.checkDrain(b);
    }

    this.collideBalls();
    this.flushDrained();
  }

  // Every live ball is solid to every other, with equal-mass elastic bounces.
  collideBalls() {
    const list = this.balls;
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      if (!a.active || a.ride || (this.craneRide && this.craneRide.ball === a)) continue;
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        if (!b.active || b.ride || (this.craneRide && this.craneRide.ball === b)) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const minD = BALL_R * 2;
        if (d >= minD || d < 1e-6) continue;
        const nx = dx / d;
        const ny = dy / d;
        const overlap = (minD - d) / 2;
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;
        const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
        if (vn < 0) {
          const e = 0.92 * this.bounceMul;
          const jImp = -(1 + e) * vn * 0.5;
          a.vx -= nx * jImp;
          a.vy -= ny * jImp;
          b.vx += nx * jImp;
          b.vy += ny * jImp;
        }
      }
    }
  }

  // Remove drained balls and tell the scene how many balls remain after each
  // one, so a multiball only costs a ball when the last one drains.
  flushDrained() {
    if (!this.balls.some((b) => !b.active)) return;
    const gone = this.balls.filter((b) => !b.active);
    this.balls = this.balls.filter((b) => b.active);
    this.ball = this.balls[0] || gone[gone.length - 1];
    for (let i = 0; i < gone.length; i++) {
      if (this.onDrain) this.onDrain(gone[i], this.balls.length + (gone.length - 1 - i));
    }
  }

  stepFlippers(dt) {
    for (const side of ['L', 'R']) {
      const f = this.flippers[side];
      const goal = f.active ? f.up : f.rest;
      const diff = normAngle(goal - f.angle);
      const move = FLIPPER_SWING * this.angleSpeed * dt;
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

  // Catch the ball as it rolls into a jump ramp's mouth, then ride it up and
  // launch it off the top lip with extra speed.
  checkJumpRampCapture(b) {
    if (b.ride) return false;
    for (const tr of this.jumpRamps) {
      const blk = tr.b;
      const c = Math.cos(blk.rot || 0);
      const s = Math.sin(blk.rot || 0);
      const dx = b.x - blk.x;
      const dy = b.y - blk.y;
      const lx = dx * c + dy * s;
      const ly = -dx * s + dy * c;
      const { w } = jumpRampSize(blk);
      if (lx < -18 || lx > 24 || Math.abs(ly) > w * 0.46) continue;
      const vAlong = b.vx * c + b.vy * s;
      if (vAlong < 10) continue;
      const raw = Math.max(420, Math.min(840, 380 + vAlong * 0.55));
      const speed = Math.max(300, raw * this.angleSpeed);
      b.ride = {
        tr,
        s: Math.max(0, Math.min(lx, tr.total)),
        side: Math.max(-w * 0.32, Math.min(w * 0.32, ly)),
        speed,
        loopsDone: 0
      };
      b.inLane = false;
      b.jumpAir = 0;
      this.setRidePos(b, b.ride);
      return true;
    }
    return false;
  }

  // Catch the ball as it rolls into an uphill ramp's wide mouth, heading up.
  checkUphillCapture(b) {
    if (b.ride) return false;
    for (const tr of this.uphill) {
      const blk = tr.b;
      const c = Math.cos(blk.rot || 0);
      const s = Math.sin(blk.rot || 0);
      const dx = b.x - blk.x;
      const dy = b.y - blk.y;
      const lx = dx * c + dy * s;
      const ly = -dx * s + dy * c;
      const half = lx <= 44 ? UPHILL_OPENING : UPHILL_WIDTH / 2 + 6;
      if (lx < -18 || lx > 90 || Math.abs(ly) > half) continue;
      const vAlong = b.vx * c + b.vy * s;
      if (vAlong < 8) continue;
      const raw = Math.max(420, Math.min(820, 360 + vAlong * 0.55));
      const speed = Math.max(280, raw * this.angleSpeed);
      b.ride = {
        tr,
        s: Math.max(0, Math.min(lx, 44)),
        side: ly,
        speed,
        loopsDone: 0
      };
      b.inLane = false;
      this.setRidePos(b, b.ride);
      return true;
    }
    return false;
  }

  // Magnet crane: grab the ball when it reaches the ready magnet head.
  checkCraneGrab(b) {
    if (this.craneRide) return false;
    for (const cr of this.cranes) {
      if (cr.state !== 'idle' || cr.cooldown > 0) continue;
      const blk = cr.b;
      const rest = blk.rot ?? Math.PI / 2;
      const len = blk.len ?? 120;
      const tx = blk.x + Math.cos(rest) * len;
      const ty = blk.y + Math.sin(rest) * len;
      if (Math.hypot(b.x - tx, b.y - ty) > 30 + BALL_R) continue;
      this.craneRide = { crane: cr, t: 0, ball: b };
      cr.state = 'swing';
      cr.t = 0;
      b.inLane = false;
      b.x = tx;
      b.y = ty;
      b.vx = 0;
      b.vy = 0;
      return true;
    }
    return false;
  }

  updateCranes(dt) {
    for (const cr of this.cranes) {
      const rtc = this.rt[cr.i];
      if (cr.cooldown > 0) cr.cooldown = Math.max(0, cr.cooldown - dt);
      if (cr.state === 'return') {
        cr.t += dt / 1.4;
        const p = Math.min(1, cr.t);
        const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        const rest = cr.b.rot ?? Math.PI / 2;
        const swing = cr.b.swing ?? (140 * Math.PI) / 180;
        cr.angle = rest + swing * (1 - e);
        if (rtc) {
          rtc.armT = 1 - e;
          rtc.craneActive = 0;
        }
        if (p >= 1) {
          cr.state = 'idle';
          cr.angle = rest;
          cr.cooldown = 0.25;
          if (rtc) rtc.armT = 0;
        }
      } else if (cr.state === 'idle') {
        cr.angle = cr.b.rot ?? Math.PI / 2;
        if (rtc) {
          rtc.armT = 0;
          rtc.craneActive = 0;
        }
      }
    }
    const ride = this.craneRide;
    if (!ride) return;
    const cr = ride.crane;
    const blk = cr.b;
    const rest = blk.rot ?? Math.PI / 2;
    const swing = blk.swing ?? (140 * Math.PI) / 180;
    const len = blk.len ?? 120;
    ride.t += dt / 1.15;
    const p = Math.min(1, ride.t);
    const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    const angle = rest + swing * e;
    cr.angle = angle;
    const rtc = this.rt[cr.i];
    if (rtc) {
      rtc.armT = e;
      rtc.craneActive = 1;
    }
    const b = ride.ball;
    b.x = blk.x + Math.cos(angle) * len;
    b.y = blk.y + Math.sin(angle) * len;
    const deriv = p < 0.5 ? 4 * p : 4 * (1 - p);
    const vAng = (swing * deriv) / 1.15;
    b.vx = -Math.sin(angle) * vAng * len;
    b.vy = Math.cos(angle) * vAng * len;
    if (p >= 1) {
      const dir = swing >= 0 ? 1 : -1;
      const speed = 470 * this.angleSpeed;
      b.vx = -Math.sin(angle) * dir * speed;
      b.vy = Math.cos(angle) * dir * speed - 80;
      cr.state = 'return';
      cr.t = 0;
      if (rtc) rtc.flash = 1;
      this.craneRide = null;
      if (this.onCraneRelease) this.onCraneRelease(cr.i);
    }
  }

  setRidePos(b, ride) {
    const tr = ride.tr;
    const pts = tr.pts;
    const cum = tr.cum;
    const s = Math.max(0, Math.min(tr.total, ride.s));
    let i = 0;
    while (i + 2 < cum.length && cum[i + 1] < s) i++;
    const a = pts[i];
    const q = pts[Math.min(pts.length - 1, i + 1)];
    const segLen = cum[i + 1] - cum[i] || 1;
    const t = Math.max(0, Math.min(1, (s - cum[i]) / segLen));
    const dx = q.x - a.x;
    const dy = q.y - a.y;
    const l = Math.hypot(dx, dy) || 1;
    const tx = dx / l;
    const ty = dy / l;
    const side = ride.side || 0;
    b.x = a.x + dx * t - ty * side;
    b.y = a.y + dy * t + tx * side;
    b.vx = tx * ride.speed;
    b.vy = ty * ride.speed;
  }

  updateRide(b, ride, dt) {
    const tr = ride.tr;
    if (tr.jump) {
      ride.speed = Math.min(1050 * this.angleSpeed, ride.speed + 950 * dt);
      ride.side = (ride.side || 0) * Math.exp(-dt * 8);
      ride.s += ride.speed * dt;
      if (ride.s >= tr.total) {
        ride.s = tr.total;
        ride.side = 0;
        this.setRidePos(b, ride);
        const ang = tr.b.rot || 0;
        const launch = Math.max(ride.speed * 1.12, 900 * this.angleSpeed);
        b.vx = Math.cos(ang) * launch;
        b.vy = Math.sin(ang) * launch;
        b.ride = null;
        b.jumpAir = 1.6;
        const rt = this.rt[tr.i];
        if (rt) rt.flash = 1;
        if (this.onJumpRamp) this.onJumpRamp(tr.i);
        return;
      }
      this.setRidePos(b, ride);
      return;
    }
    if (ride.s < tr.rampLen) {
      // climbing the ramp costs a little speed
      ride.speed = Math.max(300 * Math.max(0.75, this.angleSpeed), ride.speed - 150 * this.angleScale * dt);
    }
    ride.side = (ride.side || 0) * Math.exp(-dt * 9);
    ride.s += ride.speed * dt;
    while (ride.loopsDone < tr.loops && ride.s >= tr.rampLen + tr.loopLen * (ride.loopsDone + 1)) {
      ride.loopsDone += 1;
      const rt = this.rt[tr.i];
      if (rt) rt.flash = 1;
      if (this.onRampLoop) this.onRampLoop(tr.i);
    }
    if (ride.s >= tr.total) {
      ride.s = tr.total;
      ride.side = 0;
      this.setRidePos(b, ride);
      b.vx *= 0.9;
      b.vy *= 0.9;
      b.ride = null;
      return;
    }
    this.setRidePos(b, ride);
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
    let d = Math.hypot(dx, dy);
    if (d >= BALL_R) return;

    let nx;
    let ny;
    if (d > 1e-6) {
      nx = dx / d;
      ny = dy / d;
    } else {
      // Centre exactly on the line: use the segment's own normal instead of
      // dividing by zero, so the ball bounces rather than slipping through.
      const sdx = seg.x2 - seg.x1;
      const sdy = seg.y2 - seg.y1;
      const sl = Math.hypot(sdx, sdy) || 1;
      nx = -sdy / sl;
      ny = sdx / sl;
      if (seg.nx !== undefined) {
        if (nx * seg.nx + ny * seg.ny < 0) {
          nx = -nx;
          ny = -ny;
        }
      } else if (b.vx * nx + b.vy * ny > 0) {
        nx = -nx;
        ny = -ny;
      }
      d = 0;
    }

    if (seg.kick) {
      // the slingshot rubber: only the face toward the playfield kicks
      const side = (b.x - seg.x1) * seg.nx + (b.y - seg.y1) * seg.ny;
      if (side < 0) return;
      b.x += seg.nx * (BALL_R - d);
      b.y += seg.ny * (BALL_R - d);
      const vn = b.vx * seg.nx + b.vy * seg.ny;
      if (vn < 0) {
        const impulse = (seg.kickPower ?? 780) * this.angleSpeed - vn * 1.1;
        b.vx += seg.nx * impulse;
        b.vy += seg.ny * impulse;
        const rt = this.rt[seg.block];
        if (rt && rt.flash <= 0.02 && this.onSlingHit) this.onSlingHit(seg.block);
        if (rt) rt.flash = 1;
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
      const j = -(1 + (seg.e ?? 0.42) * this.bounceMul) * vn;
      b.vx += nx * j;
      b.vy += ny * j;
      if (seg.block !== undefined && vn < -70) {
        const rt = this.rt[seg.block];
        if (rt) rt.flash = Math.max(rt.flash, Math.min(1, -vn / 700));
        if (vn < -90 && this.onBlockHit) this.onBlockHit(seg.block, -vn);
      }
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
      const j = -(1 + e * this.bounceMul) * vn;
      b.vx += nx * j;
      b.vy += ny * j;
    }
  }

  collideBumpers(b) {
    this.blocks.forEach((bumper, i) => {
      const isCustom = bumper.type === 'custom' && bumper.shape === 'bumper';
      if (!isBumperBlock(bumper) && !isCustom) return;
      const radius = isCustom ? customSize(bumper) : bumper.r;
      const minD = BALL_R + radius;
      const dx = b.x - bumper.x;
      const dy = b.y - bumper.y;
      const d = Math.hypot(dx, dy);
      if (d >= minD || d < 1e-6) return;

      const nx = dx / d;
      const ny = dy / d;
      b.x = bumper.x + nx * minD;
      b.y = bumper.y + ny * minD;

      const vn = b.vx * nx + b.vy * ny;
      const rt = this.rt[i];
      const bounce = (bumper.bounce ?? 0.55) * this.bounceMul;
      if (vn < -30) {
        const j = -(1 + bounce) * vn + bounce * 1120 * this.angleSpeed;
        b.vx += nx * j;
        b.vy += ny * j;
        if (rt.flash <= 0.05) {
          rt.flash = 1;
          if (this.onBumperHit) this.onBumperHit(i);
        }
      } else if (rt.flash < 0.3) {
        rt.flash = 0.3;
      }
    });
  }

  collideJumpTargets(b) {
    for (const jt of this.jumpTargets) {
      const rt = this.rt[jt.i];
      // solid chrome posts
      for (const p of jt.posts) {
        const cp = closestPointOnSegment(b.x, b.y, p.x1, p.y1, p.x2, p.y2);
        this.collideSolidCircle(b, cp.x, cp.y, p.r, 0.5);
      }
      // solid bullseye target: bounces every ball, but only a ball that has
      // just launched off a jump ramp triggers its flash and big score
      const hit = this.collideSolidCircle(b, jt.target.x, jt.target.y, jt.target.r, 0.68);
      if (!rt || hit < 30 || !(b.jumpAir > 0)) continue;
      if (rt.flash <= 0.05) {
        rt.flash = 1;
        b.jumpAir = 0;
        if (this.onJumpTargetHit) this.onJumpTargetHit(jt.i);
      } else {
        rt.flash = Math.max(rt.flash, 0.4);
      }
    }
  }

  // Push the ball out of a solid circle and bounce it, returning the impact speed.
  collideSolidCircle(b, cx, cy, r, e) {
    const dx = b.x - cx;
    const dy = b.y - cy;
    const minD = BALL_R + r;
    const d = Math.hypot(dx, dy);
    if (d >= minD || d < 1e-6) return 0;
    const nx = dx / d;
    const ny = dy / d;
    b.x = cx + nx * minD;
    b.y = cy + ny * minD;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      const j = -(1 + e * this.bounceMul) * vn;
      b.vx += nx * j;
      b.vy += ny * j;
      return -vn;
    }
    return 0;
  }

  // Drop targets are solid while they stand up; a solid-enough hit knocking the
  // target down only counts on its front face, and it stays down until its
  // reset delay elapses.
  collideTargets(b) {
    this.blocks.forEach((blk, i) => {
      const isCustom = blk.type === 'custom' && blk.shape === 'target';
      const isDrop = blk.type === 'targetDrop';
      const isTarget =
        blk.type === 'targets' ||
        blk.type === 'targetSingle' ||
        blk.type === 'targetStar' ||
        blk.type === 'targetsMini' ||
        blk.type === 'targetDrop' ||
        isCustom;
      if (!isTarget) return;
      const rt = this.rt[i];
      const e = (isCustom ? blk.bounce ?? 0.35 : 0.35) * this.bounceMul;
      const c = Math.cos(blk.rot || 0);
      const s = Math.sin(blk.rot || 0);
      for (const t of rt.targets) {
        if (!t.up) continue;

        let nx;
        let ny;
        let frontDot = 1;
        if (isDrop) {
          // The PNG drop target is a solid box: its sides and back block the
          // ball, and only a square hit on the front (local +y) face drops it.
          const { w, h } = dropTargetSize(blk);
          const bx = b.x - blk.x;
          const by = b.y - blk.y;
          const lx = bx * c + by * s;
          const ly = -bx * s + by * c;
          const hw = w / 2;
          const hh = h / 2;
          const qx = Math.max(-hw, Math.min(hw, lx));
          const qy = Math.max(-hh, Math.min(hh, ly));
          let nlx = lx - qx;
          let nly = ly - qy;
          const d = Math.hypot(nlx, nly);
          let push;
          if (d > 1e-6) {
            if (d >= BALL_R) continue;
            nlx /= d;
            nly /= d;
            push = BALL_R - d;
          } else {
            // Ball centre is inside the block: push out through the nearest face.
            const dl = lx + hw;
            const dr = hw - lx;
            const dt = ly + hh;
            const db = hh - ly;
            const m = Math.min(dl, dr, dt, db);
            nlx = 0;
            nly = 0;
            if (m === dl) nlx = -1;
            else if (m === dr) nlx = 1;
            else if (m === dt) nly = -1;
            else nly = 1;
            push = m + BALL_R;
          }
          nx = nlx * c - nly * s;
          ny = nlx * s + nly * c;
          frontDot = nly;
          b.x += nx * push;
          b.y += ny * push;
        } else {
          const cp = closestPointOnSegment(b.x, b.y, t.x1, t.y1, t.x2, t.y2);
          const dx = b.x - cp.x;
          const dy = b.y - cp.y;
          const d = Math.hypot(dx, dy);
          const minD = BALL_R + (t.halfH ?? TARGET_HALF_H);
          if (d >= minD || d < 1e-6) continue;
          nx = dx / d;
          ny = dy / d;
          b.x = cp.x + nx * minD;
          b.y = cp.y + ny * minD;
        }

        const vn = b.vx * nx + b.vy * ny;
        if (vn >= 0) continue;
        const j = -(1 + e) * vn;
        b.vx += nx * j;
        b.vy += ny * j;

        const fromFront = !isDrop || frontDot > 0.6;
        if (vn < -45 && fromFront) {
          t.up = false;
          t.downUntil = this.time + (blk.resetDelay ?? (isCustom ? 2 : 2));
          t.flash = 1;
          rt.flash = 1;
          if (this.onTargetHit) this.onTargetHit(i);
        } else if (fromFront) {
          t.flash = Math.max(t.flash, 0.35);
        }
      }
    });
  }

  // Non-solid blocks: spinners spin as the ball passes, rollovers light and
  // score once per pass, decorative lights flare as the ball rolls over them.
  triggers(b) {
    this.blocks.forEach((blk, i) => {
      const rt = this.rt[i];
      const dx = b.x - blk.x;
      const dy = b.y - blk.y;
      const shape = blk.type === 'custom' ? blk.shape : isLightBlock(blk) ? 'light' : blk.type;

      if (shape === 'spinner') {
        const radius = blk.type === 'custom' ? customSize(blk) : SPINNER_RADIUS;
        const reach = radius + BALL_R;
        const d2 = dx * dx + dy * dy;
        if (d2 > reach * reach) return;
        const speed = Math.hypot(b.vx, b.vy);
        if (speed > 40) {
          // Off-centre hits near the spinner's rim spin it faster and score more.
          const edge = Math.max(0, Math.min(1, Math.sqrt(d2) / reach));
          const mult = 1 + edge * 1.25;
          const goal = Math.min(64, speed * 0.024 * mult) * (blk.spinSpeed ?? 1);
          if (rt.vel < 0.06) rt.spinMult = mult;
          else rt.spinMult = Math.max(rt.spinMult || 1, mult);
          if (goal > rt.vel) rt.vel = goal;
          rt.flash = Math.max(rt.flash, 0.35 + 0.45 * edge);
        }
      } else if (shape === 'rollover') {
        const c = Math.cos(blk.rot || 0);
        const s = Math.sin(blk.rot || 0);
        const lx = dx * c + dy * s;
        const ly = -dx * s + dy * c;
        const inside = (lx * lx) / (ROLLOVER_A * ROLLOVER_A) + (ly * ly) / (ROLLOVER_B * ROLLOVER_B) <= 1;
        if (inside && !rt.inside) {
          rt.litUntil = this.time + 2.5;
          rt.lit = true;
          rt.flash = 1;
          if (this.onRolloverHit) this.onRolloverHit(i);
        }
        rt.inside = inside;
      } else if (shape === 'light') {
        let hit;
        if (isImageLight(blk)) {
          const { w, h } = imageLightSize(blk);
          const c = Math.cos(blk.rot || 0);
          const s = Math.sin(blk.rot || 0);
          const lx = dx * c + dy * s;
          const ly = -dx * s + dy * c;
          const qx = Math.max(-w / 2, Math.min(w / 2, lx));
          const qy = Math.max(-h / 2, Math.min(h / 2, ly));
          hit = Math.hypot(lx - qx, ly - qy) <= BALL_R;
        } else {
          const r = (blk.type === 'custom' ? customSize(blk) : blk.size ?? 10) + BALL_R;
          hit = dx * dx + dy * dy < r * r;
        }
        if (hit) {
          if (blk.type !== 'custom' && rt.flash < 0.15 && this.onLightHit) this.onLightHit(i);
          rt.flash = Math.max(rt.flash, 0.8);
          if (blk.type === 'custom') {
            if (!rt.inside) {
              rt.litUntil = this.time + 2.5;
              rt.lit = true;
              if (this.onRolloverHit) this.onRolloverHit(i);
            }
            rt.inside = true;
          }
        } else if (blk.type === 'custom') {
          rt.inside = false;
        }
      }
    });
  }

  collideFlippers(b, dt = 0) {
    for (const side of ['L', 'R']) {
      const f = this.flippers[side];
      const tipX = f.px + Math.cos(f.angle) * f.len;
      const tipY = f.py + Math.sin(f.angle) * f.len;
      const cp = closestPointOnSegment(b.x, b.y, f.px, f.py, tipX, tipY);

      let dx = b.x - cp.x;
      let dy = b.y - cp.y;
      const d = Math.hypot(dx, dy);
      const minD = BALL_R + f.r;
      if (d >= minD) {
        f.stuck = Math.max(0, (f.stuck || 0) - dt * 2);
        continue;
      }
      let nx;
      let ny;
      if (d > 1e-6) {
        nx = dx / d;
        ny = dy / d;
      } else {
        nx = -Math.sin(f.angle);
        ny = Math.cos(f.angle);
        if (ny > 0) {
          nx = -nx;
          ny = -ny;
        }
      }
      b.x = cp.x + nx * minD;
      b.y = cp.y + ny * minD;

      // velocity of the flipper surface at the contact point
      const svx = -f.angVel * (cp.y - f.py);
      const svy = f.angVel * (cp.x - f.px);
      const relN = (b.vx - svx) * nx + (b.vy - svy) * ny;

      if (relN < 0) {
        const e = (f.active ? 0.6 : 0.32) * this.bounceMul;
        const j = -(1 + e) * relN;
        b.vx += nx * j;
        b.vy += ny * j;
      }

      // Anti-stick: a ball balanced on the top surface of a flipper (resting
      // or held up) gets a firm shove toward the tip and off the flipper.
      const speed = Math.hypot(b.vx, b.vy);
      if (ny < -0.12 && Math.abs(f.angVel) < 2.2 && speed < 140) {
        f.stuck = (f.stuck || 0) + dt;
        if (f.stuck > 0.09) {
          const dirX = Math.cos(f.angle);
          const dirY = Math.sin(f.angle);
          b.vx += dirX * 210 + nx * 30;
          b.vy += dirY * 210 + 70;
          f.stuck = 0;
        }
      } else {
        f.stuck = Math.max(0, (f.stuck || 0) - dt * 3);
      }
    }
  }

  // The one-way lever across the top of the plunger lane. A ball rising up
  // the lane pushes it open and passes; a ball coming back down from the
  // playfield bounces off the top of it instead of falling down the lane.
  collideLaneGate(b) {
    const g = LANE_GATE;
    const sdx = g.x2 - g.x1;
    const sdy = g.y2 - g.y1;
    const side = sdx * (b.y - g.y1) - sdy * (b.x - g.x1);
    if (side > 0 || b.vy <= 0) return;
    const cp = closestPointOnSegment(b.x, b.y, g.x1, g.y1, g.x2, g.y2);
    let dx = b.x - cp.x;
    let dy = b.y - cp.y;
    let d = Math.hypot(dx, dy);
    if (d >= BALL_R) return;
    let nx;
    let ny;
    if (d > 1e-6) {
      nx = dx / d;
      ny = dy / d;
    } else {
      const sl = Math.hypot(sdx, sdy) || 1;
      nx = -sdy / sl;
      ny = sdx / sl;
      d = 0;
    }
    if (ny > 0) {
      nx = -nx;
      ny = -ny;
    }
    b.x += nx * (BALL_R - d);
    b.y += ny * (BALL_R - d);
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      const j = -(1 + 0.3 * this.bounceMul) * vn;
      b.vx += nx * j;
      b.vy += ny * j;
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
    if (!b.inLane && b.y > TABLE.drainY + 26) {
      b.active = false;
      b.inLane = false;
    }
  }
}
