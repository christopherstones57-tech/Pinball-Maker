// The playable pinball table: physics, HD art, on-screen and keyboard flippers,
// the plunger, the score HUD, and the game-over screen with restart.

import { TABLE } from '../table.js';
import { PinballSim } from '../physics.js';
import { computeLayout, COARSE } from '../layout.js';
import {
  makeTableBackdrop,
  applyTableBackdrop,
  makeBumperTextures,
  bumperTexKey,
  bumperTexSize,
  makeBallTexture,
  makeFlipperTextures,
  flipperOrigin
} from '../art.js';
import { makeUiTextures } from '../uiart.js';
import { loadActiveLayout, slingPoints } from '../tableData.js';
import { Hud } from '../hud.js';
import { registerIcons } from '../icons.js';
import { haptic } from '../haptics.js';

const SANS = '-apple-system, system-ui, "Segoe UI", Roboto, sans-serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
const BALL_TEX_WORLD = 48;
const TOTAL_BALLS = 3;
const CIRCLE_TEX_RING = 92 / 240; // ring radius as a fraction of texture size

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
    this.pointerActions = new Map();
    this.launchedOnce = false;
  }

  create() {
    this.layout = this.previewLayout || loadActiveLayout();

    // Textures are generated once and kept by the game's texture manager.
    makeTableBackdrop(this);
    makeBumperTextures(this, this.layout);
    makeBallTexture(this);
    makeFlipperTextures(this);
    makeUiTextures(this);
    registerIcons(this, ['arrow-up', 'rotate-ccw', 'pencil-ruler'], 96, '#ffffff');

    this.cameras.main.setBackgroundColor(0x04051a);

    this.sim = new PinballSim(this.layout);
    this.sim.onBumperHit = (i) => this.onBumperHit(i);
    this.sim.onSlingHit = (i) => this.onSlingHit(i);
    this.sim.onFlipperHit = () => haptic('flipper');
    this.sim.onDrain = () => this.onDrain();

    this.buildTable();
    this.hud = new Hud(this);
    this.hud.onMaker = () => this.openMaker();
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
    const bg = this.add.image(270, 480, 'table-bg').setDisplaySize(540, 960);
    this.bgImg = bg;
    this.world.add(bg);
    this.applyBg = () => {
      if (!this.bgImg || !this.bgImg.active) return;
      const key = applyTableBackdrop(this, this.layout.bg, (k) => {
        if (this.bgImg && this.bgImg.active) this.bgImg.setTexture(k).setDisplaySize(540, 960);
      });
      if (key !== 'table-bg' || !this.layout.bg) {
        this.bgImg.setTexture(key).setDisplaySize(540, 960);
      }
    };
    this.applyBg();

    // glowing slingshot bodies, below the ball
    const sg = this.add.graphics();
    this.layout.slings.forEach((s) => {
      const [A, B, C] = slingPoints(s);
      sg.fillStyle(0x160b3a, 0.95);
      sg.fillTriangle(A.x, A.y, B.x, B.y, C.x, C.y);
      sg.lineStyle(2, s.color, 0.85);
      sg.strokeTriangle(A.x, A.y, B.x, B.y, C.x, C.y);
    });
    this.world.add(sg);

    // bumpers (+ additive glow overlays)
    this.bumperImgs = [];
    this.bumperGlows = [];
    this.layout.bumpers.forEach((b, i) => {
      const sizeWorld = bumperTexSize(b.r) / 4;
      const img = this.add.image(b.x, b.y, bumperTexKey(b)).setDisplaySize(sizeWorld, sizeWorld);
      const glow = this.add
        .image(b.x, b.y, 'glow-white')
        .setDisplaySize(sizeWorld * 1.9, sizeWorld * 1.9)
        .setTint(b.color)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0);
      this.world.add(img);
      this.world.add(glow);
      this.bumperImgs.push({ img, sizeWorld });
      this.bumperGlows.push(glow);
    });
    // The ball is drawn after every bumper and flipper, so blit it up last.
    // (The fx graphics and ball are created below, in order.)

    // dynamic graphics: slingshot flashes, plunger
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
      .image(TABLE.lane.spawnX, 742, 'icon-arrow-up')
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
    this.btnLaunch = mk('ui-btn-launch');
    this.btnLaunchIcon = this.add
      .image(0, 0, 'icon-arrow-up')
      .setDepth(301)
      .setDisplaySize(30, 30)
      .setTint(0xffe08a);

    const bind = (obj, action) => {
      obj.on('pointerdown', (pointer) => {
        this.pointerActions.set(pointer.id, action);
        this.setBtn(action, true);
      });
    };
    bind(this.btnLeft, 'left');
    bind(this.btnRight, 'right');
    bind(this.btnLaunch, 'plunge');

    const release = (pointer) => {
      const action = this.pointerActions.get(pointer.id);
      if (!action) return;
      this.pointerActions.delete(pointer.id);
      this.setBtn(action, false);
    };
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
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
    this.input.keyboard.addCapture('SPACE,UP,DOWN,LEFT,RIGHT');
  }

  onResize(gameSize) {
    const w = gameSize.width;
    const h = gameSize.height;
    this.cameras.resize(w, h);

    const lay = computeLayout(w, h);
    this.lay = lay;
    this.hud.layout(lay);

    this.tableRoot.setPosition(lay.area.x + lay.area.w / 2, lay.area.y + lay.area.h / 2);
    this.tableRoot.setScale(lay.zoom);
    this.tableRoot.setRotation(lay.rotation);

    this.layoutControls(lay);
    this.layoutOverlays(lay);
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

      const pw = Math.min(150, b.w * 0.32);
      this.btnLaunch.setPosition(b.x + b.w / 2, cy).setDisplaySize(pw, pw / 2);
      this.btnLaunchIcon.setPosition(b.x + b.w / 2, cy).setDisplaySize(26, 26);
    } else {
      const R = Phaser.Math.Clamp(Math.min(b.w * 0.36, b.h * 0.16), 26, 42);
      const cx = b.x + b.w * 0.5;
      const D = R / CIRCLE_TEX_RING;
      this.btnLeft.setPosition(cx, b.y + b.h * 0.2).setDisplaySize(D, D);
      this.btnRight.setPosition(cx, b.y + b.h * 0.8).setDisplaySize(D, D);

      const pw = Math.min(b.w * 0.86, 110);
      this.btnLaunch.setPosition(cx, b.y + b.h * 0.5).setDisplaySize(pw, pw / 2);
      this.btnLaunchIcon.setPosition(cx, b.y + b.h * 0.5).setDisplaySize(24, 24);
    }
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

    if (this.state === 'gameover') {
      if (
        Phaser.Input.Keyboard.JustDown(this.cursors.space) ||
        Phaser.Input.Keyboard.JustDown(this.keyEnter) ||
        Phaser.Input.Keyboard.JustDown(this.keyR)
      ) {
        this.restartGame();
      }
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

    // One set of intentions: keys and on-screen buttons both set these.
    const left = this.cursors.left.isDown || this.keyA.isDown || this.btnHeld.left;
    const right = this.cursors.right.isDown || this.keyD.isDown || this.btnHeld.right;
    const plunge = this.cursors.space.isDown || this.btnHeld.plunge;

    this.sim.setFlipper('L', left);
    this.sim.setFlipper('R', right);
    this.sim.plungerHeld = plunge && this.sim.ball.inLane;

    this.sim.update(dt);
    this.renderWorld(time, dt);
  }

  renderWorld(time, dt) {
    const sim = this.sim;

    // bumpers: pulse and glow while lit
    this.layout.bumpers.forEach((b, i) => {
      const f = sim.flash[i];
      const s = this.bumperImgs[i];
      const size = s.sizeWorld * (1 + 0.13 * f);
      s.img.setDisplaySize(size, size);
      this.bumperGlows[i].setAlpha(0.8 * f);
    });

    // flippers
    this.flipperImgs.L.setRotation(sim.flippers.L.angle);
    this.flipperImgs.R.setRotation(sim.flippers.R.angle);

    // dynamic graphics
    const g = this.fx;
    g.clear();

    this.layout.slings.forEach((s, i) => {
      const f = sim.slingFlash[i];
      if (f > 0.01) {
        const [A, B, C] = slingPoints(s);
        g.fillStyle(0xffffff, 0.85 * f);
        g.fillTriangle(A.x, A.y, B.x, B.y, C.x, C.y);
        g.lineStyle(4, 0xffffff, 0.9 * f);
        g.lineBetween(A.x, A.y, C.x, C.y);
      }
    });

    // plunger head + spring in the launch lane
    const laneX = TABLE.lane.x0 + 6;
    const laneW = TABLE.lane.x1 - TABLE.lane.x0 - 12;
    const restTop = 902;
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
    const b = this.layout.bumpers[i];
    this.addScore(b.points, b.x, b.y - 44, 0xb8fbff);
    haptic('bumper');
  }

  onSlingHit(i) {
    const s = this.layout.slings[i];
    const [A, B, C] = slingPoints(s);
    const cx = (A.x + B.x + C.x) / 3;
    const cy = (A.y + B.y + C.y) / 3;
    this.addScore(s.points, cx, cy - 26, 0xffd1ee);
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
      this.sim.plungerHeld = false;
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
