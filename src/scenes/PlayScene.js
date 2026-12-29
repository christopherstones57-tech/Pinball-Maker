// The playable pinball table: physics, HD art, on-screen and keyboard flippers,
// the plunger, the score HUD, and the game-over screen with restart.

import { TABLE } from '../table.js';
import { PinballSim } from '../physics.js';
import { computeLayout, COARSE, setOrientation } from '../layout.js';
import {
  makeTableBackdrop,
  applyTableBackdrop,
  makeBumperTextures,
  makeBallTexture,
  makeFlipperTextures,
  flipperOrigin
} from '../art.js';
import { makeUiTextures } from '../uiart.js';
import { loadActiveLayout } from '../tableData.js';
import { makeBlockTextures } from '../blockart.js';
import { BlockView } from '../blockview.js';
import { Hud } from '../hud.js';
import { registerIcons } from '../icons.js';
import { haptic } from '../haptics.js';
import { playCustomSound } from '../sfx.js';

const SANS = '-apple-system, system-ui, "Segoe UI", Roboto, sans-serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
const BALL_TEX_WORLD = 48;
const TOTAL_BALLS = 3;
const CIRCLE_TEX_RING = 92 / 240; // ring radius as a fraction of texture size
const JOY_STICK_RING = 88 / 240;

export class PlayScene extends Phaser.Scene {
  constructor() {
    super('Play');
  }

  init(data) {
    const d = data || {};
    this.score = d.score ?? 0;
    this.ballsLeft = d.balls ?? TOTAL_BALLS;
    this.previewLayout = d.layout || null;
    this.state = 'play';
    this.userPaused = false;
    this.btnHeld = { left: false, right: false, plunge: false };
    this.joyHeld = { left: false, right: false, plunge: false };
    this.joyPointer = null;
    this.padPrev = { a: false, y: false };
    this.tiltOffset = 0;
    this.tiltCooldown = 0;
    this.pointerActions = new Map();
    this.launchedOnce = false;
  }

  create() {
    this.layout = this.previewLayout || loadActiveLayout();

    // Textures are generated once and kept by the game's texture manager.
    makeTableBackdrop(this);
    makeBumperTextures(this, this.layout.blocks);
    makeBlockTextures(this, this.layout.blocks);
    makeBallTexture(this);
    makeFlipperTextures(this);
    makeUiTextures(this);
    registerIcons(this, ['arrow-up', 'rotate-ccw', 'rotate-cw', 'pencil-ruler'], 96, '#ffffff');

    this.cameras.main.setBackgroundColor(0x04051a);

    this.sim = new PinballSim(this.layout);
    this.sim.onBumperHit = (i) => this.onBumperHit(i);
    this.sim.onSlingHit = (i) => this.onSlingHit(i);
    this.sim.onFlipperHit = () => haptic('flipper');
    this.sim.onDrain = () => this.onDrain();
    this.sim.onTargetHit = (i) => this.onBlockScore(i, this.layout.blocks[i].color ?? 0xffb31f, 'target');
    this.sim.onSpinnerScore = (i, points) => this.onBlockScore(i, this.layout.blocks[i].color ?? 0x4dffb8, 'spinner', points);
    this.sim.onRolloverHit = (i) => this.onBlockScore(i, this.layout.blocks[i].color ?? 0x9a6bff, 'rollover');

    this.buildTable();
    this.hud = new Hud(this);
    this.hud.onMaker = () => this.openMaker();
    this.hud.onRotate = () => this.toggleOrientation();
    this.buildControls();
    this.buildOverlays();
    this.setupKeys();

    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.input.keyboard.removeAllKeys(true);
    });

    this.onResize(this.scale.gameSize);
    this.refreshHud();
    this.showBanner(`BALL ${TOTAL_BALLS - this.ballsLeft + 1}`);
  }

  buildTable() {
    this.tableRoot = this.add.container(0, 0).setDepth(10);
    this.world = this.add.container(-270, -480);
    this.tableRoot.add(this.world);
    const bg = this.add.image(TABLE.W / 2, TABLE.H / 2, 'table-bg').setDisplaySize(TABLE.W, TABLE.H);
    this.bgImg = bg;
    this.world.add(bg);
    this.applyBg = () => {
      if (!this.bgImg || !this.bgImg.active) return;
      const key = applyTableBackdrop(this, this.layout.bg, (k) => {
        if (this.bgImg && this.bgImg.active) this.bgImg.setTexture(k).setDisplaySize(TABLE.W, TABLE.H);
      });
      if (key !== 'table-bg' || !this.layout.bg) {
        this.bgImg.setTexture(key).setDisplaySize(TABLE.W, TABLE.H);
      }
    };
    this.applyBg();

    // Every block in the layout: bumpers, slingshots, drop targets, spinners,
    // rollover lanes, guides, walls and decorative lights.
    this.blockViews = this.layout.blocks.map((b) => new BlockView(this, this.world, b));

    // dynamic graphics: plunger
    this.fx = this.add.graphics();
    this.world.add(this.fx);

    // flippers
    this.flipperImgs = {};
    for (const side of ['L', 'R']) {
      const spec = TABLE.flippers[side];
      const o = flipperOrigin(spec);
      const key = side === 'L' ? 'flipper-l' : 'flipper-r';
      const img = this.add
        .image(spec.px, spec.py, key)
        .setOrigin(o.x, 0.5)
        .setDisplaySize(o.w, o.h);
      this.world.add(img);
      this.flipperImgs[side] = img;
    }

    // ball with a soft additive glow behind it
    this.ballGlow = this.add
      .image(0, 0, 'glow-white')
      .setDisplaySize(76, 76)
      .setTint(0x7fe8ff)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setAlpha(0.42);
    this.ballImg = this.add.image(0, 0, 'ball').setDisplaySize(BALL_TEX_WORLD, BALL_TEX_WORLD);
    this.world.add(this.ballGlow);
    this.world.add(this.ballImg);

    // Launch hint arrow above the lane: pulses while the ball waits in the
    // plunger lane and has not been launched yet.
    this.hintArrow = this.add
      .image(TABLE.lane.spawnX, TABLE.lane.restY - 160, 'icon-arrow-up')
      .setDisplaySize(26, 26)
      .setTint(0xffc04d);
    this.world.add(this.hintArrow);
    this.hintLocked = false;
  }

  buildControls() {
    // Only touch screens get on-screen controls; otherwise the band space
    // goes to the playfield.
    if (!COARSE) return;

    const mk = (key) => {
      const img = this.add.image(0, 0, key).setDepth(300).setInteractive();
      return img;
    };

    this.btnLeft = mk('ui-btn-left');
    this.btnRight = mk('ui-btn-right');

    // On-screen joystick: push left or right to flip, push up to pull the
    // plunger. It sets the same intentions as the keys and the side buttons.
    this.joyBase = this.add.image(0, 0, 'ui-joystick-base').setDepth(300).setInteractive();
    this.joyKnob = this.add.image(0, 0, 'ui-joystick-knob').setDepth(302);
    this.joyPointer = null;
    this.joyHeld = { left: false, right: false, plunge: false };
    this.joyBase.on('pointerdown', (pointer) => {
      this.joyPointer = pointer.id;
      this.updateJoystick(pointer);
    });
    this.input.on('pointermove', (pointer) => {
      if (pointer.id === this.joyPointer) this.updateJoystick(pointer);
    });

    const bind = (obj, action) => {
      obj.on('pointerdown', (pointer) => {
        this.pointerActions.set(pointer.id, action);
        this.setBtn(action, true);
      });
    };
    bind(this.btnLeft, 'left');
    bind(this.btnRight, 'right');

    const release = (pointer) => {
      if (pointer.id === this.joyPointer) this.releaseJoystick();
      const action = this.pointerActions.get(pointer.id);
      if (!action) return;
      this.pointerActions.delete(pointer.id);
      this.setBtn(action, false);
    };
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
  }

  updateJoystick(pointer) {
    if (!this.joyBase) return;
    const bx = this.joyBase.x;
    const by = this.joyBase.y;
    const maxR = this.joyBase.displayWidth * 0.17;
    let dx = pointer.x - bx;
    let dy = pointer.y - by;
    const d = Math.hypot(dx, dy);
    if (d > maxR && d > 0) {
      dx = (dx / d) * maxR;
      dy = (dy / d) * maxR;
    }
    this.joyKnob.setPosition(bx + dx, by + dy);
    const dz = maxR * 0.28;
    this.joyHeld.left = dx < -dz;
    this.joyHeld.right = dx > dz;
    this.joyHeld.plunge = dy < -dz;
  }

  releaseJoystick() {
    this.joyPointer = null;
    this.joyHeld.left = false;
    this.joyHeld.right = false;
    this.joyHeld.plunge = false;
    if (this.joyKnob && this.joyBase) this.joyKnob.setPosition(this.joyBase.x, this.joyBase.y);
  }

  setBtn(action, down) {
    this.btnHeld[action] = down;
  }

  buildOverlays() {
    // Game-over screen
    this.over = this.add.container(0, 0).setDepth(400).setVisible(false);
    this.overDim = this.add.graphics();
    this.overPanel = this.add.graphics();
    this.overTitle = this.add
      .text(0, 0, 'GAME OVER', {
        fontFamily: SANS,
        fontSize: '36px',
        fontStyle: '900',
        color: '#ffffff'
      })
      .setOrigin(0.5)
      .setShadow(0, 0, '#ff3fb4', 18, true, true);
    this.overCaption = this.add
      .text(0, 0, 'FINAL SCORE', {
        fontFamily: SANS,
        fontSize: '13px',
        fontStyle: '700',
        color: '#8fa2ff'
      })
      .setOrigin(0.5);
    this.overScore = this.add
      .text(0, 0, '0', {
        fontFamily: MONO,
        fontSize: '46px',
        fontStyle: '700',
        color: '#2ee6ff'
      })
      .setOrigin(0.5)
      .setShadow(0, 0, '#2ee6ff', 16, true, true);
    this.overBtn = this.add.image(0, 0, 'ui-btn-restart').setInteractive();
    this.overBtnIcon = this.add
      .image(0, 0, 'icon-rotate-ccw')
      .setDisplaySize(32, 32)
      .setTint(0xffffff);
    this.overBtnText = this.add
      .text(0, 0, 'RESTART', {
        fontFamily: SANS,
        fontSize: '20px',
        fontStyle: '800',
        color: '#ffffff'
      })
      .setOrigin(0, 0.5);
    this.overHint = this.add
      .text(0, 0, COARSE ? 'Tap Restart to play again' : 'Press Space or R to play again', {
        fontFamily: SANS,
        fontSize: '14px',
        color: '#b8c2ff'
      })
      .setOrigin(0.5);

    this.over.add([
      this.overDim,
      this.overPanel,
      this.overTitle,
      this.overCaption,
      this.overScore,
      this.overBtn,
      this.overBtnIcon,
      this.overBtnText,
      this.overHint
    ]);

    this.overBtn.on('pointerdown', () => this.restartGame());

    // Pause label
    this.pauseText = this.add
      .text(0, 0, 'PAUSED', {
        fontFamily: SANS,
        fontSize: '30px',
        fontStyle: '900',
        color: '#ffffff'
      })
      .setOrigin(0.5)
      .setShadow(0, 0, '#2ee6ff', 16, true, true)
      .setDepth(450)
      .setVisible(false);

    // centre banner ("BALL 1")
    this.banner = this.add
      .text(0, 0, '', {
        fontFamily: SANS,
        fontSize: '34px',
        fontStyle: '900',
        color: '#ffe08a'
      })
      .setOrigin(0.5)
      .setShadow(0, 0, '#ff7a1f', 16, true, true)
      .setDepth(350)
      .setAlpha(0);
  }

  setupKeys() {
    this.cursors = this.input.keyboard.createCursorKeys();
    this.keyA = this.input.keyboard.addKey('A');
    this.keyD = this.input.keyboard.addKey('D');
    this.keyR = this.input.keyboard.addKey('R');
    this.keyP = this.input.keyboard.addKey('P');
    this.keyEsc = this.input.keyboard.addKey('ESC');
    this.keyEnter = this.input.keyboard.addKey('ENTER');
    this.keyM = this.input.keyboard.addKey('M');
    this.keyT = this.input.keyboard.addKey('T');
    this.input.keyboard.addCapture('SPACE,UP,DOWN,LEFT,RIGHT');
  }

  onResize(gameSize) {
    const w = gameSize.width;
    const h = gameSize.height;
    this.cameras.resize(w, h);

    const lay = computeLayout(w, h);
    this.lay = lay;
    this.hud.layout(lay);

    // The table is two screens high: fit its width to the play area and let
    // the camera scroll along its length following the ball.
    this.zoom = lay.rotation ? lay.area.h / TABLE.W : lay.area.w / TABLE.W;
    this.tableRoot.setScale(this.zoom);
    const span = lay.rotation ? lay.area.w : lay.area.h;
    this.viewHalf = span / 2 / this.zoom;
    this.camY = null;
    this.updateCamera(0);

    this.layoutControls(lay);
    this.layoutOverlays(lay);
  }

  // Scrolls the table so the camera sits slightly ahead of the ball along its
  // direction of travel, clamped to the ends of the table.
  updateCamera(dt) {
    if (!this.lay) return;
    const area = this.lay.area;
    const b = this.sim.ball;
    let target = TABLE.H - this.viewHalf;
    if (b.active) {
      const lead = Phaser.Math.Clamp(b.vy * 0.28, -200, 220);
      target = b.y + lead;
    }
    const minY = this.viewHalf;
    const maxY = TABLE.H - this.viewHalf;
    if (minY >= maxY) target = TABLE.H / 2;
    else target = Phaser.Math.Clamp(target, minY, maxY);

    if (this.camY === null || this.camY === undefined) this.camY = target;
    else this.camY += (target - this.camY) * (1 - Math.exp(-dt * 5));

    const cx = area.x + area.w / 2;
    const cy = area.y + area.h / 2;
    const rot = this.lay.rotation + this.tiltOffset;
    const s = this.zoom;
    const local = this.camY - 480;
    this.tableRoot.setRotation(rot);
    this.tableRoot.setPosition(cx + Math.sin(rot) * s * local, cy - Math.cos(rot) * s * local);
  }

  layoutControls(lay) {
    if (!COARSE || !this.btnLeft) return;
    const b = lay.band;

    if (!lay.landscape) {
      const R = Phaser.Math.Clamp(Math.min(b.h * 0.36, b.w * 0.14), 28, 48);
      const cy = b.y + b.h * 0.5;
      const D = R / CIRCLE_TEX_RING;
      this.btnLeft.setPosition(b.x + R + 18, cy).setDisplaySize(D, D);
      this.btnRight.setPosition(b.x + b.w - R - 18, cy).setDisplaySize(D, D);

      const jr = Phaser.Math.Clamp(Math.min(b.h * 0.42, b.w * 0.115), 26, 44);
      const JD = jr / JOY_STICK_RING;
      this.joyBase.setPosition(b.x + b.w * 0.5, cy).setDisplaySize(JD, JD);
      this.joyKnob.setPosition(b.x + b.w * 0.5, cy).setDisplaySize(JD * 0.8, JD * 0.8);
    } else {
      const R = Phaser.Math.Clamp(Math.min(b.w * 0.36, b.h * 0.16), 26, 42);
      const cx = b.x + b.w * 0.5;
      const D = R / CIRCLE_TEX_RING;
      this.btnLeft.setPosition(cx, b.y + b.h * 0.2).setDisplaySize(D, D);
      this.btnRight.setPosition(cx, b.y + b.h * 0.8).setDisplaySize(D, D);

      const jr = Phaser.Math.Clamp(Math.min(b.w * 0.38, b.h * 0.1), 26, 42);
      const JD = jr / JOY_STICK_RING;
      this.joyBase.setPosition(cx, b.y + b.h * 0.5).setDisplaySize(JD, JD);
      this.joyKnob.setPosition(cx, b.y + b.h * 0.5).setDisplaySize(JD * 0.8, JD * 0.8);
    }
  }

  toggleOrientation() {
    const horizontal = !!(this.lay && this.lay.landscape);
    setOrientation(horizontal ? 'v' : 'h');
    this.onResize(this.scale.gameSize);
    haptic('tick');
  }

  layoutOverlays(lay) {
    const cx = lay.area.x + lay.area.w / 2;
    const cy = lay.area.y + lay.area.h / 2;
    const dimW = lay.width;
    const dimH = lay.height;

    const g = this.overDim;
    g.clear();
    g.fillStyle(0x04051a, 0.78);
    g.fillRect(0, 0, dimW, dimH);

    const pw = Math.min(400, lay.width * 0.86);
    const ph = Math.min(430, lay.height * 0.72);
    const px = cx - pw / 2;
    const py = cy - ph / 2;

    const pg = this.overPanel;
    pg.clear();
    pg.fillStyle(0x0d0f2e, 0.97);
    pg.fillRoundedRect(px, py, pw, ph, 22);
    pg.lineStyle(3, 0xff3fb4, 1);
    pg.strokeRoundedRect(px, py, pw, ph, 22);
    pg.lineStyle(1.5, 0x2ee6ff, 0.8);
    pg.strokeRoundedRect(px + 7, py + 7, pw - 14, ph - 14, 16);

    const scale = Math.min(1, pw / 380);
    const titleSize = Math.round(36 * scale);
    this.overTitle.setFontSize(titleSize).setPosition(cx, py + ph * 0.16);
    this.overCaption.setPosition(cx, py + ph * 0.35);
    this.overScore.setPosition(cx, py + ph * 0.48);
    this.overScore.setFontSize(Math.round(46 * scale));

    const btnW = Math.min(240, pw * 0.72);
    const btnH = btnW * 0.3;
    const btnY = py + ph * 0.72;
    this.overBtn.setPosition(cx, btnY).setDisplaySize(btnW, btnH);

    const iconSize = btnH * 0.62;
    this.overBtnIcon.setDisplaySize(iconSize, iconSize);
    const textSize = Math.round(Math.min(22, btnH * 0.6));
    this.overBtnText.setFontSize(textSize);
    const textW = this.overBtnText.width;
    const totalW = iconSize + 10 + textW;
    this.overBtnIcon.setPosition(cx - totalW / 2 + iconSize / 2, btnY);
    this.overBtnText.setPosition(cx - totalW / 2 + iconSize + 10, btnY);

    this.overHint.setPosition(cx, py + ph * 0.88);

    this.pauseText.setPosition(cx, cy);
    this.banner.setPosition(cx, cy - 10);
  }

  update(time, delta) {
    const dt = Math.min(delta, 50) / 1000;

    if (Phaser.Input.Keyboard.JustDown(this.keyM)) {
      this.openMaker();
      return;
    }

    if (Phaser.Input.Keyboard.JustDown(this.keyT)) {
      this.toggleOrientation();
    }

    if (this.state === 'gameover') {
      const pad = this.readGamepad();
      if (
        Phaser.Input.Keyboard.JustDown(this.cursors.space) ||
        Phaser.Input.Keyboard.JustDown(this.keyEnter) ||
        Phaser.Input.Keyboard.JustDown(this.keyR) ||
        (pad.a && !this.padPrev.a)
      ) {
        this.restartGame();
      }
      this.padPrev.a = pad.a;
      this.padPrev.y = pad.y;
      this.renderWorld(time, dt);
      return;
    }

    if (Phaser.Input.Keyboard.JustDown(this.keyP) || Phaser.Input.Keyboard.JustDown(this.keyEsc)) {
      this.setUserPaused(!this.userPaused);
    }

    if (this.userPaused) {
      this.renderWorld(time, dt);
      return;
    }

    if (this.tiltCooldown > 0) this.tiltCooldown = Math.max(0, this.tiltCooldown - dt);

    // Gamepad: left trigger flips left, right trigger flips right, A launches
    // the ball, Y tilts the table.
    const pad = this.readGamepad();
    if (pad.a && !this.padPrev.a && this.sim.ball.inLane) {
      this.sim.plunger = Math.max(this.sim.plunger, 0.92);
      haptic('tick');
    }
    if (pad.y && !this.padPrev.y) this.tiltTable();
    this.padPrev.a = pad.a;
    this.padPrev.y = pad.y;

    // One set of intentions: keys, side buttons, gamepad and the joystick.
    const left = this.cursors.left.isDown || this.keyA.isDown || this.btnHeld.left || this.joyHeld.left || pad.lt;
    const right = this.cursors.right.isDown || this.keyD.isDown || this.btnHeld.right || this.joyHeld.right || pad.rt;
    const plunge = this.cursors.space.isDown || this.btnHeld.plunge || this.joyHeld.plunge;

    this.sim.setFlipper('L', left);
    this.sim.setFlipper('R', right);
    this.sim.plungerHeld = plunge && this.sim.ball.inLane;

    this.sim.update(dt);
    this.renderWorld(time, dt);
  }

  readGamepad() {
    const out = { lt: false, rt: false, a: false, y: false };
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return out;
    let pad = null;
    try {
      const pads = navigator.getGamepads();
      for (const p of pads) {
        if (p && p.connected) {
          pad = p;
          break;
        }
      }
    } catch (e) {
      return out;
    }
    if (!pad || !pad.buttons) return out;
    const down = (i) => {
      const b = pad.buttons[i];
      return !!(b && (b.pressed || b.value > 0.35));
    };
    out.lt = down(6);
    out.rt = down(7);
    out.a = down(0);
    out.y = down(3);
    return out;
  }

  tiltTable() {
    if (this.tiltCooldown > 0) return;
    this.tiltCooldown = 0.35;
    const side = Math.random() < 0.5 ? -1 : 1;
    this.sim.nudge(side);
    this.tiltOffset = 0.045 * side;
    haptic('impact');
  }

  renderWorld(time, dt) {
    const sim = this.sim;

    // table tilt nudge easing back to level
    if (this.tiltOffset !== 0) {
      this.tiltOffset *= Math.exp(-dt * 9);
      if (Math.abs(this.tiltOffset) < 0.0015) this.tiltOffset = 0;
    }
    this.updateCamera(dt);

    // blocks: hit flashes, spinner rotation, dropped targets, lit lanes
    this.blockViews.forEach((view, i) => view.update(sim.rt[i], time));

    // flippers
    this.flipperImgs.L.setRotation(sim.flippers.L.angle);
    this.flipperImgs.R.setRotation(sim.flippers.R.angle);

    // dynamic graphics
    const g = this.fx;
    g.clear();

    // plunger head + spring in the launch lane
    const laneX = TABLE.lane.x0 + 6;
    const laneW = TABLE.lane.x1 - TABLE.lane.x0 - 12;
    const restTop = TABLE.lane.restY;
    const headY = restTop - 10 + sim.plunger * TABLE.lane.retract;
    g.fillStyle(0xff7a1f, 0.55);
    g.fillRect(laneX, headY, laneW, restTop - headY + 4);
    g.fillStyle(0xffc04d, 1);
    g.fillRect(laneX, headY, laneW, 7);
    g.fillStyle(0xffffff, 0.8);
    g.fillRect(laneX + 2, headY + 1.5, laneW - 4, 2);
    for (let i = 1; i <= 3; i++) {
      const yy = headY + 7 + i * 5;
      if (yy < restTop + 2) {
        g.lineStyle(1.5, 0x6b4a1f, 0.9);
        g.lineBetween(laneX + 1, yy, laneX + laneW - 1, yy + 2);
      }
    }

    // ball
    const b = sim.ball;
    const show = b.active && this.state === 'play';
    this.ballImg.setVisible(show).setPosition(b.x, b.y);
    this.ballGlow.setVisible(show).setPosition(b.x, b.y);
    if (show) {
      this.ballGlow.setAlpha(0.36 + Math.min(0.3, Math.hypot(b.vx, b.vy) / 6000));
    }

    // launch hint: pulses while the ball waits in the lane
    const waiting = show && b.inLane && !this.launchedOnce;
    this.hintArrow.setVisible(waiting);
    if (waiting) {
      const pulse = 0.55 + 0.45 * Math.sin(time / 160);
      this.hintArrow.setAlpha(pulse);
      this.hintArrow.setDisplaySize(22 + pulse * 6, 22 + pulse * 6);
    }
    if (!b.inLane) this.launchedOnce = true;
  }

  onBumperHit(i) {
    const b = this.layout.blocks[i];
    this.addScore(b.points, b.x, b.y - 44, b.color);
    if (b.type === 'custom' && b.sound) playCustomSound(b.sound);
    haptic('bumper');
  }

  onSlingHit(i) {
    const s = this.layout.blocks[i];
    this.addScore(s.points, s.x, s.y - 26, s.color ?? 0xff3fb4);
    haptic('tick');
  }

  onBlockScore(i, colorHex, kind, pointsOverride) {
    const b = this.layout.blocks[i];
    const points = pointsOverride ?? b.points ?? 50;
    this.addScore(points, b.x, b.y - 30, colorHex);
    if (b.type === 'custom' && b.sound) playCustomSound(b.sound);
    if (kind === 'target') haptic('bumper');
    else haptic('tick');
  }

  addScore(points, wx, wy, colorHex) {
    this.score += points;
    this.hud.setScore(this.score);

    const color = '#' + colorHex.toString(16).padStart(6, '0');
    const t = this.add
      .text(wx, wy, `+${points}`, {
        fontFamily: SANS,
        fontSize: '20px',
        fontStyle: '900',
        color,
        stroke: '#0a0c26',
        strokeThickness: 4
      })
      .setOrigin(0.5)
      .setResolution(2);
    this.world.add(t);
    this.tweens.add({
      targets: t,
      y: wy - 34,
      alpha: 0,
      duration: 620,
      ease: 'Cubic.easeOut',
      onComplete: () => t.destroy()
    });
  }

  onDrain() {
    haptic('drain');
    this.ballsLeft -= 1;
    this.refreshHud();

    if (this.ballsLeft <= 0) {
      this.gameOver();
      return;
    }

    this.sim.paused = true;
    this.time.delayedCall(520, () => {
      if (this.state !== 'play') return;
      this.sim.resetBall();
      this.launchedOnce = false;
      this.showBanner(`BALL ${TOTAL_BALLS - this.ballsLeft + 1}`);
    });
  }

  refreshHud() {
    this.hud.setScore(this.score);
    this.hud.setBalls(this.ballsLeft, TOTAL_BALLS);
  }

  showBanner(text) {
    this.banner.setText(text).setAlpha(1).setScale(1.25);
    this.tweens.add({
      targets: this.banner,
      alpha: 0,
      scale: 1,
      delay: 520,
      duration: 520,
      ease: 'Cubic.easeIn',
      onComplete: () => this.banner.setAlpha(0)
    });
  }

  gameOver() {
    this.state = 'gameover';
    this.sim.paused = true;
    this.btnHeld.left = false;
    this.btnHeld.right = false;
    this.btnHeld.plunge = false;
    if (this.joyHeld) this.releaseJoystick();
    this.padPrev.a = true;
    this.padPrev.y = true;
    this.sim.plungerHeld = false;
    this.overScore.setText(String(this.score));
    this.over.setVisible(true);
  }

  setUserPaused(paused) {
    this.userPaused = paused;
    this.sim.paused = paused;
    this.pauseText.setVisible(paused);
    if (paused) {
      this.btnHeld.left = false;
      this.btnHeld.right = false;
      this.btnHeld.plunge = false;
      if (this.joyHeld) this.releaseJoystick();
      this.padPrev.a = true;
      this.padPrev.y = true;
      this.sim.plungerHeld = false;
    } else {
      this.padPrev.a = true;
      this.padPrev.y = true;
    }
  }

  restartGame() {
    if (this.state !== 'gameover') return;
    this.scene.restart({ score: 0, balls: TOTAL_BALLS, layout: this.previewLayout });
  }

  openMaker() {
    this.btnHeld.left = false;
    this.btnHeld.right = false;
    this.btnHeld.plunge = false;
    this.sim.plungerHeld = false;
    this.scene.start('Maker');
  }
}
