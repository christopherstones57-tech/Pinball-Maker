// The playable pinball table: physics, HD art, on-screen and keyboard flippers,
// the plunger, the score HUD, and the game-over screen with restart.

import { TABLE, TABLE_ANGLE, LANE_GATE } from '../table.js';
import { isPlayerMode, getPlayerConfig } from '../playerBridge.js';
import { PinballSim } from '../physics.js';
import { computeLayout, COARSE, setOrientation } from '../layout.js';
import {
  makeTableBackdrop,
  applyTableBackdrop,
  makeBumperTextures,
  makeFlipperTextures,
  flipperOrigin
} from '../art.js';
import { makeBallTextures } from '../ballart.js';
import { BALLS, getBall, loadBallId, saveBallId } from '../balls.js';
import { makeUiTextures } from '../uiart.js';
import { normalizeTableColors, lightenColor, darkenColor } from '../palette.js';
import {
  loadActiveLayout,
  getActiveTableId,
  getActiveTableName,
  highScoreFor,
  scoreRank,
  addLeaderboardScore
} from '../tableData.js';
import { makeBlockTextures } from '../blockart.js';
import {
  uphillLoopCenter,
  isBumperBlock,
  isLightBlock,
  isImageLight,
  imageLightSize,
  localToWorld,
  jumpRampSize,
  jumpTargetParts
} from '../blocks.js';
import { preloadTargetArt } from '../targetart.js';
import {
  getMusicSettings,
  onMusicChange,
  nextMusicTrack,
  prevMusicTrack,
  toggleMusic,
  unlockMusic,
  importCustomMusic
} from '../music.js';
import { missionLabel, normalizeMissions, JACKPOT_BONUS } from '../missions.js';
import { mountDecals, updateDecalAnimations } from '../decals.js';
import { BlockView } from '../blockview.js';
import { Hud } from '../hud.js';
import { registerIcons } from '../icons.js';
import { haptic } from '../haptics.js';
import {
  playBlockSound,
  playSfx,
  playSynth,
  unlockAudio,
  getAudioSettings,
  onAudioChange,
  setMasterVolume,
  toggleMuted
} from '../sfx.js';

const SANS = '-apple-system, system-ui, "Segoe UI", Roboto, sans-serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
const BALL_TEX_WORLD = 48;
const MAX_LIVE_BALLS = 3;
const TOTAL_BALLS = 3;
const BUMPER_COMBO_NEEDED = 5;
const BUMPER_COMBO_WINDOW = 2.4;
const CIRCLE_TEX_RING = 92 / 240; // ring radius as a fraction of texture size
const JOY_STICK_RING = 88 / 240;
const PLAYERS_KEY = 'pinballMaker.players.v1';
const SPEED_KEY = 'pinballMaker.speed.v1';
const SPEED_LABELS = { 1: 'SLOW', 2: 'STEADY', 3: 'NORMAL', 4: 'FAST', 5: 'VERY FAST' };
const SPEED_SCALES = { 1: 0.5, 2: 0.75, 3: 1, 4: 1.5, 5: 2 };
const ADD = Phaser.BlendModes.ADD;

// The small brand line on the table's start screen: Pinball Maker in the
// editor, the exported game's own title in a standalone game.
function startBrandText() {
  if (!isPlayerMode()) return 'PINBALL MAKER';
  const cfg = getPlayerConfig();
  const t = cfg && cfg.title ? String(cfg.title).toUpperCase() : 'PINBALL';
  return t.length > 26 ? t.slice(0, 25) + '…' : t;
}

function loadPlayersPref() {
  try {
    return window.localStorage.getItem(PLAYERS_KEY) === '2' ? 2 : 1;
  } catch (e) {
    return 1;
  }
}

function savePlayersPref(n) {
  try {
    window.localStorage.setItem(PLAYERS_KEY, String(n));
  } catch (e) {
    // storage unavailable
  }
}

function loadSpeedPref() {
  try {
    const n = parseInt(window.localStorage.getItem(SPEED_KEY), 10);
    return n >= 1 && n <= 5 ? n : 3;
  } catch (e) {
    return 3;
  }
}

function saveSpeedPref(n) {
  try {
    window.localStorage.setItem(SPEED_KEY, String(n));
  } catch (e) {
    // storage unavailable
  }
}

export class PlayScene extends Phaser.Scene {
  constructor() {
    super('Play');
  }

  preload() {
    preloadTargetArt(this);
  }

  init(data) {
    const d = data || {};
    this.score = d.score ?? 0;
    this.ballsLeft = d.balls ?? TOTAL_BALLS;
    this.previewLayout = d.layout || null;
    this.state = d.start === 'play' ? 'play' : 'attract';
    this.userPaused = false;
    this.btnHeld = { left: false, right: false, plunge: false };
    this.joyHeld = { left: false, right: false, plunge: false };
    this.joyPointer = null;
    this.padPrev = { a: false, y: false };
    this.playerMode = isPlayerMode();
    this.tiltMeter = 0;
    this.tiltWarned = false;
    this.tilted = false;
    this.tiltFlash = 0;
    this.nudgeFlip = 1;
    this.tiltOffset = 0;
    this.tiltVel = 0;
    this.tiltCooldown = 0;
    this.shakeAmp = 0;
    this.shakeT = 0;
    this.shakeDur = 0.25;
    this.hitShakeCooldown = 0;
    this.sparks = [];
    this.jackpotCombo = 0;
    this.jackpotTimer = 0;
    this.jackpotCooldown = 0;
    this.multiballToken = 0;
    this.multiballPending = 0;
    this.bumperCombo = 0;
    this.bumperComboTimer = 0;
    this.lightShow = null;
    this.zoomFactor = 1;
    this.pointerActions = new Map();
    this.launchedOnce = false;
    this.ballId = loadBallId();
    this.ball = getBall(this.ballId);
    this.trail = [];
    this.pickerOpen = false;
    this.pickerWasPaused = false;
    this.pickerCards = [];
    this.players = loadPlayersPref();
    this.gameSpeed = loadSpeedPref();
    this.tableId = getActiveTableId();
    this.highScore = highScoreFor(this.tableId);
    this.initialsEntry = null;
    this.attractPhase = 0;
    this.gateOpen = 0;
    this.audioPanelOpen = false;
    this.audioSliderDrag = false;
    this.audioWasPaused = false;
    this.audioBounds = null;
    this.customAudioBusy = false;
    this.audioImportMsg = '';
    this.audioImportMsgColor = '#8fa2ff';
    this.audioImportTimer = null;
    this.prevFlip = { L: false, R: false };
    this.sfxTimes = new Map();
  }

  create() {
    this.layout = this.previewLayout || loadActiveLayout();
    this.applyTheme();

    // Textures are generated once and kept by the game's texture manager.
    this.bgBaseKey = makeTableBackdrop(this, this.theme);
    makeBumperTextures(this, this.layout.blocks);
    makeBlockTextures(this, this.layout.blocks);
    makeBallTextures(this);
    this.flipperKeys = makeFlipperTextures(this, this.theme);
    makeUiTextures(this);
    registerIcons(
      this,
      ['arrow-up', 'rotate-ccw', 'rotate-cw', 'pencil-ruler', 'circle-dot', 'x', 'volume-2', 'volume-x', 'trophy', 'chevron-up', 'chevron-down', 'house'],
      96,
      '#ffffff'
    );

    this.cameras.main.setBackgroundColor(0x04051a);

    this.sim = new PinballSim(this.layout, this.ball);
    this.sim.onBumperHit = (i) => this.onBumperHit(i);
    this.sim.onSlingHit = (i) => this.onSlingHit(i);
    this.sim.onFlipperHit = () => haptic('flipper');
    this.sim.onDrain = (ball, remaining) => this.onDrain(ball, remaining);
    this.sim.onTargetHit = (i) => this.onTargetHit(i);
    this.sim.onSpinnerScore = (i, points) => this.onBlockScore(i, this.layout.blocks[i].color ?? 0x4dffb8, 'spinner', points);
    this.sim.onRolloverHit = (i) => this.onBlockScore(i, this.layout.blocks[i].color ?? 0x9a6bff, 'rollover');
    this.sim.onBlockHit = (i, power) => this.onBlockCollision(i, power);
    this.sim.onRampLoop = (i) => this.onRampLoop(i);
    this.sim.onJumpRamp = (i) => this.onJumpRamp(i);
    this.sim.onJumpTargetHit = (i) => this.onJumpTargetHit(i);
    this.sim.onCraneRelease = (i) => this.onCraneRelease(i);
    this.sim.onLightHit = (i) => {
      this.playBlockSfxThrottled(i, 140, 0.6);
      if (this.hud) this.hud.lightLane(i);
    };

    this.buildTable();
    this.hud = new Hud(this);
    this.hud.setTheme(this.theme);
    if (this.playerMode) this.hud.makerIcon.setTexture('icon-house');
    this.hud.onMaker = () => this.openMaker();
    this.hud.onRotate = () => this.toggleOrientation();
    this.hud.onBall = () => this.openBallPicker();
    this.hud.onAudio = () => this.openAudioPanel();
    this.buildControls();
    this.buildTiltUi();
    this.buildOverlays();
    this.buildBallPicker();
    this.buildStartScreen();
    this.buildAudioPanel();
    this.setupMissions();
    this.applyBallLook();
    this.setupKeys();
    this.input.on('pointerdown', () => unlockAudio());
    this.input.keyboard.on('keydown', () => unlockAudio());
    this.tiltOffset = 0;
    this.tiltVel = 0;
    this.shakeAmp = 0;
    this.shakeT = 0;
    this.jackpotCombo = 0;
    this.jackpotTimer = 0;
    this.jackpotCooldown = 0;
    this.multiballToken = 0;
    this.multiballPending = 0;
    this.bumperCombo = 0;
    this.bumperComboTimer = 0;
    this.sparks.length = 0;
    this.audioUnsub = onAudioChange(() => this.applyAudioUi());
    this.musicUnsub = onMusicChange(() => {
      if (this.audioPanelOpen) this.refreshAudioPanel();
    });
    this.applyAudioUi();

    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.input.keyboard.removeAllKeys(true);
      if (this.audioUnsub) this.audioUnsub();
      if (this.musicUnsub) this.musicUnsub();
      if (this.audioImportTimer) {
        clearTimeout(this.audioImportTimer);
        this.audioImportTimer = null;
      }
    });

    this.onResize(this.scale.gameSize);
    this.refreshHud();
    if (this.state === 'attract') {
      this.showStartScreen();
    } else {
      this.showBanner(`BALL ${TOTAL_BALLS - this.ballsLeft + 1}`);
      this.startLightShow('start');
    }
  }

  applyTheme() {
    this.theme = normalizeTableColors(this.layout && this.layout.colors);
    this.plungerBase = this.theme.plunger;
    this.plungerLight = lightenColor(this.theme.plunger, 0.5);
    this.plungerDark = darkenColor(this.theme.plunger, 0.55);
    if (this.hud) this.hud.setTheme(this.theme);
  }

  makeAddGraphics() {
    const g = this.add.graphics();
    if (typeof g.setBlendMode === 'function') g.setBlendMode(ADD);
    return g;
  }

  buildTable() {
    this.tableRoot = this.add.container(0, 0).setDepth(10);
    this.world = this.add.container(-270, -480);
    this.tableRoot.add(this.world);
    const bg = this.add.image(TABLE.W / 2, TABLE.H / 2, this.bgBaseKey).setDisplaySize(TABLE.W, TABLE.H);
    this.bgImg = bg;
    this.world.add(bg);
    this.applyBg = () => {
      if (!this.bgImg || !this.bgImg.active) return;
      const key = applyTableBackdrop(
        this,
        this.layout.bg,
        (k) => {
          if (this.bgImg && this.bgImg.active) this.bgImg.setTexture(k).setDisplaySize(TABLE.W, TABLE.H);
        },
        this.theme
      );
      if (this.bgImg && this.bgImg.active) this.bgImg.setTexture(key).setDisplaySize(TABLE.W, TABLE.H);
    };
    this.applyBg();

    // Imported background pictures, under the playfield lights and blocks.
    this.decalLayer = this.add.container(0, 0);
    this.world.add(this.decalLayer);
    mountDecals(this, this.decalLayer, this.layout.decals);

    // Animated, layered backdrop: drifting coloured light pools, parallax
    // dust, a moving glass sheen and streak reflections under the lights.
    this.bgOrbs = [];
    const orbPurple = this.theme.outline ?? 0x9a6bff;
    const orbs = [
      { x: 140, y: 420, color: this.theme.flipperL, size: 580, phase: 0.0 },
      { x: 400, y: 540, color: this.theme.flipperR, size: 540, phase: 1.7 },
      { x: 170, y: 1260, color: orbPurple, size: 620, phase: 3.1 },
      { x: 380, y: 1440, color: this.theme.scoreboard, size: 520, phase: 4.6 }
    ];
    for (const o of orbs) {
      const img = this.add
        .image(o.x, o.y, 'glow-white')
        .setDisplaySize(o.size, o.size)
        .setTint(o.color)
        .setBlendMode(ADD)
        .setAlpha(0.1);
      this.world.add(img);
      this.bgOrbs.push({ img, ...o });
    }
    this.bgFxGfx = this.makeAddGraphics();
    this.world.add(this.bgFxGfx);

    // Perimeter bulbs for the start / jackpot chase light show.
    this.chaseBulbs = [];
    const arcN = 15;
    for (let k = 0; k <= arcN; k++) {
      const a = Math.PI + (Math.PI * k) / arcN;
      this.chaseBulbs.push({ x: 270 + Math.cos(a) * 232, y: 270 + Math.sin(a) * 232 });
    }
    for (let k = 0; k <= 12; k++) this.chaseBulbs.push({ x: 512, y: 300 + (k * 1300) / 12 });
    for (let k = 1; k <= 6; k++) this.chaseBulbs.push({ x: 512 - (k * 456) / 7, y: 1880 });
    for (let k = 0; k <= 12; k++) this.chaseBulbs.push({ x: 28, y: 1600 - (k * 1300) / 12 });

    // Floating background dust motes that drift with parallax depth.
    this.dust = [];
    for (let i = 0; i < 40; i++) {
      this.dust.push({
        x: Math.random() * TABLE.W,
        y: Math.random() * TABLE.H,
        p: 0.15 + Math.random() * 0.4,
        speed: 8 + Math.random() * 22,
        size: 0.9 + Math.random() * 1.7,
        color: [0x2ee6ff, 0xff3fb4, 0xffffff, 0xffb31f][i % 4],
        phase: Math.random() * Math.PI * 2
      });
    }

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
      const key = this.flipperKeys[side];
      const img = this.add
        .image(spec.px, spec.py, key)
        .setOrigin(o.x, 0.5)
        .setDisplaySize(o.w, o.h);
      this.world.add(img);
      this.flipperImgs[side] = img;
    }

    // balls: every live ball gets its own image with additive bloom, glow and
    // a reflection on the glass, so multiball can show each one at once.
    this.ballVisuals = [];
    for (let i = 0; i < MAX_LIVE_BALLS; i++) {
      const bloom = this.add
        .image(0, 0, 'glow-white')
        .setDisplaySize(150, 150)
        .setTint(0x7fe8ff)
        .setBlendMode(ADD)
        .setAlpha(0.1)
        .setVisible(false);
      const reflect = this.add
        .image(0, 0, 'glow-white')
        .setDisplaySize(60, 20)
        .setTint(0x7fe8ff)
        .setBlendMode(ADD)
        .setAlpha(0.2)
        .setVisible(false);
      const glow = this.add
        .image(0, 0, 'glow-white')
        .setDisplaySize(76, 76)
        .setTint(0x7fe8ff)
        .setBlendMode(ADD)
        .setAlpha(0.42)
        .setVisible(false);
      const img = this.add
        .image(0, 0, `ball-${this.ball.id}`)
        .setDisplaySize(BALL_TEX_WORLD, BALL_TEX_WORLD)
        .setVisible(false);
      this.world.add(bloom);
      this.world.add(reflect);
      this.world.add(glow);
      this.world.add(img);
      this.ballVisuals.push({ img, glow, bloom, reflect });
    }

    // Launch hint arrow above the lane: pulses while the ball waits in the
    // plunger lane and has not been launched yet.
    this.hintArrow = this.add
      .image(TABLE.lane.spawnX, TABLE.lane.restY - 160, 'icon-arrow-up')
      .setDisplaySize(26, 26)
      .setTint(0xffc04d);
    this.world.add(this.hintArrow);

    // Additive effect layers: spark particles and the chase light show.
    this.sparkGfx = this.makeAddGraphics();
    this.world.add(this.sparkGfx);
    this.lightShowGfx = this.makeAddGraphics();
    this.world.add(this.lightShowGfx);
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

  // ---------- tilt / nudge UI ----------

  buildTiltUi() {
    this.tiltGfx = this.add.graphics().setDepth(310);
    this.tiltLabel = this.add
      .text(0, 0, 'TILT', { fontFamily: SANS, fontSize: '9px', fontStyle: '900', color: '#8fa2ff' })
      .setOrigin(0.5)
      .setDepth(311)
      .setVisible(false);
    this.nudgeLabels = [];
    for (const side of [-1, 1]) {
      const text = this.add
        .text(0, 0, side < 0 ? '◀ NUDGE' : 'NUDGE ▶', {
          fontFamily: SANS,
          fontSize: '10px',
          fontStyle: '900',
          color: '#dfe4ff'
        })
        .setOrigin(0.5)
        .setDepth(311)
        .setVisible(false);
      const zone = this.add.zone(0, 0, 10, 10).setInteractive({ useHandCursor: true }).setDepth(312);
      zone.on('pointerdown', () => {
        unlockAudio();
        this.nudgeTable(side);
      });
      this.nudgeLabels.push({ side, text, zone });
    }
    this.tiltRect = null;
    this.tiltLabelPos = { x: 0, y: 0 };
    this.nudgeRects = null;
  }

  layoutTiltUi(lay) {
    if (!this.tiltGfx || !lay || !lay.area) return;
    const area = lay.area;
    const mw = Math.max(76, Math.min(150, Math.round(area.w * 0.34)));
    const barH = Math.max(7, Math.min(11, Math.round(area.h * 0.025)));
    this.tiltRect = { x: Math.round(area.x + (area.w - mw) / 2), y: Math.round(area.y + 8), w: mw, h: barH };
    this.tiltLabelPos = { x: area.x + area.w / 2, y: area.y + 8 + barH + 13 };
    const bw = Math.max(72, Math.min(112, Math.round(area.w * 0.24)));
    const bh = Math.max(22, Math.min(32, Math.round(area.h * 0.065)));
    const by = area.y + area.h - bh / 2 - 10;
    const leftX = area.x + 10 + bw / 2;
    const rightX = area.x + area.w - 10 - bw / 2;
    this.nudgeRects = [
      { x: leftX - bw / 2, y: by - bh / 2, w: bw, h: bh },
      { x: rightX - bw / 2, y: by - bh / 2, w: bw, h: bh }
    ];
    this.nudgeLabels.forEach((n, i) => {
      const r = this.nudgeRects[i];
      n.text.setPosition(r.x + r.w / 2, r.y + r.h / 2 - 1).setFontSize(Math.max(8, Math.min(11, Math.round(bh * 0.38))));
      n.zone.setPosition(r.x + r.w / 2, r.y + r.h / 2).setSize(r.w, r.h);
      if (n.zone.input && n.zone.input.hitArea) n.zone.input.hitArea.setSize(r.w, r.h);
    });
  }

  drawTiltUi(time) {
    const g = this.tiltGfx;
    if (!g) return;
    g.clear();
    const show = this.state === 'play' && !this.userPaused && this.tiltRect && this.nudgeRects;
    for (const n of this.nudgeLabels) {
      n.text.setVisible(!!show);
      if (n.zone.input) n.zone.input.enabled = !!show && !this.tilted;
    }
    this.tiltLabel.setVisible(!!show);
    if (!show) return;
    const r = this.tiltRect;
    const pct = Math.max(0, Math.min(1, this.tiltMeter));
    const warn = pct >= 0.62;
    const pulse = 0.5 + 0.5 * Math.sin(time / 90);
    const col = this.tilted ? 0xff3fb4 : warn ? 0xffb31f : 0x2ee6ff;
    g.fillStyle(0x02030e, 0.78);
    g.fillRoundedRect(r.x - 3, r.y - 3, r.w + 6, r.h + 6, 8);
    g.fillStyle(0x141a44, 0.95);
    g.fillRoundedRect(r.x, r.y, r.w, r.h, Math.max(2, r.h / 2));
    if (pct > 0.01) {
      g.fillStyle(col, this.tilted ? 0.82 + 0.18 * pulse : 0.95);
      g.fillRoundedRect(r.x, r.y, Math.max(r.h, r.w * pct), r.h, Math.max(2, r.h / 2));
    }
    g.fillStyle(0xffffff, 0.45);
    g.fillRect(r.x + r.w * 0.66 - 1, r.y, 2, r.h);
    g.lineStyle(1.5, col, 0.9);
    g.strokeRoundedRect(r.x, r.y, r.w, r.h, Math.max(2, r.h / 2));
    this.tiltLabel
      .setPosition(this.tiltLabelPos.x, this.tiltLabelPos.y)
      .setText(this.tilted ? 'TILTED · FLIPPERS OFF' : warn ? 'TILT WARNING' : 'TILT')
      .setColor(this.tilted ? '#ff3fb4' : warn ? '#ffb31f' : '#8fa2ff');

    for (let i = 0; i < 2; i++) {
      const nr = this.nudgeRects[i];
      const active = !this.tilted;
      g.fillStyle(0x02030e, 0.75);
      g.fillRoundedRect(nr.x, nr.y + 2, nr.w, nr.h, nr.h / 2);
      g.fillStyle(0x0d1238, active ? 0.9 : 0.5);
      g.fillRoundedRect(nr.x, nr.y, nr.w, nr.h, nr.h / 2);
      g.lineStyle(1.5, active ? 0x9a6bff : 0x555a88, active ? 0.95 : 0.5);
      g.strokeRoundedRect(nr.x, nr.y, nr.w, nr.h, nr.h / 2);
      this.nudgeLabels[i].text.setAlpha(active ? 1 : 0.45);
    }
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
      .text(0, 0, 'PLAY AGAIN', {
        fontFamily: SANS,
        fontSize: '20px',
        fontStyle: '800',
        color: '#ffffff'
      })
      .setOrigin(0, 0.5);
    this.overHint = this.add
      .text(0, 0, COARSE ? 'Tap Play Again for the start screen' : 'Press Space or R for the start screen', {
        fontFamily: SANS,
        fontSize: '14px',
        color: '#b8c2ff'
      })
      .setOrigin(0.5);

    // High-score initials entry, shown on Game Over when the score qualifies.
    this.overNewHigh = this.add
      .text(0, 0, 'NEW HIGH SCORE!', {
        fontFamily: SANS,
        fontSize: '18px',
        fontStyle: '900',
        color: '#ffd75e'
      })
      .setOrigin(0.5)
      .setShadow(0, 0, '#ff7a1f', 12, true, true);
    this.overInitialsLabel = this.add
      .text(0, 0, 'ENTER INITIALS', {
        fontFamily: SANS,
        fontSize: '12px',
        fontStyle: '800',
        color: '#8fa2ff'
      })
      .setOrigin(0.5);
    this.overLetters = [];
    this.overLetterUp = [];
    this.overLetterDown = [];
    for (let i = 0; i < 3; i++) {
      const letter = this.add
        .text(0, 0, 'A', {
          fontFamily: MONO,
          fontSize: '30px',
          fontStyle: '700',
          color: '#2ee6ff'
        })
        .setOrigin(0.5)
        .setShadow(0, 0, '#2ee6ff', 10, true, true);
      const mkArrow = (icon, dir) => {
        const chip = this.add.image(0, 0, 'ui-chip').setInteractive({ useHandCursor: true });
        const ic = this.add.image(0, 0, `icon-${icon}`).setTint(0x2ee6ff);
        chip.on('pointerdown', () => this.changeInitial(i, dir));
        return { chip, icon: ic };
      };
      this.overLetters.push(letter);
      this.overLetterUp.push(mkArrow('chevron-up', 1));
      this.overLetterDown.push(mkArrow('chevron-down', -1));
    }
    this.overSaveText = this.add
      .text(0, 0, 'SAVE SCORE', {
        fontFamily: SANS,
        fontSize: '15px',
        fontStyle: '900',
        color: '#ffffff'
      })
      .setOrigin(0.5);
    this.overSaveZone = this.add.zone(0, 0, 10, 10).setInteractive({ useHandCursor: true });
    this.overSaveZone.on('pointerdown', () => this.saveInitials());
    this.overSavedText = this.add
      .text(0, 0, '', {
        fontFamily: SANS,
        fontSize: '13px',
        fontStyle: '800',
        color: '#4dffb8'
      })
      .setOrigin(0.5);

    this.over.add([
      this.overDim,
      this.overPanel,
      this.overTitle,
      this.overCaption,
      this.overScore,
      this.overNewHigh,
      this.overInitialsLabel,
      ...this.overLetters,
      ...this.overLetterUp.flatMap((a) => [a.chip, a.icon]),
      ...this.overLetterDown.flatMap((a) => [a.chip, a.icon]),
      this.overSaveText,
      this.overSaveZone,
      this.overSavedText,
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

  // ---------- missions ----------

  setupMissions() {
    const defs = normalizeMissions(this.layout && this.layout.missions);
    this.missionState = defs.map((m) => ({ ...m, progress: 0, done: false }));
    if (!this.missionText) {
      this.missionText = this.add
        .text(0, 0, '', {
          fontFamily: MONO,
          fontSize: '11px',
          fontStyle: '800',
          color: '#dfe4ff',
          backgroundColor: 'rgba(6,8,31,0.8)',
          padding: { x: 6, y: 4 },
          lineSpacing: 2
        })
        .setDepth(305)
        .setVisible(false);
    }
    this.updateMissionText();
    this.layoutMissionText();
  }

  layoutMissionText() {
    if (!this.missionText || !this.lay) return;
    const hh = this.lay.hud ? this.lay.hud.h : 64;
    this.missionText.setPosition(8, hh + 8);
  }

  updateMissionText() {
    if (!this.missionText) return;
    if (!this.missionState || !this.missionState.length) {
      this.missionText.setVisible(false);
      return;
    }
    const lines = ['MISSIONS'];
    for (const m of this.missionState) {
      lines.push(`${m.done ? '[x]' : '[ ]'} ${missionLabel(m)} ${m.progress}/${m.count}`);
    }
    this.missionText.setText(lines.join('\n'));
    this.missionText.setVisible(this.state === 'play');
  }

  progressMission(kind, n = 1) {
    if (this.state !== 'play' || !this.missionState || !this.missionState.length) return;
    let changed = false;
    let completedNow = false;
    for (const m of this.missionState) {
      if (m.done) continue;
      if (m.kind !== kind && m.kind !== 'any') continue;
      m.progress = Math.min(m.count, m.progress + n);
      changed = true;
      if (m.progress >= m.count) {
        m.done = true;
        completedNow = true;
      }
    }
    if (!changed) return;
    this.updateMissionText();
    if (!completedNow) return;
    if (this.missionState.every((m) => m.done)) {
      this.awardMissionJackpot();
    } else {
      this.showBanner('MISSION COMPLETE!');
      playSfx('bonus');
    }
  }

  awardMissionJackpot() {
    this.jackpotCooldown = 0;
    const b = this.focusBall();
    if (b && b.active) this.addScore(JACKPOT_BONUS, b.x, b.y - 40, 0xffb31f);
    else this.addScore(JACKPOT_BONUS, TABLE.W / 2, TABLE.H / 2, 0xffb31f);
    this.triggerJackpot();
    this.showBanner('JACKPOT!');
    playSfx('bonus');
    haptic('impact');
    this.time.delayedCall(2600, () => {
      if (this.state !== 'play' || !this.missionState) return;
      for (const m of this.missionState) {
        m.progress = 0;
        m.done = false;
      }
      this.updateMissionText();
    });
  }

  // ---------- audio controls ----------

  applyAudioUi() {
    const { muted } = getAudioSettings();
    if (this.hud && this.hud.setAudioMuted) this.hud.setAudioMuted(muted);
    if (this.startAudioIcon) this.startAudioIcon.setTexture(muted ? 'icon-volume-x' : 'icon-volume-2');
    if (this.audioPanelOpen) this.refreshAudioPanel();
  }

  buildAudioPanel() {
    const D = 480;
    this.audioBlocker = this.add.zone(0, 0, 10, 10).setOrigin(0, 0).setInteractive().setDepth(475);
    this.audioBlocker.input.enabled = false;
    this.audioRoot = this.add.container(0, 0).setDepth(D).setVisible(false);
    this.audioBg = this.add.graphics();
    this.audioTitle = this.add
      .text(0, 0, 'AUDIO', { fontFamily: SANS, fontSize: '13px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(0, 0.5);
    this.audioCloseBg = this.add.image(0, 0, 'ui-chip').setInteractive({ useHandCursor: true }).setDepth(482);
    this.audioCloseIcon = this.add.image(0, 0, 'icon-x').setTint(0xffffff).setDepth(483);
    this.audioCloseBg.on('pointerdown', () => this.closeAudioPanel());
    this.audioLabel = this.add
      .text(0, 0, 'MASTER VOLUME', { fontFamily: SANS, fontSize: '10px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(0, 0.5);
    this.audioValue = this.add
      .text(0, 0, '70%', { fontFamily: SANS, fontSize: '14px', fontStyle: '800', color: '#ffffff' })
      .setOrigin(1, 0.5);
    this.audioTrackZone = this.add.zone(0, 0, 10, 36).setInteractive({ useHandCursor: true }).setDepth(481);
    this.audioTrackZone.on('pointerdown', (pointer) => this.startAudioDrag(pointer));
    this.audioMuteButton = this.add.zone(0, 0, 10, 38).setInteractive({ useHandCursor: true }).setDepth(481);
    this.audioMuteButton.on('pointerup', () => {
      unlockAudio();
      toggleMuted();
      playSynth({ pitch: 660, wave: 'sine', decay: 0.08, sweep: 120, noise: 0 }, 0.6);
      haptic('tick');
      this.refreshAudioPanel();
    });
    this.audioMuteText = this.add
      .text(0, 0, 'SOUND ON', { fontFamily: SANS, fontSize: '13px', fontStyle: '900', color: '#ffffff' })
      .setOrigin(0.5);

    this.musicLabel = this.add
      .text(0, 0, 'MUSIC', { fontFamily: SANS, fontSize: '10px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(0, 0.5);
    this.musicCount = this.add
      .text(0, 0, '1 / 15', { fontFamily: SANS, fontSize: '10px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(1, 0.5);
    this.musicName = this.add
      .text(0, 0, '', { fontFamily: SANS, fontSize: '14px', fontStyle: '900', color: '#ffffff' })
      .setOrigin(0, 0.5);
    this.musicGenre = this.add
      .text(0, 0, '', { fontFamily: SANS, fontSize: '9px', fontStyle: '800', color: '#2ee6ff' })
      .setOrigin(0, 0.5);
    this.musicPrevBg = this.add.image(0, 0, 'ui-chip').setInteractive({ useHandCursor: true }).setDepth(482);
    this.musicPrevIcon = this.add.image(0, 0, 'icon-rotate-ccw').setTint(0xffffff).setDepth(483);
    this.musicNextBg = this.add.image(0, 0, 'ui-chip').setInteractive({ useHandCursor: true }).setDepth(482);
    this.musicNextIcon = this.add.image(0, 0, 'icon-rotate-cw').setTint(0xffffff).setDepth(483);
    this.musicToggleZone = this.add.zone(0, 0, 10, 34).setInteractive({ useHandCursor: true }).setDepth(481);
    this.musicToggleText = this.add
      .text(0, 0, 'MUSIC ON', { fontFamily: SANS, fontSize: '12px', fontStyle: '900', color: '#ffffff' })
      .setOrigin(0.5);
    this.audioImportZone = this.add.zone(0, 0, 10, 32).setInteractive({ useHandCursor: true }).setDepth(481);
    this.audioImportZone.on('pointerup', () => this.pickCustomMusic());
    this.audioImportText = this.add
      .text(0, 0, 'IMPORT AUDIO FILE', { fontFamily: SANS, fontSize: '11px', fontStyle: '900', color: '#ffffff' })
      .setOrigin(0.5);
    this.audioImportNote = this.add
      .text(0, 0, 'WAV · MP3 · OGG · MP4', { fontFamily: SANS, fontSize: '8px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(0.5);
    this.musicPrevBg.on('pointerdown', () => {
      unlockAudio();
      unlockMusic();
      prevMusicTrack();
      playSynth({ pitch: 620, wave: 'sine', decay: 0.07, sweep: 110, noise: 0 }, 0.6);
      haptic('tick');
      this.refreshAudioPanel();
    });
    this.musicNextBg.on('pointerdown', () => {
      unlockAudio();
      unlockMusic();
      nextMusicTrack();
      playSynth({ pitch: 740, wave: 'sine', decay: 0.07, sweep: 110, noise: 0 }, 0.6);
      haptic('tick');
      this.refreshAudioPanel();
    });
    this.musicToggleZone.on('pointerup', () => {
      unlockAudio();
      unlockMusic();
      toggleMusic();
      playSynth({ pitch: 680, wave: 'sine', decay: 0.08, sweep: -80, noise: 0 }, 0.6);
      haptic('tick');
      this.refreshAudioPanel();
    });
    this.audioRoot.add([
      this.audioBg,
      this.audioTitle,
      this.audioLabel,
      this.audioValue,
      this.audioTrackZone,
      this.audioMuteButton,
      this.audioMuteText,
      this.musicLabel,
      this.musicCount,
      this.musicName,
      this.musicGenre,
      this.musicPrevBg,
      this.musicPrevIcon,
      this.musicNextBg,
      this.musicNextIcon,
      this.musicToggleZone,
      this.musicToggleText,
      this.audioImportZone,
      this.audioImportText,
      this.audioImportNote,
      this.audioCloseBg,
      this.audioCloseIcon
    ]);
    this.input.on('pointermove', (pointer) => {
      if (this.audioSliderDrag) this.dragAudioSlider(pointer);
    });
    const endDrag = () => {
      if (!this.audioSliderDrag) return;
      this.audioSliderDrag = false;
      unlockAudio();
      playSynth({ pitch: 700, wave: 'sine', decay: 0.09, sweep: 120, noise: 0 }, 0.6);
    };
    this.input.on('pointerup', endDrag);
    this.input.on('pointerupoutside', endDrag);
  }

  openAudioPanel() {
    if (this.audioPanelOpen) return;
    if (this.pickerOpen) this.closeBallPicker();
    this.audioWasPaused = this.sim.paused;
    this.sim.paused = true;
    this.audioPanelOpen = true;
    this.audioRoot.setVisible(true);
    this.audioBlocker.input.enabled = true;
    this.refreshAudioPanel();
    haptic('tick');
  }

  closeAudioPanel() {
    if (!this.audioPanelOpen) return;
    this.audioPanelOpen = false;
    this.audioSliderDrag = false;
    this.audioRoot.setVisible(false);
    this.audioBlocker.input.enabled = false;
    this.sim.paused = this.audioWasPaused || this.userPaused || this.state !== 'play';
  }

  audioFromPointer(pointer) {
    const b = this.audioBounds;
    if (!b) return getAudioSettings().volume;
    const t = Math.max(0, Math.min(1, (pointer.x - b.trackX0) / (b.trackX1 - b.trackX0)));
    return Math.round(t * 20) / 20;
  }

  startAudioDrag(pointer) {
    unlockAudio();
    this.audioSliderDrag = true;
    setMasterVolume(this.audioFromPointer(pointer));
  }

  dragAudioSlider(pointer) {
    setMasterVolume(this.audioFromPointer(pointer));
  }

  layoutAudioPanel() {
    if (this.audioPanelOpen) this.refreshAudioPanel();
  }

  refreshAudioPanel() {
    if (!this.lay || !this.audioRoot) return;
    const w = this.lay.width;
    const h = this.lay.height;
    const pw = Math.min(340, w - 20);
    const ph = Math.min(386, h - 16);
    const px = w / 2 - pw / 2;
    const py = h / 2 - ph / 2;
    this.audioBlocker.setSize(w, h);
    if (this.audioBlocker.input && this.audioBlocker.input.hitArea) {
      this.audioBlocker.input.hitArea.setSize(w, h);
    }

    const { muted, volume } = getAudioSettings();
    const g = this.audioBg;
    g.clear();
    g.fillStyle(0x04051a, 0.76);
    g.fillRect(0, 0, w, h);
    g.fillStyle(0x03041a, 0.85);
    g.fillRoundedRect(px, py + 6, pw, ph, 16);
    g.fillStyle(0x0d0f2e, 0.98);
    g.fillRoundedRect(px, py, pw, ph, 16);
    g.lineStyle(2, 0x9a6bff, 0.9);
    g.strokeRoundedRect(px, py, pw, ph, 16);
    g.lineStyle(1, 0x2ee6ff, 0.35);
    g.strokeRoundedRect(px + 4, py + 4, pw - 8, ph - 8, 12);
    g.lineStyle(1.5, 0xffffff, 0.13);
    g.strokeRoundedRect(px + 4, py + 4, pw - 8, 22, 10);

    this.audioTitle.setPosition(px + 16, py + 24);
    const cs = 28;
    this.audioCloseBg.setPosition(px + pw - 14 - cs / 2, py + 24).setDisplaySize(cs, cs);
    this.audioCloseIcon.setPosition(px + pw - 14 - cs / 2, py + 24).setDisplaySize(cs * 0.56, cs * 0.56);

    this.audioLabel.setPosition(px + 18, py + 66);
    this.audioValue.setPosition(px + pw - 18, py + 66);
    this.audioValue.setText(`${Math.round(volume * 100)}%`);

    const trackX0 = px + 24;
    const trackX1 = px + pw - 24;
    const trackY = py + 98;
    this.audioBounds = { trackX0, trackX1, trackY };
    this.audioTrackZone.setPosition(w / 2, trackY).setSize(pw - 36, 36);
    if (this.audioTrackZone.input && this.audioTrackZone.input.hitArea) {
      this.audioTrackZone.input.hitArea.setSize(pw - 36, 36);
    }
    const kx = trackX0 + volume * (trackX1 - trackX0);
    g.fillStyle(0x1c2250, 1);
    g.fillRoundedRect(trackX0, trackY - 4, trackX1 - trackX0, 8, 4);
    g.fillStyle(0x2ee6ff, 0.9);
    g.fillRoundedRect(trackX0, trackY - 4, Math.max(6, kx - trackX0), 8, 4);
    g.fillStyle(0x2ee6ff, 0.25);
    g.fillCircle(kx, trackY, 18);
    g.fillStyle(0x2ee6ff, 1);
    g.fillCircle(kx, trackY, 11);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(kx, trackY, 4.5);

    const bx = px + 18;
    const bw = pw - 36;
    const by = py + ph - 56;
    const bh = 38;
    g.fillStyle(0x03041a, 0.85);
    g.fillRoundedRect(bx, by + 4, bw, bh, 19);
    g.fillStyle(muted ? 0x3a1030 : 0x141a44, 0.95);
    g.fillRoundedRect(bx, by, bw, bh, 19);
    g.lineStyle(2, muted ? 0xff3fb4 : 0x2ee6ff, 0.9);
    g.strokeRoundedRect(bx, by, bw, bh, 19);
    this.audioMuteButton.setPosition(bx + bw / 2, by + bh / 2).setSize(bw, bh);
    if (this.audioMuteButton.input && this.audioMuteButton.input.hitArea) {
      this.audioMuteButton.input.hitArea.setSize(bw, bh);
    }
    this.audioMuteText.setPosition(bx + bw / 2, by + bh / 2).setText(muted ? 'MUTED' : 'SOUND ON');

    // music selector: fifteen tunes plus an optional imported audio track
    const ms = getMusicSettings();
    const mTop = py + 118;
    const mH = Math.max(150, Math.min(196, ph - 184));
    const compact = mH < 170;
    g.fillStyle(0x03041a, 0.85);
    g.fillRoundedRect(bx, mTop + 4, bw, mH, 14);
    g.fillStyle(0x0a0c28, 0.92);
    g.fillRoundedRect(bx, mTop, bw, mH, 14);
    g.lineStyle(1.5, 0x3d4388, 0.9);
    g.strokeRoundedRect(bx, mTop, bw, mH, 14);
    this.musicLabel.setPosition(bx + 12, mTop + 18);
    this.musicCount.setPosition(bx + bw - 12, mTop + 18).setText(`${ms.track} / ${ms.count}`);
    this.musicName.setPosition(bx + 12, mTop + 42).setText(ms.name).setFontSize(14);
    if (this.musicName.width > bw - 24) this.musicName.setFontSize(10);
    this.musicGenre.setPosition(bx + 12, mTop + 62).setText(ms.genre);

    const mcs = 32;
    const cy2 = mTop + (compact ? 88 : 104);
    this.musicPrevBg.setPosition(bx + 14 + mcs / 2, cy2).setDisplaySize(mcs, mcs);
    this.musicPrevIcon
      .setPosition(bx + 14 + mcs / 2, cy2)
      .setDisplaySize(mcs * 0.56, mcs * 0.56)
      .setTint(ms.playing ? 0xffffff : 0x6a72b0);
    this.musicNextBg.setPosition(bx + bw - 14 - mcs / 2, cy2).setDisplaySize(mcs, mcs);
    this.musicNextIcon
      .setPosition(bx + bw - 14 - mcs / 2, cy2)
      .setDisplaySize(mcs * 0.56, mcs * 0.56)
      .setTint(ms.playing ? 0xffffff : 0x6a72b0);
    const tw = bw - 105;
    const tx = bx + bw / 2;
    g.fillStyle(0x03041a, 0.85);
    g.fillRoundedRect(tx - tw / 2, cy2 - 13, tw, 32, 16);
    g.fillStyle(ms.playing ? 0x143a34 : 0x3a1030, 0.95);
    g.fillRoundedRect(tx - tw / 2, cy2 - 17, tw, 32, 16);
    g.lineStyle(2, ms.playing ? 0x4dffb8 : 0xff3fb4, 0.9);
    g.strokeRoundedRect(tx - tw / 2, cy2 - 17, tw, 32, 16);
    this.musicToggleZone.setPosition(tx, cy2 - 1).setSize(tw, 34);
    if (this.musicToggleZone.input && this.musicToggleZone.input.hitArea) {
      this.musicToggleZone.input.hitArea.setSize(tw, 34);
    }
    this.musicToggleText
      .setPosition(tx, cy2 - 1)
      .setText(ms.playing ? 'MUSIC ON' : 'MUSIC OFF')
      .setFontSize(tw < 90 ? 10 : 12);

    // import an audio file (WAV / MP3 / OGG / MP4) as an extra music track
    const iby = cy2 + (compact ? 19 : 22);
    const ibh = compact ? 26 : 30;
    g.fillStyle(0x03041a, 0.85);
    g.fillRoundedRect(bx, iby + 3, bw, ibh, 16);
    g.fillStyle(0x141a44, 0.96);
    g.fillRoundedRect(bx, iby, bw, ibh, 16);
    g.lineStyle(2, 0x2ee6ff, 0.9);
    g.strokeRoundedRect(bx, iby, bw, ibh, 16);
    this.audioImportZone.setPosition(bx + bw / 2, iby + ibh / 2).setSize(bw, ibh);
    if (this.audioImportZone.input && this.audioImportZone.input.hitArea) {
      this.audioImportZone.input.hitArea.setSize(bw, ibh);
    }
    this.audioImportText
      .setPosition(bx + bw / 2, iby + ibh / 2 - 1)
      .setText(ms.hasCustom ? 'CHANGE AUDIO FILE' : 'IMPORT AUDIO FILE')
      .setFontSize(bw < 190 || compact ? 9 : 11);
    this.audioImportNote
      .setPosition(bx + bw / 2, mTop + mH - (compact ? 9 : 10))
      .setFontSize(bw < 220 || compact ? 7 : 8)
      .setText(this.audioImportMsg || 'WAV · MP3 · OGG · MP4')
      .setColor(this.audioImportMsg ? this.audioImportMsgColor : '#8fa2ff');
  }

  pickCustomMusic() {
    if (this.customAudioBusy) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.wav,.mp3,.ogg,.oga,.m4a,.mp4,audio/*,video/mp4';
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    input.style.top = '0';
    document.body.appendChild(input);
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      input.remove();
      if (!file) return;
      this.customAudioBusy = true;
      unlockAudio();
      this.setAudioImportMessage('IMPORTING AUDIO…', '#2ee6ff', 0);
      try {
        const res = await importCustomMusic(file);
        if (res && res.ok) this.setAudioImportMessage(`LOADED: ${res.name}`, '#4dffb8', 3200);
        else this.setAudioImportMessage((res && res.error) || 'Could not import that audio.', '#ff8ac8', 3600);
      } catch (e) {
        this.setAudioImportMessage('Could not import that audio.', '#ff8ac8', 3600);
      }
      this.customAudioBusy = false;
      if (this.audioPanelOpen) this.refreshAudioPanel();
    });
    input.click();
  }

  setAudioImportMessage(text, color = '#8fa2ff', duration = 0) {
    this.audioImportMsg = text || '';
    this.audioImportMsgColor = color || '#8fa2ff';
    if (this.audioImportTimer) {
      clearTimeout(this.audioImportTimer);
      this.audioImportTimer = null;
    }
    if (duration > 0) {
      this.audioImportTimer = setTimeout(() => {
        this.audioImportTimer = null;
        this.audioImportMsg = '';
        this.audioImportMsgColor = '#8fa2ff';
        if (this.audioPanelOpen) this.refreshAudioPanel();
      }, duration);
    }
    if (this.audioPanelOpen) this.refreshAudioPanel();
  }

  // ---------- attract / start screen ----------

  buildStartScreen() {
    this.startBlocker = this.add.zone(0, 0, 10, 10).setOrigin(0, 0).setInteractive().setDepth(330);
    this.startBlocker.input.enabled = false;
    this.startRoot = this.add.container(0, 0).setDepth(340).setVisible(false);
    this.startDim = this.add.graphics();
    this.startPanel = this.add.container(0, 0);
    this.startArt = this.add.graphics();
    this.startPanel.add(this.startArt);

    const mkText = (size, color, weight = '800') =>
      this.add
        .text(0, 0, '', { fontFamily: SANS, fontSize: `${size}px`, fontStyle: weight, color })
        .setOrigin(0.5)
        .setResolution(2);

    this.startBrand = mkText(13, '#8fa2ff').setText(startBrandText());
    this.startName = mkText(34, '#ffffff', '900').setShadow(0, 0, '#ff3fb4', 16, true, true);

    this.startBallLabel = mkText(9, '#8fa2ff').setText('BALL').setOrigin(0, 0.5);
    this.startBallImg = this.add.image(0, 0, `ball-${this.ball.id}`).setDisplaySize(44, 44);
    this.startBallName = mkText(11, '#ffffff').setOrigin(0, 0.5);

    this.startAngleLabel = mkText(9, '#8fa2ff').setText('TABLE ANGLE').setOrigin(0, 0.5);
    this.startAngle = mkText(24, '#2ee6ff', '900').setShadow(0, 0, '#2ee6ff', 10, true, true);

    this.startHighLabel = mkText(10, '#8fa2ff').setText('HIGH SCORE').setOrigin(0, 0.5);
    this.startHigh = mkText(22, '#ffb31f', '900').setOrigin(1, 0.5).setShadow(0, 0, '#ff7a1f', 10, true, true);

    this.startPlayersLabel = mkText(10, '#8fa2ff').setText('PLAYERS').setOrigin(0, 0.5);
    this.startP1 = mkText(13, '#ffffff', '900').setText('1P');
    this.startP2 = mkText(13, '#ffffff', '900').setText('2P');

    this.startSpeedLabel = mkText(10, '#8fa2ff').setText('SPEED').setOrigin(0, 0.5);
    this.startSpeedBtns = [];
    for (let n = 1; n <= 5; n++) {
      this.startSpeedBtns.push(mkText(13, '#ffffff', '900').setText(String(n)));
    }
    this.startSpeedDesc = mkText(10, '#2ee6ff').setText('NORMAL');

    this.startPlayText = mkText(34, '#ffffff', '900').setText('PLAY').setShadow(0, 0, '#ff3fb4', 16, true, true);
    this.startHint = mkText(10, '#8fa2ff').setText('ENTER / A TO PLAY');

    this.startPanel.add([
      this.startBrand,
      this.startName,
      this.startBallLabel,
      this.startBallImg,
      this.startBallName,
      this.startAngleLabel,
      this.startAngle,
      this.startHighLabel,
      this.startHigh,
      this.startPlayersLabel,
      this.startP1,
      this.startP2,
      this.startSpeedLabel,
      ...this.startSpeedBtns,
      this.startSpeedDesc,
      this.startPlayText,
      this.startHint
    ]);

    const zone = (x, y, w, h, onTap) => {
      const z = this.add.zone(x, y, w, h).setInteractive({ useHandCursor: true }).setDepth(345);
      z.on('pointerup', onTap);
      this.startPanel.add(z);
      return z;
    };
    zone(-90, -48, 164, 64, () => this.openBallPicker());
    zone(48, 63, 66, 30, () => this.setPlayers(1));
    zone(116, 63, 66, 30, () => this.setPlayers(2));
    for (let n = 1; n <= 5; n++) {
      zone(-84 + (n - 1) * 42, 111, 36, 30, () => this.setGameSpeed(n));
    }
    zone(0, 202, 220, 76, () => this.startGame());

    this.startAudioBg = this.add.image(0, 0, 'ui-chip').setInteractive({ useHandCursor: true }).setDepth(346);
    this.startAudioIcon = this.add.image(0, 0, 'icon-volume-2').setTint(0xffffff).setDepth(347);
    this.startAudioBg.on('pointerdown', () => this.openAudioPanel());

    // HIGH SCORES button, top-left of the start screen
    this.startScoresBtn = this.add.container(0, 0);
    this.startScoresGfx = this.add.graphics();
    this.startScoresIcon = this.add.image(0, 0, 'icon-trophy').setTint(0xffd75e);
    this.startScoresText = this.add
      .text(0, 0, 'HIGH SCORES', { fontFamily: SANS, fontSize: '12px', fontStyle: '900', color: '#ffffff' })
      .setOrigin(0, 0.5)
      .setResolution(2);
    this.startScoresZone = this.add.zone(0, 0, 10, 34).setInteractive({ useHandCursor: true });
    this.startScoresZone.on('pointerup', () => this.openLeaderboard());
    this.startScoresBtn.add([this.startScoresGfx, this.startScoresIcon, this.startScoresText, this.startScoresZone]);

    this.startRoot.add([this.startDim, this.startPanel, this.startAudioBg, this.startAudioIcon, this.startScoresBtn]);
  }

  layoutStartScreen() {
    if (!this.lay) return;
    const w = this.lay.width;
    const h = this.lay.height;
    this.startBlocker.setSize(w, h);
    if (this.startBlocker.input && this.startBlocker.input.hitArea) {
      this.startBlocker.input.hitArea.setSize(w, h);
    }
    const g = this.startDim;
    g.clear();
    g.fillStyle(0x04051a, 0.56);
    g.fillRect(0, 0, w, h);
    g.fillStyle(0x04051a, 0.35);
    g.fillRect(0, 0, w, 64);
    g.fillRect(0, h - 44, w, 44);

    const s = Math.min((w - 16) / 360, (h - 16) / 520, 1.35);
    this.startPanel.setPosition(w / 2, h / 2);
    this.startPanel.setScale(s);

    this.startBrand.setPosition(0, -212);
    this.startName.setPosition(0, -142);
    this.startBallLabel.setPosition(-160, -68);
    this.startBallImg.setPosition(-140, -40).setDisplaySize(44, 44);
    this.startBallName.setPosition(-108, -40);
    this.startAngleLabel.setPosition(16, -68);
    this.startAngle.setPosition(92, -40);
    this.startHighLabel.setPosition(-160, 15);
    this.startHigh.setPosition(160, 15);
    this.startPlayersLabel.setPosition(-160, 63);
    this.startP1.setPosition(48, 63);
    this.startP2.setPosition(116, 63);
    this.startSpeedLabel.setPosition(-160, 111);
    for (let n = 1; n <= 5; n++) {
      this.startSpeedBtns[n - 1].setPosition(-84 + (n - 1) * 42, 111);
    }
    this.startSpeedDesc.setPosition(138, 111);
    this.startPlayText.setPosition(0, 202);
    this.startHint.setPosition(0, 262);

    const cs = 40;
    this.startAudioBg.setPosition(w - 14 - cs / 2, 32).setDisplaySize(cs, cs);
    this.startAudioIcon.setPosition(w - 14 - cs / 2, 32).setDisplaySize(cs * 0.56, cs * 0.56);

    // HIGH SCORES pill button, top-left
    const hsH = 34;
    const hsW = Math.round(12 + 18 + 6 + this.startScoresText.width + 14);
    this.startScoresBtn.setPosition(12 + hsW / 2, 32);
    const sg = this.startScoresGfx;
    sg.clear();
    sg.fillStyle(0x03041a, 0.85);
    sg.fillRoundedRect(-hsW / 2, -hsH / 2 + 3, hsW, hsH, hsH / 2);
    sg.fillStyle(0x141a44, 0.95);
    sg.fillRoundedRect(-hsW / 2, -hsH / 2, hsW, hsH, hsH / 2);
    sg.lineStyle(2, 0x2ee6ff, 0.9);
    sg.strokeRoundedRect(-hsW / 2, -hsH / 2, hsW, hsH, hsH / 2);
    this.startScoresIcon.setDisplaySize(18, 18).setPosition(-hsW / 2 + 12 + 9, 0);
    this.startScoresText.setPosition(-hsW / 2 + 12 + 18 + 6, 0);
    this.startScoresZone.setPosition(0, 0).setSize(hsW, hsH);
    if (this.startScoresZone.input && this.startScoresZone.input.hitArea) {
      this.startScoresZone.input.hitArea.setSize(hsW, hsH);
    }
    if (this.startScoresZone.input) this.startScoresZone.input.enabled = true;

    this.refreshStartScreen();
  }

  openLeaderboard() {
    if (this.state !== 'attract' || this.pickerOpen || this.audioPanelOpen) return;
    playSfx('tap');
    haptic('tick');
    this.scene.start('Leaderboard', { returnTo: 'Play' });
  }

  refreshStartScreen() {
    const name = (getActiveTableName() || 'MY TABLE').toUpperCase();
    this.startName.setText(name);
    this.startName.setFontSize(34);
    if (this.startName.width > 300) {
      const size = Math.max(15, Math.floor((34 * 300) / this.startName.width));
      this.startName.setFontSize(size);
    }
    const angle = typeof this.layout.angle === 'number' ? this.layout.angle : TABLE_ANGLE.default;
    this.startAngle.setText(`${angle.toFixed(1)}°`);
    this.startHigh.setText(this.highScore.toLocaleString ? this.highScore.toLocaleString('en-US') : String(this.highScore));
    this.startBallImg.setTexture(`ball-${this.ball.id}`).setDisplaySize(44, 44);
    this.startBallName.setText(this.ball.name);
    this.startBallName.setFontSize(11);
    if (this.startBallName.width > 88) this.startBallName.setFontSize(9);
    this.startSpeedDesc.setText(SPEED_LABELS[this.gameSpeed] || 'NORMAL');
    this.startSpeedDesc.setFontSize(10);
    if (this.startSpeedDesc.width > 62) this.startSpeedDesc.setFontSize(8);
  }

  drawStartArt(time) {
    const g = this.startArt;
    g.clear();
    const pulse = 0.5 + 0.5 * Math.sin(time / 320);

    // HD title plate
    g.fillStyle(0x03041a, 0.85);
    g.fillRoundedRect(-172, -186, 344, 100, 18);
    g.fillStyle(0x080a24, 0.92);
    g.fillRoundedRect(-172, -192, 344, 100, 18);
    g.lineStyle(3, 0xff3fb4, 0.75 + pulse * 0.25);
    g.strokeRoundedRect(-172, -192, 344, 100, 18);
    g.lineStyle(1.5, 0x2ee6ff, 0.5);
    g.strokeRoundedRect(-167, -187, 334, 90, 14);

    // flashing marquee bulbs and moving chase along the title plate
    const cols = [0x2ee6ff, 0xff3fb4, 0xffb31f, 0x4dffb8, 0x9a6bff];
    for (let row = 0; row < 2; row++) {
      const y = row === 0 ? -186 : -98;
      for (let k = 0; k < 9; k++) {
        const x = -136 + k * 34;
        const lit = Math.pow(Math.max(0, Math.sin(time / 180 - k * 0.6 - row * 2.2)), 4);
        const col = cols[(k + row) % cols.length];
        g.fillStyle(col, 0.12 + lit * 0.3);
        g.fillCircle(x, y, 8 + lit * 3);
        g.fillStyle(col, 0.35 + lit * 0.65);
        g.fillCircle(x, y, 4 + lit * 1.2);
        g.fillStyle(0xffffff, lit * 0.85);
        g.fillCircle(x, y, 1.6 + lit);
      }
    }

    // info boxes
    g.fillStyle(0x03041a, 0.85);
    g.fillRoundedRect(-172, -76, 166, 64, 12);
    g.fillRoundedRect(6, -76, 166, 64, 12);
    g.fillStyle(0x0a0c28, 0.86);
    g.fillRoundedRect(-172, -80, 166, 64, 12);
    g.fillRoundedRect(6, -80, 166, 64, 12);
    g.lineStyle(1.5, 0x3d4388, 0.9);
    g.strokeRoundedRect(-172, -80, 166, 64, 12);
    g.strokeRoundedRect(6, -80, 166, 64, 12);
    g.lineStyle(1, 0xffffff, 0.12);
    g.strokeRoundedRect(-169, -77, 160, 58, 10);
    g.strokeRoundedRect(9, -77, 160, 58, 10);

    // high score box
    g.fillStyle(0x03041a, 0.85);
    g.fillRoundedRect(-172, 0, 344, 38, 12);
    g.fillStyle(0x0a0c28, 0.86);
    g.fillRoundedRect(-172, -4, 344, 38, 12);
    g.lineStyle(1.5, 0x8a6a1f, 0.9);
    g.strokeRoundedRect(-172, -4, 344, 38, 12);
    g.lineStyle(1, 0xffffff, 0.1);
    g.strokeRoundedRect(-169, -1, 338, 32, 10);

    // players choice
    g.fillStyle(0x03041a, 0.85);
    g.fillRoundedRect(-172, 48, 344, 38, 12);
    g.fillStyle(0x0a0c28, 0.86);
    g.fillRoundedRect(-172, 44, 344, 38, 12);
    g.lineStyle(1.5, 0x3d4388, 0.9);
    g.strokeRoundedRect(-172, 44, 344, 38, 12);
    for (const [n, bx] of [
      [1, 48],
      [2, 116]
    ]) {
      const on = this.players === n;
      g.fillStyle(0x03041a, 0.85);
      g.fillRoundedRect(bx - 30, 54, 60, 26, 13);
      g.fillStyle(on ? 0x2ee6ff : 0x151a44, on ? 0.28 : 1);
      g.fillRoundedRect(bx - 30, 50, 60, 26, 13);
      g.lineStyle(on ? 2 : 1.5, on ? 0x2ee6ff : 0x4a4f8c, on ? 1 : 0.85);
      g.strokeRoundedRect(bx - 30, 50, 60, 26, 13);
    }

    // game speed choice
    g.fillStyle(0x03041a, 0.85);
    g.fillRoundedRect(-172, 96, 344, 38, 12);
    g.fillStyle(0x0a0c28, 0.86);
    g.fillRoundedRect(-172, 92, 344, 38, 12);
    g.lineStyle(1.5, 0x3d4388, 0.9);
    g.strokeRoundedRect(-172, 92, 344, 38, 12);
    for (let n = 1; n <= 5; n++) {
      const bx = -84 + (n - 1) * 42;
      const on = this.gameSpeed === n;
      g.fillStyle(0x03041a, 0.85);
      g.fillRoundedRect(bx - 18, 102, 36, 26, 13);
      g.fillStyle(on ? 0x2ee6ff : 0x151a44, on ? 0.28 : 1);
      g.fillRoundedRect(bx - 18, 98, 36, 26, 13);
      g.lineStyle(on ? 2 : 1.5, on ? 0x2ee6ff : 0x4a4f8c, on ? 1 : 0.85);
      g.strokeRoundedRect(bx - 18, 98, 36, 26, 13);
    }

    // big pulsing Play button with extruded 3D sides
    g.lineStyle(10, 0xffb31f, 0.12 + 0.3 * pulse);
    g.strokeRoundedRect(-110, 164, 220, 76, 38);
    g.fillStyle(0x03041a, 0.9);
    g.fillRoundedRect(-110, 171, 220, 76, 38);
    g.fillStyle(0x1a0f3c, 0.96);
    g.fillRoundedRect(-110, 164, 220, 76, 38);
    g.lineStyle(4, 0xff3fb4, 0.8 + pulse * 0.2);
    g.strokeRoundedRect(-110, 164, 220, 76, 38);
    g.lineStyle(1.5, 0x2ee6ff, 0.55);
    g.strokeRoundedRect(-103, 171, 206, 62, 31);
    g.lineStyle(2, 0xffffff, 0.16);
    g.strokeRoundedRect(-96, 170, 192, 22, 11);
  }

  updateStartScreen(time, dt) {
    this.attractPhase += dt;
    this.drawStartArt(time);
    this.startName.setScale(1 + 0.03 * Math.sin(time / 300));
    this.startName.setAlpha(0.9 + 0.1 * (0.5 + 0.5 * Math.sin(time / 420)));
    this.startPlayText.setScale(1 + 0.05 * Math.sin(time / 260));
  }

  updateAttractTable(time) {
    const t = time / 1000;
    this.layout.blocks.forEach((b, i) => {
      const rt = this.sim.rt[i];
      const phase = t * 2.2 - i * 0.55;
      const pulse = Math.pow(Math.max(0, Math.sin(phase)), 6);
      rt.flash = 0.12 + pulse;
      if (rt.targets) {
        rt.targets.forEach((tg, j) => {
          tg.up = true;
          tg.flash = Math.max(0, Math.sin(phase - j * 0.5)) > 0.86 ? 1 : 0;
        });
      }
      if (rt.angle !== undefined) rt.angle = t * (1 + pulse * 5);
      if (rt.lit !== undefined) rt.lit = pulse > 0.35;
    });
  }

  setPlayers(n) {
    if (this.players === n) return;
    this.players = n;
    savePlayersPref(n);
    haptic('tick');
    this.updateStartScreen(this.time.now, 0);
  }

  setGameSpeed(n) {
    if (this.gameSpeed === n) return;
    this.gameSpeed = n;
    saveSpeedPref(n);
    haptic('tick');
    this.refreshStartScreen();
    this.updateStartScreen(this.time.now, 0);
  }

  setGameChromeVisible(v) {
    if (this.hud && this.hud.root) this.hud.root.setVisible(v);
    if (this.btnLeft) {
      this.btnLeft.setVisible(v);
      this.btnRight.setVisible(v);
      this.joyBase.setVisible(v);
      this.joyKnob.setVisible(v);
    }
  }

  showStartScreen() {
    this.state = 'attract';
    this.score = 0;
    this.ballsLeft = TOTAL_BALLS;
    this.userPaused = false;
    this.sim.paused = true;
    this.sim.resetBall();
    this.pickerOpen = false;
    this.pickerRoot.setVisible(false);
    this.pickerBlocker.input.enabled = false;
    this.trail = [];
    this.prevFlip = { L: false, R: false };
    this.initialsEntry = null;
    this.over.setVisible(false);
    this.pauseText.setVisible(false);
    this.banner.setAlpha(0);
    this.setGameChromeVisible(false);
    this.startRoot.setVisible(true);
    this.startBlocker.input.enabled = true;
    if (this.startScoresZone && this.startScoresZone.input) this.startScoresZone.input.enabled = true;
    this.camY = null;
    this.zoomFactor = 1;
    this.sparks.length = 0;
    this.lightShow = null;
    this.tiltOffset = 0;
    this.tiltVel = 0;
    this.shakeAmp = 0;
    this.shakeT = 0;
    this.jackpotCombo = 0;
    this.jackpotTimer = 0;
    this.jackpotCooldown = 0;
    this.resetTilt();
    this.resetMultiballState();
    if (this.sparkGfx) this.sparkGfx.clear();
    if (this.lightShowGfx) this.lightShowGfx.clear();
    this.setupMissions();
    this.layoutStartScreen();
    this.updateStartScreen(this.time.now, 0);
  }

  startGame() {
    if (this.state !== 'attract') return;
    this.state = 'play';
    this.startRoot.setVisible(false);
    this.startBlocker.input.enabled = false;
    if (this.startScoresZone && this.startScoresZone.input) this.startScoresZone.input.enabled = false;
    this.setGameChromeVisible(true);
    this.score = 0;
    this.ballsLeft = TOTAL_BALLS;
    this.userPaused = false;
    this.sim.paused = false;
    this.sim.resetBall();
    this.trail = [];
    this.launchedOnce = false;
    this.camY = null;
    this.zoomFactor = 1;
    this.padPrev = { a: true, y: true };
    this.prevFlip = { L: false, R: false };
    this.sfxTimes.clear();
    this.resetTilt();
    this.resetMultiballState();
    this.releaseJoystick();
    if (this.hud) this.hud.resetFeatures();
    this.refreshHud();
    this.setupMissions();
    this.startLightShow('start');
    this.showBanner('BALL 1');
    haptic('impact');
  }

  returnToStart() {
    if (this.state !== 'gameover') return;
    this.over.setVisible(false);
    this.showStartScreen();
  }

  // ---------- ball selector ----------

  applyBallLook() {
    const def = this.ball;
    if (!def) return;
    const glow = def.glow ?? 0x7fe8ff;
    const gs = def.glowScale ?? 76;
    this.ballGlowBase = def.glowAlpha ?? 0.42;
    if (this.ballVisuals) {
      for (const v of this.ballVisuals) {
        v.img.setTexture(`ball-${def.id}`);
        v.glow.setTint(glow).setDisplaySize(gs, gs);
        v.bloom.setTint(glow);
        v.reflect.setTint(glow);
      }
    }
    if (this.hud && this.hud.setBallTint) this.hud.setBallTint(glow);
    if (this.startBallImg) this.refreshStartScreen();
    this.trail = [];
  }

  buildBallPicker() {
    const D = 460;
    this.pickerBlocker = this.add.zone(0, 0, 10, 10).setOrigin(0, 0).setInteractive().setDepth(450);
    this.pickerBlocker.input.enabled = false;
    this.pickerRoot = this.add.container(0, 0).setDepth(D).setVisible(false);
    this.pickerDim = this.add.graphics();
    this.pickerPanel = this.add.graphics();
    this.pickerTitle = this.add
      .text(0, 0, 'CHOOSE YOUR BALL', { fontFamily: SANS, fontSize: '15px', fontStyle: '900', color: '#ffffff' })
      .setOrigin(0, 0.5)
      .setShadow(0, 0, '#2ee6ff', 10, true, true);
    this.pickerCloseBg = this.add.image(0, 0, 'ui-chip').setInteractive({ useHandCursor: true }).setDepth(471);
    this.pickerCloseIcon = this.add.image(0, 0, 'icon-x').setTint(0xffffff).setDepth(472);
    this.pickerCloseBg.on('pointerdown', () => this.closeBallPicker());
    this.pickerRoot.add([this.pickerDim, this.pickerPanel, this.pickerTitle, this.pickerCloseBg, this.pickerCloseIcon]);
    this.pickerCards = [];
  }

  layoutBallPicker() {
    if (!this.lay) return;
    const w = this.lay.width;
    const h = this.lay.height;
    this.pickerBlocker.setSize(w, h);
    if (this.pickerBlocker.input && this.pickerBlocker.input.hitArea) this.pickerBlocker.input.hitArea.setSize(w, h);

    const g = this.pickerDim;
    g.clear();
    g.fillStyle(0x04051a, 0.8);
    g.fillRect(0, 0, w, h);

    const land = w > h * 1.1;
    const cols = land ? 4 : 2;
    const rows = Math.ceil(BALLS.length / cols);
    const pad = 12;
    const gap = 8;
    const headerH = 44;
    const maxPW = land ? Math.min(w - 24, 880) : Math.min(w - 16, 440);
    const maxPH = h - 16;
    const availH = Math.max(120, maxPH - headerH - pad * 2 - gap * (rows - 1));
    const ch = Math.max(72, Math.min(104, Math.floor(availH / rows)));
    const cw = Math.min(Math.floor((maxPW - pad * 2 - gap * (cols - 1)) / cols), Math.floor(ch * 2.35));
    const pw = cw * cols + gap * (cols - 1) + pad * 2;
    const ph = ch * rows + gap * (rows - 1) + headerH + pad * 2;
    const px = Math.round(w / 2 - pw / 2);
    const py = Math.round(Math.max(8, h / 2 - ph / 2));

    const pg = this.pickerPanel;
    pg.clear();
    pg.fillStyle(0x03041a, 0.85);
    pg.fillRoundedRect(px, py + 6, pw, ph, 18);
    pg.fillStyle(0x0d0f2e, 0.98);
    pg.fillRoundedRect(px, py, pw, ph, 18);
    pg.lineStyle(2, 0x9a6bff, 0.9);
    pg.strokeRoundedRect(px, py, pw, ph, 18);
    pg.lineStyle(1, 0x2ee6ff, 0.35);
    pg.strokeRoundedRect(px + 5, py + 5, pw - 10, ph - 10, 14);
    pg.lineStyle(1.5, 0xffffff, 0.14);
    pg.strokeRoundedRect(px + 4, py + 4, pw - 8, 28, 12);

    this.pickerTitle.setPosition(px + 16, py + 23);
    const cs = 28;
    this.pickerCloseBg.setPosition(px + pw - 14 - cs / 2, py + 23).setDisplaySize(cs, cs);
    this.pickerCloseIcon.setPosition(px + pw - 14 - cs / 2, py + 23).setDisplaySize(cs * 0.56, cs * 0.56);

    for (const c of this.pickerCards) c.container.destroy(true);
    this.pickerCards = [];

    const gridX = px + pad;
    const gridY = py + headerH + pad;
    BALLS.forEach((def, i) => {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const x = gridX + cw / 2 + c * (cw + gap);
      const y = gridY + ch / 2 + r * (ch + gap);
      this.buildBallCard(def, x, y, cw, ch);
    });
  }

  buildBallCard(def, x, y, cw, ch) {
    const container = this.add.container(x, y);
    this.pickerRoot.add(container);
    const g = this.add.graphics();
    container.add(g);

    const pvD = Math.min(ch - 20, 64);
    const img = this.add.image(-cw / 2 + 10 + pvD / 2, 2, `ball-${def.id}`).setDisplaySize(pvD, pvD);
    container.add(img);

    const rx = -cw / 2 + 10 + pvD + 8;
    const name = this.add
      .text(rx, -ch / 2 + 16, def.name, { fontFamily: SANS, fontSize: '10px', fontStyle: '800', color: '#ffffff' })
      .setOrigin(0, 0.5);
    if (name.width > cw - (rx + cw / 2) - 6) name.setFontSize(8);
    container.add(name);

    ['SPEED', 'BOUNCE'].forEach((label, i) => {
      const ly = -ch / 2 + 35 + i * 17;
      const t = this.add
        .text(rx, ly, label, { fontFamily: SANS, fontSize: '7px', fontStyle: '800', color: '#8fa2ff' })
        .setOrigin(0, 0.5);
      container.add(t);
    });

    const zone = this.add.zone(0, 0, cw, ch).setInteractive({ useHandCursor: true }).setDepth(470);
    container.add(zone);
    zone.on('pointerup', () => this.selectBall(def.id));

    const card = { def, container, g, cw, ch };
    this.drawBallCard(card);
    this.pickerCards.push(card);
  }

  drawBallCard(card) {
    const { def, g, cw, ch } = card;
    const selected = def.id === this.ballId;
    const col = def.glow ?? 0x2ee6ff;
    g.clear();
    g.fillStyle(0x03041a, 0.85);
    g.fillRoundedRect(-cw / 2, -ch / 2 + 4, cw, ch, 12);
    g.fillStyle(0x0a0c28, selected ? 0.98 : 0.82);
    g.fillRoundedRect(-cw / 2, -ch / 2, cw, ch, 12);
    if (selected) {
      g.fillStyle(col, 0.14);
      g.fillRoundedRect(-cw / 2 + 3, -ch / 2 + 3, cw - 6, ch - 6, 9);
    }
    g.lineStyle(selected ? 2.5 : 1.5, selected ? col : 0x4a4f8c, selected ? 1 : 0.9);
    g.strokeRoundedRect(-cw / 2, -ch / 2, cw, ch, 12);
    g.lineStyle(1, 0xffffff, 0.1);
    g.strokeRoundedRect(-cw / 2 + 3, -ch / 2 + 3, cw - 6, 14, 7);

    const pvD = Math.min(ch - 20, 64);
    const rx = -cw / 2 + 10 + pvD + 8;
    const bw = Math.max(20, cw / 2 + rx - 12);
    const stats = [
      [def.stats.speed, 0x2ee6ff],
      [def.stats.bounce, 0xff3fb4]
    ];
    stats.forEach((s, i) => {
      const by = -ch / 2 + 41 + i * 17;
      g.fillStyle(0x1c2250, 1);
      g.fillRoundedRect(rx, by, bw, 5, 2.5);
      g.fillStyle(s[1], 1);
      g.fillRoundedRect(rx, by, Math.max(4, bw * s[0]), 5, 2.5);
    });
  }

  openBallPicker() {
    if (this.pickerOpen) return;
    this.pickerOpen = true;
    this.pickerWasPaused = this.sim.paused;
    this.sim.paused = true;
    this.pickerRoot.setVisible(true);
    this.pickerBlocker.input.enabled = true;
    this.layoutBallPicker();
    haptic('tick');
  }

  closeBallPicker() {
    if (!this.pickerOpen) return;
    this.pickerOpen = false;
    this.pickerRoot.setVisible(false);
    this.pickerBlocker.input.enabled = false;
    this.sim.paused = this.pickerWasPaused || this.userPaused || this.state !== 'play';
  }

  toggleBallPicker() {
    if (this.pickerOpen) this.closeBallPicker();
    else this.openBallPicker();
  }

  selectBall(id) {
    this.ballId = id;
    this.ball = getBall(id);
    saveBallId(id);
    this.sim.setBall(this.ball);
    this.applyBallLook();
    for (const c of this.pickerCards) this.drawBallCard(c);
    this.closeBallPicker();
    haptic('impact');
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
    this.keyB = this.input.keyboard.addKey('B');
    this.keyN = this.input.keyboard.addKey('N');
    this.keyShift = this.input.keyboard.addKey('SHIFT');
    this.input.keyboard.addCapture('SPACE,UP,DOWN,LEFT,RIGHT');
  }

  onResize(gameSize) {
    const w = gameSize.width;
    const h = gameSize.height;
    this.cameras.resize(w, h);

    const lay = computeLayout(w, h);
    this.lay = lay;
    this.hud.layout(lay);
    this.layoutMissionText();

    // The table is two screens high: fit its width to the play area and let
    // the camera scroll along its length following the ball.
    this.baseZoom = lay.rotation ? lay.area.h / TABLE.W : lay.area.w / TABLE.W;
    this.camSpan = lay.rotation ? lay.area.w : lay.area.h;
    this.zoomFactor = 1;
    this.applyZoom();
    this.camY = null;
    this.updateCamera(0);

    this.layoutControls(lay);
    this.layoutTiltUi(lay);
    this.layoutOverlays(lay);
    if (this.pickerOpen) this.layoutBallPicker();
    if (this.audioPanelOpen) this.layoutAudioPanel();
    if (this.state === 'attract' && this.startPanel) this.layoutStartScreen();
  }

  applyZoom() {
    if (!this.tableRoot || !this.baseZoom || !this.camSpan) return;
    const z = this.baseZoom * this.zoomFactor;
    this.zoom = z;
    this.tableRoot.setScale(z);
    this.viewHalf = Math.min(TABLE.H / 2, this.camSpan / 2 / z);
  }

  // The lowest live ball is the one nearest the drain, so the camera and
  // effect callouts focus on it while a multiball is running.
  focusBall() {
    const balls = (this.sim && this.sim.balls) || [];
    let best = null;
    for (const b of balls) {
      if (!b.active) continue;
      if (!best || b.y > best.y) best = b;
    }
    if (best) return best;
    return (this.sim && this.sim.ball) || null;
  }

  // Scrolls the table so the camera sits ahead of the focus ball along its
  // direction of travel (with a downward bias so the flippers scroll into view
  // early). It follows faster at speed, zooms out when the ball is very fast
  // or several multiball balls are spread apart, and never lets the focus ball
  // leave the visible play area.
  updateCamera(dt) {
    if (!this.lay) return;
    const area = this.lay.area;
    const live = this.sim && this.sim.balls ? this.sim.balls.filter((b) => b.active) : [];
    const b = this.focusBall();
    const playing = this.state === 'play' && !!b && b.active;
    const speed = playing ? Math.hypot(b.vx, b.vy) : 0;

    // Dynamic zoom: pull back as the ball speeds up, ease back in when slow.
    let zoomTarget = 1;
    if (playing) {
      const fast = Phaser.Math.Clamp((speed - 550) / 1350, 0, 1);
      zoomTarget = 1 - fast * 0.42;
    }
    let spanMin = 0;
    let spanMax = 0;
    if (playing && live.length > 1) {
      spanMin = Infinity;
      spanMax = -Infinity;
      for (const ball of live) {
        if (ball.y < spanMin) spanMin = ball.y;
        if (ball.y > spanMax) spanMax = ball.y;
      }
      // Pull back so every live multiball stays in the vertical frame.
      const span = spanMax - spanMin + 280;
      const viewAtFit = this.camSpan / this.baseZoom;
      const fitFactor = Phaser.Math.Clamp(viewAtFit / Math.max(1, span), 0.5, 1);
      zoomTarget = Math.min(zoomTarget, fitFactor);
    }
    if (dt > 0) {
      const zoomRate = zoomTarget < this.zoomFactor ? 9 : 3.2;
      this.zoomFactor += (zoomTarget - this.zoomFactor) * (1 - Math.exp(-dt * zoomRate));
    }
    this.applyZoom();

    const viewHalf = this.viewHalf;
    const minY = viewHalf;
    const maxY = TABLE.H - viewHalf;
    let target = TABLE.H - viewHalf;
    if (this.state === 'attract') {
      if (minY >= maxY) target = TABLE.H / 2;
      else target = minY + (0.5 + 0.5 * Math.sin((this.attractPhase || 0) * 0.45)) * (maxY - minY);
    } else if (playing) {
      if (live.length > 1) {
        target = (spanMin + spanMax) / 2 + Phaser.Math.Clamp(b.vy * 0.15, -80, 100);
      } else {
        const lead = 60 + Phaser.Math.Clamp(b.vy * 0.55, -260, 520);
        target = b.y + lead;

        // When the ball is moving very fast, favour a camera position that
        // frames the flippers as well as the ball whenever both can fit.
        const flipperY = TABLE.flippers.L.py;
        if (speed > 800 && b.y < flipperY) {
          const m = Math.min(70, viewHalf * 0.2);
          const lo = Math.max(b.y + m - viewHalf, flipperY + m - viewHalf, minY);
          const hi = Math.min(b.y - m + viewHalf, flipperY - m + viewHalf, maxY);
          if (lo <= hi) target = Phaser.Math.Clamp(target, lo, hi);
        }
      }
    }
    if (minY >= maxY) target = TABLE.H / 2;
    else target = Phaser.Math.Clamp(target, minY, maxY);

    if (this.camY === null || this.camY === undefined) this.camY = target;
    else {
      const follow = this.state === 'attract' ? 5.5 : 12 + Math.min(10, speed / 260);
      this.camY += (target - this.camY) * (1 - Math.exp(-dt * follow));
    }

    // Hard guarantee: the focus ball stays inside the visible band, with a
    // safety margin wherever the table bounds allow one.
    if (playing) {
      const safety = Math.min(60, viewHalf * 0.22);
      const lo = Math.max(minY, b.y + safety - viewHalf);
      const hi = Math.min(maxY, b.y - safety + viewHalf);
      if (lo <= hi) {
        this.camY = Phaser.Math.Clamp(this.camY, lo, hi);
      } else {
        const lo2 = Math.max(minY, b.y - viewHalf + 6);
        const hi2 = Math.min(maxY, b.y + viewHalf - 6);
        if (lo2 <= hi2) this.camY = Phaser.Math.Clamp(this.camY, lo2, hi2);
      }
    }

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
    pg.fillStyle(0x03041a, 0.85);
    pg.fillRoundedRect(px, py + 8, pw, ph, 22);
    pg.fillStyle(0x0d0f2e, 0.97);
    pg.fillRoundedRect(px, py, pw, ph, 22);
    pg.lineStyle(3, 0xff3fb4, 1);
    pg.strokeRoundedRect(px, py, pw, ph, 22);
    pg.lineStyle(1.5, 0x2ee6ff, 0.8);
    pg.strokeRoundedRect(px + 7, py + 7, pw - 14, ph - 14, 16);
    pg.lineStyle(2, 0xffffff, 0.14);
    pg.strokeRoundedRect(px + 10, py + 10, pw - 20, 24, 12);

    const hasHigh = !!this.initialsEntry;
    const entering = hasHigh && !this.initialsEntry.saved;
    const saved = hasHigh && this.initialsEntry.saved;
    const baseK = Math.min(1, pw / 380, ph / 420);

    const buildRows = (kk) => {
      const ratio = baseK > 0 ? kk / baseK : 1;
      const s = {
        titleSize: Math.max(16, Math.round(36 * kk)),
        scoreSize: Math.max(22, Math.round(46 * kk)),
        smallSize: Math.max(9, Math.round(13 * kk)),
        labelSize: Math.max(9, Math.round(12 * kk)),
        newSize: Math.max(12, Math.round(18 * kk)),
        hintSize: Math.max(9, Math.round(13 * kk)),
        saveSize: Math.max(11, Math.round(15 * kk)),
        slotH: Math.round(Math.max(26, 46 * kk)),
        arrowSize: Math.round(Math.max(18, 26 * kk)),
        saveH: Math.round(Math.max(24, 34 * kk)),
        btnW: Math.min(240, pw * 0.72) * ratio,
        btnH: 0
      };
      s.btnH = Math.max(20, Math.round(s.btnW * 0.3));
      const rows = [];
      const push = (kind, h, gap) => rows.push({ kind, h, gap });
      push('title', s.titleSize * 1.1, 0);
      push('caption', s.smallSize * 1.25, kk * 8);
      push('score', s.scoreSize * 1.05, kk * 2);
      if (hasHigh) push('new', s.newSize * 1.2, kk * 10);
      if (entering) {
        push('label', s.labelSize * 1.3, kk * 8);
        push('up', s.arrowSize, kk * 8);
        push('slots', s.slotH, kk * 2);
        push('down', s.arrowSize, kk * 2);
        push('save', s.saveH, kk * 12);
      } else if (saved) {
        push('saved', s.smallSize * 1.3, kk * 10);
        push('play', s.btnH, kk * 10);
      } else {
        push('play', s.btnH, kk * 14);
      }
      push('hint', s.hintSize * 1.3, kk * 12);
      let total = 0;
      for (const r of rows) total += r.gap + r.h;
      return { s, rows, total };
    };

    let built = buildRows(baseK);
    if (built.total > ph - 12) {
      const fit = Math.max(0.5, (ph - 12) / built.total);
      built = buildRows(baseK * fit);
    }
    const { s, rows, total } = built;
    const pos = {};
    let cursor = py + Math.max(6, (ph - total) / 2);
    for (const r of rows) {
      cursor += r.gap;
      pos[r.kind] = cursor + r.h / 2;
      cursor += r.h;
    }

    this.overTitle.setFontSize(s.titleSize).setPosition(cx, pos.title);
    this.overCaption.setFontSize(s.smallSize).setPosition(cx, pos.caption);
    this.overScore.setFontSize(s.scoreSize).setPosition(cx, pos.score);
    this.overNewHigh
      .setVisible(hasHigh)
      .setFontSize(s.newSize)
      .setPosition(cx, hasHigh ? pos.new : pos.score);
    this.overInitialsLabel
      .setVisible(entering)
      .setFontSize(s.labelSize)
      .setPosition(cx, entering ? pos.label : pos.score);

    // three-letter initials slots with up/down arrow chips
    const slotGap = Math.round(Math.max(10, 16 * baseK));
    const slotX = [cx - (s.slotH * 1.05 + slotGap), cx, cx + (s.slotH * 1.05 + slotGap)];
    const slotY = entering ? pos.slots : pos.score;
    const slotW = Math.round(s.slotH * 1.05);
    for (let i = 0; i < 3; i++) {
      const letter = this.overLetters[i];
      const active = entering && this.initialsEntry.slot === i;
      const ch = entering ? this.initialsEntry.letters[i] || 'A' : 'A';
      letter
        .setVisible(entering)
        .setText(ch)
        .setFontSize(Math.round(s.slotH * 0.64))
        .setColor(active ? '#2ee6ff' : '#dfe4ff')
        .setPosition(slotX[i], slotY);
      const up = this.overLetterUp[i];
      const down = this.overLetterDown[i];
      for (const a of [up, down]) {
        a.chip.setVisible(entering);
        a.icon.setVisible(entering);
        if (a.chip.input) a.chip.input.enabled = entering;
      }
      if (entering) {
        up.chip.setDisplaySize(s.arrowSize, s.arrowSize).setPosition(slotX[i], pos.up);
        up.icon.setDisplaySize(s.arrowSize * 0.56, s.arrowSize * 0.56).setPosition(slotX[i], pos.up);
        down.chip.setDisplaySize(s.arrowSize, s.arrowSize).setPosition(slotX[i], pos.down);
        down.icon.setDisplaySize(s.arrowSize * 0.56, s.arrowSize * 0.56).setPosition(slotX[i], pos.down);

        const x0 = slotX[i] - slotW / 2;
        const y0 = slotY - s.slotH / 2;
        pg.fillStyle(0x03041a, 0.9);
        pg.fillRoundedRect(x0, y0, slotW, s.slotH, 8);
        pg.fillStyle(0x121743, 0.95);
        pg.fillRoundedRect(x0 + 2, y0 + 2, slotW - 4, s.slotH - 4, 6);
        pg.lineStyle(active ? 2.5 : 1.5, active ? 0x2ee6ff : 0x6a70b8, 1);
        pg.strokeRoundedRect(x0, y0, slotW, s.slotH, 8);
      }
    }

    // SAVE SCORE button while entering initials
    if (entering) {
      const sw = Math.min(230, pw * 0.66);
      const sx = cx - sw / 2;
      const sy = pos.save - s.saveH / 2;
      pg.fillStyle(0x03041a, 0.85);
      pg.fillRoundedRect(sx, sy + 3, sw, s.saveH, s.saveH / 2);
      pg.fillStyle(0x123347, 0.96);
      pg.fillRoundedRect(sx, sy, sw, s.saveH, s.saveH / 2);
      pg.lineStyle(2, 0x2ee6ff, 0.95);
      pg.strokeRoundedRect(sx, sy, sw, s.saveH, s.saveH / 2);
      this.overSaveText.setVisible(true).setFontSize(s.saveSize).setPosition(cx, pos.save);
      this.overSaveZone.setVisible(true).setPosition(cx, pos.save).setSize(sw, s.saveH);
      if (this.overSaveZone.input && this.overSaveZone.input.hitArea) {
        this.overSaveZone.input.hitArea.setSize(sw, s.saveH);
      }
      if (this.overSaveZone.input) this.overSaveZone.input.enabled = true;
    } else {
      this.overSaveText.setVisible(false);
      this.overSaveZone.setVisible(false);
      if (this.overSaveZone.input) this.overSaveZone.input.enabled = false;
    }

    this.overSavedText
      .setVisible(saved)
      .setFontSize(s.smallSize)
      .setPosition(cx, saved ? pos.saved : pos.score);

    // Play Again button when not entering initials (or after saving)
    const showPlay = !entering;
    this.overBtn.setVisible(showPlay);
    this.overBtnIcon.setVisible(showPlay);
    this.overBtnText.setVisible(showPlay);
    if (showPlay) {
      const btnY = pos.play;
      const btnW = s.btnW;
      const btnH = s.btnH;
      this.overBtn.setPosition(cx, btnY).setDisplaySize(btnW, btnH);
      const iconSize = btnH * 0.62;
      this.overBtnIcon.setDisplaySize(iconSize, iconSize);
      const textSize = Math.round(Math.min(22, Math.max(12, btnH * 0.6)));
      this.overBtnText.setFontSize(textSize);
      const textW = this.overBtnText.width;
      const totalW = iconSize + 10 + textW;
      this.overBtnIcon.setPosition(cx - totalW / 2 + iconSize / 2, btnY);
      this.overBtnText.setPosition(cx - totalW / 2 + iconSize + 10, btnY);
    }

    this.overHint
      .setFontSize(s.hintSize)
      .setText(
        entering
          ? COARSE
            ? 'TAP THE ARROWS TO SET INITIALS'
            : '↑ ↓ LETTERS · ← → SLOT · ENTER SAVES'
          : COARSE
            ? 'Tap Play Again for the start screen'
            : 'Press Space or R for the start screen'
      )
      .setPosition(cx, pos.hint);

    this.pauseText.setPosition(cx, cy);
    this.banner.setPosition(cx, cy - 10);
  }

  update(time, delta) {
    const dt = Math.min(delta, 50) / 1000;
    updateDecalAnimations(this, delta);
    if (this.hud) this.hud.update(time, dt);

    if (this.audioPanelOpen) {
      if (Phaser.Input.Keyboard.JustDown(this.keyEsc)) this.closeAudioPanel();
      this.renderWorld(time, dt);
      return;
    }

    if (Phaser.Input.Keyboard.JustDown(this.keyM)) {
      this.openMaker();
      return;
    }

    if (Phaser.Input.Keyboard.JustDown(this.keyT)) {
      this.toggleOrientation();
    }

    if (Phaser.Input.Keyboard.JustDown(this.keyB)) {
      this.toggleBallPicker();
    }

    if (this.pickerOpen) {
      if (Phaser.Input.Keyboard.JustDown(this.keyEsc)) this.closeBallPicker();
      this.renderWorld(time, dt);
      return;
    }

    if (this.state === 'attract') {
      const pad = this.readGamepad();
      if (
        Phaser.Input.Keyboard.JustDown(this.keyEnter) ||
        Phaser.Input.Keyboard.JustDown(this.cursors.space) ||
        (pad.a && !this.padPrev.a)
      ) {
        this.padPrev.a = pad.a;
        this.padPrev.y = pad.y;
        this.startGame();
        return;
      }
      this.padPrev.a = pad.a;
      this.padPrev.y = pad.y;
      this.updateStartScreen(time, dt);
      this.updateAttractTable(time);
      this.renderWorld(time, dt);
      return;
    }

    if (this.state === 'gameover') {
      const pad = this.readGamepad();
      const confirmKey =
        Phaser.Input.Keyboard.JustDown(this.cursors.space) ||
        Phaser.Input.Keyboard.JustDown(this.keyEnter) ||
        Phaser.Input.Keyboard.JustDown(this.keyR) ||
        (pad.a && !this.padPrev.a);
      if (this.initialsEntry && !this.initialsEntry.saved) {
        if (Phaser.Input.Keyboard.JustDown(this.cursors.left)) this.moveInitialSlot(-1);
        if (Phaser.Input.Keyboard.JustDown(this.cursors.right)) this.moveInitialSlot(1);
        if (Phaser.Input.Keyboard.JustDown(this.cursors.up)) this.changeInitial(this.initialsEntry.slot, 1);
        if (Phaser.Input.Keyboard.JustDown(this.cursors.down)) this.changeInitial(this.initialsEntry.slot, -1);
        if (confirmKey) this.saveInitials();
      } else if (confirmKey) {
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
    if (this.tiltFlash > 0) this.tiltFlash = Math.max(0, this.tiltFlash - dt * 1.8);
    if (!this.tilted && this.tiltMeter > 0) {
      this.tiltMeter = Math.max(0, this.tiltMeter - dt * 0.16);
      if (this.tiltMeter < 0.62) this.tiltWarned = false;
    }
    if (this.tilted && this.tiltMeter > 0) {
      // keep the meter full while tilted so the bar reads as maxed out
      this.tiltMeter = 1;
    }

    // Nudge: N (alternating sides) or Shift + Left/Right; touch buttons and
    // gamepad Y go through nudgeTable too.
    if (!this.tilted) {
      if (Phaser.Input.Keyboard.JustDown(this.keyN)) this.nudgeTable(0);
      if (this.keyShift.isDown && Phaser.Input.Keyboard.JustDown(this.cursors.left)) this.nudgeTable(-1);
      if (this.keyShift.isDown && Phaser.Input.Keyboard.JustDown(this.cursors.right)) this.nudgeTable(1);
    }
    const shiftHeld = this.keyShift.isDown;

    // Gamepad: left trigger flips left, right trigger flips right, A launches
    // the ball, Y nudges the table.
    const ballInLane = this.sim.balls.some((b) => b.active && b.inLane);
    const pad = this.readGamepad();
    if (pad.a && !this.padPrev.a && ballInLane && !this.tilted) {
      this.sim.plunger = Math.max(this.sim.plunger, 0.92);
      haptic('tick');
    }
    if (pad.y && !this.padPrev.y) this.nudgeTable(0);
    this.padPrev.a = pad.a;
    this.padPrev.y = pad.y;

    // One set of intentions: keys, side buttons, gamepad and the joystick.
    // A tilt cuts both flippers and the plunger off until the ball drains.
    const left =
      !this.tilted &&
      ((!shiftHeld && this.cursors.left.isDown) || this.keyA.isDown || this.btnHeld.left || this.joyHeld.left || pad.lt);
    const right =
      !this.tilted &&
      ((!shiftHeld && this.cursors.right.isDown) || this.keyD.isDown || this.btnHeld.right || this.joyHeld.right || pad.rt);
    const plunge = !this.tilted && (this.cursors.space.isDown || this.btnHeld.plunge || this.joyHeld.plunge);

    if (left && !this.prevFlip.L) playSfx('flipper');
    if (right && !this.prevFlip.R) playSfx('flipper');
    this.prevFlip.L = left;
    this.prevFlip.R = right;

    this.sim.setFlipper('L', left);
    this.sim.setFlipper('R', right);
    this.sim.plungerHeld = plunge && ballInLane;

    this.sim.update(dt * (SPEED_SCALES[this.gameSpeed] || 1));
    if (this.sim.plungerReleased) {
      this.sim.plungerReleased = false;
      playSfx('plunger');
      if (this.hud) this.hud.ballLaunched();
    }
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
    this.nudgeTable(0);
  }

  // One nudge: a sideways kick, a table jolt, and a step up the tilt meter.
  // Two nudges inside the meter's drain window flash TILT WARNING; a third
  // before it drains triggers TILT and cuts off the flippers and plunger for
  // the rest of the ball.
  nudgeTable(side = 0) {
    if (this.state !== 'play' || this.userPaused || this.tilted) return;
    if (this.tiltCooldown > 0) return;
    this.tiltCooldown = 0.22;
    const dir = side === 0 ? (this.nudgeFlip = -(this.nudgeFlip || 1)) : side < 0 ? -1 : 1;
    this.sim.nudge(dir);
    this.tiltVel += dir * 0.8;
    this.addShake(2.4, 0.22);
    haptic('impact');
    playSynth({ pitch: 190, wave: 'triangle', decay: 0.07, sweep: 60, noise: 0.08 }, 0.55);
    this.tiltMeter = Math.min(1, this.tiltMeter + 0.34);
    if (this.tiltMeter >= 0.999) {
      this.triggerTilt();
    } else if (this.tiltMeter >= 0.66 && !this.tiltWarned) {
      this.tiltWarned = true;
      this.tiltFlash = 1;
      this.showBanner('TILT WARNING');
      playSynth({ pitch: 880, wave: 'square', decay: 0.16, sweep: 220, noise: 0.02 }, 0.7);
      haptic('bumper');
    }
  }

  triggerTilt() {
    this.tilted = true;
    this.tiltMeter = 1;
    this.tiltFlash = 1;
    this.showBanner('TILT');
    playSynth({ pitch: 150, wave: 'sawtooth', decay: 0.5, sweep: -70, noise: 0.22 }, 0.95);
    try {
      setTimeout(() => {
        if (this.scene && this.scene.isActive && this.scene.isActive()) {
          playSynth({ pitch: 112, wave: 'square', decay: 0.42, sweep: -40, noise: 0.25 }, 0.9);
        }
      }, 170);
    } catch (e) {
      // ignore
    }
    haptic('drain');
    this.btnHeld.left = false;
    this.btnHeld.right = false;
    this.btnHeld.plunge = false;
    if (this.joyHeld) this.releaseJoystick();
    this.prevFlip = { L: false, R: false };
    if (this.sim) {
      this.sim.setFlipper('L', false);
      this.sim.setFlipper('R', false);
      this.sim.plungerHeld = false;
    }
    this.addShake(3.6, 0.3);
    playSfx('drain');
  }

  resetTilt() {
    this.tiltMeter = 0;
    this.tiltWarned = false;
    this.tilted = false;
    this.tiltCooldown = 0;
    this.tiltFlash = 0;
  }

  // ---------- presentation effects ----------

  addShake(px, dur = 0.2) {
    if (px <= 0) return;
    if (this.shakeT > 0) {
      const remain = this.shakeAmp * (this.shakeT / Math.max(0.05, this.shakeDur));
      if (px < remain) return;
    }
    this.shakeAmp = px;
    this.shakeT = dur;
    this.shakeDur = Math.max(0.05, dur);
  }

  startLightShow(kind = 'jackpot') {
    const start = kind === 'start';
    let offset = 0;
    const bulbs = this.chaseBulbs;
    if (bulbs && bulbs.length) {
      if (start) {
        // Begin near the launch lane so the chase is on screen from the start.
        let bestD = Infinity;
        for (let i = 0; i < bulbs.length; i++) {
          const d = Math.abs(bulbs[i].x - 512) + Math.abs(bulbs[i].y - 1880) * 0.5;
          if (d < bestD) {
            bestD = d;
            offset = i;
          }
        }
      } else {
        const cy = this.camY ?? TABLE.H / 2;
        const half = this.viewHalf ?? TABLE.H / 2;
        let bestD = Infinity;
        for (let i = 0; i < bulbs.length; i++) {
          const b = bulbs[i];
          const out = b.y >= cy - half && b.y <= cy + half ? 0 : 1000;
          const d = out + Math.abs(b.y - cy);
          if (d < bestD) {
            bestD = d;
            offset = i;
          }
        }
      }
    }
    this.lightShow = {
      kind,
      t: 0,
      dur: start ? 2.4 : 2.1,
      speed: start ? 24 : 34,
      offset
    };
  }

  triggerJackpot() {
    if (this.jackpotCooldown > 0 || this.state !== 'play') return;
    this.jackpotCooldown = 3;
    this.startLightShow('jackpot');
    this.addShake(5.5, 0.45);
    this.showBanner('JACKPOT!');
    haptic('bumper');
    const b = this.focusBall();
    if (b && b.active) this.spawnSparks(b.x, b.y, 0xfff3b0, 18, 560);
    const cy = this.camY ?? TABLE.H / 2;
    const half = this.viewHalf ?? TABLE.H / 2;
    for (const view of this.blockViews) {
      const bk = view.block;
      const shape = bk.type === 'custom' ? bk.shape : isBumperBlock(bk) ? 'bumper' : bk.type;
      if (shape !== 'bumper') continue;
      if (bk.y < cy - half - 60 || bk.y > cy + half + 60) continue;
      this.spawnSparks(bk.x, bk.y, bk.color ?? 0x2ee6ff, 7, 420);
    }
  }

  spawnSparks(x, y, color = 0xfff3b0, count = 10, speed = 420) {
    if (!this.sparks) this.sparks = [];
    const cap = 90;
    for (let i = 0; i < count && this.sparks.length < cap; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.35 + Math.random() * 0.85);
      this.sparks.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - speed * 0.15,
        life: 1,
        decay: 1.6 + Math.random() * 1.6,
        size: 1.4 + Math.random() * 2.2,
        color: Math.random() < 0.35 ? 0xffffff : color
      });
    }
  }

  updateSparks(dt) {
    const g = this.sparkGfx;
    if (!g) return;
    g.clear();
    if (!this.sparks.length) return;
    let w = 0;
    for (let i = 0; i < this.sparks.length; i++) {
      const p = this.sparks[i];
      p.life -= dt * p.decay;
      if (p.life <= 0) continue;
      p.vy += 640 * dt;
      const drag = Math.max(0, 1 - dt * 1.4);
      p.vx *= drag;
      p.vy *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      this.sparks[w++] = p;
      const a = Math.min(1, p.life * 1.5);
      g.fillStyle(p.color, a * 0.28);
      g.fillCircle(p.x, p.y, p.size * 2.2);
      g.fillStyle(p.color, a * 0.9);
      g.fillCircle(p.x, p.y, p.size);
      g.fillStyle(0xffffff, a * 0.8);
      g.fillCircle(p.x, p.y, Math.max(0.6, p.size * 0.38));
    }
    this.sparks.length = w;
  }

  drawLightShow(dt) {
    const g = this.lightShowGfx;
    if (!g) return;
    g.clear();
    if (!this.lightShow) return;
    const ls = this.lightShow;
    ls.t += dt;
    if (ls.t >= ls.dur) {
      this.lightShow = null;
      return;
    }
    const bulbs = this.chaseBulbs;
    if (!bulbs || !bulbs.length) return;
    const n = bulbs.length;
    const fade = Math.min(1, (ls.dur - ls.t) / 0.45) * Math.min(1, ls.t / 0.12);
    const colors = [0x2ee6ff, 0xff3fb4, 0xffb31f];
    const drawChase = (head, count, dir, bright, colorOffset) => {
      for (let i = 0; i < n; i++) {
        const dist = dir > 0 ? ((head - i) % n + n) % n : ((i - head) % n + n) % n;
        if (dist >= count) continue;
        const p = 1 - dist / count;
        const inten = p * p * fade * bright;
        if (inten < 0.03) continue;
        const pos = bulbs[i];
        const col = colors[(i + colorOffset) % 3];
        g.fillStyle(col, 0.16 * inten);
        g.fillCircle(pos.x, pos.y, 12 + 10 * p);
        g.fillStyle(col, 0.55 * inten);
        g.fillCircle(pos.x, pos.y, 4.5 + 2 * p);
        g.fillStyle(0xffffff, 0.7 * inten * p);
        g.fillCircle(pos.x, pos.y, 1.5 + 1.4 * p);
      }
    };
    drawChase(ls.offset + ls.t * ls.speed, 14, 1, 1, 0);
    if (ls.kind === 'jackpot') {
      drawChase(ls.offset + n - ls.t * ls.speed * 0.8, 10, -1, 0.8, 1);
    }
  }

  drawPlayfieldFx(time, top, bottom) {
    const g = this.bgFxGfx;
    if (!g) return;
    g.clear();
    if (!this.bgOrbs || !this.dust) return;

    // drifting coloured ambient light pools
    const t = time * 0.001;
    for (const o of this.bgOrbs) {
      o.img.x = o.x + Math.sin(t * 0.35 + o.phase) * 36;
      o.img.y = o.y + Math.cos(t * 0.28 + o.phase * 1.3) * 44;
      o.img.setAlpha(0.075 + 0.045 * (0.5 + 0.5 * Math.sin(t * 0.9 + o.phase)));
    }

    // glass sheen sweeping slowly across the playfield
    const sweepSpan = this.viewHalf ? this.viewHalf * 2 + 160 : TABLE.H;
    const sweep = top + 80 + ((time * 0.085) % (sweepSpan + 720)) - 360;
    g.fillStyle(0xbfe9ff, 0.034);
    g.fillTriangle(120, sweep + 240, 230, sweep + 240, 410, sweep - 240);
    g.fillTriangle(120, sweep + 240, 410, sweep - 240, 300, sweep - 240);
    g.fillStyle(0xffffff, 0.03);
    g.fillTriangle(200, sweep + 200, 260, sweep + 200, 395, sweep - 160);
    g.fillTriangle(200, sweep + 200, 395, sweep - 160, 335, sweep - 160);

    // parallax dust motes floating over the playfield
    const camY = this.camY ?? TABLE.H / 2;
    const half = this.viewHalf ?? TABLE.H / 2;
    const topBase = camY - half - 60;
    const dustSpan = half * 2 + 120;
    for (const m of this.dust) {
      let rel = m.y - camY * m.p - time * 0.001 * m.speed;
      rel = ((rel % dustSpan) + dustSpan) % dustSpan;
      const yy = topBase + rel;
      const xx = m.x + Math.sin(time * 0.0007 + m.phase) * 16;
      const tw = 0.5 + 0.5 * Math.sin(time * 0.0035 + m.phase);
      g.fillStyle(m.color, 0.1 + tw * 0.22);
      g.fillCircle(xx, yy, m.size);
    }

    // reflections of the glowing playfield elements on the glass
    if (!this.layout || !this.sim) return;
    const rt = this.sim.rt;
    for (let i = 0; i < this.layout.blocks.length; i++) {
      const b = this.layout.blocks[i];
      if (b.y < top - 40 || b.y > bottom + 260) continue;
      const r = rt[i];
      const shape = b.type === 'custom' ? b.shape : isBumperBlock(b) ? 'bumper' : isLightBlock(b) ? 'light' : b.type;
      const flash = r ? r.flash : 0;
      let col = 0x2ee6ff;
      let w = 0;
      let yOff = 16;
      let strength = 0;
      if (shape === 'bumper') {
        col = b.color ?? 0x2ee6ff;
        const rad = b.type === 'custom' ? (b.size ?? 30) : (b.r ?? 30);
        w = rad * 1.25;
        yOff = rad * 0.7;
        strength = 0.11 + flash * 0.55;
      } else if (shape === 'light') {
        col = b.color ?? 0xffb31f;
        w = isImageLight(b) ? Math.max(18, imageLightSize(b).w * 0.8) : (b.size ?? 10) * 2.6;
        yOff = 12;
        strength = 0.07 + flash * 0.45;
      } else if (shape === 'rollover') {
        col = b.color ?? 0x9a6bff;
        w = 30;
        yOff = 16;
        strength = (r && r.lit ? 0.13 : 0.04) + flash * 0.35;
      } else if (shape === 'sling') {
        col = b.color ?? 0xff3fb4;
        w = 46;
        yOff = 26;
        strength = 0.05 + flash * 0.4;
      } else if (shape === 'targets' || shape === 'target') {
        col = b.color ?? 0xffb31f;
        w = 26;
        yOff = 18;
        strength = 0.04 + flash * 0.35;
      } else if (shape === 'targetDrop') {
        col = b.color ?? 0xff5a5a;
        w = 26;
        yOff = 18;
        strength = 0.04 + flash * 0.35;
      } else if (shape === 'spinner') {
        col = b.color ?? 0x4dffb8;
        w = 22;
        yOff = 18;
        strength = 0.04 + flash * 0.3;
      }
      if (strength < 0.025) continue;
      for (let k = 0; k < 4; k++) {
        const a = strength * (0.46 - k * 0.1) * (1 - k * 0.14);
        if (a <= 0.008) break;
        const ww = Math.max(4, w * (1 - k * 0.18));
        g.fillStyle(col, a);
        g.fillRoundedRect(b.x - ww / 2, b.y + yOff + k * 9, ww, 4, 2);
      }
    }
  }

  renderWorld(time, dt) {
    const sim = this.sim;

    // Smooth damped table tilt (spring-damper) settling back to level.
    if (this.tiltOffset !== 0 || this.tiltVel !== 0) {
      const springK = 130;
      const springD = 8.5;
      this.tiltVel += (-this.tiltOffset * springK - this.tiltVel * springD) * dt;
      this.tiltOffset += this.tiltVel * dt;
      this.tiltOffset = Math.max(-0.08, Math.min(0.08, this.tiltOffset));
      if (Math.abs(this.tiltOffset) < 0.0004 && Math.abs(this.tiltVel) < 0.002) {
        this.tiltOffset = 0;
        this.tiltVel = 0;
      }
    }
    if (this.hitShakeCooldown > 0) this.hitShakeCooldown = Math.max(0, this.hitShakeCooldown - dt);
    if (this.jackpotCooldown > 0) this.jackpotCooldown = Math.max(0, this.jackpotCooldown - dt);
    if (this.jackpotTimer > 0) {
      this.jackpotTimer -= dt;
      if (this.jackpotTimer <= 0) {
        this.jackpotTimer = 0;
        this.jackpotCombo = 0;
      }
    }
    if (this.bumperComboTimer > 0 && !sim.paused) {
      this.bumperComboTimer = Math.max(0, this.bumperComboTimer - dt);
      if (this.bumperComboTimer <= 0) this.bumperCombo = 0;
    }

    this.updateCamera(dt);
    if (this.tiltOffset !== 0) this.tableRoot.x -= this.tiltOffset * 120;
    if (this.shakeT > 0) {
      this.shakeT = Math.max(0, this.shakeT - dt);
      const p = this.shakeDur > 0 ? this.shakeT / this.shakeDur : 0;
      const amp = this.shakeAmp * p;
      if (amp > 0.02) {
        this.tableRoot.x += Math.sin(time * 0.115) * amp + Math.sin(time * 0.27 + 1.3) * amp * 0.45;
        this.tableRoot.y += Math.cos(time * 0.137 + 0.7) * amp + Math.sin(time * 0.31) * amp * 0.4;
      }
      if (this.shakeT <= 0) this.shakeAmp = 0;
    }

    const camY = this.camY ?? TABLE.H / 2;
    const halfView = this.viewHalf ?? TABLE.H / 2;
    this.drawPlayfieldFx(time, camY - halfView - 80, camY + halfView + 80);

    // blocks: hit flashes, spinner rotation, dropped targets, lit lanes
    this.syncMultiballTargets();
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
    g.fillStyle(this.plungerBase, 0.55);
    g.fillRect(laneX, headY, laneW, restTop - headY + 4);
    g.fillStyle(this.plungerLight, 1);
    g.fillRect(laneX, headY, laneW, 7);
    g.fillStyle(0xffffff, 0.8);
    g.fillRect(laneX + 2, headY + 1.5, laneW - 4, 2);
    for (let i = 1; i <= 3; i++) {
      const yy = headY + 7 + i * 5;
      if (yy < restTop + 2) {
        g.lineStyle(1.5, this.plungerDark, 0.9);
        g.lineBetween(laneX + 1, yy, laneX + laneW - 1, yy + 2);
      }
    }

    // One-way gate lever across the top of the launch lane: a ball lifts it
    // on the way out and it stops a ball dropping back to the plunger.
    const gate = LANE_GATE;
    const gateHeld = sim.balls.some(
      (ball) =>
        ball.active &&
        ball.vy < -40 &&
        ball.x > TABLE.lane.x0 - 24 &&
        ball.x < TABLE.lane.x1 + 16 &&
        ball.y > gate.y1 - 90 &&
        ball.y < gate.y1 + 160
    );
    this.gateOpen += ((gateHeld ? 1 : 0) - this.gateOpen) * Math.min(1, dt * 16);
    const hingeX = gate.x2;
    const hingeY = gate.y2;
    const gdx = gate.x1 - hingeX;
    const gdy = gate.y1 - hingeY;
    const gang = this.gateOpen * 1.85;
    const gcg = Math.cos(gang);
    const gsg = Math.sin(gang);
    const tipX = hingeX + gdx * gcg - gdy * gsg;
    const tipY = hingeY + gdx * gsg + gdy * gcg;
    g.lineStyle(8, 0x050718, 0.85);
    g.lineBetween(hingeX, hingeY, tipX, tipY);
    g.lineStyle(4, this.plungerBase, 1);
    g.lineBetween(hingeX, hingeY, tipX, tipY);
    g.lineStyle(1.5, this.plungerLight, 0.9);
    g.lineBetween(hingeX, hingeY, tipX, tipY);
    g.fillStyle(0x0a1030, 1);
    g.fillCircle(hingeX, hingeY, 5.5);
    g.lineStyle(2, this.plungerBase, 1);
    g.strokeCircle(hingeX, hingeY, 5.5);
    g.fillStyle(this.plungerLight, 1);
    g.fillCircle(tipX, tipY, 2.6);

    // attract mode: moving light chase around the dome and walls
    if (this.state === 'attract') {
      const t = this.attractPhase || 0;
      for (let k = 0; k < 16; k++) {
        const a = Math.PI + (Math.PI * k) / 15;
        const lit = Math.pow(Math.max(0, Math.sin(t * 5 - k * 0.7)), 5);
        if (lit < 0.05) continue;
        const x = 270 + Math.cos(a) * 224;
        const y = 270 + Math.sin(a) * 224;
        g.fillStyle(0x7fe8ff, lit * 0.9);
        g.fillCircle(x, y, 3 + lit * 5);
      }
      const yL = 1500 - ((t * 260) % 1150);
      const yR = 1500 - (((t * 260) + 560) % 1150);
      g.fillStyle(0xff5ad0, 0.9);
      g.fillCircle(28, yL, 6);
      g.fillStyle(0x7fe8ff, 0.9);
      g.fillCircle(498, yR, 6);
    }

    // balls: one visual set per live ball, all using the selected ball's look
    const activeBalls = sim.balls.filter((ball) => ball.active);
    const showBalls = this.state === 'play';
    let fastest = 0;
    let laneBall = null;
    for (let i = 0; i < this.ballVisuals.length; i++) {
      const v = this.ballVisuals[i];
      const ball = activeBalls[i];
      const show = showBalls && !!ball;
      v.img.setVisible(show);
      v.glow.setVisible(show);
      v.bloom.setVisible(show);
      v.reflect.setVisible(show);
      if (!show) continue;
      const spd = Math.hypot(ball.vx, ball.vy);
      if (spd > fastest) fastest = spd;
      v.img.setPosition(ball.x, ball.y);
      v.glow.setPosition(ball.x, ball.y);
      v.bloom.setPosition(ball.x, ball.y);
      v.reflect.setPosition(ball.x, ball.y + 15);
      const base = this.ballGlowBase ?? 0.42;
      let alpha = base * 0.85 + Math.min(0.3, spd / 6000);
      if (this.ball.id === 'neon') alpha += 0.12 * Math.sin(time / 140);
      v.glow.setAlpha(Math.max(0, Math.min(0.95, alpha)));
      v.bloom.setAlpha(
        Math.max(0, Math.min(0.35, 0.08 + spd / 9000 + 0.025 * Math.sin(time / 320)))
      );
      v.reflect.setAlpha(0.16 + Math.min(0.12, spd / 11000));
      if (this.ball.id === 'rainbow') {
        const col = Phaser.Display.Color.HSVToRGB(((time % 2400) / 2400 + 0.3) % 1, 0.85, 1);
        v.glow.setTint(col.color);
        v.bloom.setTint(col.color);
        v.reflect.setTint(col.color);
      }
      if (ball.inLane && !laneBall) laneBall = ball;
      if (this.ball.trail === 'spark' && spd > 140) {
        for (let k = 0; k < 2; k++) {
          this.trail.push({
            x: ball.x + (Math.random() - 0.5) * 10,
            y: ball.y + (Math.random() - 0.5) * 10,
            vx: (Math.random() - 0.5) * 50 - ball.vx * 0.04,
            vy: (Math.random() - 0.5) * 50 - ball.vy * 0.04,
            life: 1
          });
        }
        if (this.trail.length > 90) this.trail.splice(0, this.trail.length - 90);
      }
    }
    if (this.hud) {
      this.hud.setBallMotion(showBalls ? Math.min(1, fastest / 1100) : 0);
    }

    // launch hint: pulses while the ball waits in the lane
    const waiting = showBalls && !!laneBall && !this.launchedOnce;
    this.hintArrow.setVisible(waiting);
    if (waiting) {
      const pulse = 0.55 + 0.45 * Math.sin(time / 160);
      this.hintArrow.setAlpha(pulse);
      this.hintArrow.setDisplaySize(22 + pulse * 6, 22 + pulse * 6);
    }
    if (showBalls && activeBalls.some((ball) => !ball.inLane)) this.launchedOnce = true;

    // comet ball spark trail
    if (this.trail.length) {
      for (const p of this.trail) {
        p.life -= dt * 2.4;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
      this.trail = this.trail.filter((p) => p.life > 0);
      for (const p of this.trail) {
        const a = Math.max(0, Math.min(1, p.life));
        g.fillStyle(p.life > 0.55 ? 0xfff3b0 : 0xffa53d, a * 0.85);
        g.fillCircle(p.x, p.y, 1.5 + p.life * 3.5);
      }
    }

    this.drawLightShow(dt);
    this.updateSparks(dt);
    this.drawTiltUi(time);
  }

  // ---------- multiball ----------

  resetMultiballState() {
    this.multiballToken = (this.multiballToken || 0) + 1;
    this.multiballPending = 0;
    this.bumperCombo = 0;
    this.bumperComboTimer = 0;
  }

  liveBallCount() {
    if (!this.sim || !this.sim.balls) return 0;
    let n = 0;
    for (const b of this.sim.balls) {
      if (b.active) n += 1;
    }
    return n;
  }

  canStartMultiball() {
    if (this.state !== 'play' || !this.sim) return false;
    if (this.multiballPending > 0) return false;
    return this.liveBallCount() === 1;
  }

  // Drop-target banks glow while a completed bank will start multiball.
  syncMultiballTargets() {
    if (!this.sim || !this.sim.rt) return;
    const armed = this.canStartMultiball();
    const rt = this.sim.rt;
    for (let i = 0; i < rt.length; i++) {
      const r = rt[i];
      if (!r.targets) continue;
      r.multiballLit = armed && r.targets.length > 1;
    }
  }

  startMultiball() {
    if (!this.canStartMultiball()) return;
    this.bumperCombo = 0;
    this.bumperComboTimer = 0;
    this.multiballPending = 2;
    const token = ++this.multiballToken;
    this.showBanner('MULTIBALL!');
    playSfx('multiball');
    haptic('impact');
    this.launchExtraBall(token);
    this.time.delayedCall(320, () => this.launchExtraBall(token));
  }

  launchExtraBall(token) {
    if (token !== this.multiballToken || this.state !== 'play') return;
    if (this.liveBallCount() < 1) {
      this.multiballPending = 0;
      return;
    }
    const b = this.sim.spawnExtraBall();
    if (!b) {
      this.multiballPending = 0;
      return;
    }
    this.multiballPending = Math.max(0, this.multiballPending - 1);
    this.spawnSparks(b.x, b.y, 0x2ee6ff, 8, 320);
    this.refreshHud();
  }

  onBumperHit(i) {
    const b = this.layout.blocks[i];
    this.addScore(b.points, b.x, b.y - 44, b.color);
    if (this.hud) this.hud.fireBumper(i, b.color);
    this.spawnSparks(b.x, b.y, b.color ?? 0x2ee6ff, 14, 500);
    this.addShake(1.8, 0.16);
    playBlockSound(b);
    haptic('bumper');
    this.progressMission('bumper');

    // A rapid run of bumper hits starts multiball.
    if (this.bumperComboTimer > 0) this.bumperCombo += 1;
    else this.bumperCombo = 1;
    this.bumperComboTimer = BUMPER_COMBO_WINDOW;
    if (this.bumperCombo >= BUMPER_COMBO_NEEDED) {
      this.bumperCombo = 0;
      this.bumperComboTimer = 0;
      if (this.canStartMultiball()) this.startMultiball();
    }
  }

  onSlingHit(i) {
    const s = this.layout.blocks[i];
    this.addScore(s.points, s.x, s.y - 26, s.color ?? 0xff3fb4);
    if (this.hud) this.hud.fireBumper(i, s.color ?? 0xff3fb4);
    this.spawnSparks(s.x, s.y, s.color ?? 0xff3fb4, 9, 400);
    this.addShake(1.2, 0.14);
    playBlockSound(s, 0.8);
    haptic('tick');
    this.progressMission('sling');
  }

  onTargetHit(i) {
    const b = this.layout.blocks[i];
    this.onBlockScore(i, b.color ?? 0xffb31f, 'target');
    this.progressMission('target');
    const rt = this.sim.rt[i];
    if (rt.targets && rt.targets.length > 1 && rt.targets.every((t) => !t.up)) {
      if (this.canStartMultiball()) {
        // Completing a lit drop-target bank starts multiball.
        this.time.delayedCall(110, () => {
          if (this.state === 'play' && this.canStartMultiball()) this.startMultiball();
        });
      } else {
        setTimeout(() => playSfx('bonus'), 110);
        this.time.delayedCall(110, () => this.triggerJackpot());
      }
    }
  }

  onBlockScore(i, colorHex, kind, pointsOverride) {
    const b = this.layout.blocks[i];
    const points = pointsOverride ?? b.points ?? 50;
    this.addScore(points, b.x, b.y - 30, colorHex);
    if (kind === 'rollover' && this.hud) this.hud.lightLane(i);
    if (kind === 'spinner') this.playBlockSfxThrottled(i, 90, 0.8);
    else playBlockSound(b);
    if (kind === 'target') haptic('bumper');
    else haptic('tick');
    if (kind === 'spinner' || kind === 'rollover') this.progressMission(kind);
  }

  playBlockSfxThrottled(i, minMs = 80, level = 1) {
    const now = this.time ? this.time.now : 0;
    const last = this.sfxTimes.get(i) ?? -Infinity;
    if (now - last < minMs) return;
    this.sfxTimes.set(i, now);
    playBlockSound(this.layout.blocks[i], level);
  }

  onRampLoop(i) {
    const b = this.layout.blocks[i];
    if (!b) return;
    const col = b.color ?? (b.type === 'uphillL' ? 0x2ee6ff : 0xff3fb4);
    const c = uphillLoopCenter(b);
    this.addScore(b.points ?? 500, c.x, c.y - 20, col);
    this.spawnSparks(c.x, c.y, col, 16, 520);
    this.addShake(2, 0.18);
    playBlockSound(b);
    haptic('bumper');
    this.progressMission('loop');
  }

  onJumpRamp(i) {
    const b = this.layout.blocks[i];
    if (!b) return;
    const { len } = jumpRampSize(b);
    const end = localToWorld(b, [{ x: len, y: 0 }])[0];
    const col = 0xd4ebff;
    this.addScore(b.points ?? 300, end.x, end.y - 26, col);
    this.spawnSparks(end.x, end.y, col, 16, 560);
    this.addShake(1.6, 0.14);
    playBlockSound(b);
    haptic('bumper');
  }

  onJumpTargetHit(i) {
    const b = this.layout.blocks[i];
    if (!b) return;
    const p = jumpTargetParts(b);
    const c = localToWorld(b, [{ x: 0, y: p.targetY }])[0];
    const col = 0xff5a5a;
    this.addScore(b.points ?? 2500, c.x, c.y - 32, col);
    this.spawnSparks(c.x, c.y, 0xffd2b0, 18, 560);
    this.addShake(2.4, 0.2);
    playBlockSound(b);
    haptic('bumper');
  }

  onCraneRelease(i) {
    const b = this.layout.blocks[i];
    if (!b) return;
    const col = b.color ?? 0xffb31f;
    this.addScore(b.points ?? 500, b.x, b.y - 30, col);
    this.spawnSparks(b.x, b.y, col, 12, 460);
    this.addShake(1.8, 0.16);
    playBlockSound(b);
    haptic('bumper');
    this.progressMission('crane');
  }

  onBlockCollision(i, power) {
    const b = this.layout.blocks[i];
    if (!b) return;
    if (power > 600 && this.hitShakeCooldown <= 0) {
      this.hitShakeCooldown = 0.16;
      this.addShake(Math.min(4.2, (power - 500) / 200), 0.18);
    }
    const shape = b.type === 'custom' ? b.shape : b.type;
    if (
      isLightBlock(b) ||
      shape === 'wall' ||
      shape === 'guide' ||
      shape === 'ramp' ||
      shape === 'jumpRamp' ||
      shape === 'rails' ||
      shape === 'loopL' ||
      shape === 'loopR'
    ) {
      this.playBlockSfxThrottled(i, 90, Math.min(1, 0.45 + power / 1400));
    }
  }

  addScore(points, wx, wy, colorHex) {
    const mult = this.liveBallCount() > 1 ? 2 : 1;
    const awarded = Math.round(points * mult);
    this.score += awarded;
    this.hud.setScore(this.score);
    if (this.hud) this.hud.onScore(awarded);

    const color = '#' + colorHex.toString(16).padStart(6, '0');
    const t = this.add
      .text(wx, wy, `+${awarded}`, {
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

    // A fast run of scoring hits builds toward a jackpot.
    if (this.state === 'play') {
      this.jackpotCombo = this.jackpotTimer > 0 ? this.jackpotCombo + 1 : 1;
      this.jackpotTimer = 2.6;
      if (this.jackpotCombo >= 8) {
        this.jackpotCombo = 0;
        this.jackpotTimer = 0;
        if (this.jackpotCooldown <= 0) {
          playSfx('bonus');
          this.triggerJackpot();
        }
      }
    }
  }

  onDrain(_ball, remaining = 0) {
    haptic('drain');
    playSfx('drain');
    if (this.hud) {
      this.hud.ballDrained();
      this.hud.setLiveBalls(remaining);
    }
    if (remaining > 0) {
      // Other balls are still in play: multiball continues and no ball is lost.
      return;
    }
    this.resetMultiballState();
    this.addShake(2.2, 0.22);
    this.trail = [];
    this.ballsLeft -= 1;
    this.refreshHud();

    if (this.ballsLeft <= 0) {
      this.gameOver();
      return;
    }

    this.sim.paused = true;
    this.time.delayedCall(520, () => {
      if (this.state !== 'play') return;
      this.resetMultiballState();
      this.resetTilt();
      this.sim.resetBall();
      this.launchedOnce = false;
      this.refreshHud();
      this.showBanner(`BALL ${TOTAL_BALLS - this.ballsLeft + 1}`);
    });
  }

  refreshHud() {
    this.hud.setScore(this.score);
    this.hud.setBalls(this.ballsLeft, TOTAL_BALLS);
    if (this.hud.setLiveBalls) this.hud.setLiveBalls(this.liveBallCount());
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
    playSfx('gameover');
    const rank = scoreRank(this.tableId, this.score);
    this.initialsEntry = null;
    if (rank >= 0) {
      this.initialsEntry = { letters: ['A', 'A', 'A'], slot: 0, saved: false, rank };
      this.time.delayedCall(420, () => {
        if (this.state === 'gameover' && this.initialsEntry) playSfx('highscore');
      });
    } else {
      this.highScore = highScoreFor(this.tableId);
    }
    this.sim.paused = true;
    this.btnHeld.left = false;
    this.btnHeld.right = false;
    this.btnHeld.plunge = false;
    this.prevFlip = { L: false, R: false };
    if (this.joyHeld) this.releaseJoystick();
    this.padPrev.a = true;
    this.padPrev.y = true;
    this.sim.plungerHeld = false;
    this.overScore.setText(String(this.score));
    this.overSavedText.setText('');
    this.layoutOverlays(this.lay);
    this.over.setVisible(true);
  }

  // Cycle the letter in one of the three initials slots.
  changeInitial(i, dir) {
    if (this.state !== 'gameover' || !this.initialsEntry || this.initialsEntry.saved) return;
    const letters = this.initialsEntry.letters;
    const code = letters[i].charCodeAt(0) - 65;
    letters[i] = String.fromCharCode(65 + ((code + dir + 26) % 26));
    this.initialsEntry.slot = i;
    playSfx('tap');
    haptic('tick');
    this.layoutOverlays(this.lay);
  }

  moveInitialSlot(dir) {
    if (!this.initialsEntry || this.initialsEntry.saved) return;
    this.initialsEntry.slot = (this.initialsEntry.slot + dir + 3) % 3;
    playSfx('tap');
    haptic('tick');
    this.layoutOverlays(this.lay);
  }

  saveInitials() {
    if (this.state !== 'gameover' || !this.initialsEntry || this.initialsEntry.saved) return;
    const angle = typeof this.layout.angle === 'number' ? this.layout.angle : TABLE_ANGLE.default;
    const res = addLeaderboardScore(this.tableId, {
      initials: this.initialsEntry.letters.join(''),
      score: this.score,
      ball: this.ballId,
      angle,
      at: Date.now()
    });
    this.initialsEntry.saved = true;
    this.initialsEntry.rank = res.rank;
    this.highScore = highScoreFor(this.tableId);
    playSfx('tap');
    haptic('impact');
    this.overSavedText.setText(res.rank >= 0 ? `SAVED · RANK #${res.rank + 1}` : 'SCORE SAVED');
    this.layoutOverlays(this.lay);
  }

  setUserPaused(paused) {
    this.userPaused = paused;
    this.sim.paused = paused;
    this.pauseText.setVisible(paused);
    if (paused) {
      this.btnHeld.left = false;
      this.btnHeld.right = false;
      this.btnHeld.plunge = false;
      this.prevFlip = { L: false, R: false };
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
    if (this.initialsEntry && !this.initialsEntry.saved) this.saveInitials();
    this.returnToStart();
  }

  openMaker() {
    if (this.state === 'gameover' && this.initialsEntry && !this.initialsEntry.saved) {
      this.saveInitials();
    }
    this.btnHeld.left = false;
    this.btnHeld.right = false;
    this.btnHeld.plunge = false;
    this.sim.plungerHeld = false;
    if (this.playerMode) {
      // Standalone game: the HUD's home chip returns to the custom start menu.
      this.scene.start('PlayerMenu');
      return;
    }
    this.scene.start('Maker');
  }
}
