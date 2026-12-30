// The HUD strip above the playfield: a pixel-art LED scoreboard whose digits
// roll and flash on scoring, with a row of animated feature graphics beneath
// (bumpers firing, a pulsing combo meter, lit lanes, a multiball indicator
// and a pixel animation strip) that react to play. The four round action
// chips (Table Maker, rotate table, ball selector, audio) sit on the right.

import { scoreboardPalette } from './palette.js';

// Seven-segment maps for the LED digits.
const LED_SEGMENTS = [
  'abcdef',
  'bc',
  'abdeg',
  'abcdg',
  'bcfg',
  'acdfg',
  'acdefg',
  'abc',
  'abcdefg',
  'abcdfg'
];

// 5x5 pixel-ball bitmap.
const PIXEL_BALL = ['01110', '11111', '11111', '11111', '01110'];

// 5x5 pixel lane-light bitmap.
const PIXEL_LANE = ['00100', '01110', '11111', '01110', '00100'];

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function mixColor(a, b, t) {
  const k = clamp01(t);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const r = Math.round(ar + (br - ar) * k);
  const g = Math.round(ag + (bg - ag) * k);
  const bl = Math.round(ab + (bb - ab) * k);
  return (r << 16) | (g << 8) | bl;
}

export class Hud {
  constructor(scene) {
    this.scene = scene;
    this.root = scene.add.container(0, 0).setDepth(100);

    this.w = 0;
    this.h = 0;
    this.ox = 0;
    this.oy = 0;

    // score state
    this.digits = 7;
    this.scoreTarget = 0;
    this.shownScore = 0;
    this.rollFrom = 0;
    this.rollT = 1;
    this.rollDur = 0.3;
    this.digitFlash = new Array(this.digits).fill(0);
    this.scoreFlash = 0;
    this.ballFlash = 0;
    this.ballsLeft = 3;
    this.ballsTotal = 3;
    this.ballInit = false;
    this.ballTint = 0x2ee6ff;
    this.liveBalls = 1;

    // feature graphics state
    this.pal = scoreboardPalette(0xffb31f);
    this.bumperFlash = [0, 0, 0];
    this.bumperColors = [...this.pal];
    this.combo = 0;
    this.comboMax = 8;
    this.comboTimer = 0;
    this.comboPulse = 0;
    this.laneTimers = [0, 0, 0, 0, 0];
    this.nextLane = 0;
    this.multiFlash = 0;
    this.energy = 0;
    this.motion = 0;
    this.motionS = 0;
    this.t = 0;

    // Everything pixel-art is drawn on one graphics layer each frame.
    this.gfx = scene.add.graphics();
    this.root.add(this.gfx);

    // Table Maker entry: a chip with a pencil-ruler icon.
    this.makerBtn = scene.add.image(0, 0, 'ui-chip').setInteractive({ useHandCursor: true });
    this.makerIcon = scene.add.image(0, 0, 'icon-pencil-ruler').setTint(0xffffff);
    this.root.add([this.makerBtn, this.makerIcon]);
    this.makerBtn.on('pointerdown', () => {
      if (this.onMaker) this.onMaker();
    });

    // Rotate the table between vertical and horizontal play.
    this.rotBtn = scene.add.image(0, 0, 'ui-chip').setInteractive({ useHandCursor: true });
    this.rotIcon = scene.add.image(0, 0, 'icon-rotate-cw').setTint(0xffffff);
    this.root.add([this.rotBtn, this.rotIcon]);
    this.rotBtn.on('pointerdown', () => {
      if (this.onRotate) this.onRotate();
    });

    // Open the ball selector.
    this.ballBtn = scene.add.image(0, 0, 'ui-chip').setInteractive({ useHandCursor: true });
    this.ballIcon = scene.add.image(0, 0, 'icon-circle-dot').setTint(0x7fe8ff);
    this.root.add([this.ballBtn, this.ballIcon]);
    this.ballBtn.on('pointerdown', () => {
      if (this.onBall) this.onBall();
    });

    // Open the master volume / mute panel.
    this.audioBtn = scene.add.image(0, 0, 'ui-chip').setInteractive({ useHandCursor: true });
    this.audioIcon = scene.add.image(0, 0, 'icon-volume-2').setTint(0xffffff);
    this.root.add([this.audioBtn, this.audioIcon]);
    this.audioBtn.on('pointerdown', () => {
      if (this.onAudio) this.onAudio();
    });

    this.chipBox = null;
    this.scoreBox = null;
    this.scoreLed = null;
    this.ballsBox = null;
    this.ballLed = null;
    this.feat = null;
  }

  // ---------- layout ----------

  layout(lay) {
    if (!lay || !lay.hud) return;
    const h = lay.hud;
    this.w = h.w;
    this.h = h.h;
    this.ox = h.x;
    this.oy = h.y;
    this.computeGeometry();
    this.placeChips();
    this.draw(0);
  }

  computeGeometry() {
    const W = this.w;
    const H = this.h;
    const ox = this.ox;
    const oy = this.oy;
    if (!W || !H) return;

    const padX = Math.max(6, Math.min(12, Math.round(W * 0.022)));
    const padY = Math.max(3, Math.min(6, Math.round(H * 0.06)));
    const rowH = Math.max(14, Math.min(22, Math.round(H * 0.24)));
    const gapY = Math.max(2, Math.round(H * 0.035));
    const topH = Math.max(24, H - padY * 2 - rowH - gapY);

    // action chips, right-aligned in the top band
    const gapC = Math.max(3, Math.round(topH * 0.09));
    const chipSize = Math.max(
      18,
      Math.floor(Math.min(34, Math.round(topH * 0.66), (W * 0.34 - 3 * gapC) / 4))
    );
    const chipsW = 4 * chipSize + 3 * gapC;
    const chipsX0 = ox + W - padX - chipsW;
    this.chipBox = {
      x0: chipsX0,
      cy: oy + padY + topH / 2,
      size: chipSize,
      gap: gapC
    };

    // ball counter box, just left of the chips
    const ballDigitH = Math.max(12, Math.min(30, Math.round(topH * 0.56)));
    const ballDigitW = Math.max(5, Math.round(ballDigitH * 0.58));
    const ballIconS = Math.round(ballDigitH * 0.8);
    const ballsW = ballIconS + 4 + ballDigitW + 10;
    const ballsX = chipsX0 - gapC * 1.6 - ballsW;
    const ballsY = oy + padY;
    this.ballsBox = { x: ballsX, y: ballsY, w: ballsW, h: topH };
    this.ballLed = {
      x: ballsX + 5 + ballIconS + 4,
      y: ballsY + Math.round((topH - ballDigitH) / 2),
      dw: ballDigitW,
      dh: ballDigitH,
      icon: {
        x: ballsX + 5,
        y: ballsY + Math.round((topH - ballIconS) / 2),
        s: ballIconS
      }
    };

    // score LED box, left-aligned, sized to its digits
    const scoreX = ox + padX;
    const maxScoreW = Math.max(60, ballsX - gapC * 1.6 - scoreX);
    const fitLed = (height) => {
      const dw = Math.max(4, Math.round(height * 0.58));
      const gap = Math.max(2, Math.round(height * 0.14));
      return { dw, gap, total: this.digits * dw + (this.digits - 1) * gap };
    };
    let dH = Math.min(44, Math.round(topH * 0.78));
    let led = fitLed(dH);
    while (dH > 12 && led.total > maxScoreW - 16) {
      dH -= 1;
      led = fitLed(dH);
    }
    const scoreW = Math.min(maxScoreW, led.total + 16);
    this.scoreBox = { x: scoreX, y: oy + padY, w: scoreW, h: topH };
    this.scoreLed = {
      x: scoreX + Math.round((scoreW - led.total) / 2),
      y: oy + padY + Math.round((topH - dH) / 2),
      dw: led.dw,
      dh: dH,
      gap: led.gap
    };

    // feature graphics row underneath
    const rowX = ox + padX;
    const rowY = oy + padY + topH + gapY;
    const rowW = W - padX * 2;
    const g2 = Math.max(2, Math.round(rowH * 0.14));
    const gapF = Math.max(4, Math.round(rowH * 0.28));
    let iconS = Math.max(8, rowH - 4);
    const reserve = (s) => 3 * s + 2 * g2 + (5 * s + 4 * g2) + (3 * s + 2 * g2) + 4 * gapF;
    while (iconS > 8 && reserve(iconS) + rowH * 5 > rowW) iconS -= 1;
    const bumpersW = 3 * iconS + 2 * g2;
    const lanesW = 5 * iconS + 4 * g2;
    const multiW = 3 * iconS + 2 * g2;
    const leftW = Math.max(rowH * 4, rowW - bumpersW - lanesW - multiW - 4 * gapF);
    const minStrip = rowH * 2;
    let comboW = Math.max(rowH * 2.2, Math.min(rowH * 7, Math.round(leftW * 0.34)));
    if (leftW - comboW < minStrip) comboW = Math.max(rowH, leftW - minStrip);
    let stripW = Math.max(rowH, leftW - comboW);
    let fx = rowX;
    const fy = rowY;
    const boxes = {};
    boxes.bumpers = { x: fx, y: fy, w: bumpersW, h: rowH };
    fx += bumpersW + gapF;
    boxes.combo = { x: fx, y: fy, w: comboW, h: rowH };
    fx += comboW + gapF;
    boxes.lanes = { x: fx, y: fy, w: lanesW, h: rowH };
    fx += lanesW + gapF;
    boxes.multi = { x: fx, y: fy, w: multiW, h: rowH };
    fx += multiW + gapF;
    stripW = Math.min(stripW, rowX + rowW - fx);
    boxes.strip = { x: fx, y: fy, w: Math.max(rowH, stripW), h: rowH };

    // pixel animation strip grid
    const stripH = rowH - 4;
    const stripRows = 3;
    const stripPs = Math.max(2, Math.floor((stripH - (stripRows - 1)) / stripRows));
    const unit = stripPs + 1;
    const stripInnerW = boxes.strip.w - 4;
    const cols = Math.max(4, Math.min(72, Math.floor((stripInnerW + 1) / unit)));
    const usedW = cols * unit - 1;
    const usedH = stripRows * stripPs + (stripRows - 1);
    const stripPx = {
      ps: stripPs,
      unit,
      rows: stripRows,
      cols,
      x: Math.round(boxes.strip.x + (boxes.strip.w - usedW) / 2),
      y: Math.round(boxes.strip.y + (boxes.strip.h - usedH) / 2)
    };

    this.feat = {
      x: rowX,
      y: rowY,
      w: rowW,
      h: rowH,
      iconS,
      g2,
      boxes,
      stripPx
    };
  }

  placeChips() {
    const c = this.chipBox;
    if (!c) return;
    const chips = [
      [this.makerBtn, this.makerIcon],
      [this.rotBtn, this.rotIcon],
      [this.ballBtn, this.ballIcon],
      [this.audioBtn, this.audioIcon]
    ];
    chips.forEach(([btn, icon], i) => {
      const x = c.x0 + c.size / 2 + i * (c.size + c.gap);
      btn.setPosition(x, c.cy).setDisplaySize(c.size, c.size);
      icon.setPosition(x, c.cy).setDisplaySize(c.size * 0.56, c.size * 0.56);
    });
  }

  // ---------- play-driven state ----------

  setScore(n) {
    n = Math.max(0, Math.floor(Number.isFinite(n) ? n : 0));
    const prev = this.scoreTarget;
    if (n === prev) return;
    if (n < prev) {
      this.scoreTarget = n;
      this.shownScore = n;
      this.rollFrom = n;
      this.rollT = 1;
      this.scoreFlash = 0;
      this.digitFlash.fill(0);
      return;
    }
    this.scoreTarget = n;
    this.rollFrom = this.shownScore;
    this.rollT = 0;
    this.rollDur = Math.max(0.24, Math.min(0.6, 0.26 + Math.log10(1 + (n - prev)) * 0.07));
    this.scoreFlash = 1;
    const oldS = this.fmtScore(prev);
    const newS = this.fmtScore(n);
    for (let i = 0; i < this.digits; i++) {
      if (oldS[i] !== newS[i]) this.digitFlash[i] = 1;
    }
    this.energy = Math.min(1, this.energy + 0.25);
  }

  fmtScore(v) {
    const max = Math.pow(10, this.digits) - 1;
    return String(Math.max(0, Math.min(max, Math.floor(v)))).padStart(this.digits, '0');
  }

  setBalls(remaining, total) {
    const rem = Math.max(0, Math.floor(remaining));
    const tot = Math.max(1, Math.floor(total || 3));
    if (this.ballInit && this.ballsLeft === rem && this.ballsTotal === tot) return;
    const was = this.ballInit ? this.ballsLeft : rem;
    this.ballInit = true;
    this.ballsTotal = tot;
    this.ballsLeft = rem;
    if (rem !== was) this.ballFlash = 1;
  }

  // The multiball indicator in the feature row shows the live balls currently
  // in play (1 for a normal ball, 2-3 during multiball, 0 while draining).
  setLiveBalls(n) {
    const live = Math.max(0, Math.min(3, Math.floor(Number.isFinite(n) ? n : 0)));
    if (this.liveBalls === live) return;
    this.liveBalls = live;
    this.multiFlash = 1;
    this.energy = Math.min(1, this.energy + 0.25);
  }

  setBallTint(color) {
    this.ballTint = typeof color === 'number' ? color : 0x2ee6ff;
    if (this.ballIcon) this.ballIcon.setTint(color);
  }

  setAudioMuted(muted) {
    this.audioIcon.setTexture(muted ? 'icon-volume-x' : 'icon-volume-2');
  }

  setTheme(colors) {
    const scoreColor = colors && typeof colors.scoreboard === 'number' ? colors.scoreboard : 0xffb31f;
    this.pal = scoreboardPalette(scoreColor);
    this.bumperColors = [...this.pal];
  }

  // A scoring hit: pushes the combo meter, animation strip and multiball
  // indicator into motion.
  onScore(points = 0) {
    const combo = this.comboTimer > 0 ? Math.min(this.comboMax, this.combo + 1) : 1;
    this.combo = combo;
    this.comboTimer = 2.4;
    this.comboPulse = Math.min(1, 0.55 + points / 900);
    this.energy = Math.min(1, this.energy + 0.32 + Math.min(0.35, points / 1600));
    this.multiFlash = Math.max(this.multiFlash, Math.min(0.85, 0.32 + combo * 0.08));
    // light the next lane lamp in the row (rollovers and lights also light
    // their own lane directly)
    this.laneTimers[this.nextLane % 5] = 3.2;
    this.nextLane = (this.nextLane + 1) % 5;
  }

  // A bumper or slingshot hit: fires one of the three little bumpers in the
  // feature row.
  fireBumper(index, color) {
    const k = ((index % 3) + 3) % 3;
    this.bumperFlash[k] = 1;
    if (typeof color === 'number') this.bumperColors[k] = color;
    this.energy = Math.min(1, this.energy + 0.16);
  }

  // A rollover or decorative light: lights one of the lane lamps.
  lightLane(index) {
    const k = ((index % 5) + 5) % 5;
    this.laneTimers[k] = 3.2;
    this.energy = Math.min(1, this.energy + 0.1);
  }

  ballLaunched() {
    this.multiFlash = 1;
    this.energy = Math.min(1, this.energy + 0.45);
  }

  ballDrained() {
    this.combo = 0;
    this.comboTimer = 0;
    this.multiFlash = Math.max(this.multiFlash, 0.6);
  }

  setBallMotion(v) {
    this.motion = clamp01(v || 0);
  }

  resetFeatures() {
    this.combo = 0;
    this.comboTimer = 0;
    this.comboPulse = 0;
    this.bumperFlash.fill(0);
    this.laneTimers.fill(0);
    this.nextLane = 0;
    this.multiFlash = 0;
    this.energy = 0;
    this.motion = 0;
    this.motionS = 0;
    this.ballFlash = 0;
  }

  // ---------- animation ----------

  update(time, dt) {
    const step = Math.max(0, Math.min(0.05, dt || 0));
    this.t += step;
    if (this.rollT < 1) {
      this.rollT = Math.min(1, this.rollT + step / Math.max(0.05, this.rollDur));
      const e = 1 - Math.pow(1 - this.rollT, 3);
      this.shownScore = this.rollFrom + (this.scoreTarget - this.rollFrom) * e;
      if (this.rollT >= 1) this.shownScore = this.scoreTarget;
    }
    if (this.scoreFlash > 0) this.scoreFlash = Math.max(0, this.scoreFlash - step * 2.8);
    if (this.ballFlash > 0) this.ballFlash = Math.max(0, this.ballFlash - step * 2.6);
    for (let i = 0; i < this.digitFlash.length; i++) {
      if (this.digitFlash[i] > 0) this.digitFlash[i] = Math.max(0, this.digitFlash[i] - step * 2.2);
    }
    for (let i = 0; i < this.bumperFlash.length; i++) {
      if (this.bumperFlash[i] > 0) this.bumperFlash[i] = Math.max(0, this.bumperFlash[i] - step * 3.4);
    }
    if (this.comboPulse > 0) this.comboPulse = Math.max(0, this.comboPulse - step * 2.6);
    if (this.comboTimer > 0) {
      this.comboTimer -= step;
      if (this.comboTimer <= 0) {
        this.comboTimer = 0;
        this.combo = 0;
      }
    }
    for (let i = 0; i < this.laneTimers.length; i++) {
      if (this.laneTimers[i] > 0) this.laneTimers[i] = Math.max(0, this.laneTimers[i] - step);
    }
    if (this.multiFlash > 0) this.multiFlash = Math.max(0, this.multiFlash - step * 1.8);
    if (this.energy > 0) this.energy = Math.max(0, this.energy - step * 1.4);
    this.motionS += (this.motion - this.motionS) * (1 - Math.exp(-step * 6));
    if (this.gfx && this.w && this.root.visible) this.draw(time || 0);
  }

  // ---------- drawing ----------

  draw(time) {
    const g = this.gfx;
    if (!g || !this.w || !this.h) return;
    g.clear();
    const w = this.w;
    const h = this.h;
    const ox = this.ox;
    const oy = this.oy;

    // arcade-cabinet strip background, tinted by the scoreboard colour
    g.fillStyle(mixColor(0x04051a, this.pal[0], 0.08), 1);
    g.fillRect(ox, oy, w, h);
    g.fillStyle(mixColor(0x0a0d2a, this.pal[0], 0.12), 1);
    g.fillRect(ox, oy, w, h - 3);
    g.fillStyle(mixColor(0x121743, this.pal[1], 0.14), 0.85);
    g.fillRect(ox, oy, w, Math.round(h * 0.42));
    g.fillStyle(mixColor(0x1a1450, this.pal[0], 0.2), 0.35);
    g.fillRect(ox, oy, w, 2);

    // faint pixel grid
    g.fillStyle(this.pal[0], 0.08);
    for (let x = ox + 6; x < ox + w - 2; x += 12) {
      for (let y = oy + 5; y < oy + h - 4; y += 12) g.fillRect(x, y, 2, 2);
    }

    // subtle scanlines across the cabinet strip
    g.fillStyle(0x000000, 0.08);
    for (let y = oy + 4; y < oy + h - 3; y += 3) g.fillRect(ox, y, w, 1);

    // pixel corner brackets and neon underline
    g.fillStyle(this.pal[0], 0.9);
    g.fillRect(ox + 2, oy + 2, 3, 3);
    g.fillRect(ox + 2, oy + 2, 9, 2);
    g.fillStyle(this.pal[1], 0.9);
    g.fillRect(ox + w - 5, oy + 2, 3, 3);
    g.fillRect(ox + w - 11, oy + 2, 9, 2);
    const half = Math.round(w / 2);
    g.fillStyle(this.pal[0], 0.95);
    g.fillRect(ox, oy + h - 3, half, 3);
    g.fillStyle(this.pal[1], 0.95);
    g.fillRect(ox + half, oy + h - 3, w - half, 3);

    this.drawScore(g, time);
    this.drawBalls(g, time);
    this.drawFeatures(g, time);
  }

  panel(g, box, border, t = 2) {
    const x = Math.round(box.x);
    const y = Math.round(box.y);
    const w = Math.round(box.w);
    const h = Math.round(box.h);
    g.fillStyle(0x02030f, 0.92);
    g.fillRect(x, y, w, h);
    g.fillStyle(mixColor(0x070a20, this.pal[0], 0.08), 1);
    g.fillRect(x + t, y + t, w - t * 2, h - t * 2);
    g.fillStyle(mixColor(0x141a44, this.pal[0], 0.15), 0.85);
    g.fillRect(x + t, y + t, w - t * 2, 2);
    g.fillStyle(border, 0.55);
    g.fillRect(x, y, w, t);
    g.fillRect(x, y + h - t, w, t);
    g.fillRect(x, y, t, h);
    g.fillRect(x + w - t, y, t, h);
    g.fillStyle(0xffffff, 0.3);
    g.fillRect(x + t, y + t, 2, 2);
    g.fillRect(x + w - t - 2, y + t, 2, 2);
    g.fillRect(x + t, y + h - t - 2, 2, 2);
    g.fillRect(x + w - t - 2, y + h - t - 2, 2, 2);
  }

  drawDigit(g, digit, x, y, w, h, color, offColor, glow) {
    const on = LED_SEGMENTS[digit] || '';
    const t = Math.max(2, Math.round(h * 0.15));
    const vH = Math.max(2, Math.round(h / 2 - t * 1.5 - 1));
    const hw = Math.max(2, w - 2 * t);
    const vTop = y + t + 1;
    const vBot = y + h - t - 1 - vH;
    const rects = {
      a: [x + t, y, hw, t],
      b: [x + w - t, vTop, t, vH],
      c: [x + w - t, vBot, t, vH],
      d: [x + t, y + h - t, hw, t],
      e: [x, vBot, t, vH],
      f: [x, vTop, t, vH],
      g: [x + t, y + Math.round((h - t) / 2), hw, t]
    };
    // dim ghost segments
    g.fillStyle(offColor, 0.55);
    for (const k of 'abcdefg') {
      if (on.indexOf(k) >= 0) continue;
      const r = rects[k];
      g.fillRect(r[0], r[1], r[2], r[3]);
    }
    // lit segments with a chunky pixel glow
    for (const k of on) {
      const r = rects[k];
      if (glow > 0.02 && h >= 16) {
        g.fillStyle(color, Math.min(0.45, 0.16 * glow));
        g.fillRect(r[0] - 1, r[1] - 1, r[2] + 2, r[3] + 2);
      }
      g.fillStyle(color, 1);
      g.fillRect(r[0], r[1], r[2], r[3]);
      if (r[3] <= t && r[2] > 4) {
        g.fillStyle(0xffffff, 0.25);
        g.fillRect(r[0] + 1, r[1] + 1, Math.max(1, r[2] - 2), 1);
      }
    }
  }

  drawPixelBitmap(g, bitmap, cx, cy, size, color, alpha) {
    const rows = bitmap.length;
    const cols = bitmap[0].length;
    const px = Math.max(2, Math.round(size / cols));
    const x0 = Math.round(cx - (cols * px) / 2);
    const y0 = Math.round(cy - (rows * px) / 2);
    g.fillStyle(color, alpha);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (bitmap[r][c] === '1') g.fillRect(x0 + c * px, y0 + r * px, px, px);
      }
    }
    return { px, x0, y0 };
  }

  drawPixelBall(g, cx, cy, size, color, alpha, highlight = true) {
    const info = this.drawPixelBitmap(g, PIXEL_BALL, cx, cy, size, color, alpha);
    if (highlight) {
      g.fillStyle(0xffffff, 0.55 * alpha);
      g.fillRect(info.x0 + info.px, info.y0 + info.px, info.px, info.px);
    }
  }

  drawScore(g, time) {
    const box = this.scoreBox;
    const led = this.scoreLed;
    if (!box || !led) return;
    const flash = clamp01(this.scoreFlash);
    this.panel(g, box, mixColor(this.pal[1], this.pal[0], flash * 0.8), 2);

    const baseLit = mixColor(this.pal[0], 0xffffff, flash * 0.85);
    const offCol = mixColor(0x0b0d16, this.pal[0], 0.28);
    const value = Math.max(
      0,
      Math.min(Math.pow(10, this.digits) - 1, Math.floor(this.shownScore + 1e-6))
    );
    const str = String(value).padStart(this.digits, '0');
    for (let i = 0; i < this.digits; i++) {
      const x = led.x + i * (led.dw + led.gap);
      const d = parseInt(str[i], 10);
      const df = clamp01(this.digitFlash[i] || 0);
      const col = mixColor(baseLit, 0xffffff, df * 0.85);
      this.drawDigit(
        g,
        d,
        x,
        led.y,
        led.dw,
        led.dh,
        col,
        offCol,
        0.35 + flash * 0.65 + df * 0.6
      );
    }

    // LED matrix scanlines
    g.fillStyle(0x02030f, 0.16);
    for (let y = led.y; y < led.y + led.dh; y += 3) {
      g.fillRect(box.x + 3, y, box.w - 6, 1);
    }
    if (flash > 0.01) {
      g.fillStyle(mixColor(0xffffff, this.pal[0], 0.4), 0.08 + flash * 0.14);
      g.fillRect(box.x + 2, box.y + 2, box.w - 4, box.h - 4);
    }
  }

  drawBalls(g, time) {
    const box = this.ballsBox;
    const led = this.ballLed;
    if (!box || !led) return;
    const flash = clamp01(this.ballFlash);
    this.panel(g, box, mixColor(this.pal[1], 0xffffff, flash * 0.6), 2);

    const ic = led.icon;
    this.drawPixelBall(
      g,
      ic.x + ic.s / 2,
      ic.y + ic.s / 2,
      ic.s,
      mixColor(this.ballTint, 0xffffff, flash * 0.5),
      0.95
    );
    const low = this.ballsLeft <= 1;
    const base = mixColor(this.pal[1], this.pal[2], low ? 0.7 : 0);
    const col = mixColor(base, 0xffffff, flash * 0.8);
    const d = Math.max(0, Math.min(9, this.ballsLeft));
    const offCol = mixColor(0x0b0d16, this.pal[1], 0.25);
    this.drawDigit(g, d, led.x, led.y, led.dw, led.dh, col, offCol, 0.45 + flash);
  }

  drawFeatures(g, time) {
    const f = this.feat;
    if (!f) return;
    const b = f.boxes;

    // recessed strip behind the feature graphics
    this.panel(g, { x: f.x, y: f.y, w: f.w, h: f.h }, 0x4a4f8c, 1);

    // separators between the feature cells
    g.fillStyle(0x2a2f6a, 0.8);
    const seps = [b.combo.x, b.lanes.x, b.multi.x, b.strip.x];
    for (const sx of seps) {
      const x = Math.round(sx - 2);
      g.fillRect(x, f.y + 3, 1, f.h - 6);
    }

    this.drawBumpers(g, b.bumpers, f, time);
    this.drawCombo(g, b.combo, time);
    this.drawLanes(g, b.lanes, f, time);
    this.drawMulti(g, b.multi, f, time);
    this.drawStrip(g, f.stripPx, time);
  }

  drawBumpers(g, box, f, time) {
    const s = f.iconS;
    const bw = Math.max(2, Math.round(s * 0.22));
    const cb = Math.max(2, Math.round(s * 0.28));
    const dirs = [
      [0, -1],
      [0.7, -0.7],
      [1, 0],
      [0.7, 0.7],
      [0, 1],
      [-0.7, 0.7],
      [-1, 0],
      [-0.7, -0.7]
    ];
    const totalW = 3 * s + 2 * f.g2;
    const x0 = box.x + Math.round((box.w - totalW) / 2);
    const cy = box.y + box.h / 2;
    for (let i = 0; i < 3; i++) {
      const cx = x0 + s / 2 + i * (s + f.g2);
      const fl = clamp01(this.bumperFlash[i]);
      const base = this.bumperColors[i];
      const col = mixColor(base, 0xffffff, fl * 0.75);
      const breathe = 0.5 + 0.5 * Math.sin(time / 420 + i * 2.1);
      const a = 0.28 + breathe * 0.12 + fl * 0.62;
      const r = s * 0.4 * (1 + fl * 0.14);
      if (fl > 0.02) {
        const gr = r * (1.5 + (1 - fl) * 0.9);
        g.fillStyle(0xfff3b0, fl * 0.55);
        g.fillRect(Math.round(cx - gr - 1), Math.round(cy - 1), 2, 2);
        g.fillRect(Math.round(cx + gr - 1), Math.round(cy - 1), 2, 2);
        g.fillRect(Math.round(cx - 1), Math.round(cy - gr - 1), 2, 2);
        g.fillRect(Math.round(cx - 1), Math.round(cy + gr - 1), 2, 2);
      }
      g.fillStyle(col, Math.min(1, a));
      for (const [dx, dy] of dirs) {
        g.fillRect(
          Math.round(cx + dx * r - bw / 2),
          Math.round(cy + dy * r - bw / 2),
          bw,
          bw
        );
      }
      g.fillStyle(col, Math.min(1, a + 0.18));
      g.fillRect(Math.round(cx - cb / 2), Math.round(cy - cb / 2), cb, cb);
    }
  }

  drawCombo(g, box, time) {
    const pips = this.comboMax;
    const innerW = box.w - 8;
    const gapP = Math.max(1, Math.round(innerW * 0.035));
    const pipW = Math.max(2, Math.floor((innerW - gapP * (pips - 1)) / pips));
    const usedW = pips * pipW + (pips - 1) * gapP;
    const sx = Math.round(box.x + (box.w - usedW) / 2);
    const ph = Math.max(4, box.h - 8);
    const sy = Math.round(box.y + (box.h - ph) / 2);
    const lit = Math.min(pips, this.combo);
    const pulse = clamp01(this.comboPulse);
    for (let i = 0; i < pips; i++) {
      const px = sx + i * (pipW + gapP);
      if (i < lit) {
        const base = i < 3 ? this.pal[0] : i < 6 ? this.pal[1] : this.pal[2];
        const wave = 0.7 + 0.3 * Math.sin(time / 130 - i * 0.8);
        const col = mixColor(base, 0xffffff, Math.min(1, pulse * 0.7));
        const grow = pulse > 0.02 ? Math.round(pulse * 2) : 0;
        g.fillStyle(col, Math.min(1, wave + pulse * 0.3));
        g.fillRect(px, sy - grow, pipW, ph + grow * 2);
        g.fillStyle(0xffffff, 0.28 + pulse * 0.3);
        g.fillRect(px, sy - grow, pipW, Math.max(1, Math.round((ph + grow * 2) * 0.2)));
      } else {
        g.fillStyle(0x182050, 1);
        g.fillRect(px, sy, pipW, ph);
        g.fillStyle(0x0a0d28, 0.85);
        g.fillRect(px, sy, pipW, 2);
      }
    }
    if (this.combo >= 6) {
      const p = 0.5 + 0.5 * Math.sin(time / 90);
      g.fillStyle(mixColor(this.pal[1], this.pal[2], p), 0.25 + 0.35 * p);
      g.fillRect(box.x + 1, box.y + 1, box.w - 2, 2);
      g.fillRect(box.x + 1, box.y + box.h - 3, box.w - 2, 2);
    }
  }

  drawLanes(g, box, f, time) {
    const s = f.iconS;
    const totalW = 5 * s + 4 * f.g2;
    const x0 = box.x + Math.round((box.w - totalW) / 2);
    const cy = box.y + box.h / 2;
    for (let i = 0; i < 5; i++) {
      const cx = x0 + s / 2 + i * (s + f.g2);
      const t = clamp01(this.laneTimers[i] / 3.2);
      const on = t > 0;
      const pulse = on ? Math.min(1, t * 2) * (0.7 + 0.3 * Math.sin(time / 110 + i)) : 0;
      if (on) {
        const gr = Math.round(s * 0.75);
        g.fillStyle(this.pal[0], 0.16 * pulse);
        g.fillRect(Math.round(cx - gr / 2), Math.round(cy - gr / 2), gr, gr);
      }
      const col = on ? mixColor(this.pal[0], 0xffffff, pulse * 0.55) : 0x222a5a;
      const alpha = on ? 0.5 + 0.5 * pulse : 0.8;
      const info = this.drawPixelBitmap(g, PIXEL_LANE, cx, cy, s, col, alpha);
      if (on) {
        g.fillStyle(0xffffff, 0.4 + 0.4 * pulse);
        g.fillRect(info.x0 + info.px * 2, info.y0 + info.px * 2, info.px, info.px);
      }
    }
  }

  drawMulti(g, box, f, time) {
    const s = f.iconS;
    const totalW = 3 * s + 2 * f.g2;
    const x0 = box.x + Math.round((box.w - totalW) / 2);
    const cy = box.y + box.h / 2;
    const lit = Math.max(0, Math.min(3, this.liveBalls));
    const flash = clamp01(this.multiFlash);
    for (let i = 0; i < 3; i++) {
      const cx = x0 + s / 2 + i * (s + f.g2);
      if (flash > 0.02) {
        const ch = 0.5 + 0.5 * Math.sin(time / 90 - i * 1.4);
        if (ch * flash > 0.12) {
          const gr = Math.round(s * 1.12);
          g.fillStyle(mixColor(this.pal[0], this.pal[2], i / 2), 0.3 * flash * ch);
          g.fillRect(Math.round(cx - gr / 2), Math.round(cy - gr / 2), gr, gr);
        }
      }
      const isLit = i < lit;
      const col = isLit
        ? mixColor(
            this.ballTint,
            0xffffff,
            flash * 0.5 * (0.5 + 0.5 * Math.sin(time / 100 - i))
          )
        : 0x1c2250;
      this.drawPixelBall(g, cx, cy, s, col, isLit ? 0.95 : 0.85, isLit);
    }
  }

  drawStrip(g, sp, time) {
    if (!sp) return;
    const energy = clamp01(this.energy + this.motionS * 0.22);
    const pal = this.pal;
    const shift = Math.floor(time / 300);
    for (let c = 0; c < sp.cols; c++) {
      const n1 = 0.5 + 0.5 * Math.sin(time / 260 + c * 0.55);
      const n2 = 0.5 + 0.5 * Math.sin(time / 130 - c * 0.9);
      const n3 = 0.5 + 0.5 * Math.sin(time / 420 + c * 1.7);
      let frac = 0.16 + n1 * 0.2 + energy * (0.34 * n2 + 0.3 * n3);
      frac = clamp01(frac);
      let litRows = Math.round(frac * sp.rows);
      if (litRows < 1) litRows = 1;
      const x = sp.x + c * sp.unit;
      for (let r = 0; r < litRows; r++) {
        const y = sp.y + (sp.rows - 1 - r) * sp.unit;
        const col = pal[(c + r + shift) % 3];
        const a = 0.35 + 0.55 * ((r + 1) / sp.rows) + energy * 0.25;
        g.fillStyle(col, Math.min(1, a));
        g.fillRect(x, y, sp.ps, sp.ps);
      }
    }
  }
}
