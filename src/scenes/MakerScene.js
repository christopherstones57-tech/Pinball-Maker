// The Table Maker: pick any built-in block from the palette, drag it onto the
// table, move and rotate it, and tweak its own settings panel (radius, bounce,
// points, colours, counts, delays, spin speed, ...). Duplicate, delete, grid
// snapping, undo, clear, save (the saved layout becomes the active table) and
// a live Preview button that plays the table at once.

import { TABLE, TABLE_ANGLE } from '../table.js';
import { computeLayout, COARSE, setOrientation } from '../layout.js';
import {
  makeTableBackdrop,
  backdropKeyFor,
  applyTableBackdrop,
  makeTableTemplateCanvas,
  loadBuiltinBackgroundImage,
  drawBuiltinBackdropImage,
  makeBallTexture,
  makeFlipperTextures,
  flipperOrigin
} from '../art.js';
import {
  BUILTIN_BACKGROUNDS,
  MAX_LIBRARY_BACKGROUNDS,
  MAX_GIF_BYTES,
  MAX_GIF_CHARS,
  isGifDataUrl,
  resolveBgImage,
  addLibraryBackground,
  getLibraryBackground,
  listLibraryBackgrounds,
  removeLibraryBackground
} from '../backgrounds.js';
import { makeUiTextures } from '../uiart.js';
import { registerIcons } from '../icons.js';
import { haptic } from '../haptics.js';
import { makeChipButton } from '../chip.js';
import {
  GRID,
  loadActiveLayout,
  saveActiveLayout,
  flushTableImages,
  getActiveTableName,
  getDraft,
  setDraft
} from '../tableData.js';
import {
  BLOCK_TYPES,
  BLOCK_KINDS,
  BUILTIN_KINDS,
  CUSTOM_SHAPES,
  CUSTOM_SHAPE_KINDS,
  CUSTOM_SOUNDS,
  makeBlock,
  makeCustomDef,
  makeCustomBlock,
  isBumperBlock,
  isImageLight,
  imageLightOutlineSegments,
  blockFields,
  blockLabel,
  isBlockRotatable
} from '../blocks.js';
import {
  PALETTE_256,
  colorHex,
  normalizeTableColors,
  TABLE_COLOR_FIELDS,
  tableColorValue
} from '../palette.js';
import { makeBlockTextures } from '../blockart.js';
import { preloadTargetArt } from '../targetart.js';
import { BlockView } from '../blockview.js';
import { sfxFields, sfxWaves, getSfx, ensureSfx, playSynth, unlockAudio } from '../sfx.js';
import {
  MAX_DECALS,
  DECAL_GIF_OPTIONS,
  newDecalId,
  normalizeDecals,
  decalContains,
  mountDecals,
  resizeDecalItem,
  traceDecalOutline,
  updateDecalAnimations
} from '../decals.js';
import { loadGifAnimation } from '../gif.js';
import {
  MISSION_KINDS,
  MAX_MISSIONS,
  normalizeMissions,
  missionLabel,
  nextMissionKind
} from '../missions.js';

const SANS = '-apple-system, system-ui, "Segoe UI", Roboto, sans-serif';
const BAR_H = 50;
const ROW_H = 30;
const NUM_ROWS = 5;
const ZOOM_MIN = 1;
const ZOOM_MAX = 5;
const ZOOM_STEP = 1.5;
const ZOOM_DOCK_H = 62;
const TAP_SLOP = 8;

// Default table size for a newly imported picture, keeping its aspect ratio.
function decalFitSize(iw, ih) {
  let w = 160;
  let h = Math.round((w * ih) / iw);
  if (h > 320) {
    h = 320;
    w = Math.max(24, Math.round((h * iw) / ih));
  }
  return { w, h };
}

export class MakerScene extends Phaser.Scene {
  constructor() {
    super('Maker');
  }

  preload() {
    preloadTargetArt(this);
  }

  init() {
    this.layout = getDraft() || loadActiveLayout();
    if (!Array.isArray(this.layout.customBlocks)) this.layout.customBlocks = [];
    this.layout.missions = normalizeMissions(this.layout.missions);
    this.layout.decals = normalizeDecals(this.layout.decals);
    if (typeof this.layout.angle !== 'number') this.layout.angle = TABLE_ANGLE.default;
    this.gifBgMigrated = false;
    this.migrateGifBackground();
    this.undoStack = [];
    this.selected = null; // index into layout.blocks
    this.mode = 'move'; // 'move' | 'place'
    this.paletteKind = 'bumper';
    this.snapOn = true;
    this.lay = null;
    this.drag = null;
    this.selectedTime = 0;
    this.creator = null;
    this.nameInput = null;
    this.angleOpen = false;
    this.angleSliderDrag = false;
    this.angleBounds = null;
    this.panelTab = 'block';
    this.testRect = null;
    this.colorsOpen = false;
    this.colorOpen = false;
    this.colorPick = null;
    this.missionsOpen = false;
    this.selectedDecal = null;
    this.outlineBusy = false;
    this.decalItems = [];
    this.bgOpen = false;
    this.bgCards = [];
    this.bgThumbLoading = new Set();
    this.zoomLevel = 1;
    this.zoomSliderDrag = false;
    this.zoomTrack = null;
    this.touchPoints = new Map();
    this.pinch = null;
    this.pan = null;
  }

  create() {
    this.theme = normalizeTableColors(this.layout.colors);
    this.layout.colors = this.theme;
    this.bgBaseKey = makeTableBackdrop(this, this.theme);
    makeBallTexture(this);
    this.flipperKeys = makeFlipperTextures(this, this.theme);
    makeUiTextures(this);
    makeBlockTextures(this, this.layout.blocks);
    registerIcons(
      this,
      [
        'undo-2', 'trash-2', 'save', 'play', 'copy', 'minus', 'plus', 'rotate-cw', 'rotate-ccw', 'grid-3x3',
        'image-up', 'image-off', 'image-plus', 'download', 'palette', 'flag', 'x', 'check', 'layout-grid', 'gauge', 'volume-2',
        'zoom-in', 'zoom-out', 'scan', ...BLOCK_KINDS.map((k) => BLOCK_TYPES[k].icon)
      ],
      96,
      '#ffffff'
    );

    this.cameras.main.setBackgroundColor(0x04051a);

    this.tableRoot = this.add.container(0, 0).setDepth(10);
    this.world = this.add.container(-270, -480);
    this.tableRoot.add(this.world);

    this.buildWorld();
    this.buildBars();
    this.buildPalette();
    this.buildZoomDock();
    this.buildPanel();
    this.buildCreator();
    this.buildAnglePanel();
    this.buildColorsPanel();
    this.buildColorPicker();
    this.buildMissionsPanel();
    this.buildBgPanel();
    this.buildDecalPanel();
    this.buildToast();

    this.setupInput();
    this.updateBar();

    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.input.keyboard.removeAllKeys(true);
      this.removeNameInput();
    });

    this.onResize(this.scale.gameSize);
    if (this.gifBgMigrated) {
      this.toastMsg('GIF background is now an animated picture — drag or resize it, then Save');
    }
  }

  // ---------- world ----------

  buildWorld() {
    this.world.add(this.add.image(TABLE.W / 2, TABLE.H / 2, this.bgBaseKey).setDisplaySize(TABLE.W, TABLE.H));
    this.bgImg = this.world.list[this.world.list.length - 1];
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

    this.gridGfx = this.add.graphics();
    this.world.add(this.gridGfx);

    this.decalLayer = this.add.container(0, 0);
    this.world.add(this.decalLayer);

    this.blockLayer = this.add.container(0, 0);
    this.world.add(this.blockLayer);

    this.decalOutlineGfx = this.add.graphics();
    this.world.add(this.decalOutlineGfx);

    // static flippers, so the playfield reads exactly like the real table
    this.flipperImgs = {};
    for (const side of ['L', 'R']) {
      const spec = TABLE.flippers[side];
      const o = flipperOrigin(spec);
      const key = this.flipperKeys[side];
      const img = this.add
        .image(spec.px, spec.py, key)
        .setOrigin(o.x, 0.5)
        .setDisplaySize(o.w, o.h)
        .setRotation(spec.rest);
      this.world.add(img);
      this.flipperImgs[side] = img;
    }

    this.overlay = this.add.graphics();
    this.world.add(this.overlay);

    this.blockViews = [];
    this.rebuildDecals();
    this.rebuildBlocks();
  }

  rebuildDecals() {
    if (!this.decalLayer) return;
    this.decalLayer.removeAll(true);
    this.decalItems = mountDecals(this, this.decalLayer, this.layout.decals || []);
    this.refreshDecalOutlines();
  }

  // Draw the solid collision outline traced around outlined pictures/GIFs.
  refreshDecalOutlines() {
    const g = this.decalOutlineGfx;
    if (!g) return;
    g.clear();
    for (const d of this.layout.decals || []) {
      if (!d || !d.solid || !Array.isArray(d.outline) || !d.outline.length) continue;
      const c = Math.cos(d.rot || 0);
      const s = Math.sin(d.rot || 0);
      g.lineStyle(1.8, 0x2ee6ff, 0.9);
      for (const seg of d.outline) {
        if (!seg) continue;
        const ax = seg.x1 * d.w;
        const ay = seg.y1 * d.h;
        const bx = seg.x2 * d.w;
        const by = seg.y2 * d.h;
        g.lineBetween(
          d.x + ax * c - ay * s,
          d.y + ax * s + ay * c,
          d.x + bx * c - by * s,
          d.y + bx * s + by * c
        );
      }
    }
    // Solid edges switched on for the image lights draw the same cyan outline.
    for (const b of this.layout.blocks || []) {
      if (!b || !isImageLight(b) || !b.solid) continue;
      g.lineStyle(1.8, 0x2ee6ff, 0.9);
      for (const seg of imageLightOutlineSegments(b)) {
        g.lineBetween(seg.x1, seg.y1, seg.x2, seg.y2);
      }
    }
  }

  rebuildBlocks() {
    makeBlockTextures(this, this.layout.blocks);
    for (const v of this.blockViews) v.destroy();
    this.blockViews = this.layout.blocks.map((b) => new BlockView(this, this.blockLayer, b));
  }

  // ---------- chrome ----------

  buildBars() {
    const D = 200;
    this.bar = this.add.container(0, 0).setDepth(D);
    this.barBg = this.add.graphics();
    this.bar.add(this.barBg);

    const mk = (icon, onTap, hot = false) => {
      const c = makeChipButton(this, { icon, size: 44, hot, depth: D + 1, onTap });
      this.bar.add(c.container);
      return c;
    };
    this.btnUndo = mk('undo-2', () => this.undo());
    this.btnClear = mk('trash-2', () => this.clearTable());
    this.btnSnap = mk('grid-3x3', () => this.toggleSnap(), true);
    this.btnBg = mk('image-up', () => this.openBgPanel());
    this.btnBgClear = mk('image-off', () => this.clearBackground());
    this.btnDecal = mk('image-plus', () => this.pickDecal());
    this.btnExport = mk('download', () => this.exportTemplatePng());
    this.btnSave = mk('save', () => this.saveTable());
    this.btnPlay = mk('play', () => this.playTable(), true);
    this.btnRotate = mk('rotate-cw', () => this.toggleOrientation());
    this.btnAngle = mk('gauge', () => this.openAnglePanel());
    this.btnColors = mk('palette', () => this.openColorsPanel());
    this.btnMissions = mk('flag', () => this.openMissionsPanel());
    this.btnTables = mk('layout-grid', () => this.openTables());

    this.stripGfx = this.add.graphics().setDepth(D - 2);
    this.hintText = this.add
      .text(0, 0, '', { fontFamily: SANS, fontSize: '11px', fontStyle: '700', color: '#8fa2ff', align: 'center' })
      .setOrigin(0.5)
      .setDepth(D);
  }

  buildPalette() {
    const D = 220;
    this.palette = this.add.container(0, 0).setDepth(D);
    this.chips = {};
    for (const kind of BUILTIN_KINDS) {
      const type = BLOCK_TYPES[kind];
      const chip = makeChipButton(this, {
        icon: type.icon,
        size: 40,
        tint: type.tint,
        depth: D + 1,
        onTap: () => this.setPaletteKind(kind)
      });
      this.palette.add(chip.container);
      this.chips[kind] = chip;
    }
    this.btnNew = makeChipButton(this, {
      icon: 'plus',
      size: 34,
      hot: true,
      depth: D + 1,
      onTap: () => this.openCreator()
    });
    this.palette.add(this.btnNew.container);
    this.customChips = [];
  }

  // Zoom controls for accurate placement: buttons, a slider, a reset-to-fit
  // button and a live percentage, docked at the bottom of the Maker sidebar.
  buildZoomDock() {
    const D = 224;
    this.zoomRoot = this.add.container(0, 0).setDepth(D);
    this.zoomBg = this.add.graphics();
    this.zoomSliderGfx = this.add.graphics();
    this.zoomTitle = this.add
      .text(0, 0, 'ZOOM', { fontFamily: SANS, fontSize: '9px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(0, 0.5);
    this.zoomPct = this.add
      .text(0, 0, '100%', { fontFamily: SANS, fontSize: '10px', fontStyle: '900', color: '#8fa2ff' })
      .setOrigin(1, 0.5);
    this.zoomRoot.add([this.zoomBg, this.zoomSliderGfx, this.zoomTitle, this.zoomPct]);

    const mk = (icon, size, onTap) => {
      const c = makeChipButton(this, { icon, size, depth: D + 1, onTap });
      this.zoomRoot.add(c.container);
      return c;
    };
    this.zoomReset = mk('scan', 20, () => this.resetZoom());
    this.zoomOut = mk('zoom-out', 28, () => this.stepZoom(1 / ZOOM_STEP));
    this.zoomIn = mk('zoom-in', 28, () => this.stepZoom(ZOOM_STEP));

    this.zoomTrackZone = this.add.zone(0, 0, 10, 26).setInteractive({ useHandCursor: true });
    this.zoomTrackZone.on('pointerdown', (pointer) => this.startZoomSlider(pointer));
    this.zoomRoot.add(this.zoomTrackZone);
    this.zoomTrack = null;
  }

  layoutZoomDock(sideW, h) {
    if (!this.zoomRoot) return;
    const boxX = 6;
    const boxW = Math.max(110, sideW - 12);
    const boxH = ZOOM_DOCK_H;
    const boxY = h - 8 - boxH;
    const g = this.zoomBg;
    g.clear();
    g.fillStyle(0x03041a, 0.85);
    g.fillRoundedRect(boxX, boxY + 4, boxW, boxH, 12);
    g.fillStyle(0x0d0f2e, 0.97);
    g.fillRoundedRect(boxX, boxY, boxW, boxH, 12);
    g.lineStyle(1.5, 0x9a6bff, 0.75);
    g.strokeRoundedRect(boxX, boxY, boxW, boxH, 12);
    g.lineStyle(1, 0x2ee6ff, 0.25);
    g.strokeRoundedRect(boxX + 3, boxY + 3, boxW - 6, boxH - 6, 10);

    const row1Y = boxY + 17;
    const row2Y = boxY + 44;
    const pad = 8;
    const resetS = 20;
    const resetX = boxX + boxW - pad - resetS / 2;
    this.zoomTitle.setPosition(boxX + pad, row1Y).setFontSize(boxW < 140 ? 8 : 9);
    this.zoomReset.setSize(resetS).setPos(resetX, row1Y);
    this.zoomPct.setPosition(resetX - resetS / 2 - 4, row1Y).setFontSize(boxW < 140 ? 9 : 10);

    const zoomS = 28;
    const outX = boxX + pad + zoomS / 2;
    const inX = boxX + boxW - pad - zoomS / 2;
    this.zoomOut.setSize(zoomS).setPos(outX, row2Y);
    this.zoomIn.setSize(zoomS).setPos(inX, row2Y);

    const x0 = outX + zoomS / 2 + 8;
    const x1 = inX - zoomS / 2 - 8;
    const zoneW = Math.max(20, x1 - x0 + 10);
    this.zoomTrack = { x0, x1, y: row2Y, zoneW, zoneH: 28 };
    this.zoomTrackZone.setPosition((x0 + x1) / 2, row2Y).setSize(zoneW, 28);
    if (this.zoomTrackZone.input && this.zoomTrackZone.input.hitArea) {
      this.zoomTrackZone.input.hitArea.setSize(zoneW, 28);
    }
    this.refreshZoomUi();
  }

  refreshZoomUi() {
    if (!this.zoomRoot) return;
    const z = this.zoomLevel ?? ZOOM_MIN;
    const pct = Math.round(z * 100);
    const zoomed = z > ZOOM_MIN + 0.001;
    this.zoomPct.setText(`${pct}%`).setColor(zoomed ? '#2ee6ff' : '#8fa2ff');
    this.zoomOut.setActive(z > ZOOM_MIN + 0.001);
    this.zoomIn.setActive(z < ZOOM_MAX - 0.001);
    this.zoomReset.setActive(zoomed);

    const g = this.zoomSliderGfx;
    g.clear();
    if (!this.zoomTrack) return;
    const { x0, x1, y } = this.zoomTrack;
    const t = Math.max(0, Math.min(1, (z - ZOOM_MIN) / (ZOOM_MAX - ZOOM_MIN)));
    g.fillStyle(0x1c2250, 1);
    g.fillRoundedRect(x0, y - 3, x1 - x0, 6, 3);
    if (t > 0.01) {
      g.fillStyle(0x2ee6ff, 0.9);
      g.fillRoundedRect(x0, y - 3, Math.max(6, (x1 - x0) * t), 6, 3);
    }
    const kx = x0 + (x1 - x0) * t;
    g.fillStyle(0x2ee6ff, 0.25);
    g.fillCircle(kx, y, 10);
    g.fillStyle(0x2ee6ff, 1);
    g.fillCircle(kx, y, 7);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(kx, y, 2.5);
  }

  // Rebuild the custom-block chips from layout.customBlocks, beside the
  // built-ins in the palette.
  rebuildCustomChips() {
    const D = 220;
    for (const c of this.customChips) c.chip.container.destroy(true);
    this.customChips = [];
    for (const def of this.layout.customBlocks) {
      const shape = CUSTOM_SHAPES[def.shape] || CUSTOM_SHAPES.bumper;
      const kind = 'c:' + def.id;
      const chip = makeChipButton(this, {
        icon: shape.icon,
        size: 32,
        tint: def.color,
        depth: D + 1,
        onTap: () => this.setPaletteKind(kind)
      });
      this.palette.add(chip.container);
      this.customChips.push({ def, chip, kind });
    }
  }

  paletteDef(kind) {
    if (!kind || !kind.startsWith('c:')) return null;
    const id = kind.slice(2);
    return this.layout.customBlocks.find((d) => d.id === id) || null;
  }

  buildPanel() {
    const D = 300;
    this.panel = this.add.container(0, 0).setDepth(D).setVisible(false);
    this.panelBg = this.add.graphics();
    this.panel.add(this.panelBg);

    this.panelTitle = this.add
      .text(0, 0, '', { fontFamily: SANS, fontSize: '13px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(0, 0.5);
    this.panel.add(this.panelTitle);

    const mkBtn = (icon, onTap, hot = false) => {
      const c = makeChipButton(this, { icon, size: 34, hot, depth: D + 1, onTap });
      this.panel.add(c.container);
      return c;
    };
    this.btnRot = mkBtn('rotate-cw', () => this.rotateSelected());
    this.btnDup = mkBtn('copy', () => this.duplicateSelected());
    this.btnDel = mkBtn('trash-2', () => this.deleteSelected(), true);
    this.btnSound = mkBtn('volume-2', () => this.togglePanelTab());

    // a pool of numeric setting rows (label, -, value, +)
    this.rows = [];
    for (let i = 0; i < NUM_ROWS; i++) {
      const label = this.add
        .text(0, 0, '', { fontFamily: SANS, fontSize: '11px', fontStyle: '800', color: '#8fa2ff' })
        .setOrigin(0, 0.5);
      const value = this.add
        .text(0, 0, '', { fontFamily: SANS, fontSize: '14px', fontStyle: '800', color: '#ffffff', align: 'center' })
        .setOrigin(0.5);
      const row = { label, value, field: null };
      row.minus = mkBtn('minus', () => this.stepField(row.field, -1));
      row.plus = mkBtn('plus', () => this.stepField(row.field, 1));
      this.panel.add([label, value]);
      this.rows.push(row);
    }

    // one colour-button row, shared by every colour field
    this.swatchRow = {
      label: this.add
        .text(0, 0, '', { fontFamily: SANS, fontSize: '11px', fontStyle: '800', color: '#8fa2ff' })
        .setOrigin(0, 0.5),
      hex: this.add
        .text(0, 0, '', { fontFamily: SANS, fontSize: '12px', fontStyle: '800', color: '#ffffff' })
        .setOrigin(0, 0.5),
      field: null,
      zones: [],
      colors: []
    };
    this.swatchGfx = this.add.graphics();
    this.panel.add([this.swatchRow.label, this.swatchRow.hex, this.swatchGfx]);
    const swatchZone = this.add.zone(0, 0, 34, 34).setInteractive({ useHandCursor: true });
    swatchZone.on('pointerup', () => this.openBlockColorPicker());
    this.panel.add(swatchZone);
    this.swatchRow.zones.push(swatchZone);

    // sound tab controls: waveform chips and a Test button
    this.waveGfx = this.add.graphics();
    this.waveRow = {
      label: this.add
        .text(0, 0, 'WAVEFORM', { fontFamily: SANS, fontSize: '11px', fontStyle: '800', color: '#8fa2ff' })
        .setOrigin(0, 0.5),
      texts: [],
      zones: []
    };
    this.panel.add([this.waveRow.label, this.waveGfx]);
    sfxWaves().forEach((w, i) => {
      const t = this.add
        .text(0, 0, w.label, { fontFamily: SANS, fontSize: '10px', fontStyle: '800', color: '#ffffff' })
        .setOrigin(0.5);
      const z = this.add.zone(0, 0, 44, 28).setInteractive({ useHandCursor: true });
      z.on('pointerup', () => this.setWave(i));
      this.panel.add([t, z]);
      this.waveRow.texts.push(t);
      this.waveRow.zones.push(z);
    });
    this.btnTest = this.add.zone(0, 0, 10, 32).setInteractive({ useHandCursor: true });
    this.btnTest.on('pointerup', () => this.testBlockSound());
    this.testLabel = this.add
      .text(0, 0, 'TEST SOUND', { fontFamily: SANS, fontSize: '12px', fontStyle: '900', color: '#ffffff' })
      .setOrigin(0.5);
    this.panel.add([this.btnTest, this.testLabel]);
  }

  buildToast() {
    this.toast = this.add
      .text(0, 0, '', {
        fontFamily: SANS,
        fontSize: '13px',
        fontStyle: '800',
        color: '#ffffff',
        backgroundColor: '#1a1450',
        padding: { x: 12, y: 6 }
      })
      .setOrigin(0.5)
      .setDepth(800)
      .setAlpha(0);
  }

  // ---------- block creator ----------

  buildCreator() {
    const D = 500;
    this.creatorRoot = this.add.container(0, 0).setDepth(D).setVisible(false);
    this.creatorBg = this.add.graphics();
    this.creatorRoot.add(this.creatorBg);

    const labelStyle = { fontFamily: SANS, fontSize: '11px', fontStyle: '800', color: '#8fa2ff' };
    const valueStyle = { fontFamily: SANS, fontSize: '14px', fontStyle: '800', color: '#ffffff', align: 'center' };

    this.creatorTitle = this.add
      .text(0, 0, 'BLOCK CREATOR', { fontFamily: SANS, fontSize: '13px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(0, 0.5);
    this.creatorNameLabel = this.add.text(0, 0, 'NAME', labelStyle).setOrigin(0, 0.5);
    this.creatorShapeLabel = this.add.text(0, 0, 'SHAPE', labelStyle).setOrigin(0, 0.5);
    this.creatorShapeName = this.add
      .text(0, 0, '', { fontFamily: SANS, fontSize: '12px', fontStyle: '800', color: '#2ee6ff' })
      .setOrigin(0, 0.5);
    this.creatorRoot.add([
      this.creatorTitle,
      this.creatorNameLabel,
      this.creatorShapeLabel,
      this.creatorShapeName
    ]);

    this.creatorShapeChips = {};
    for (const shape of CUSTOM_SHAPE_KINDS) {
      const st = CUSTOM_SHAPES[shape];
      const chip = makeChipButton(this, {
        icon: st.icon,
        size: 32,
        depth: D + 1,
        onTap: () => this.setCreatorShape(shape)
      });
      this.creatorRoot.add(chip.container);
      this.creatorShapeChips[shape] = chip;
    }

    this.creatorRows = [];
    for (let i = 0; i < 4; i++) {
      const label = this.add.text(0, 0, '', labelStyle).setOrigin(0, 0.5);
      const value = this.add.text(0, 0, '', valueStyle).setOrigin(0.5);
      const row = { label, value, field: null };
      row.minus = makeChipButton(this, { icon: 'minus', size: 30, depth: D + 1, onTap: () => this.stepCreatorField(row.field, -1) });
      row.plus = makeChipButton(this, { icon: 'plus', size: 30, depth: D + 1, onTap: () => this.stepCreatorField(row.field, 1) });
      this.creatorRoot.add([label, value, row.minus.container, row.plus.container]);
      this.creatorRows.push(row);
    }

    this.creatorSwatchLabel = this.add.text(0, 0, 'COLOUR', labelStyle).setOrigin(0, 0.5);
    this.creatorSwatchGfx = this.add.graphics();
    this.creatorColorHex = this.add
      .text(0, 0, '', { fontFamily: SANS, fontSize: '12px', fontStyle: '800', color: '#ffffff' })
      .setOrigin(0, 0.5);
    this.creatorRoot.add([this.creatorSwatchLabel, this.creatorColorHex, this.creatorSwatchGfx]);
    this.creatorColorZone = this.add.zone(0, 0, 34, 34).setInteractive({ useHandCursor: true });
    this.creatorColorZone.on('pointerup', () => this.openCreatorColorPicker());
    this.creatorRoot.add(this.creatorColorZone);

    this.creatorSoundLabel = this.add.text(0, 0, 'SOUND', labelStyle).setOrigin(0, 0.5);
    this.creatorSoundValue = this.add.text(0, 0, '', valueStyle).setOrigin(0.5);
    this.creatorSoundMinus = makeChipButton(this, { icon: 'minus', size: 30, depth: D + 1, onTap: () => this.cycleCreatorSound(-1) });
    this.creatorSoundPlus = makeChipButton(this, { icon: 'plus', size: 30, depth: D + 1, onTap: () => this.cycleCreatorSound(1) });
    this.creatorRoot.add([
      this.creatorSoundLabel,
      this.creatorSoundValue,
      this.creatorSoundMinus.container,
      this.creatorSoundPlus.container
    ]);

    this.creatorSave = makeChipButton(this, { icon: 'check', size: 36, hot: true, depth: D + 1, onTap: () => this.saveCreator() });
    this.creatorCancel = makeChipButton(this, { icon: 'x', size: 36, depth: D + 1, onTap: () => this.closeCreator() });
    this.creatorRoot.add([this.creatorSave.container, this.creatorCancel.container]);
  }

  openCreator() {
    if (this.bgOpen) return;
    this.drag = null;
    this.selected = null;
    this.mode = 'move';
    this.creator = {
      name: '',
      shape: 'bumper',
      color: 0x2ee6ff,
      glow: 0.6,
      size: CUSTOM_SHAPES.bumper.defaultSize,
      bounce: 0.55,
      points: 100,
      sound: 'ping'
    };
    this.creatorRoot.setVisible(true);
    this.createNameInput();
    this.refreshCreator();
    this.updatePalette();
    this.updatePanel();
    this.drawOverlay(0);
    haptic('tick');
  }

  closeCreator() {
    this.creator = null;
    this.creatorRoot.setVisible(false);
    this.removeNameInput();
    this.updatePalette();
    this.updatePanel();
  }

  createNameInput() {
    this.removeNameInput();
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 20;
    input.placeholder = 'NAME';
    input.setAttribute('autocapitalize', 'characters');
    input.style.position = 'fixed';
    input.style.zIndex = '20';
    input.style.background = '#141847';
    input.style.color = '#ffffff';
    input.style.border = '2px solid #2ee6ff';
    input.style.borderRadius = '10px';
    input.style.padding = '0 10px';
    input.style.font = '800 14px -apple-system, system-ui, sans-serif';
    input.style.outline = 'none';
    input.style.boxSizing = 'border-box';
    input.addEventListener('input', () => {
      if (this.creator) this.creator.name = input.value;
    });
    document.body.appendChild(input);
    this.nameInput = input;
  }

  removeNameInput() {
    if (this.nameInput) {
      this.nameInput.remove();
      this.nameInput = null;
    }
  }

  creatorFields() {
    const c = this.creator;
    const shape = CUSTOM_SHAPES[c.shape];
    return [
      { key: 'glow', label: 'GLOW', min: 0, max: 1, step: 0.1, decimals: 1 },
      { key: 'size', label: shape.sizeLabel, min: shape.size.min, max: shape.size.max, step: shape.size.step },
      { key: 'bounce', label: 'BOUNCE', min: 0.2, max: 1, step: 0.05, decimals: 2 },
      { key: 'points', label: 'POINTS', min: 10, max: 500, step: 10 }
    ];
  }

  refreshCreator() {
    if (!this.creator) return;
    const c = this.creator;
    const shape = CUSTOM_SHAPES[c.shape];
    const fields = this.creatorFields();
    this.creatorRows.forEach((row, i) => {
      const f = fields[i];
      row.field = f;
      if (f) {
        row.label.setText(f.label);
        row.value.setText(this.formatField(f, c[f.key]));
      }
    });
    this.creatorShapeName.setText(shape.label);
    for (const s of CUSTOM_SHAPE_KINDS) {
      const chip = this.creatorShapeChips[s];
      chip.setHot(s === c.shape);
      chip.setActive(s === c.shape);
    }
    const sound = CUSTOM_SOUNDS.find((x) => x.id === c.sound) || CUSTOM_SOUNDS[0];
    this.creatorSoundValue.setText(sound.label);
    this.layoutCreator();
  }

  layoutCreator() {
    if (!this.creator || !this.lay) return;
    const w = this.lay.width;
    const h = this.lay.height;
    const c = this.creator;

    const pw = Math.min(430, w - 12);
    const px = w / 2 - pw / 2;
    const rowH = 36;
    const rowsTop = 138;
    const colorDy = rowsTop + 4 * rowH + 12;
    const soundDy = colorDy + 38;
    const ph = Math.min(h - 16, soundDy + 32);
    const py = h / 2 - ph / 2;

    const g = this.creatorBg;
    g.clear();
    g.fillStyle(0x04051a, 0.72);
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

    this.creatorTitle.setPosition(px + 14, py + 24);

    const bs = 32;
    this.creatorSave.setSize(bs).setPos(px + pw - 14 - bs / 2, py + 24);
    this.creatorCancel.setSize(bs).setPos(px + pw - 14 - bs - 6 - bs / 2, py + 24);

    // name row (the text box itself is a DOM input laid over the canvas)
    this.creatorNameLabel.setPosition(px + 14, py + 64);
    this.nameBox = { x: px + 104, y: py + 64 - 15, w: pw - 104 - 14, h: 30 };
    if (this.nameInput) {
      const rect = this.game.canvas.getBoundingClientRect();
      this.nameInput.style.left = `${rect.left + this.nameBox.x}px`;
      this.nameInput.style.top = `${rect.top + this.nameBox.y}px`;
      this.nameInput.style.width = `${this.nameBox.w}px`;
      this.nameInput.style.height = `${this.nameBox.h}px`;
    }

    // shape row
    const shapeCy = py + 106;
    this.creatorShapeLabel.setPosition(px + 14, shapeCy);
    const shapeGap = 4;
    const shapeSize = 30;
    const shapeX0 = px + 104 + shapeSize / 2;
    CUSTOM_SHAPE_KINDS.forEach((s, i) => {
      this.creatorShapeChips[s].setSize(shapeSize).setPos(shapeX0 + i * (shapeSize + shapeGap), shapeCy);
    });
    this.creatorShapeName.setPosition(shapeX0 + 5 * (shapeSize + shapeGap) + 2, shapeCy);

    // numeric rows
    const plusX = px + pw - 30;
    const minusX = px + pw - 104;
    const valueX = (plusX + minusX) / 2;
    this.creatorRows.forEach((row, i) => {
      const cy = py + rowsTop + i * rowH + rowH / 2 - 6;
      row.label.setPosition(px + 14, cy);
      row.value.setPosition(valueX, cy);
      row.minus.setSize(30).setPos(minusX, cy);
      row.plus.setSize(30).setPos(plusX, cy);
    });

    // colour button showing the chosen colour and its hex code
    const colorCy = py + colorDy;
    this.creatorSwatchLabel.setPosition(px + 14, colorCy);
    const sg = this.creatorSwatchGfx;
    sg.clear();
    const sx = px + 104;
    const avail = px + pw - 16 - sx;
    const sw = Math.min(130, Math.max(64, avail - 78));
    sg.fillStyle(c.color, 1);
    sg.fillRoundedRect(sx, colorCy - 13, sw, 26, 8);
    sg.lineStyle(2, 0xffffff, 0.85);
    sg.strokeRoundedRect(sx, colorCy - 13, sw, 26, 8);
    this.creatorColorHex.setText(colorHex(c.color)).setPosition(sx + sw + 10, colorCy);
    const zw = Math.min(avail, sw + 86);
    this.creatorColorZone.setPosition(sx + zw / 2, colorCy).setSize(zw, 34);
    if (this.creatorColorZone.input && this.creatorColorZone.input.hitArea) {
      this.creatorColorZone.input.hitArea.setSize(zw, 34);
    }

    // sound row
    const soundCy = py + soundDy;
    this.creatorSoundLabel.setPosition(px + 14, soundCy);
    this.creatorSoundValue.setPosition(valueX, soundCy);
    this.creatorSoundMinus.setSize(30).setPos(minusX, soundCy);
    this.creatorSoundPlus.setSize(30).setPos(plusX, soundCy);
  }

  stepCreatorField(field, dir) {
    const c = this.creator;
    if (!c || !field) return;
    const dec = field.decimals ?? 0;
    const mult = Math.pow(10, dec);
    let v = c[field.key] + dir * field.step;
    v = Math.max(field.min, Math.min(field.max, v));
    c[field.key] = Math.round(v * mult) / mult;
    this.refreshCreator();
    haptic('tick');
  }

  setCreatorShape(shape) {
    const c = this.creator;
    if (!c || !CUSTOM_SHAPES[shape]) return;
    c.shape = shape;
    const s = CUSTOM_SHAPES[shape];
    c.size = Math.max(s.size.min, Math.min(s.size.max, s.defaultSize));
    this.refreshCreator();
    haptic('tick');
  }

  openCreatorColorPicker() {
    const c = this.creator;
    if (!c) return;
    this.openColorPicker('BLOCK COLOUR', c.color, (color) => {
      if (!this.creator) return;
      this.creator.color = color;
      this.refreshCreator();
      haptic('tick');
    });
  }

  cycleCreatorSound(dir) {
    const c = this.creator;
    if (!c) return;
    const idx = CUSTOM_SOUNDS.findIndex((s) => s.id === c.sound);
    const next = (idx + dir + CUSTOM_SOUNDS.length) % CUSTOM_SOUNDS.length;
    c.sound = CUSTOM_SOUNDS[next].id;
    this.refreshCreator();
    haptic('tick');
  }

  saveCreator() {
    const c = this.creator;
    if (!c) return;
    if (this.nameInput) c.name = this.nameInput.value;
    this.pushUndo();
    const def = makeCustomDef(c);
    this.layout.customBlocks.push(def);
    this.closeCreator();
    this.mode = 'place';
    this.paletteKind = 'c:' + def.id;
    this.refresh();
    this.toastMsg(`Saved "${def.name}" — tap the table to place it`);
    haptic('impact');
  }

  // ---------- table angle ----------

  buildAnglePanel() {
    const D = 500;
    this.angleBlocker = this.add.zone(0, 0, 10, 10).setOrigin(0, 0).setInteractive().setDepth(D - 1);
    this.angleBlocker.input.enabled = false;
    this.angleRoot = this.add.container(0, 0).setDepth(D).setVisible(false);
    this.angleBg = this.add.graphics();
    this.angleGraphic = this.add.graphics();
    this.angleControlGfx = this.add.graphics();
    this.angleTitle = this.add
      .text(0, 0, 'TABLE ANGLE', { fontFamily: SANS, fontSize: '13px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(0, 0.5);
    this.angleValue = this.add
      .text(0, 0, '', { fontFamily: SANS, fontSize: '30px', fontStyle: '900', color: '#ffffff' })
      .setOrigin(0.5)
      .setShadow(0, 0, '#2ee6ff', 12, true, true);
    this.angleHint = this.add
      .text(0, 0, 'LOWER = SLOWER   ·   HIGHER = FASTER', {
        fontFamily: SANS,
        fontSize: '9px',
        fontStyle: '800',
        color: '#8fa2ff'
      })
      .setOrigin(0.5);
    this.angleLow = this.add
      .text(0, 0, `${TABLE_ANGLE.min}°`, { fontFamily: SANS, fontSize: '9px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(0, 0.5);
    this.angleHigh = this.add
      .text(0, 0, `${TABLE_ANGLE.max}°`, { fontFamily: SANS, fontSize: '9px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(1, 0.5);
    this.angleRoot.add([
      this.angleBg,
      this.angleGraphic,
      this.angleControlGfx,
      this.angleTitle,
      this.angleValue,
      this.angleHint,
      this.angleLow,
      this.angleHigh
    ]);

    this.angleCancel = makeChipButton(this, {
      icon: 'x',
      size: 34,
      depth: D + 1,
      onTap: () => this.closeAnglePanel()
    });
    this.angleRoot.add(this.angleCancel.container);

    this.angleTrackZone = this.add.zone(0, 0, 10, 36).setInteractive({ useHandCursor: true });
    this.angleTrackZone.on('pointerdown', (pointer) => this.startAngleDrag(pointer));
    this.angleRoot.add(this.angleTrackZone);

    this.anglePresets = [];
    for (let deg = TABLE_ANGLE.min; deg <= TABLE_ANGLE.max; deg++) {
      const text = this.add
        .text(0, 0, `${deg}°`, { fontFamily: SANS, fontSize: '12px', fontStyle: '800', color: '#ffffff' })
        .setOrigin(0.5);
      const zone = this.add.zone(0, 0, 34, 30).setInteractive({ useHandCursor: true });
      zone.on('pointerup', () => this.setTableAngle(deg, true));
      this.angleRoot.add([text, zone]);
      this.anglePresets.push({ deg, text, zone });
    }
  }

  tableAngle() {
    const a = Number(this.layout.angle);
    return Number.isFinite(a) ? Math.max(TABLE_ANGLE.min, Math.min(TABLE_ANGLE.max, a)) : TABLE_ANGLE.default;
  }

  openAnglePanel() {
    if (this.creator || this.angleOpen || this.colorsOpen || this.colorOpen || this.missionsOpen || this.bgOpen) return;
    this.drag = null;
    this.angleOpen = true;
    this.angleRoot.setVisible(true);
    this.angleBlocker.input.enabled = true;
    this.refreshAnglePanel();
    haptic('tick');
  }

  closeAnglePanel() {
    if (!this.angleOpen) return;
    this.angleOpen = false;
    this.angleSliderDrag = false;
    this.angleRoot.setVisible(false);
    this.angleBlocker.input.enabled = false;
  }

  angleFromPointer(pointer) {
    const b = this.angleBounds;
    if (!b) return this.tableAngle();
    const t = Math.max(0, Math.min(1, (pointer.x - b.trackX0) / (b.trackX1 - b.trackX0)));
    const raw = TABLE_ANGLE.min + t * (TABLE_ANGLE.max - TABLE_ANGLE.min);
    return Math.round(raw * 2) / 2;
  }

  startAngleDrag(pointer) {
    if (!this.angleBounds) return;
    const v = this.angleFromPointer(pointer);
    if (v !== this.tableAngle()) {
      this.pushUndo();
      this.layout.angle = v;
      haptic('tick');
      this.refreshAnglePanel();
    }
    this.angleSliderDrag = true;
  }

  dragAngle(pointer) {
    const v = this.angleFromPointer(pointer);
    if (v === this.tableAngle()) return;
    this.layout.angle = v;
    haptic('tick');
    this.refreshAnglePanel();
  }

  setTableAngle(deg, withUndo = false) {
    let v = Math.max(TABLE_ANGLE.min, Math.min(TABLE_ANGLE.max, deg));
    v = Math.round(v * 2) / 2;
    if (v === this.tableAngle()) return;
    if (withUndo) this.pushUndo();
    this.layout.angle = v;
    haptic('tick');
    this.refreshAnglePanel();
  }

  refreshAnglePanel() {
    if (!this.angleOpen || !this.lay) return;
    const w = this.lay.width;
    const h = this.lay.height;
    const pw = Math.min(400, w - 16);
    const ph = Math.min(286, h - 16);
    const px = w / 2 - pw / 2;
    const py = h / 2 - ph / 2;

    this.angleBlocker.setSize(w, h);
    if (this.angleBlocker.input && this.angleBlocker.input.hitArea) {
      this.angleBlocker.input.hitArea.setSize(w, h);
    }

    const g = this.angleBg;
    g.clear();
    g.fillStyle(0x04051a, 0.72);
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

    this.angleTitle.setPosition(px + 16, py + 24);
    const bs = 32;
    this.angleCancel.setSize(bs).setPos(px + pw - 14 - bs / 2, py + 24);
    this.angleValue.setPosition(w / 2, py + 62);
    this.angleValue.setText(`${this.tableAngle().toFixed(1)}°`);
    this.angleHint.setPosition(w / 2, py + 84);

    const gx = px + 16;
    const gy = py + 96;
    const gw = pw - 32;
    const trackY = py + ph - 84;
    const gh = Math.max(54, trackY - 26 - gy);
    const trackX0 = px + 26;
    const trackX1 = px + pw - 26;
    const presetY = py + ph - 30;

    this.angleBounds = { gx, gy, gw, gh, trackX0, trackX1, trackY };
    this.angleLow.setPosition(trackX0, trackY - 14);
    this.angleHigh.setPosition(trackX1, trackY - 14);
    this.angleTrackZone.setPosition(w / 2, trackY).setSize(pw - 44, 36);
    if (this.angleTrackZone.input && this.angleTrackZone.input.hitArea) {
      this.angleTrackZone.input.hitArea.setSize(pw - 44, 36);
    }

    const n = this.anglePresets.length;
    const gap = 4;
    const bsize = Math.min(36, Math.floor((pw - 28 - gap * (n - 1)) / n));
    const totalW = bsize * n + gap * (n - 1);
    const startX = w / 2 - totalW / 2 + bsize / 2;
    this.anglePresets.forEach((p, i) => {
      const x = startX + i * (bsize + gap);
      p.text.setPosition(x, presetY).setFontSize(bsize < 30 ? 10 : 12);
      p.zone.setPosition(x, presetY).setSize(bsize, 28);
      if (p.zone.input && p.zone.input.hitArea) p.zone.input.hitArea.setSize(bsize, 28);
    });

    // slider and preset highlights
    const cg = this.angleControlGfx;
    cg.clear();
    const angle = this.tableAngle();
    const t = (angle - TABLE_ANGLE.min) / (TABLE_ANGLE.max - TABLE_ANGLE.min);
    const kx = trackX0 + t * (trackX1 - trackX0);
    cg.fillStyle(0x1c2250, 1);
    cg.fillRoundedRect(trackX0, trackY - 4, trackX1 - trackX0, 8, 4);
    cg.fillStyle(0x2ee6ff, 0.9);
    cg.fillRoundedRect(trackX0, trackY - 4, Math.max(6, kx - trackX0), 8, 4);
    for (let d = TABLE_ANGLE.min; d <= TABLE_ANGLE.max; d++) {
      const tx = trackX0 + ((d - TABLE_ANGLE.min) / (TABLE_ANGLE.max - TABLE_ANGLE.min)) * (trackX1 - trackX0);
      cg.fillStyle(0x8fa2ff, 0.45);
      cg.fillCircle(tx, trackY + 12, 1.6);
    }
    cg.fillStyle(0x2ee6ff, 0.25);
    cg.fillCircle(kx, trackY, 18);
    cg.fillStyle(0x2ee6ff, 1);
    cg.fillCircle(kx, trackY, 11);
    cg.fillStyle(0xffffff, 1);
    cg.fillCircle(kx, trackY, 4.5);

    this.anglePresets.forEach((p) => {
      const on = Math.abs(p.deg - angle) < 0.001;
      const bx = p.text.x - bsize / 2;
      cg.fillStyle(on ? 0x2ee6ff : 0x151a44, on ? 0.28 : 1);
      cg.fillRoundedRect(bx, presetY - 14, bsize, 28, 14);
      cg.lineStyle(on ? 2 : 1.5, on ? 0x2ee6ff : 0x4a4f8c, on ? 1 : 0.85);
      cg.strokeRoundedRect(bx, presetY - 14, bsize, 28, 14);
    });

    this.drawAngleGraphic();
  }

  drawAngleGraphic() {
    const g = this.angleGraphic;
    g.clear();
    if (!this.angleBounds) return;
    const { gx, gy, gw, gh } = this.angleBounds;
    const rad = (this.tableAngle() * Math.PI) / 180;

    g.fillStyle(0x080a24, 0.88);
    g.fillRoundedRect(gx, gy, gw, gh, 10);
    g.lineStyle(1, 0x3d4388, 0.8);
    g.strokeRoundedRect(gx, gy, gw, gh, 10);

    // ground line
    const ax = gx + 28;
    const ay = gy + gh - 16;
    const L = gw - 56;
    g.lineStyle(2, 0x3b4a8a, 0.9);
    g.lineBetween(gx + 14, ay, gx + gw - 14, ay);

    // tilted table graphic: pivot at left, far end raised by the angle
    const ex = ax + Math.cos(rad) * L;
    const ey = ay - Math.sin(rad) * L;
    // reference line and angle arc
    g.lineStyle(1, 0x8fa2ff, 0.35);
    g.lineBetween(ax, ay, ax + Math.min(60, L), ay);
    g.lineStyle(2, 0xffb31f, 0.9);
    const arcR = Math.min(42, L * 0.3);
    let prevX = ax + arcR;
    let prevY = ay;
    for (let k = 1; k <= 10; k++) {
      const a = -(rad * k) / 10;
      const nx = ax + Math.cos(a) * arcR;
      const ny = ay + Math.sin(a) * arcR;
      g.lineBetween(prevX, prevY, nx, ny);
      prevX = nx;
      prevY = ny;
    }

    // support leg at the raised end
    g.lineStyle(3, 0x5b63b8, 0.85);
    g.lineBetween(ex, ey, ex, ay);

    // neon plank with a shaded underside for a 3D look
    g.lineStyle(15, 0x090b28, 0.95);
    g.lineBetween(ax, ay, ex, ey);
    g.lineStyle(10, 0x2ee6ff, 0.85);
    g.lineBetween(ax, ay, ex, ey);
    g.lineStyle(4, 0xd6fbff, 0.95);
    g.lineBetween(ax + Math.cos(rad) * 3, ay - Math.sin(rad) * 3, ex - Math.cos(rad) * 3, ey + Math.sin(rad) * 3);

    // ball resting on the inclined plank
    const bx = ax + Math.cos(rad) * L * 0.68 - Math.sin(rad) * 13;
    const by = ay - Math.sin(rad) * L * 0.68 - Math.cos(rad) * 13;
    g.fillStyle(0x7fe8ff, 0.22);
    g.fillCircle(bx, by, 15);
    g.fillStyle(0x9fb4d8, 1);
    g.fillCircle(bx, by, 9);
    g.fillStyle(0xffffff, 0.9);
    g.fillCircle(bx - 3, by - 3, 3);

    // pivot bolt
    g.fillStyle(0x0a1030, 1);
    g.fillCircle(ax, ay, 4);
    g.lineStyle(1.5, 0x2ee6ff, 1);
    g.strokeCircle(ax, ay, 4);
  }

  // ---------- table colours and 256-colour picker ----------

  tableColors() {
    this.layout.colors = normalizeTableColors(this.layout.colors);
    return this.layout.colors;
  }

  applyTheme() {
    const oldKey = this.theme ? backdropKeyFor(this.theme) : null;
    this.theme = normalizeTableColors(this.layout.colors);
    this.layout.colors = this.theme;
    this.flipperKeys = makeFlipperTextures(this, this.theme);
    if (this.flipperImgs) {
      for (const side of ['L', 'R']) {
        const img = this.flipperImgs[side];
        if (img && img.active) img.setTexture(this.flipperKeys[side]);
      }
    }
    if (this.applyBg) this.applyBg();
    const newKey = backdropKeyFor(this.theme);
    if (oldKey && oldKey !== newKey) {
      for (const key of this.textures.getTextureKeys()) {
        if (key === oldKey || key.startsWith(oldKey + '-custom-') || key.startsWith(oldKey + '-builtin-')) {
          this.textures.remove(key);
        }
      }
    }
  }

  buildColorsPanel() {
    const D = 500;
    this.colorsBlocker = this.add.zone(0, 0, 10, 10).setOrigin(0, 0).setInteractive().setDepth(D - 1);
    this.colorsBlocker.input.enabled = false;
    this.colorsRoot = this.add.container(0, 0).setDepth(D).setVisible(false);
    this.colorsBg = this.add.graphics();
    this.colorsGfx = this.add.graphics();
    this.colorsTitle = this.add
      .text(0, 0, 'TABLE COLOURS', { fontFamily: SANS, fontSize: '13px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(0, 0.5);
    this.colorsHint = this.add
      .text(0, 0, 'TAP A COLOUR TO PICK FROM 256 COLOURS', {
        fontFamily: SANS,
        fontSize: '9px',
        fontStyle: '800',
        color: '#8fa2ff'
      })
      .setOrigin(0, 0.5);
    this.colorsRoot.add([this.colorsBg, this.colorsGfx, this.colorsTitle, this.colorsHint]);
    this.colorsClose = makeChipButton(this, {
      icon: 'x',
      size: 34,
      depth: D + 1,
      onTap: () => this.closeColorsPanel()
    });
    this.colorsRoot.add(this.colorsClose.container);
    this.colorsRows = TABLE_COLOR_FIELDS.map((field) => {
      const label = this.add
        .text(0, 0, field.label, { fontFamily: SANS, fontSize: '11px', fontStyle: '800', color: '#dfe4ff' })
        .setOrigin(0, 0.5);
      const hex = this.add
        .text(0, 0, '', { fontFamily: SANS, fontSize: '11px', fontStyle: '800', color: '#ffffff' })
        .setOrigin(0, 0.5);
      const zone = this.add.zone(0, 0, 10, 38).setInteractive({ useHandCursor: true });
      zone.on('pointerup', () => {
        const cur = tableColorValue(this.tableColors(), field.key);
        this.openColorPicker(field.label, cur, (color) => this.setTableColor(field.key, color));
      });
      this.colorsRoot.add([label, hex, zone]);
      return { field, label, hex, zone };
    });
  }

  openColorsPanel() {
    if (this.creator || this.angleOpen || this.colorsOpen || this.colorOpen || this.missionsOpen || this.bgOpen) return;
    this.drag = null;
    this.colorsOpen = true;
    this.colorsRoot.setVisible(true);
    this.colorsBlocker.input.enabled = true;
    this.refreshColorsPanel();
    haptic('tick');
  }

  closeColorsPanel() {
    if (!this.colorsOpen) return;
    this.colorsOpen = false;
    this.colorsRoot.setVisible(false);
    this.colorsBlocker.input.enabled = false;
  }

  setTableColor(key, color) {
    const colors = this.tableColors();
    const curKey = key === 'outline' ? colors.outline : colors[key];
    if (curKey === color) return;
    this.pushUndo();
    const next = { ...colors };
    next[key] = color;
    this.layout.colors = normalizeTableColors(next);
    this.applyTheme();
    this.refreshColorsPanel();
    haptic('tick');
  }

  refreshColorsPanel() {
    if (!this.colorsOpen || !this.lay) return;
    const w = this.lay.width;
    const h = this.lay.height;
    const pw = Math.min(430, w - 16);
    const ph = Math.min(64 + TABLE_COLOR_FIELDS.length * 44 + 26, h - 16);
    const px = w / 2 - pw / 2;
    const py = h / 2 - ph / 2;
    this.colorsBlocker.setSize(w, h);
    if (this.colorsBlocker.input && this.colorsBlocker.input.hitArea) {
      this.colorsBlocker.input.hitArea.setSize(w, h);
    }
    const g = this.colorsBg;
    g.clear();
    g.fillStyle(0x04051a, 0.72);
    g.fillRect(0, 0, w, h);
    g.fillStyle(0x03041a, 0.85);
    g.fillRoundedRect(px, py + 6, pw, ph, 16);
    g.fillStyle(0x0d0f2e, 0.98);
    g.fillRoundedRect(px, py, pw, ph, 16);
    g.lineStyle(2, 0x9a6bff, 0.9);
    g.strokeRoundedRect(px, py, pw, ph, 16);
    g.lineStyle(1, 0x2ee6ff, 0.35);
    g.strokeRoundedRect(px + 4, py + 4, pw - 8, ph - 8, 12);

    this.colorsTitle.setPosition(px + 16, py + 24);
    const bs = 32;
    this.colorsClose.setSize(bs).setPos(px + pw - 14 - bs / 2, py + 24);
    this.colorsHint.setPosition(px + 16, py + 46);

    const sg = this.colorsGfx;
    sg.clear();
    const colors = this.tableColors();
    const rowTop = py + 62;
    this.colorsRows.forEach((row, i) => {
      const cy = rowTop + i * 44 + 18;
      row.label.setPosition(px + 16, cy);
      const val = tableColorValue(colors, row.field.key);
      const sx = px + 104;
      const avail = px + pw - 16 - sx;
      const sw = Math.min(150, Math.max(64, avail - 78));
      sg.fillStyle(0x03041a, 0.85);
      sg.fillRoundedRect(sx, cy - 15, sw, 30, 8);
      sg.fillStyle(val, 1);
      sg.fillRoundedRect(sx + 2, cy - 13, sw - 4, 26, 7);
      sg.lineStyle(2, 0xffffff, 0.8);
      sg.strokeRoundedRect(sx + 2, cy - 13, sw - 4, 26, 7);
      row.hex.setText(colorHex(val)).setPosition(sx + sw + 10, cy);
      row.zone.setPosition(px + pw / 2, cy).setSize(pw - 16, 38);
      if (row.zone.input && row.zone.input.hitArea) row.zone.input.hitArea.setSize(pw - 16, 38);
    });
  }

  buildColorPicker() {
    const D = 560;
    this.colorBlocker = this.add.zone(0, 0, 10, 10).setOrigin(0, 0).setInteractive().setDepth(D - 1);
    this.colorBlocker.input.enabled = false;
    this.colorRoot = this.add.container(0, 0).setDepth(D).setVisible(false);
    this.colorBg = this.add.graphics();
    this.colorGridGfx = this.add.graphics();
    this.colorTitle = this.add
      .text(0, 0, 'CHOOSE COLOUR', { fontFamily: SANS, fontSize: '13px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(0, 0.5);
    this.colorPreviewLabel = this.add
      .text(0, 0, '', { fontFamily: SANS, fontSize: '11px', fontStyle: '800', color: '#ffffff' })
      .setOrigin(0, 0.5);
    this.colorRoot.add([this.colorBg, this.colorGridGfx, this.colorTitle, this.colorPreviewLabel]);
    this.colorClose = makeChipButton(this, {
      icon: 'x',
      size: 34,
      depth: D + 1,
      onTap: () => this.closeColorPicker()
    });
    this.colorRoot.add(this.colorClose.container);
    this.colorGridZone = this.add.zone(0, 0, 10, 10).setInteractive({ useHandCursor: true });
    this.colorGridZone.on('pointerup', (pointer) => this.pickColorAt(pointer));
    this.colorRoot.add(this.colorGridZone);
  }

  openColorPicker(title, current, onPick) {
    if (this.colorOpen) return;
    this.colorOpen = true;
    this.colorPick = { title, current, onPick, gridX: 0, gridY: 0, cell: 0 };
    if (this.nameInput) this.nameInput.style.display = 'none';
    this.colorRoot.setVisible(true);
    this.colorBlocker.input.enabled = true;
    this.refreshColorPicker();
    haptic('tick');
  }

  closeColorPicker() {
    if (!this.colorOpen) return;
    this.colorOpen = false;
    this.colorPick = null;
    this.colorRoot.setVisible(false);
    this.colorBlocker.input.enabled = false;
    if (this.creator && this.nameInput) this.nameInput.style.display = '';
  }

  refreshColorPicker() {
    if (!this.colorOpen || !this.lay || !this.colorPick) return;
    const w = this.lay.width;
    const h = this.lay.height;
    const cols = 16;
    const maxPw = Math.min(440, w - 12);
    let cell = Math.floor((maxPw - 32) / cols);
    const maxGridByH = Math.floor((h - 24 - 74 - 48) / cols);
    cell = Math.max(10, Math.min(cell, maxGridByH));
    const gridW = cell * cols;
    const pw = Math.max(220, gridW + 32);
    const ph = 74 + gridW + 48;
    const px = w / 2 - pw / 2;
    const py = Math.max(8, h / 2 - ph / 2);
    const gx = px + (pw - gridW) / 2;
    const gy = py + 74;

    this.colorBlocker.setSize(w, h);
    if (this.colorBlocker.input && this.colorBlocker.input.hitArea) {
      this.colorBlocker.input.hitArea.setSize(w, h);
    }
    const g = this.colorBg;
    g.clear();
    g.fillStyle(0x04051a, 0.78);
    g.fillRect(0, 0, w, h);
    g.fillStyle(0x03041a, 0.85);
    g.fillRoundedRect(px, py + 6, pw, ph, 16);
    g.fillStyle(0x0d0f2e, 0.98);
    g.fillRoundedRect(px, py, pw, ph, 16);
    g.lineStyle(2, 0x9a6bff, 0.9);
    g.strokeRoundedRect(px, py, pw, ph, 16);
    g.lineStyle(1, 0x2ee6ff, 0.35);
    g.strokeRoundedRect(px + 4, py + 4, pw - 8, ph - 8, 12);

    this.colorTitle.setText(this.colorPick.title).setPosition(px + 16, py + 24);
    const bs = 32;
    this.colorClose.setSize(bs).setPos(px + pw - 14 - bs / 2, py + 24);

    const gg = this.colorGridGfx;
    gg.clear();
    gg.fillStyle(0x03041a, 1);
    gg.fillRoundedRect(gx - 5, gy - 5, gridW + 10, gridW + 10, 8);
    for (let i = 0; i < PALETTE_256.length; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = gx + col * cell;
      const y = gy + row * cell;
      gg.fillStyle(PALETTE_256[i], 1);
      gg.fillRect(x + 1, y + 1, Math.max(1, cell - 2), Math.max(1, cell - 2));
      if (PALETTE_256[i] === this.colorPick.current) {
        gg.lineStyle(Math.max(1.5, cell * 0.12), 0xffffff, 1);
        gg.strokeRect(x + 0.5, y + 0.5, cell - 1, cell - 1);
      }
    }
    const cur = this.colorPick.current;
    const prevY = gy + gridW + 24;
    gg.fillStyle(0x03041a, 0.9);
    gg.fillRoundedRect(px + 16, prevY - 14, 28, 28, 6);
    gg.fillStyle(cur, 1);
    gg.fillRoundedRect(px + 18, prevY - 12, 24, 24, 5);
    gg.lineStyle(2, 0xffffff, 0.8);
    gg.strokeRoundedRect(px + 18, prevY - 12, 24, 24, 5);
    this.colorPreviewLabel.setText(colorHex(cur)).setPosition(px + 52, prevY);

    this.colorPick.gridX = gx;
    this.colorPick.gridY = gy;
    this.colorPick.cell = cell;
    this.colorGridZone.setPosition(gx + gridW / 2, gy + gridW / 2).setSize(gridW, gridW);
    if (this.colorGridZone.input && this.colorGridZone.input.hitArea) {
      this.colorGridZone.input.hitArea.setSize(gridW, gridW);
    }
  }

  pickColorAt(pointer) {
    const p = this.colorPick;
    if (!p || p.cell <= 0) return;
    const col = Math.floor((pointer.x - p.gridX) / p.cell);
    const row = Math.floor((pointer.y - p.gridY) / p.cell);
    if (col < 0 || col > 15 || row < 0 || row > 15) return;
    const color = PALETTE_256[row * 16 + col];
    const cb = p.onPick;
    this.closeColorPicker();
    if (cb) cb(color);
  }

  // ---------- missions (goals that award the jackpot) ----------

  missionsList() {
    this.layout.missions = normalizeMissions(this.layout.missions);
    return this.layout.missions;
  }

  buildMissionsPanel() {
    const D = 520;
    this.missionsBlocker = this.add.zone(0, 0, 10, 10).setOrigin(0, 0).setInteractive().setDepth(D - 1);
    this.missionsBlocker.input.enabled = false;
    this.missionsRoot = this.add.container(0, 0).setDepth(D).setVisible(false);
    this.missionsBg = this.add.graphics();
    this.missionsGfx = this.add.graphics();
    this.missionsTitle = this.add
      .text(0, 0, 'MISSIONS', { fontFamily: SANS, fontSize: '13px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(0, 0.5);
    this.missionsHint = this.add
      .text(0, 0, 'FINISH EVERY MISSION TO WIN THE JACKPOT', {
        fontFamily: SANS,
        fontSize: '9px',
        fontStyle: '800',
        color: '#8fa2ff'
      })
      .setOrigin(0, 0.5);
    this.missionsRowsRoot = this.add.container(0, 0);
    this.missionsAddZone = this.add.zone(0, 0, 10, 34).setInteractive({ useHandCursor: true });
    this.missionsAddZone.on('pointerup', () => this.addMission());
    this.missionsAddText = this.add
      .text(0, 0, '+ ADD MISSION', { fontFamily: SANS, fontSize: '12px', fontStyle: '900', color: '#ffffff' })
      .setOrigin(0.5);
    this.missionsClose = makeChipButton(this, {
      icon: 'x',
      size: 34,
      depth: D + 1,
      onTap: () => this.closeMissionsPanel()
    });
    this.missionsRoot.add([
      this.missionsBg,
      this.missionsGfx,
      this.missionsTitle,
      this.missionsHint,
      this.missionsRowsRoot,
      this.missionsAddZone,
      this.missionsAddText,
      this.missionsClose.container
    ]);
  }

  openMissionsPanel() {
    if (this.creator || this.angleOpen || this.colorOpen || this.colorsOpen || this.missionsOpen || this.bgOpen) return;
    this.drag = null;
    this.missionsOpen = true;
    this.missionsRoot.setVisible(true);
    this.missionsBlocker.input.enabled = true;
    this.refreshMissionsPanel();
    haptic('tick');
  }

  closeMissionsPanel() {
    if (!this.missionsOpen) return;
    this.missionsOpen = false;
    this.missionsRoot.setVisible(false);
    this.missionsBlocker.input.enabled = false;
  }

  addMission() {
    const list = this.missionsList();
    if (list.length >= MAX_MISSIONS) {
      this.toastMsg('Missions are full');
      return;
    }
    this.pushUndo();
    list.push({ kind: 'bumper', count: 5 });
    this.refreshMissionsPanel();
    haptic('tick');
  }

  cycleMissionKind(i) {
    const list = this.missionsList();
    const m = list[i];
    if (!m) return;
    this.pushUndo();
    m.kind = nextMissionKind(m.kind, 1);
    this.refreshMissionsPanel();
    haptic('tick');
  }

  stepMissionCount(i, dir) {
    const list = this.missionsList();
    const m = list[i];
    if (!m) return;
    const next = Math.max(1, Math.min(99, (m.count || 1) + dir * 5));
    if (next === m.count) return;
    this.pushUndo();
    m.count = next;
    this.refreshMissionsPanel();
    haptic('tick');
  }

  removeMission(i) {
    const list = this.missionsList();
    if (!list[i]) return;
    this.pushUndo();
    list.splice(i, 1);
    this.refreshMissionsPanel();
    haptic('tick');
  }

  refreshMissionsPanel() {
    if (!this.missionsOpen || !this.lay) return;
    const w = this.lay.width;
    const h = this.lay.height;
    const list = this.missionsList();
    const rowH = 40;
    const pw = Math.min(430, w - 16);
    const ph = Math.min(78 + Math.max(1, list.length) * rowH + 60, h - 16);
    const px = w / 2 - pw / 2;
    const py = h / 2 - ph / 2;
    this.missionsBlocker.setSize(w, h);
    if (this.missionsBlocker.input && this.missionsBlocker.input.hitArea) {
      this.missionsBlocker.input.hitArea.setSize(w, h);
    }
    const g = this.missionsBg;
    g.clear();
    g.fillStyle(0x04051a, 0.72);
    g.fillRect(0, 0, w, h);
    g.fillStyle(0x03041a, 0.85);
    g.fillRoundedRect(px, py + 6, pw, ph, 16);
    g.fillStyle(0x0d0f2e, 0.98);
    g.fillRoundedRect(px, py, pw, ph, 16);
    g.lineStyle(2, 0x9a6bff, 0.9);
    g.strokeRoundedRect(px, py, pw, ph, 16);
    g.lineStyle(1, 0x2ee6ff, 0.35);
    g.strokeRoundedRect(px + 4, py + 4, pw - 8, ph - 8, 12);
    this.missionsTitle.setPosition(px + 16, py + 24);
    const bs = 32;
    this.missionsClose.setSize(bs).setPos(px + pw - 14 - bs / 2, py + 24);
    this.missionsHint.setPosition(px + 16, py + 48);

    this.missionsRowsRoot.removeAll(true);
    const sg = this.missionsGfx;
    sg.clear();
    const rowTop = py + 64;
    if (!list.length) {
      const empty = this.add
        .text(px + pw / 2, rowTop + 24, 'NO MISSIONS YET\nTAP + ADD MISSION TO CREATE ONE', {
          fontFamily: SANS,
          fontSize: '10px',
          fontStyle: '800',
          color: '#8fa2ff',
          align: 'center',
          lineSpacing: 4
        })
        .setOrigin(0.5);
      this.missionsRowsRoot.add(empty);
    }
    const labelStyle = { fontFamily: SANS, fontSize: '11px', fontStyle: '800', color: '#dfe4ff' };
    list.forEach((m, i) => {
      const cy = rowTop + i * rowH + rowH / 2;
      sg.fillStyle(0x080a26, 0.92);
      sg.fillRoundedRect(px + 12, cy - 16, pw - 24, 32, 10);
      sg.lineStyle(1.2, 0x3d4388, 0.9);
      sg.strokeRoundedRect(px + 12, cy - 16, pw - 24, 32, 10);
      const kind = this.add.text(px + 22, cy, missionLabel(m), labelStyle).setOrigin(0, 0.5);
      const kindZone = this.add
        .zone(px + 12 + (pw - 190) / 2, cy, Math.max(40, pw - 190), 32)
        .setInteractive({ useHandCursor: true });
      kindZone.on('pointerup', () => this.cycleMissionKind(i));
      const count = this.add
        .text(px + pw - 146, cy, `x${m.count}`, {
          fontFamily: SANS,
          fontSize: '12px',
          fontStyle: '900',
          color: '#ffb31f'
        })
        .setOrigin(0.5);
      const minus = makeChipButton(this, { icon: 'minus', size: 26, depth: 522, onTap: () => this.stepMissionCount(i, -1) });
      minus.setSize(26).setPos(px + pw - 120, cy);
      const plus = makeChipButton(this, { icon: 'plus', size: 26, depth: 522, onTap: () => this.stepMissionCount(i, 1) });
      plus.setSize(26).setPos(px + pw - 88, cy);
      const del = makeChipButton(this, { icon: 'trash-2', size: 26, depth: 522, onTap: () => this.removeMission(i) });
      del.setSize(26).setPos(px + pw - 46, cy);
      this.missionsRowsRoot.add([kind, kindZone, count, minus.container, plus.container, del.container]);
    });
    const addY = py + ph - 34;
    const aw = pw - 36;
    const ax = w / 2;
    sg.fillStyle(0x03041a, 0.85);
    sg.fillRoundedRect(ax - aw / 2, addY - 13, aw, 32, 16);
    sg.fillStyle(0x141a44, 0.95);
    sg.fillRoundedRect(ax - aw / 2, addY - 17, aw, 32, 16);
    sg.lineStyle(2, 0x2ee6ff, 0.9);
    sg.strokeRoundedRect(ax - aw / 2, addY - 17, aw, 32, 16);
    this.missionsAddZone.setPosition(ax, addY - 1).setSize(aw, 34);
    if (this.missionsAddZone.input && this.missionsAddZone.input.hitArea) {
      this.missionsAddZone.input.hitArea.setSize(aw, 34);
    }
    this.missionsAddText.setPosition(ax, addY - 1).setText(list.length >= MAX_MISSIONS ? 'MISSIONS FULL' : '+ ADD MISSION');
  }

  // ---------- imported background pictures ----------

  selectedDecalObj() {
    if (!this.selectedDecal) return null;
    return (this.layout.decals || []).find((d) => d.id === this.selectedDecal) || null;
  }

  buildDecalPanel() {
    this.decalPanel = this.add.container(0, 0).setDepth(310).setVisible(false);
    this.decalPanelBg = this.add.graphics();
    this.decalPanelTitle = this.add
      .text(0, 0, 'PICTURE', { fontFamily: SANS, fontSize: '12px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(0, 0.5);
    this.decalPanelHint = this.add
      .text(0, 0, 'DRAG TO MOVE', {
        fontFamily: SANS,
        fontSize: '9px',
        fontStyle: '700',
        color: '#8fa2ff',
        wordWrap: { width: 120 }
      })
      .setOrigin(0, 0.5);
    this.decalOutlineLabel = this.add
      .text(0, 0, 'MAKE EDGES SOLID', {
        fontFamily: SANS,
        fontSize: '9px',
        fontStyle: '800',
        color: '#8fa2ff'
      })
      .setOrigin(0, 0.5);
    // The panel background and labels go in first so the buttons sit on top.
    this.decalPanel.add([this.decalPanelBg, this.decalPanelTitle, this.decalPanelHint, this.decalOutlineLabel]);
    const mk = (icon, onTap, hot = false) => {
      const c = makeChipButton(this, { icon, size: 28, hot, depth: 311, onTap });
      this.decalPanel.add(c.container);
      return c;
    };
    this.decalBtnSmaller = mk('minus', () => this.scaleDecal(1 / 1.2));
    this.decalBtnBigger = mk('plus', () => this.scaleDecal(1.2));
    this.decalBtnRotate = mk('rotate-cw', () => this.rotateDecal());
    this.decalBtnDelete = mk('trash-2', () => this.deleteDecal(), true);
    this.decalBtnDone = mk('check', () => this.closeDecalPanel(), true);
    this.decalBtnOutline = mk('scan', () => this.toggleDecalOutline());
    this.decalPanelVisible = false;
  }

  refreshDecalPanel() {
    const d = this.selectedDecalObj();
    const show = !!d && !this.creator && !!this.lay;
    this.decalPanelVisible = show;
    this.decalPanel.setVisible(show);
    if (!show) return;
    const w = this.lay.width;
    const h = this.lay.height;
    const pw = Math.max(124, Math.min(204, this.sideW ? this.sideW - 12 : 150));
    const ph = 146;
    const px = 6;
    const py = (this.area ? this.area.y : 60);
    const g = this.decalPanelBg;
    g.clear();
    g.fillStyle(0x03041a, 0.85);
    g.fillRoundedRect(px, py + 5, pw, ph, 14);
    g.fillStyle(0x0d0f2e, 0.97);
    g.fillRoundedRect(px, py, pw, ph, 14);
    g.lineStyle(2, 0x2ee6ff, 0.9);
    g.strokeRoundedRect(px, py, pw, ph, 14);
    g.lineStyle(1, 0x9a6bff, 0.4);
    g.strokeRoundedRect(px + 4, py + 4, pw - 8, ph - 8, 10);
    this.decalPanelTitle.setPosition(px + 10, py + 20).setFontSize(pw < 170 ? 10 : 12);
    this.decalPanelHint.setPosition(px + 10, py + 110).setWordWrapWidth(Math.max(40, pw - 20));
    this.decalPanelHint.setText(`DRAG TO MOVE · CORNER TO RESIZE · ${Math.round(d.w)}x${Math.round(d.h)}`);
    const bs = pw >= 140 ? 24 : 20;
    const gap = 3;
    let bx = px + pw - 10 - bs / 2;
    const by = py + 44;
    this.decalBtnDone.setSize(bs).setPos(bx, by);
    bx -= bs + gap;
    this.decalBtnDelete.setSize(bs).setPos(bx, by);
    bx -= bs + gap;
    this.decalBtnRotate.setSize(bs).setPos(bx, by);
    bx -= bs + gap;
    this.decalBtnBigger.setSize(bs).setPos(bx, by);
    bx -= bs + gap;
    this.decalBtnSmaller.setSize(bs).setPos(bx, by);
    const oy = py + 79;
    const os = Math.min(bs, 22);
    this.decalBtnOutline.setSize(os).setPos(px + 10 + os / 2, oy);
    const hasSolid = !!d.solid && Array.isArray(d.outline) && d.outline.length > 0;
    this.decalBtnOutline.setHot(hasSolid);
    this.decalOutlineLabel
      .setPosition(px + 10 + os + 6, oy)
      .setFontSize(pw < 150 ? 8 : 9)
      .setColor(hasSolid ? '#2ee6ff' : '#8fa2ff')
      .setText(this.outlineBusy ? 'TRACING OUTLINE…' : hasSolid ? 'EDGES SOLID: ON' : 'MAKE EDGES SOLID');
  }

  pickDecal() {
    if (this.creator || this.angleOpen || this.colorsOpen || this.colorOpen || this.missionsOpen || this.bgOpen) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/jpg,image/gif,.gif';
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    input.style.top = '0';
    document.body.appendChild(input);
    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      input.remove();
      if (!file) return;
      const isGif = /gif/i.test(file.type || '') || /\.gif$/i.test(file.name || '');
      if (!isGif && !/^image\/(png|jpe?g)$/i.test(file.type)) {
        this.toastMsg('Please choose a PNG, JPG or GIF image');
        return;
      }
      if (isGif && file.size > MAX_GIF_BYTES) {
        this.toastMsg(`GIF is too large — choose one under ${Math.round(MAX_GIF_BYTES / 1024)} KB`);
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => this.toastMsg('Could not read that file');
      reader.onload = () => {
        const raw = String(reader.result || '');
        if (isGif || isGifDataUrl(raw)) {
          this.addGifDecal(raw);
          return;
        }
        const img = new Image();
        img.onerror = () => this.toastMsg('Could not read that image');
        img.onload = () => this.addDecalFromImage(img, file.type);
        img.src = raw;
      };
      reader.readAsDataURL(file);
    });
    input.click();
  }

  // Imported GIFs become animated picture layers: the original GIF data stays
  // in the layout and its frames are played back on the picture.
  addGifDecal(src) {
    if (!isGifDataUrl(src) || src.length > MAX_GIF_CHARS) {
      this.toastMsg('Could not use that GIF');
      return;
    }
    if (!Array.isArray(this.layout.decals)) this.layout.decals = [];
    if (this.layout.decals.length >= MAX_DECALS) {
      this.toastMsg(`Picture limit reached (${MAX_DECALS})`);
      return;
    }
    loadGifAnimation(src, DECAL_GIF_OPTIONS)
      .then((anim) => {
        if (!this.sys || !this.sys.isActive()) return;
        if (!anim || !anim.width || !anim.height) {
          this.toastMsg('Could not read that GIF');
          return;
        }
        this.placeGifDecal(src, anim.width, anim.height);
      })
      .catch(() => {
        if (this.sys && this.sys.isActive()) this.toastMsg('Could not read that GIF');
      });
  }

  placeGifDecal(src, iw, ih) {
    if (!Array.isArray(this.layout.decals)) this.layout.decals = [];
    if (this.layout.decals.length >= MAX_DECALS) {
      this.toastMsg(`Picture limit reached (${MAX_DECALS})`);
      return;
    }
    const size = decalFitSize(iw, ih);
    const decal = {
      id: newDecalId(),
      src,
      x: TABLE.W / 2,
      y: TABLE.H / 2,
      w: size.w,
      h: size.h,
      rot: 0
    };
    this.pushUndo();
    this.layout.decals.push(decal);
    this.selected = null;
    this.selectedDecal = decal.id;
    this.mode = 'move';
    setDraft(this.layout);
    if (this.bgOpen) this.closeBgPanel();
    this.refresh();
    this.toastMsg('Animated picture added — drag it to place it');
    haptic('tick');
  }

  addDecalFromImage(img, mime) {
    if (!img.width || !img.height) {
      this.toastMsg('Could not read that image');
      return;
    }
    if (!Array.isArray(this.layout.decals)) this.layout.decals = [];
    if (this.layout.decals.length >= MAX_DECALS) {
      this.toastMsg(`Picture limit reached (${MAX_DECALS})`);
      return;
    }
    const maxDim = 420;
    const k = Math.min(1, maxDim / Math.max(img.width, img.height));
    const cw = Math.max(1, Math.round(img.width * k));
    const ch = Math.max(1, Math.round(img.height * k));
    const canvas = document.createElement('canvas');
    canvas.width = cw;
    canvas.height = ch;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, cw, ch);
    const isPng = /png/i.test(mime || '');
    let data;
    try {
      data = canvas.toDataURL(isPng ? 'image/png' : 'image/jpeg', 0.82);
    } catch (e) {
      this.toastMsg('Could not use that image');
      return;
    }
    const size = decalFitSize(img.width, img.height);
    const decal = {
      id: newDecalId(),
      src: data,
      x: TABLE.W / 2,
      y: TABLE.H / 2,
      w: size.w,
      h: size.h,
      rot: 0
    };
    this.pushUndo();
    this.layout.decals.push(decal);
    this.selected = null;
    this.selectedDecal = decal.id;
    this.mode = 'move';
    setDraft(this.layout);
    this.refresh();
    this.toastMsg('Picture added — drag it to place it');
    haptic('tick');
  }

  scaleDecal(f) {
    const d = this.selectedDecalObj();
    if (!d) return;
    const nw = Math.max(24, Math.min(TABLE.W * 1.5, d.w * f));
    const nh = Math.max(24, Math.min(TABLE.H * 1.5, d.h * f));
    if (Math.abs(nw - d.w) < 0.5 && Math.abs(nh - d.h) < 0.5) return;
    this.pushUndo();
    d.w = nw;
    d.h = nh;
    setDraft(this.layout);
    const item = this.decalItems.find((it) => it.decal.id === d.id);
    if (item) resizeDecalItem(item, nw, nh);
    else this.refresh();
    this.refreshDecalOutlines();
    this.drawOverlay(this.time ? this.time.now : 0);
    this.refreshDecalPanel();
    haptic('tick');
  }

  rotateDecal() {
    const d = this.selectedDecalObj();
    if (!d) return;
    this.pushUndo();
    d.rot = (d.rot || 0) + Math.PI / 12;
    setDraft(this.layout);
    const item = this.decalItems.find((it) => it.decal.id === d.id);
    if (item) {
      item.img.setRotation(d.rot);
      if (item.decal) item.decal.rot = d.rot;
    } else {
      this.refresh();
    }
    this.refreshDecalOutlines();
    this.drawOverlay(this.time ? this.time.now : 0);
    this.refreshDecalPanel();
    haptic('tick');
  }

  async toggleDecalOutline() {
    const d = this.selectedDecalObj();
    if (!d || this.outlineBusy) return;
    if (d.solid && Array.isArray(d.outline) && d.outline.length) {
      this.pushUndo();
      d.solid = false;
      d.outline = [];
      setDraft(this.layout);
      const item = this.decalItems.find((it) => it.decal.id === d.id);
      if (item && item.decal) {
        item.decal.solid = false;
        item.decal.outline = [];
      }
      this.refreshDecalOutlines();
      this.refreshDecalPanel();
      this.toastMsg('Picture edges are no longer solid');
      haptic('tick');
      return;
    }
    this.outlineBusy = true;
    this.refreshDecalPanel();
    const segs = await traceDecalOutline(d.src);
    this.outlineBusy = false;
    if (!this.sys || !this.sys.isActive()) return;
    const cur = (this.layout.decals || []).find((x) => x.id === d.id);
    if (!cur) {
      this.refreshDecalPanel();
      return;
    }
    if (!segs || !segs.length) {
      this.toastMsg('Could not trace that picture');
      this.refreshDecalPanel();
      return;
    }
    this.pushUndo();
    cur.solid = true;
    cur.outline = segs;
    setDraft(this.layout);
    const item = this.decalItems.find((it) => it.decal.id === cur.id);
    if (item && item.decal) {
      item.decal.solid = true;
      item.decal.outline = segs;
    }
    this.refreshDecalOutlines();
    this.refreshDecalPanel();
    this.toastMsg('Solid outline added — the ball bounces off this picture');
    haptic('impact');
  }

  deleteDecal() {
    const d = this.selectedDecalObj();
    if (!d) return;
    this.pushUndo();
    this.layout.decals = (this.layout.decals || []).filter((x) => x.id !== d.id);
    this.selectedDecal = null;
    setDraft(this.layout);
    this.refresh();
    this.toastMsg('Picture deleted — Undo brings it back');
    haptic('tick');
  }

  closeDecalPanel() {
    this.selectedDecal = null;
    this.refresh();
  }

  hitTestDecal(pt) {
    const list = this.layout.decals || [];
    for (let i = list.length - 1; i >= 0; i--) {
      if (decalContains(list[i], pt.x, pt.y)) return i;
    }
    return -1;
  }

  // ---------- layout ----------

  onResize(gameSize) {
    const w = gameSize.width;
    const h = gameSize.height;
    this.cameras.resize(w, h);

    const lay = computeLayout(w, h);
    this.lay = lay;

    const top = lay.hud.y + BAR_H;
    const sideW = Math.min(204, Math.max(136, Math.round(w * 0.42)));
    this.sideW = sideW;
    const area = {
      x: sideW + 6,
      y: top + 4,
      w: Math.max(120, w - sideW - 10),
      h: Math.max(140, h - top - 8)
    };
    this.area = area;
    this.stripH = 0;
    this.fitZoom = lay.landscape
      ? Math.min(area.w / TABLE.H, area.h / TABLE.W)
      : Math.min(area.w / TABLE.W, area.h / TABLE.H);
    this.zoomLevel = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, this.zoomLevel || ZOOM_MIN));
    this.zoom = this.fitZoom * this.zoomLevel;

    this.touchPoints.clear();
    this.pinch = null;
    this.pan = null;
    this.drag = null;
    this.zoomSliderDrag = false;

    const L = TABLE.H / 2 - 480;
    const rot = lay.rotation;
    this.tableRoot.setPosition(
      area.x + area.w / 2 + Math.sin(rot) * this.zoom * L,
      area.y + area.h / 2 - Math.cos(rot) * this.zoom * L
    );
    this.tableRoot.setScale(this.zoom);
    this.tableRoot.setRotation(rot);
    this.clampTableView();

    this.layoutBars(lay, area, 0);
    this.drawGrid();
    this.refresh();
    this.refreshZoomUi();
    if (this.creator) this.layoutCreator();
    if (this.angleOpen) this.refreshAnglePanel();
    if (this.colorsOpen) this.refreshColorsPanel();
    if (this.colorOpen) this.refreshColorPicker();
    if (this.missionsOpen) this.refreshMissionsPanel();
    if (this.bgOpen) this.refreshBgPanel();
    if (this.decalPanelVisible) this.refreshDecalPanel();
  }

  layoutBars(lay, area, strip) {
    const w = lay.width;
    const h = lay.height;
    const barTop = lay.hud.y;

    const g = this.barBg;
    g.clear();
    g.fillStyle(0x03041a, 0.8);
    g.fillRect(0, barTop + BAR_H, w, 5);
    g.fillStyle(0x0b0e2c, 0.96);
    g.fillRect(0, barTop, w, BAR_H);
    g.fillStyle(0xffffff, 0.07);
    g.fillRect(0, barTop, w, 2);
    g.fillStyle(0x03041a, 0.7);
    g.fillRect(0, barTop + BAR_H - 5, w, 3);
    g.fillStyle(0x2ee6ff, 0.9);
    g.fillRect(0, barTop + BAR_H - 2, w / 2, 2);
    g.fillStyle(0xff3fb4, 0.9);
    g.fillRect(w / 2, barTop + BAR_H - 2, w / 2, 2);

    const btns = [
      this.btnUndo, this.btnClear, this.btnSnap, this.btnBg, this.btnBgClear, this.btnDecal, this.btnExport,
      this.btnSave, this.btnRotate, this.btnAngle, this.btnColors, this.btnMissions, this.btnTables, this.btnPlay
    ];
    const pad = 6;
    const gap = 4;
    const bw = Math.min(40, (w - pad * 2 - gap * (btns.length - 1)) / btns.length);
    const totalW = bw * btns.length + gap * (btns.length - 1);
    const startX = (w - totalW) / 2;
    const cyTop = barTop + BAR_H / 2 - 1;
    btns.forEach((b, i) => b.setSize(bw).setPos(startX + bw / 2 + i * (bw + gap), cyTop));

    // left sidebar with the block palette so nothing covers the table
    const sideW = this.sideW || Math.min(204, Math.max(136, Math.round(w * 0.42)));
    const sy = barTop + BAR_H;
    const sg = this.stripGfx;
    sg.clear();
    sg.fillStyle(0x03041a, 0.8);
    sg.fillRect(sideW, sy, 4, h - sy);
    sg.fillStyle(0x0b0e2c, 0.96);
    sg.fillRect(0, sy, sideW, h - sy);
    sg.fillStyle(0x9a6bff, 0.8);
    sg.fillRect(sideW - 2, sy, 2, h - sy);

    const spad = 8;
    const chipGap = 4;
    const cols = sideW >= 150 ? 4 : 3;
    const baseIdx = BUILTIN_KINDS.length;
    const rowsBase = Math.ceil(baseIdx / cols);
    const customCount = 1 + this.customChips.length;
    const rowsCustom = Math.ceil(customCount / cols);
    const dockTop = h - 8 - ZOOM_DOCK_H;
    const availH = dockTop - sy - 4;
    let size = Math.min(34, Math.floor((sideW - spad * 2 - chipGap * (cols - 1)) / cols));
    const totalHeight = (s) => {
      const cs = Math.min(s, 30);
      return 10 + rowsBase * (s + chipGap) + 4 + rowsCustom * (cs + chipGap) + 22;
    };
    while (size > 20 && totalHeight(size) > availH) size--;
    const csize = Math.min(size, 30);
    const cell = size + chipGap;
    const ccell = csize + chipGap;
    const gridW = size * cols + chipGap * (cols - 1);
    const gridX0 = (sideW - gridW) / 2 + size / 2;
    const gridY0 = sy + 10 + size / 2;
    BUILTIN_KINDS.forEach((kind, i) => {
      this.chips[kind].setSize(size).setPos(gridX0 + (i % cols) * cell, gridY0 + Math.floor(i / cols) * cell);
    });
    const cgridW = csize * cols + chipGap * (cols - 1);
    const cgridX = (sideW - cgridW) / 2 + csize / 2;
    const cgridY = gridY0 + (rowsBase - 1) * cell + size / 2 + 4 + csize / 2;
    const placeCustom = (chip, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      chip.setSize(csize).setPos(cgridX + col * ccell, cgridY + row * ccell);
    };
    placeCustom(this.btnNew, 0);
    this.customChips.forEach((c, i) => placeCustom(c.chip, i + 1));

    const hintY = Math.min(dockTop - 12, cgridY + (rowsCustom - 1) * ccell + csize / 2 + 6 + 10);
    this.hintText.setPosition(sideW / 2, hintY);
    this.hintText.setFontSize(9);
    this.hintText.setWordWrapWidth(Math.max(80, sideW - 12));
    this.layoutZoomDock(sideW, h);
    this.updatePalette();
  }

  // ---------- drawing ----------

  drawGrid() {
    const g = this.gridGfx;
    g.clear();
    if (!this.snapOn) return;
    g.fillStyle(0x8fa2ff, 0.22);
    for (let x = GRID; x < TABLE.W; x += GRID) {
      for (let y = GRID; y < TABLE.H; y += GRID) g.fillCircle(x, y, 1.6);
    }
    g.lineStyle(1, 0x8fa2ff, 0.06);
    for (let x = GRID * 2; x < TABLE.W; x += GRID * 2) g.lineBetween(x, 0, x, TABLE.H);
    for (let y = GRID * 2; y < TABLE.H; y += GRID * 2) g.lineBetween(0, y, TABLE.W, y);
  }

  drawOverlay(time) {
    const g = this.overlay;
    g.clear();
    if (this.creator) return;
    const b = this.selectedBlock();
    if (!b) {
      const d = this.selectedDecalObj();
      if (d) {
        const pulse = 0.6 + 0.4 * Math.sin(time / 170);
        const c = Math.cos(d.rot || 0);
        const s = Math.sin(d.rot || 0);
        const hw = d.w / 2 + 4;
        const hh = d.h / 2 + 4;
        const corners = [
          [-hw, -hh],
          [hw, -hh],
          [hw, hh],
          [-hw, hh]
        ].map(([lx, ly]) => ({ x: d.x + lx * c - ly * s, y: d.y + lx * s + ly * c }));
        g.lineStyle(2.5, 0xffffff, pulse);
        for (let i = 0; i < 4; i++) {
          const p = corners[i];
          const q = corners[(i + 1) % 4];
          g.lineBetween(p.x, p.y, q.x, q.y);
        }
        g.lineStyle(1.5, 0x2ee6ff, 0.9);
        g.strokeCircle(d.x, d.y, 4);
        // corner resize handle for pictures and animated GIFs
        const hx = d.x + (d.w / 2) * c - (d.h / 2) * s;
        const hy = d.y + (d.w / 2) * s + (d.h / 2) * c;
        g.fillStyle(0xffffff, 1);
        g.fillCircle(hx, hy, 8);
        g.lineStyle(2, 0x2ee6ff, 1);
        g.strokeCircle(hx, hy, 8);
        g.fillStyle(0x0a1030, 1);
        g.fillCircle(hx, hy, 2.5);
      }
      return;
    }

    const type = BLOCK_TYPES[b.type];
    const box = type.bounds(b);
    const pulse = 0.6 + 0.4 * Math.sin(time / 170);
    const pad = 8;
    g.lineStyle(2.5, 0xffffff, pulse);
    g.strokeRoundedRect(box.x - pad, box.y - pad, box.w + pad * 2, box.h + pad * 2, 10);
    g.lineStyle(1.5, 0x2ee6ff, 0.85);
    g.strokeRoundedRect(box.x - pad - 4, box.y - pad - 4, box.w + pad * 2 + 8, box.h + pad * 2 + 8, 13);
    g.fillStyle(0xffffff, 0.9);
    g.fillCircle(b.x, b.y, 3.4);

    if (isBumperBlock(b)) {
      const hx = b.x + (b.r + 18) * Math.SQRT1_2;
      const hy = b.y + (b.r + 18) * Math.SQRT1_2;
      g.fillStyle(0xffffff, 1);
      g.fillCircle(hx, hy, 8);
      g.lineStyle(2, 0x2ee6ff, 1);
      g.strokeCircle(hx, hy, 8);
      g.fillStyle(0x0a1030, 1);
      g.fillCircle(hx, hy, 2.5);
    }
  }

  refresh() {
    this.rebuildDecals();
    this.rebuildBlocks();
    this.rebuildCustomChips();
    if (this.lay) this.layoutBars(this.lay, this.area, this.stripH);
    this.drawOverlay(this.time ? this.time.now : 0);
    this.updatePalette();
    this.updatePanel();
    this.updateBar();
  }

  updatePalette() {
    for (const kind of BUILTIN_KINDS) {
      this.chips[kind].setActive(this.mode !== 'place' || this.paletteKind === kind);
      this.chips[kind].setHot(this.mode === 'place' && this.paletteKind === kind);
    }
    for (const c of this.customChips) {
      c.chip.setActive(this.mode !== 'place' || this.paletteKind === c.kind);
      c.chip.setHot(this.mode === 'place' && this.paletteKind === c.kind);
    }
    if (this.mode === 'place') {
      const def = this.paletteDef(this.paletteKind);
      const label = def
        ? String(def.name).toUpperCase()
        : BLOCK_TYPES[this.paletteKind]
          ? BLOCK_TYPES[this.paletteKind].label
          : 'BLOCK';
      this.hintText.setText(`TAP THE TABLE TO PLACE: ${label}`);
    } else {
      this.hintText.setText(
        COARSE
          ? 'Tap a block, then tap the table — drag blocks to move, tap to edit'
          : 'Drag to move · R rotate · C copy · Del remove · Ctrl+Z undo · G grid · Enter preview'
      );
    }
    this.palette.setVisible(!this.selectedBlock() && !this.creator);
  }

  updateBar() {
    this.btnUndo.setActive(this.undoStack.length > 0);
    this.btnSnap.setActive(this.snapOn);
    this.btnBgClear.setActive(!!this.layout.bg);
    this.btnBg.setHot(!!this.layout.bg);
    if (this.btnDecal) this.btnDecal.setHot((this.layout.decals || []).length > 0);
  }

  selectedBlock() {
    return this.selected === null ? null : this.layout.blocks[this.selected] || null;
  }

  fieldValue(b, f) {
    if (f.get) return f.get(b);
    if (b[f.key] !== undefined && b[f.key] !== null) return b[f.key];
    if (f.key === 'color') return (BLOCK_TYPES[b.type] && BLOCK_TYPES[b.type].tint) ?? 0x2ee6ff;
    return 0;
  }

  formatField(f, v) {
    if (typeof f.format === 'function') return f.format(v);
    const dec = f.decimals ?? 0;
    const text = dec > 0 ? v.toFixed(dec) : String(Math.round(v));
    return text + (f.suffix || '');
  }

  // ---------- settings panel ----------

  updatePanel() {
    const b = this.selectedBlock();
    if (!b) {
      this.panel.setVisible(false);
      this.panelTab = 'block';
      const hasDecal = !!this.selectedDecalObj();
      this.refreshDecalPanel();
      this.palette.setVisible(!this.creator && !hasDecal);
      return;
    }

    this.decalPanelVisible = false;
    this.decalPanel.setVisible(false);
    this.panel.setVisible(true);
    this.palette.setVisible(false);
    const soundMode = this.panelTab === 'sound';
    this.panelTitle.setText(blockLabel(b) + (soundMode ? ' · SOUND' : ''));
    this.btnSound.setHot(soundMode);
    this.btnRot.container.setVisible(!soundMode && isBlockRotatable(b));

    let numeric;
    let color;
    if (soundMode) {
      numeric = sfxFields().filter((f) => f.kind === 'number');
      color = null;
    } else {
      const fields = blockFields(b);
      numeric = fields.filter((f) => f.kind === 'number');
      color = fields.find((f) => f.kind === 'color') || null;
    }

    this.rows.forEach((row, i) => {
      const f = numeric[i] || null;
      row.field = f;
      const on = !!f;
      row.label.setVisible(on);
      row.value.setVisible(on);
      row.minus.container.setVisible(on);
      row.plus.container.setVisible(on);
      if (on) {
        row.label.setText(f.label);
        row.value.setText(this.formatField(f, this.fieldValue(b, f)));
      }
    });

    this.swatchRow.field = color;
    this.swatchRow.label.setVisible(!!color);
    this.swatchRow.hex.setVisible(!!color);
    this.swatchRow.zones.forEach((z) => z.setVisible(!!color));
    if (color) this.swatchRow.label.setText(color.label);

    this.waveRow.label.setVisible(soundMode);
    this.waveGfx.setVisible(soundMode);
    this.waveRow.texts.forEach((t) => t.setVisible(soundMode));
    this.waveRow.zones.forEach((z) => {
      z.setVisible(soundMode);
      if (z.input) z.input.enabled = soundMode;
    });
    this.btnTest.setVisible(soundMode);
    this.testLabel.setVisible(soundMode);
    if (this.btnTest.input) this.btnTest.input.enabled = soundMode;

    this.layoutPanel(numeric.length, !!color, soundMode);
  }

  layoutPanel(numCount, hasColor, soundMode = false) {
    const b = this.selectedBlock();
    if (!b) return;

    const pw = Math.max(124, Math.min(204, (this.sideW || 180) - 12));
    const px = 6;
    const py = this.area ? this.area.y : 58;
    const ph = 74 + numCount * ROW_H + (hasColor ? 44 : 0) + (soundMode ? 78 : 0) + 8;

    const g = this.panelBg;
    g.clear();
    g.fillStyle(0x03041a, 0.85);
    g.fillRoundedRect(px, py + 5, pw, ph, 14);
    g.fillStyle(0x0d0f2e, 0.97);
    g.fillRoundedRect(px, py, pw, ph, 14);
    g.lineStyle(2, 0x9a6bff, 0.9);
    g.strokeRoundedRect(px, py, pw, ph, 14);
    g.lineStyle(1, 0x2ee6ff, 0.35);
    g.strokeRoundedRect(px + 4, py + 4, pw - 8, ph - 8, 12);
    g.lineStyle(1.5, 0xffffff, 0.13);
    g.strokeRoundedRect(px + 4, py + 4, pw - 8, 22, 10);

    this.panelTitle.setPosition(px + 10, py + 20).setFontSize(pw < 170 ? 10 : 12);

    // action buttons in their own row under the title
    const bs = pw >= 140 ? 26 : 22;
    const gap = 3;
    let bx = px + pw - 10 - bs / 2;
    const by = py + 46;
    this.btnDel.setSize(bs).setPos(bx, by);
    bx -= bs + gap;
    this.btnDup.setSize(bs).setPos(bx, by);
    if (!soundMode && isBlockRotatable(b)) {
      bx -= bs + gap;
      this.btnRot.setSize(bs).setPos(bx, by);
    }
    bx -= bs + gap;
    this.btnSound.setSize(bs).setPos(bx, by);

    const rowTop = py + 74;
    const plusX = px + pw - 14;
    const minusX = px + pw - 58;
    const valueX = (plusX + minusX) / 2;
    const labelSize = pw < 170 ? 9 : 10;

    this.rows.forEach((row, i) => {
      if (!row.field) return;
      const cy = rowTop + i * ROW_H + ROW_H / 2 - 4;
      row.label.setPosition(px + 8, cy).setFontSize(labelSize);
      row.value.setPosition(valueX, cy).setFontSize(pw < 170 ? 11 : 13);
      row.minus.setSize(22).setPos(minusX, cy);
      row.plus.setSize(22).setPos(plusX, cy);
    });

    const sg = this.swatchGfx;
    sg.clear();
    if (hasColor) {
      const f = this.swatchRow.field;
      const cy = rowTop + numCount * ROW_H + 20;
      this.swatchRow.label.setPosition(px + 8, cy).setFontSize(labelSize);
      const val = this.fieldValue(b, f);
      const sx = px + 54;
      const avail = px + pw - 10 - sx;
      const sw = Math.max(28, Math.min(86, avail - 48));
      sg.fillStyle(val, 1);
      sg.fillRoundedRect(sx, cy - 13, sw, 26, 8);
      sg.lineStyle(2, 0xffffff, 0.85);
      sg.strokeRoundedRect(sx, cy - 13, sw, 26, 8);
      this.swatchRow.hex.setText(colorHex(val)).setPosition(sx + sw + 6, cy).setFontSize(10);
      const zone = this.swatchRow.zones[0];
      const zw = Math.min(avail, sw + 58);
      zone.setPosition(sx + zw / 2, cy).setSize(zw, 34);
      if (zone.input && zone.input.hitArea) zone.input.hitArea.setSize(zw, 34);
    }

    const wg = this.waveGfx;
    wg.clear();
    if (soundMode) {
      const waveY = rowTop + numCount * ROW_H + 6;
      this.waveRow.label.setPosition(px + 8, waveY).setFontSize(labelSize);
      const wy = waveY + 26;
      wg.fillStyle(0x080a26, 0.9);
      wg.fillRoundedRect(px + 8, wy - 13, pw - 16, 28, 8);
      const startX = px + 12;
      const avail = pw - 24;
      const n = this.waveRow.zones.length;
      const gapW = avail / n;
      const chipW = Math.min(38, gapW - 3);
      const waves = sfxWaves();
      const cur = getSfx(b).wave;
      this.waveRow.zones.forEach((z, i) => {
        const x = startX + (i + 0.5) * gapW;
        z.setPosition(x, wy).setSize(chipW, 24);
        if (z.input && z.input.hitArea) z.input.hitArea.setSize(chipW, 24);
        const on = waves[i].id === cur;
        wg.fillStyle(0x03041a, 0.85);
        wg.fillRoundedRect(x - chipW / 2, wy - 10, chipW, 24, 8);
        wg.fillStyle(on ? 0x2ee6ff : 0x151a44, on ? 0.28 : 1);
        wg.fillRoundedRect(x - chipW / 2, wy - 13, chipW, 24, 8);
        wg.lineStyle(on ? 2 : 1.5, on ? 0x2ee6ff : 0x4a4f8c, on ? 1 : 0.85);
        wg.strokeRoundedRect(x - chipW / 2, wy - 13, chipW, 24, 8);
        this.waveRow.texts[i].setPosition(x, wy - 1).setFontSize(chipW < 28 ? 7 : 8);
      });

      const ty = py + ph - 24;
      const tx = px + 10;
      const tw = pw - 20;
      const th = 28;
      g.fillStyle(0x03041a, 0.85);
      g.fillRoundedRect(tx, ty - th / 2 + 4, tw, th, 16);
      g.fillStyle(0x2a1048, 0.95);
      g.fillRoundedRect(tx, ty - th / 2, tw, th, 16);
      g.lineStyle(2, 0xff3fb4, 0.9);
      g.strokeRoundedRect(tx, ty - th / 2, tw, th, 16);
      this.btnTest.setPosition(tx + tw / 2, ty).setSize(tw, th);
      if (this.btnTest.input && this.btnTest.input.hitArea) this.btnTest.input.hitArea.setSize(tw, th);
      this.testLabel.setPosition(tx + tw / 2, ty).setFontSize(10);
    }
  }

  togglePanelTab() {
    if (!this.selectedBlock()) return;
    this.panelTab = this.panelTab === 'sound' ? 'block' : 'sound';
    this.updatePanel();
    haptic('tick');
  }

  setWave(i) {
    const b = this.selectedBlock();
    const waves = sfxWaves();
    if (!b || !waves[i]) return;
    if (getSfx(b).wave === waves[i].id) return;
    this.pushUndo();
    ensureSfx(b).wave = waves[i].id;
    this.refresh();
    haptic('tick');
  }

  testBlockSound() {
    const b = this.selectedBlock();
    if (!b) return;
    unlockAudio();
    playSynth(getSfx(b));
    haptic('tick');
  }

  stepField(field, dir) {
    const b = this.selectedBlock();
    if (!b || !field) return;
    this.pushUndo();
    const cur = this.fieldValue(b, field);
    const dec = field.decimals ?? 0;
    const mult = dec > 0 ? Math.pow(10, dec) : 1;
    let v = cur + dir * field.step;
    v = Math.max(field.min, Math.min(field.max, v));
    v = Math.round(v * mult) / mult;
    if (field.set) field.set(b, v);
    else b[field.key] = v;
    this.refresh();
    haptic('tick');
  }

  openBlockColorPicker() {
    const b = this.selectedBlock();
    const f = this.swatchRow.field;
    if (!b || !f) return;
    const cur = this.fieldValue(b, f);
    this.openColorPicker(f.label, cur, (color) => {
      const blk = this.selectedBlock();
      if (!blk) return;
      this.pushUndo();
      if (f.set) f.set(blk, color);
      else blk[f.key] = color;
      this.refresh();
      haptic('tick');
    });
  }

  // ---------- input ----------

  setupInput() {
    this.input.on('pointerdown', (pointer, currentlyOver) => {
      if (currentlyOver && currentlyOver.length) return;
      this.onPointerDown(pointer);
    });
    this.input.on('pointermove', (pointer) => {
      if (this.angleSliderDrag) this.dragAngle(pointer);
      else if (this.zoomSliderDrag) this.dragZoomSlider(pointer);
      else this.onPointerMove(pointer);
    });
    this.input.on('pointerup', (pointer) => {
      this.angleSliderDrag = false;
      this.zoomSliderDrag = false;
      this.onPointerUp(pointer);
    });
    this.input.on('pointerupoutside', (pointer) => {
      this.angleSliderDrag = false;
      this.zoomSliderDrag = false;
      this.onPointerUp(pointer);
    });
    this.input.on('wheel', (pointer, currentlyOver, deltaX, deltaY) => this.onWheel(pointer, deltaY));

    const kb = this.input.keyboard;
    kb.on('keydown-R', () => this.rotateSelected());
    kb.on('keydown-C', () => {
      if (!this.creator && !this.angleOpen && !this.colorsOpen && !this.colorOpen && !this.missionsOpen && !this.bgOpen) this.duplicateSelected();
    });
    kb.on('keydown-DELETE', () => {
      if (!this.creator && !this.angleOpen && !this.colorsOpen && !this.colorOpen && !this.missionsOpen && !this.bgOpen) this.deleteSelected();
    });
    kb.on('keydown-BACKSPACE', () => {
      if (!this.creator && !this.angleOpen && !this.colorsOpen && !this.colorOpen && !this.missionsOpen && !this.bgOpen) this.deleteSelected();
    });
    kb.on('keydown-G', () => {
      if (!this.creator && !this.angleOpen && !this.colorsOpen && !this.colorOpen && !this.missionsOpen && !this.bgOpen) this.toggleSnap();
    });
    kb.on('keydown-T', () => this.toggleOrientation());
    kb.on('keydown-A', () => {
      if (!this.creator && !this.angleOpen && !this.colorsOpen && !this.colorOpen && !this.missionsOpen && !this.bgOpen) this.openAnglePanel();
    });
    kb.on('keydown-L', () => this.openTables());
    kb.on('keydown-ENTER', () => {
      if (!this.creator && !this.angleOpen && !this.colorsOpen && !this.colorOpen && !this.missionsOpen && !this.bgOpen) this.playTable();
    });
    kb.on('keydown-ESC', () => {
      if (this.colorOpen) {
        this.closeColorPicker();
        return;
      }
      if (this.colorsOpen) {
        this.closeColorsPanel();
        return;
      }
      if (this.missionsOpen) {
        this.closeMissionsPanel();
        return;
      }
      if (this.angleOpen) {
        this.closeAnglePanel();
        return;
      }
      if (this.bgOpen) {
        this.closeBgPanel();
        return;
      }
      if (this.creator) {
        this.closeCreator();
        return;
      }
      if (this.mode === 'place') {
        this.mode = 'move';
        this.updatePalette();
      } else if (this.selected !== null) {
        this.selected = null;
        this.refresh();
      }
    });
    kb.on('keydown', (event) => {
      const key = (event.key || '').toLowerCase();
      if ((event.ctrlKey || event.metaKey) && key === 'z') {
        if (!this.creator && !this.angleOpen && !this.colorsOpen && !this.colorOpen && !this.missionsOpen && !this.bgOpen) this.undo();
        return;
      }
      if (this.creator || this.angleOpen || this.colorsOpen || this.colorOpen || this.missionsOpen || this.bgOpen) return;
      if (key === '+' || key === '=') this.stepZoom(ZOOM_STEP);
      else if (key === '-' || key === '_') this.stepZoom(1 / ZOOM_STEP);
      else if (key === '0') this.resetZoom();
    });
  }

  // ---------- zoom and pan ----------

  pointerInArea(px, py) {
    const a = this.area;
    return !!a && px >= a.x && px <= a.x + a.w && py >= a.y && py <= a.y + a.h;
  }

  // Once the table is larger than the viewport it fills the viewport and pans
  // within its bounds; on an axis where it still fits, it stays centred.
  clampTableView() {
    const a = this.area;
    if (!a || !this.tableRoot) return;
    const z = this.zoom;
    const rot = this.tableRoot.rotation || 0;
    const c = Math.abs(Math.cos(rot));
    const s = Math.abs(Math.sin(rot));
    const hw = (c * (TABLE.W / 2) + s * (TABLE.H / 2)) * z;
    const hh = (s * (TABLE.W / 2) + c * (TABLE.H / 2)) * z;
    const L = TABLE.H / 2 - 480;
    let cx = this.tableRoot.x - Math.sin(rot) * z * L;
    let cy = this.tableRoot.y + Math.cos(rot) * z * L;
    const areaCx = a.x + a.w / 2;
    const areaCy = a.y + a.h / 2;
    if (hw * 2 <= a.w - 0.5) cx = areaCx;
    else cx = Math.max(a.x + a.w - hw, Math.min(a.x + hw, cx));
    if (hh * 2 <= a.h - 0.5) cy = areaCy;
    else cy = Math.max(a.y + a.h - hh, Math.min(a.y + hh, cy));
    this.tableRoot.setPosition(cx + Math.sin(rot) * z * L, cy - Math.cos(rot) * z * L);
  }

  // Zoom relative to the full-table fit (1 = whole table, 5 = 500%) while
  // keeping the world point under the focal point (or a pinch anchor) in place.
  setZoomLevel(level, focalX, focalY, anchorWorld = null) {
    if (!this.lay || !this.area || !this.tableRoot || !Number.isFinite(level)) return;
    const next = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, level));
    const a = this.area;
    const fx = focalX === undefined || focalX === null ? a.x + a.w / 2 : focalX;
    const fy = focalY === undefined || focalY === null ? a.y + a.h / 2 : focalY;
    const anchor = anchorWorld || this.screenToWorld(fx, fy);
    this.zoomLevel = next;
    this.zoom = this.fitZoom * next;
    const rot = this.tableRoot.rotation || 0;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const lx = (anchor.x - TABLE.W / 2) * this.zoom;
    const ly = (anchor.y - TABLE.H / 2) * this.zoom;
    this.tableRoot.setScale(this.zoom);
    this.tableRoot.setPosition(fx - (lx * c - ly * s), fy - (lx * s + ly * c));
    this.clampTableView();
    this.refreshZoomUi();
  }

  stepZoom(mult) {
    if (!this.lay || !this.area || !this.tableRoot) return;
    if (this.creator || this.angleOpen || this.colorsOpen || this.colorOpen || this.missionsOpen || this.bgOpen) return;
    const cur = this.zoomLevel;
    let target = cur * mult;
    target = mult > 1 ? Math.min(ZOOM_MAX, target) : Math.max(ZOOM_MIN, target);
    target = Math.round(target * 100) / 100;
    if (Math.abs(target - cur) < 0.005) {
      this.toastMsg(mult > 1 ? 'Maximum zoom' : 'Full table view');
      return;
    }
    this.setZoomLevel(target);
    haptic('tick');
  }

  resetZoom() {
    if (this.creator || this.angleOpen || this.colorsOpen || this.colorOpen || this.missionsOpen || this.bgOpen) return;
    if (this.zoomLevel <= ZOOM_MIN + 0.001) return;
    this.setZoomLevel(ZOOM_MIN);
    haptic('tick');
    this.toastMsg('Zoom reset');
  }

  startZoomSlider(pointer) {
    if (!this.zoomTrack) return;
    if (this.creator || this.angleOpen || this.colorsOpen || this.colorOpen || this.missionsOpen || this.bgOpen) return;
    this.zoomSliderDrag = true;
    this.applyZoomSlider(pointer);
  }

  dragZoomSlider(pointer) {
    if (!this.zoomSliderDrag) return;
    this.applyZoomSlider(pointer);
  }

  applyZoomSlider(pointer) {
    const t = this.zoomTrack;
    if (!t || !pointer) return;
    const f = Math.max(0, Math.min(1, (pointer.x - t.x0) / Math.max(1, t.x1 - t.x0)));
    const next = Math.round((ZOOM_MIN + f * (ZOOM_MAX - ZOOM_MIN)) * 20) / 20;
    if (Math.abs(next - this.zoomLevel) < 0.001) return;
    this.setZoomLevel(next);
  }

  onWheel(pointer, deltaY) {
    if (!pointer || !deltaY) return;
    if (this.creator || this.angleOpen || this.colorsOpen || this.colorOpen || this.missionsOpen || this.bgOpen) return;
    if (!this.pointerInArea(pointer.x, pointer.y)) return;
    const factor = Math.exp(-deltaY * 0.0015);
    this.setZoomLevel(this.zoomLevel * factor, pointer.x, pointer.y);
  }

  panBy(dx, dy) {
    if (!this.tableRoot) return;
    this.tableRoot.x += dx;
    this.tableRoot.y += dy;
    this.clampTableView();
  }

  startPinch() {
    if (!this.area || !this.lay) return;
    const pts = Array.from(this.touchPoints.values()).slice(0, 2);
    if (pts.length < 2) return;
    const d0 = Math.max(12, Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y));
    const mx = (pts[0].x + pts[1].x) / 2;
    const my = (pts[0].y + pts[1].y) / 2;
    this.pinch = {
      ids: [pts[0].id, pts[1].id],
      d0,
      z0: this.zoomLevel,
      anchor: this.screenToWorld(mx, my)
    };
    this.drag = null;
    this.pan = null;
    this.zoomSliderDrag = false;
  }

  updatePinch() {
    if (!this.pinch) return;
    const a = this.touchPoints.get(this.pinch.ids[0]);
    const b = this.touchPoints.get(this.pinch.ids[1]);
    if (!a || !b) {
      this.pinch = null;
      return;
    }
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    const next = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, this.pinch.z0 * (d / this.pinch.d0)));
    this.setZoomLevel(next, mx, my, this.pinch.anchor);
  }

  placeBlockAtScreen(sx, sy) {
    const pt = this.screenToWorld(sx, sy);
    if (!this.inTable(pt)) return;
    const p = this.clampToTable(Math.round(pt.x / GRID) * GRID, Math.round(pt.y / GRID) * GRID);
    this.pushUndo();
    this.addBlock(this.paletteKind, p);
    this.mode = 'move';
    this.refresh();
  }

  screenToWorld(px, py) {
    const cx = this.tableRoot.x;
    const cy = this.tableRoot.y;
    const dx = px - cx;
    const dy = py - cy;
    const s = this.tableRoot.scaleX;
    const rot = this.tableRoot.rotation || 0;
    const c = Math.cos(rot);
    const sn = Math.sin(rot);
    const lx = (dx * c + dy * sn) / s;
    const ly = (-dx * sn + dy * c) / s;
    return { x: lx + 270, y: ly + 480 };
  }

  toggleOrientation() {
    if (this.creator || this.angleOpen || this.colorsOpen || this.colorOpen || this.missionsOpen || this.bgOpen) return;
    const horizontal = !!(this.lay && this.lay.landscape);
    setOrientation(horizontal ? 'v' : 'h');
    this.onResize(this.scale.gameSize);
    this.toastMsg(horizontal ? 'Table turned vertical' : 'Table turned horizontal');
    haptic('tick');
  }

  inTable(pt) {
    return pt.x >= 0 && pt.x <= TABLE.W && pt.y >= 0 && pt.y <= TABLE.H;
  }

  clampToTable(x, y) {
    return {
      x: Math.max(34, Math.min(TABLE.W - 104, x)),
      y: Math.max(40, Math.min(TABLE.H - 80, y))
    };
  }

  hitTest(pt) {
    const pad = Math.max(2, 8 / (this.zoomLevel || 1));
    for (let i = this.layout.blocks.length - 1; i >= 0; i--) {
      const b = this.layout.blocks[i];
      if (BLOCK_TYPES[b.type].hit(b, pt.x, pt.y, pad)) return i;
    }
    return -1;
  }

  onPointerDown(pointer) {
    if (this.creator || this.angleOpen || this.colorsOpen || this.colorOpen || this.missionsOpen || this.bgOpen) return;
    if (!pointer || !this.area) return;
    if (!this.pointerInArea(pointer.x, pointer.y)) return;
    const id = pointer.id ?? 0;
    this.touchPoints.set(id, { id, x: pointer.x, y: pointer.y });
    if (this.touchPoints.size >= 2) {
      if (!this.pinch) this.startPinch();
      return;
    }

    const pt = this.screenToWorld(pointer.x, pointer.y);
    if (!this.inTable(pt)) return;

    if (this.mode === 'place') {
      this.pan = {
        pointerId: id,
        startX: pointer.x,
        startY: pointer.y,
        lastX: pointer.x,
        lastY: pointer.y,
        moved: false,
        tapAction: 'place'
      };
      return;
    }

    // resize handle of the selected bumper
    const sel = this.selectedBlock();
    if (sel && isBumperBlock(sel)) {
      const hx = sel.x + (sel.r + 18) * Math.SQRT1_2;
      const hy = sel.y + (sel.r + 18) * Math.SQRT1_2;
      const handleR = Math.max(4, 24 / (this.zoomLevel || 1));
      if (Math.hypot(pt.x - hx, pt.y - hy) < handleR) {
        this.drag = { kind: 'resize', pointerId: id, snapshot: JSON.stringify(this.layout), pushed: false };
        return;
      }
    }

    // resize handle of the selected picture (including animated GIFs)
    const selDec = this.selectedDecalObj();
    if (selDec) {
      const c = Math.cos(selDec.rot || 0);
      const s = Math.sin(selDec.rot || 0);
      const hx = selDec.x + (selDec.w / 2) * c - (selDec.h / 2) * s;
      const hy = selDec.y + (selDec.w / 2) * s + (selDec.h / 2) * c;
      const handleR = Math.max(5, 26 / (this.zoomLevel || 1));
      if (Math.hypot(pt.x - hx, pt.y - hy) < handleR) {
        this.drag = {
          kind: 'decalResize',
          pointerId: id,
          id: selDec.id,
          startW: selDec.w,
          startH: selDec.h,
          startDist: Math.max(4, Math.hypot(pt.x - selDec.x, pt.y - selDec.y)),
          snapshot: JSON.stringify(this.layout),
          pushed: false
        };
        return;
      }
    }

    const hit = this.hitTest(pt);
    if (hit < 0) {
      const di = this.hitTestDecal(pt);
      if (di >= 0) {
        const d = this.layout.decals[di];
        this.selected = null;
        this.selectedDecal = d.id;
        this.drag = {
          kind: 'decal',
          pointerId: id,
          id: d.id,
          dx: d.x - pt.x,
          dy: d.y - pt.y,
          snapshot: JSON.stringify(this.layout),
          pushed: false
        };
        this.refresh();
        return;
      }
      if (this.zoomLevel > ZOOM_MIN + 0.001) {
        // Zoomed in, an empty-space drag pans the table; a plain tap clears
        // the selection instead of clearing it the moment a pan starts.
        const hadSelection = this.selected !== null || !!this.selectedDecal;
        this.pan = {
          pointerId: id,
          startX: pointer.x,
          startY: pointer.y,
          lastX: pointer.x,
          lastY: pointer.y,
          moved: false,
          tapAction: hadSelection ? 'deselect' : null
        };
        return;
      }
      if (this.selected !== null || this.selectedDecal) {
        this.selected = null;
        this.selectedDecal = null;
        this.refresh();
      }
      return;
    }

    if (this.selected !== hit) this.panelTab = 'block';
    this.selectedDecal = null;
    this.selected = hit;
    const b = this.layout.blocks[hit];
    this.drag = {
      kind: 'move',
      pointerId: id,
      dx: b.x - pt.x,
      dy: b.y - pt.y,
      snapshot: JSON.stringify(this.layout),
      pushed: false
    };
    this.refresh();
  }

  pushDragUndo() {
    if (!this.drag.pushed) {
      this.undoStack.push(this.drag.snapshot);
      if (this.undoStack.length > 40) this.undoStack.shift();
      this.drag.pushed = true;
      this.updateBar();
    }
  }

  onPointerMove(pointer) {
    if (!pointer) return;
    const id = pointer.id ?? 0;
    const tracked = this.touchPoints.get(id);
    if (tracked) {
      tracked.x = pointer.x;
      tracked.y = pointer.y;
    }
    if (this.pinch) {
      this.updatePinch();
      return;
    }
    if (this.pan) {
      if (this.pan.pointerId !== id) return;
      if (!this.pan.moved) {
        if (Math.hypot(pointer.x - this.pan.startX, pointer.y - this.pan.startY) < TAP_SLOP) return;
        this.pan.moved = true;
        this.pan.lastX = pointer.x;
        this.pan.lastY = pointer.y;
        return;
      }
      const dx = pointer.x - this.pan.lastX;
      const dy = pointer.y - this.pan.lastY;
      this.pan.lastX = pointer.x;
      this.pan.lastY = pointer.y;
      if (dx || dy) this.panBy(dx, dy);
      return;
    }
    if (!this.drag) return;
    if (this.drag.pointerId !== undefined && this.drag.pointerId !== id) return;
    const pt = this.screenToWorld(pointer.x, pointer.y);
    if (this.drag.kind === 'decalResize') {
      const d = this.selectedDecalObj();
      if (!d) return;
      const dist = Math.hypot(pt.x - d.x, pt.y - d.y);
      const f = dist / this.drag.startDist;
      const nw = Math.max(24, Math.min(TABLE.W * 1.5, this.drag.startW * f));
      const nh = Math.max(24, Math.min(TABLE.H * 1.5, this.drag.startH * f));
      if (Math.abs(nw - d.w) > 0.05 || Math.abs(nh - d.h) > 0.05) {
        this.pushDragUndo();
        d.w = nw;
        d.h = nh;
        const item = this.decalItems.find((it) => it.decal.id === d.id);
        if (item) resizeDecalItem(item, nw, nh);
        this.refreshDecalOutlines();
        this.drawOverlay(this.time.now);
      }
      return;
    }
    if (this.drag.kind === 'decal') {
      const d = this.selectedDecalObj();
      if (!d) return;
      let nx = Math.max(0, Math.min(TABLE.W, pt.x + this.drag.dx));
      let ny = Math.max(0, Math.min(TABLE.H, pt.y + this.drag.dy));
      if (this.snapOn) {
        nx = Math.round(nx / GRID) * GRID;
        ny = Math.round(ny / GRID) * GRID;
      }
      if (nx !== d.x || ny !== d.y) {
        this.pushDragUndo();
        d.x = nx;
        d.y = ny;
        const item = this.decalItems.find((it) => it.decal.id === d.id);
        if (item) {
          item.img.setPosition(nx, ny);
          if (item.decal) {
            item.decal.x = nx;
            item.decal.y = ny;
          }
        }
        this.refreshDecalOutlines();
        this.drawOverlay(this.time.now);
      }
      return;
    }
    const b = this.selectedBlock();
    if (!b) return;

    if (this.drag.kind === 'move') {
      let nx = pt.x + this.drag.dx;
      let ny = pt.y + this.drag.dy;
      if (this.snapOn) {
        nx = Math.round(nx / GRID) * GRID;
        ny = Math.round(ny / GRID) * GRID;
      }
      const p = this.clampToTable(nx, ny);
      if (p.x !== b.x || p.y !== b.y) {
        this.pushDragUndo();
        b.x = p.x;
        b.y = p.y;
        this.rebuildBlocks();
        this.drawOverlay(this.time.now);
      }
    } else if (this.drag.kind === 'resize') {
      const dist = Math.hypot(pt.x - b.x, pt.y - b.y) - 18;
      let r = Math.round(dist / 4) * 4;
      r = Math.max(24, Math.min(56, r));
      if (r !== b.r) {
        this.pushDragUndo();
        b.r = r;
        this.rebuildBlocks();
        this.drawOverlay(this.time.now);
        this.updatePanel();
      }
    }
  }

  onPointerUp(pointer) {
    const id = pointer && pointer.id !== undefined ? pointer.id : null;
    if (id !== null) this.touchPoints.delete(id);
    if (this.pinch) {
      if (id === null || this.pinch.ids.includes(id)) {
        this.pinch = null;
        this.drag = null;
        this.pan = null;
        this.updatePanel();
        this.updateBar();
      }
      return;
    }
    if (this.pan) {
      if (id !== null && this.pan.pointerId !== id) return;
      const pan = this.pan;
      this.pan = null;
      if (!pan.moved) {
        if (pan.tapAction === 'place') {
          const sx = pointer && pointer.x !== undefined ? pointer.x : pan.startX;
          const sy = pointer && pointer.y !== undefined ? pointer.y : pan.startY;
          this.placeBlockAtScreen(sx, sy);
        } else if (pan.tapAction === 'deselect') {
          this.selected = null;
          this.selectedDecal = null;
          this.refresh();
        }
      }
      return;
    }
    if (this.drag) {
      if (id !== null && this.drag.pointerId !== undefined && this.drag.pointerId !== id) return;
      this.drag = null;
      this.updatePanel();
      this.updateBar();
    }
  }

  // ---------- actions ----------

  pushUndo() {
    this.undoStack.push(JSON.stringify(this.layout));
    if (this.undoStack.length > 40) this.undoStack.shift();
    this.updateBar();
  }

  undo() {
    if (!this.undoStack.length) {
      this.toastMsg('Nothing to undo');
      return;
    }
    this.layout = JSON.parse(this.undoStack.pop());
    if (typeof this.layout.bg !== 'string') this.layout.bg = null;
    this.layout.decals = normalizeDecals(this.layout.decals);
    this.selected = null;
    this.selectedDecal = null;
    this.applyTheme();
    this.refresh();
    haptic('tick');
  }

  addBlock(kind, p) {
    const def = this.paletteDef(kind);
    if (def) {
      this.layout.blocks.push(makeCustomBlock(def, p.x, p.y));
    } else {
      const count = this.layout.blocks.filter((b) => b.type === kind).length;
      this.layout.blocks.push(makeBlock(kind, p.x, p.y, count));
    }
    this.selected = this.layout.blocks.length - 1;
    haptic('tick');
  }

  setPaletteKind(kind) {
    if (this.mode === 'place' && this.paletteKind === kind) {
      this.mode = 'move';
    } else {
      this.mode = 'place';
      this.paletteKind = kind;
      this.selected = null;
      this.selectedDecal = null;
      this.drawOverlay(0);
    }
    this.updatePalette();
    this.updatePanel();
  }

  rotateSelected() {
    if (this.creator || this.angleOpen || this.colorsOpen || this.colorOpen || this.missionsOpen || this.bgOpen) return;
    const b = this.selectedBlock();
    if (!b) {
      this.toastMsg('Select a block first');
      return;
    }
    if (!isBlockRotatable(b)) {
      this.toastMsg('This block does not rotate');
      return;
    }
    this.pushUndo();
    b.rot = (b.rot || 0) + Math.PI / 12;
    this.refresh();
    haptic('tick');
  }

  duplicateSelected() {
    const b = this.selectedBlock();
    if (!b) {
      this.toastMsg('Select a block first');
      return;
    }
    this.pushUndo();
    const copy = JSON.parse(JSON.stringify(b));
    const p = this.clampToTable(b.x + GRID * 2, b.y + GRID * 2);
    copy.x = p.x;
    copy.y = p.y;
    this.layout.blocks.push(copy);
    this.selected = this.layout.blocks.length - 1;
    this.refresh();
    haptic('tick');
  }

  deleteSelected() {
    if (!this.selectedBlock()) {
      if (this.selectedDecalObj()) {
        this.deleteDecal();
        return;
      }
      this.toastMsg('Select a block or picture first');
      return;
    }
    this.pushUndo();
    this.layout.blocks.splice(this.selected, 1);
    this.selected = null;
    this.refresh();
    haptic('tick');
  }

  clearTable() {
    if (!this.layout.blocks.length) {
      this.toastMsg('Table is already empty');
      return;
    }
    this.pushUndo();
    this.layout.blocks = [];
    this.selected = null;
    this.refresh();
    this.toastMsg('Table cleared — Undo brings it back');
  }

  toggleSnap() {
    this.snapOn = !this.snapOn;
    this.drawGrid();
    this.updateBar();
    this.toastMsg(this.snapOn ? 'Grid snap on' : 'Grid snap off');
  }

  async saveTable() {
    setDraft(this.layout);
    const res = saveActiveLayout(this.layout);
    const name = getActiveTableName();
    if (res.ok) {
      const picsOk = await flushTableImages();
      if (res.bgSaved && picsOk) this.toastMsg(`Saved to "${name}" — this is now the active table`);
      else this.toastMsg(`Saved to "${name}", but a picture could not be stored on this device`);
      haptic('impact');
    } else {
      this.toastMsg('Could not save on this device');
    }
    this.updateBar();
  }

  openTables() {
    if (this.creator || this.angleOpen || this.colorsOpen || this.colorOpen || this.missionsOpen || this.bgOpen) return;
    setDraft(this.layout);
    haptic('tick');
    this.scene.start('Tables');
  }

  // ---------- backgrounds: built-ins and the player's library ----------

  buildBgPanel() {
    const D = 520;
    this.bgBlocker = this.add.zone(0, 0, 10, 10).setOrigin(0, 0).setInteractive().setDepth(D - 1);
    this.bgBlocker.input.enabled = false;
    this.bgRoot = this.add.container(0, 0).setDepth(D).setVisible(false);
    this.bgPanelGfx = this.add.graphics();
    this.bgTitle = this.add
      .text(0, 0, 'TABLE BACKGROUND', { fontFamily: SANS, fontSize: '13px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(0, 0.5);
    this.bgHint = this.add
      .text(0, 0, '', { fontFamily: SANS, fontSize: '9px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(0, 0.5);
    this.bgGridRoot = this.add.container(0, 0);
    this.bgImportZone = this.add.zone(0, 0, 10, 32).setInteractive({ useHandCursor: true });
    this.bgImportZone.on('pointerup', () => this.pickBackground());
    this.bgImportText = this.add
      .text(0, 0, '+ IMPORT PHOTO / GIF', { fontFamily: SANS, fontSize: '12px', fontStyle: '900', color: '#ffffff' })
      .setOrigin(0.5);
    this.bgNoneZone = this.add.zone(0, 0, 10, 32).setInteractive({ useHandCursor: true });
    this.bgNoneZone.on('pointerup', () => this.clearBackground());
    this.bgNoneText = this.add
      .text(0, 0, 'NONE', { fontFamily: SANS, fontSize: '11px', fontStyle: '900', color: '#ffffff' })
      .setOrigin(0.5);
    this.bgClose = makeChipButton(this, {
      icon: 'x',
      size: 34,
      depth: D + 1,
      onTap: () => this.closeBgPanel()
    });
    this.bgRoot.add([
      this.bgPanelGfx,
      this.bgTitle,
      this.bgHint,
      this.bgGridRoot,
      this.bgImportZone,
      this.bgImportText,
      this.bgNoneZone,
      this.bgNoneText,
      this.bgClose.container
    ]);
  }

  openBgPanel() {
    if (this.creator || this.angleOpen || this.colorsOpen || this.colorOpen || this.missionsOpen || this.bgOpen) return;
    this.drag = null;
    this.selected = null;
    this.selectedDecal = null;
    this.bgOpen = true;
    this.bgRoot.setVisible(true);
    this.bgBlocker.input.enabled = true;
    this.refreshBgPanel();
    this.updatePanel();
    haptic('tick');
  }

  closeBgPanel() {
    if (!this.bgOpen) return;
    this.bgOpen = false;
    this.bgRoot.setVisible(false);
    this.bgBlocker.input.enabled = false;
    this.clearBgCards();
  }

  clearBgCards() {
    if (this.bgGridRoot) this.bgGridRoot.removeAll(true);
    this.bgCards = [];
  }

  refreshBgPanel() {
    if (!this.bgOpen || !this.lay) return;
    const w = this.lay.width;
    const h = this.lay.height;
    const items = [
      ...BUILTIN_BACKGROUNDS.map((b) => ({
        kind: 'builtin',
        ref: b.ref,
        id: b.id,
        name: b.name,
        image: b.image || null
      })),
      ...listLibraryBackgrounds().map((b) => ({ kind: 'lib', ref: 'lib:' + b.id, id: b.id, name: b.name }))
    ];
    const gap = 6;
    const pad = 12;
    const headerH = 58;
    const footerH = 68;
    const labelH = 16;
    const pw = Math.min(430, w - 16);
    const cols = pw < 290 ? 3 : 4;
    const rows = Math.ceil(items.length / cols);
    const cellW = Math.floor((pw - pad * 2 - gap * (cols - 1)) / cols);
    const maxGridH = h - 16 - headerH - footerH;
    const fitH = Math.floor((maxGridH - (rows - 1) * gap) / rows) - labelH;
    const cellH = Math.max(36, Math.min(148, Math.round(cellW * 1.42), fitH));
    const cardH = cellH + labelH;
    const gridH = rows * cardH + (rows - 1) * gap;
    const ph = Math.min(h - 16, headerH + gridH + footerH);
    const px = Math.round(w / 2 - pw / 2);
    const py = Math.round(h / 2 - ph / 2);

    this.bgBlocker.setSize(w, h);
    if (this.bgBlocker.input && this.bgBlocker.input.hitArea) {
      this.bgBlocker.input.hitArea.setSize(w, h);
    }

    const g = this.bgPanelGfx;
    g.clear();
    g.fillStyle(0x04051a, 0.78);
    g.fillRect(0, 0, w, h);
    g.fillStyle(0x03041a, 0.85);
    g.fillRoundedRect(px, py + 6, pw, ph, 16);
    g.fillStyle(0x0d0f2e, 0.98);
    g.fillRoundedRect(px, py, pw, ph, 16);
    g.lineStyle(2, 0x9a6bff, 0.9);
    g.strokeRoundedRect(px, py, pw, ph, 16);
    g.lineStyle(1, 0x2ee6ff, 0.35);
    g.strokeRoundedRect(px + 4, py + 4, pw - 8, ph - 8, 12);

    this.bgTitle.setPosition(px + 16, py + 24);
    const bs = 32;
    this.bgClose.setSize(bs).setPos(px + pw - 14 - bs / 2, py + 24);
    const libCount = items.length - BUILTIN_BACKGROUNDS.length;
    const hint = libCount
      ? `TAP A BACKGROUND · MY LIBRARY ${libCount}/${MAX_LIBRARY_BACKGROUNDS}`
      : 'IMPORT A PHOTO · GIFS BECOME ANIMATED PICTURES';
    this.bgHint.setText(hint).setPosition(px + 16, py + 45);

    const footerY = py + ph - footerH + 24;
    const noneW = 76;
    const importW = pw - pad * 2 - noneW - gap;
    const importX = px + pad;
    const noneX = importX + importW + gap;
    g.fillStyle(0x141a44, 0.95);
    g.fillRoundedRect(importX, footerY - 17, importW, 34, 17);
    g.lineStyle(2, 0x2ee6ff, 0.9);
    g.strokeRoundedRect(importX, footerY - 17, importW, 34, 17);
    g.fillStyle(0x141a44, 0.95);
    g.fillRoundedRect(noneX, footerY - 17, noneW, 34, 17);
    g.lineStyle(2, this.layout.bg ? 0xff3fb4 : 0x4a4f8c, 0.9);
    g.strokeRoundedRect(noneX, footerY - 17, noneW, 34, 17);
    this.bgImportZone.setPosition(importX + importW / 2, footerY).setSize(importW, 34);
    if (this.bgImportZone.input && this.bgImportZone.input.hitArea) {
      this.bgImportZone.input.hitArea.setSize(importW, 34);
    }
    this.bgImportText.setPosition(importX + importW / 2, footerY - 1);
    this.bgNoneZone.setPosition(noneX + noneW / 2, footerY).setSize(noneW, 34);
    if (this.bgNoneZone.input && this.bgNoneZone.input.hitArea) {
      this.bgNoneZone.input.hitArea.setSize(noneW, 34);
    }
    this.bgNoneText.setPosition(noneX + noneW / 2, footerY - 1);

    this.clearBgCards();
    const gridX0 = px + pad;
    const gridY0 = py + headerH;
    items.forEach((item, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const cx = gridX0 + col * (cellW + gap);
      const cy = gridY0 + row * (cardH + gap);
      const selected = this.layout.bg === item.ref;
      const card = this.add.container(cx, cy);
      const base = this.add.graphics();
      base.fillStyle(0x090c26, 0.95);
      base.fillRoundedRect(0, 0, cellW, cardH, 8);
      card.add(base);
      const key = this.ensureBgThumb(item);
      const img = this.add
        .image(cellW / 2, 2 + cellH / 2, key || 'glow-white')
        .setDisplaySize(cellW - 4, cellH - 4);
      if (!key) img.setAlpha(0.001);
      card.add(img);
      const frame = this.add.graphics();
      frame.lineStyle(selected ? 2.5 : 1.5, selected ? 0x2ee6ff : 0x4a4f8c, selected ? 1 : 0.85);
      frame.strokeRoundedRect(0.75, 0.75, cellW - 1.5, cardH - 1.5, 8);
      if (selected) {
        frame.fillStyle(0x2ee6ff, 1);
        frame.fillCircle(9, 9, 5);
        frame.fillStyle(0x04141a, 1);
        frame.fillCircle(9, 9, 2);
      }
      card.add(frame);
      const maxChars = cellW >= 76 ? 13 : 10;
      const label = item.name.length > maxChars ? item.name.slice(0, maxChars - 1) + '…' : item.name;
      const nameText = this.add
        .text(cellW / 2, cellH + labelH / 2 + 1, label, {
          fontFamily: SANS,
          fontSize: cellW >= 70 ? '8px' : '7px',
          fontStyle: '800',
          color: selected ? '#2ee6ff' : '#dfe4ff'
        })
        .setOrigin(0.5);
      card.add(nameText);
      const zone = this.add.zone(cellW / 2, cardH / 2, cellW, cardH).setInteractive({ useHandCursor: true });
      zone.on('pointerup', () => this.selectBackground(item.ref, item.name));
      card.add(zone);
      if (item.kind === 'lib') {
        const delG = this.add.graphics();
        delG.fillStyle(0x1a0a2e, 0.95);
        delG.fillCircle(cellW - 11, 11, 9);
        delG.lineStyle(1.5, 0xff3fb4, 0.95);
        delG.strokeCircle(cellW - 11, 11, 9);
        delG.lineStyle(1.8, 0xffffff, 0.95);
        delG.lineBetween(cellW - 14.5, 7.5, cellW - 7.5, 14.5);
        delG.lineBetween(cellW - 7.5, 7.5, cellW - 14.5, 14.5);
        card.add(delG);
        const delZone = this.add.zone(cellW - 11, 11, 24, 24).setInteractive({ useHandCursor: true });
        delZone.on('pointerup', () => this.deleteLibraryBackground(item.id, item.name));
        card.add(delZone);
      }
      this.bgGridRoot.add(card);
      this.bgCards.push({ item, card, img });
    });
  }

  ensureBgThumb(item) {
    const key = item.kind === 'builtin' ? `bgthumb-builtin-${item.id}` : `bgthumb-lib-${item.id}`;
    if (this.textures.exists(key)) return key;
    if (item.kind === 'builtin') {
      if (this.bgThumbLoading.has(key)) return null;
      this.bgThumbLoading.add(key);
      const paint = (img) => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 144;
          canvas.height = 256;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#04051a';
          ctx.fillRect(0, 0, 144, 256);
          const k = Math.max(144 / TABLE.W, 256 / TABLE.H);
          const dw = TABLE.W * k;
          const dh = TABLE.H * k;
          const focal = 0.25;
          const dy = Math.min(0, Math.max(256 - dh, 128 - dh * focal));
          ctx.save();
          ctx.translate((144 - dw) / 2, dy);
          ctx.scale(k, k);
          drawBuiltinBackdropImage(ctx, img);
          ctx.restore();
          if (!this.textures.exists(key)) this.textures.addCanvas(key, canvas);
          if (this.bgOpen && this.sys && this.sys.isActive()) this.refreshBgPanel();
        } catch (e) {
          // keep the placeholder tile
        }
      };
      const ready = loadBuiltinBackgroundImage(item.id, (img) => {
        this.bgThumbLoading.delete(key);
        if (img) paint(img);
      });
      if (ready) {
        this.bgThumbLoading.delete(key);
        paint(ready);
        return this.textures.exists(key) ? key : null;
      }
      return null;
    }
    if (this.bgThumbLoading.has(key)) return null;
    const src = getLibraryBackground(item.id);
    if (!src) return null;
    this.bgThumbLoading.add(key);
    const img = new Image();
    img.onload = () => {
      this.bgThumbLoading.delete(key);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 144;
        canvas.height = 256;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#04051a';
        ctx.fillRect(0, 0, 144, 256);
        const k = Math.max(144 / img.width, 256 / img.height);
        const dw = img.width * k;
        const dh = img.height * k;
        ctx.drawImage(img, (144 - dw) / 2, (256 - dh) / 2, dw, dh);
        if (!this.textures.exists(key)) this.textures.addCanvas(key, canvas);
        if (this.bgOpen && this.sys && this.sys.isActive()) this.refreshBgPanel();
      } catch (e) {
        // keep the placeholder tile
      }
    };
    img.onerror = () => this.bgThumbLoading.delete(key);
    img.src = src;
    return null;
  }

  selectBackground(ref, name) {
    const src = resolveBgImage(ref);
    if (src && isGifDataUrl(src)) {
      // GIFs are animated imported pictures, never a still background.
      this.addGifDecal(src);
      return;
    }
    if (this.layout.bg === ref) {
      haptic('tick');
      return;
    }
    this.pushUndo();
    this.layout.bg = ref;
    setDraft(this.layout);
    this.applyBg();
    this.updateBar();
    this.refreshBgPanel();
    this.toastMsg(`Background: ${name} — Save to keep it`);
    haptic('tick');
  }

  deleteLibraryBackground(id, name) {
    removeLibraryBackground(id);
    if (this.layout.bg === 'lib:' + id) {
      this.pushUndo();
      this.layout.bg = null;
      setDraft(this.layout);
      this.applyBg();
      this.updateBar();
    }
    this.refreshBgPanel();
    this.toastMsg(`Removed "${name}" from My Backgrounds`);
    haptic('tick');
  }

  // ---------- background photo ----------

  // A GIF that was saved as the table background becomes an animated picture
  // layer over the whole table, so it keeps moving instead of sitting still.
  migrateGifBackground() {
    const bg = this.layout.bg;
    if (typeof bg !== 'string' || !bg) return;
    const src = resolveBgImage(bg);
    if (!src || !isGifDataUrl(src)) return;
    if (this.layout.decals.length >= MAX_DECALS) return;
    this.layout.decals.push({
      id: newDecalId(),
      src,
      x: TABLE.W / 2,
      y: TABLE.H / 2,
      w: TABLE.W,
      h: TABLE.H,
      rot: 0
    });
    this.layout.bg = null;
    this.gifBgMigrated = true;
    setDraft(this.layout);
  }

  // Download a transparent PNG of the empty table (fixed walls, flippers, lane
  // and gate) to draw a custom background over in an art app, then import it
  // with the background button above.
  exportTemplatePng() {
    let canvas;
    try {
      canvas = makeTableTemplateCanvas(this.theme || this.layout.colors);
    } catch (e) {
      this.toastMsg('Could not build the table template');
      return;
    }
    let url;
    try {
      url = canvas.toDataURL('image/png');
    } catch (e) {
      this.toastMsg('Could not export the table PNG');
      return;
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pinball-maker-empty-table.png';
    a.style.position = 'fixed';
    a.style.left = '-9999px';
    a.style.top = '0';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 1000);
    this.toastMsg('Empty table PNG exported — edit it, then import as background');
    haptic('tick');
  }

  pickBackground() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/jpg,image/gif,.gif';
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    input.style.top = '0';
    document.body.appendChild(input);

    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      input.remove();
      if (!file) return;
      const isGif = /gif/i.test(file.type || '') || /\.gif$/i.test(file.name || '');
      if (!isGif && !/^image\/(png|jpe?g)$/i.test(file.type)) {
        this.toastMsg('Please choose a PNG, JPG or GIF image');
        return;
      }
      if (isGif && file.size > MAX_GIF_BYTES) {
        this.toastMsg(`GIF is too large — choose one under ${Math.round(MAX_GIF_BYTES / 1024)} KB`);
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => this.toastMsg('Could not read that file');
      reader.onload = () => {
        const raw = String(reader.result || '');
        if (isGif || isGifDataUrl(raw)) {
          this.addGifDecal(raw);
          return;
        }
        const img = new Image();
        img.onerror = () => this.toastMsg('Could not read that image');
        img.onload = () => this.setBackgroundFromImage(img, file.name || '');
        img.src = raw;
      };
      reader.readAsDataURL(file);
    });

    input.click();
  }

  // Bake the picked photo into a playfield-sized image (cover-cropped, stored as
  // a compact JPEG) so it survives restarts and fits in device storage. Every
  // imported photo also joins the player's background library.
  setBackgroundFromImage(img, name) {
    if (!img.width || !img.height) {
      this.toastMsg('Could not read that image');
      return;
    }
    const W = 810;
    const H = Math.round((W / TABLE.W) * TABLE.H);
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#07061c';
    ctx.fillRect(0, 0, W, H);
    const k = Math.max(W / img.width, H / img.height);
    const dw = img.width * k;
    const dh = img.height * k;
    ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);

    let data;
    try {
      data = canvas.toDataURL('image/jpeg', 0.82);
    } catch (e) {
      this.toastMsg('Could not use that image');
      return;
    }
    this.pushUndo();
    const added = addLibraryBackground(data, name);
    if (added.ok) {
      this.layout.bg = 'lib:' + added.id;
    } else {
      this.layout.bg = data;
    }
    setDraft(this.layout);
    this.applyBg();
    this.updateBar();
    if (this.bgOpen) this.refreshBgPanel();
    if (added.ok) this.toastMsg(`Added "${added.name}" to My Backgrounds — Save to keep it`);
    else if (added.full) this.toastMsg(`My Backgrounds is full (${MAX_LIBRARY_BACKGROUNDS}) — photo set on this table only`);
    else if (added.quota) this.toastMsg('Device storage is full — photo set on this table only');
    else this.toastMsg('Photo set as table background — Save to keep it');
    haptic('tick');
  }

  clearBackground() {
    if (!this.layout.bg) {
      this.toastMsg('No background to remove');
      return;
    }
    this.pushUndo();
    this.layout.bg = null;
    setDraft(this.layout);
    this.applyBg();
    this.updateBar();
    if (this.bgOpen) this.refreshBgPanel();
    this.toastMsg('Background removed');
  }

  playTable() {
    // Live preview: play the layout on screen, saved or not. The draft keeps
    // the edits so returning to the Maker resumes them.
    setDraft(this.layout);
    this.scene.start('Play', { layout: JSON.parse(JSON.stringify(this.layout)), start: 'play' });
  }

  toastMsg(text) {
    if (!this.toast || !this.lay) return;
    this.toast.setText(text);
    this.toast.setPosition(this.area.x + this.area.w / 2, this.area.y + 44);
    this.toast.setAlpha(1);
    this.tweens.killTweensOf(this.toast);
    this.tweens.add({ targets: this.toast, alpha: 0, delay: 1200, duration: 400 });
  }

  update(time, delta) {
    this.selectedTime = time;
    this.drawOverlay(time);
    for (const v of this.blockViews) v.update(null, time);
    updateDecalAnimations(this, delta);
  }
}
