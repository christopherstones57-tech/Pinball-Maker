// The Table Maker: pick a block from the palette, drag it onto the table,
// move it, rotate slingshots, select it to tweak its settings, duplicate or
// delete it, with grid snapping, undo, clear, save (the saved layout becomes
// the active table) and a live Preview button that plays the table at once.

import { TABLE } from '../table.js';
import { computeLayout, COARSE } from '../layout.js';
import {
  makeTableBackdrop,
  applyTableBackdrop,
  makeBumperTexture,
  bumperTexSize,
  makeBallTexture,
  makeFlipperTextures,
  flipperOrigin
} from '../art.js';
import { makeUiTextures } from '../uiart.js';
import { registerIcons } from '../icons.js';
import { haptic } from '../haptics.js';
import { makeChipButton } from '../chip.js';
import {
  GRID,
  BUMPER_COLORS,
  SLING_COLOR,
  slingPoints,
  isSlingHit,
  loadActiveLayout,
  saveActiveLayout,
  getDraft,
  setDraft
} from '../tableData.js';

const SANS = '-apple-system, system-ui, "Segoe UI", Roboto, sans-serif';
const BAR_H = 50;
const SLING_COLOR_LUCIDE = 0xffb31f;

export class MakerScene extends Phaser.Scene {
  constructor() {
    super('Maker');
  }

  init() {
    this.layout = getDraft() || loadActiveLayout();
    this.undoStack = [];
    this.selected = null;
    this.mode = 'move'; // 'move' | 'place'
    this.paletteKind = 'bumper';
    this.snapOn = true;
    this.lay = null;
    this.drag = null;
    this.selectedTime = 0;
  }

  create() {
    makeTableBackdrop(this);
    makeBallTexture(this);
    makeFlipperTextures(this);
    makeUiTextures(this);
    for (const b of this.layout.bumpers) makeBumperTexture(this, b);
    registerIcons(
      this,
      ['undo-2', 'trash-2', 'save', 'play', 'copy', 'minus', 'plus', 'rotate-cw', 'grid-3x3', 'circle-dot', 'triangle', 'image-up', 'image-off'],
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
    this.buildPanel();
    this.buildToast();

    this.setupInput();
    this.updateBar();

    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.input.keyboard.removeAllKeys(true);
    });

    this.onResize(this.scale.gameSize);
  }

  // ---------- world ----------

  buildWorld() {
    this.world.add(this.add.image(270, 480, 'table-bg').setDisplaySize(540, 960));
    this.bgImg = this.world.list[this.world.list.length - 1];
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

    this.gridGfx = this.add.graphics();
    this.world.add(this.gridGfx);

    this.slingGfx = this.add.graphics();
    this.world.add(this.slingGfx);

    this.bumperLayer = this.add.container(0, 0);
    this.world.add(this.bumperLayer);

    // static flippers, so the playfield reads exactly like the real table
    for (const side of ['L', 'R']) {
      const spec = TABLE.flippers[side];
      const o = flipperOrigin(spec);
      const key = side === 'L' ? 'flipper-l' : 'flipper-r';
      const img = this.add
        .image(spec.px, spec.py, key)
        .setOrigin(o.x, 0.5)
        .setDisplaySize(o.w, o.h)
        .setRotation(spec.rest);
      this.world.add(img);
    }

    this.overlay = this.add.graphics();
    this.world.add(this.overlay);

    this.bumperSprites = [];
  }

  rebuildSprites() {
    for (const s of this.bumperSprites) s.img.destroy();
    this.bumperSprites = [];
    for (const b of this.layout.bumpers) {
      const key = makeBumperTexture(this, b);
      const size = bumperTexSize(b.r) / 4;
      const img = this.add.image(b.x, b.y, key).setDisplaySize(size, size);
      this.bumperLayer.add(img);
      this.bumperSprites.push({ img, size });
    }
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
    this.btnBg = mk('image-up', () => this.pickBackground());
    this.btnBgClear = mk('image-off', () => this.clearBackground());
    this.btnSave = mk('save', () => this.saveTable());
    this.btnPlay = mk('play', () => this.playTable(), true);

    // bottom strip (palette + hint)
    this.stripGfx = this.add.graphics().setDepth(D - 2);
    this.hintText = this.add
      .text(0, 0, '', { fontFamily: SANS, fontSize: '11px', fontStyle: '700', color: '#8fa2ff', align: 'center' })
      .setOrigin(0.5)
      .setDepth(D);
  }

  buildPalette() {
    const D = 220;
    this.palette = this.add.container(0, 0).setDepth(D);
    this.bumperChip = makeChipButton(this, {
      icon: 'circle-dot',
      size: 48,
      hot: true,
      tint: 0x2ee6ff,
      depth: D + 1,
      onTap: () => this.setPaletteKind('bumper')
    });
    this.slingChip = makeChipButton(this, {
      icon: 'triangle',
      size: 48,
      tint: 0xff3fb4,
      depth: D + 1,
      onTap: () => this.setPaletteKind('sling')
    });
    this.paletteLabel = this.add
      .text(0, 0, 'PLACE: BUMPER', { fontFamily: SANS, fontSize: '11px', fontStyle: '800', color: '#b8c2ff' })
      .setOrigin(0, 0.5)
      .setDepth(D + 1);
  }

  buildPanel() {
    const D = 300;
    this.panel = this.add.container(0, 0).setDepth(D).setVisible(false);
    this.panelBg = this.add.graphics();

    this.panelTitle = this.add
      .text(0, 0, '', { fontFamily: SANS, fontSize: '13px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(0, 0.5);

    const mkBtn = (icon, onTap, hot = false) => {
      const c = makeChipButton(this, { icon, size: 42, hot, depth: D + 1, onTap });
      this.panel.add(c.container);
      return c;
    };
    this.btnRot = mkBtn('rotate-cw', () => this.rotateSelected());
    this.btnMinus = mkBtn('minus', () => this.stepSelected(-1));
    this.btnPlus = mkBtn('plus', () => this.stepSelected(1));
    this.btnDup = mkBtn('copy', () => this.duplicateSelected());
    this.btnDel = mkBtn('trash-2', () => this.deleteSelected(), true);

    this.panelValue = this.add
      .text(0, 0, '', { fontFamily: SANS, fontSize: '14px', fontStyle: '800', color: '#ffffff', align: 'center' })
      .setOrigin(0.5);

    this.swatchGfx = this.add.graphics();
    this.swatches = [];
    for (let i = 0; i < BUMPER_COLORS.length; i++) {
      const zone = this.add.zone(0, 0, 40, 40).setInteractive({ useHandCursor: true });
      zone.on('pointerup', () => this.setSelectedColor(i));
      this.panel.add(zone);
      this.swatches.push(zone);
    }

    this.panel.add([
      this.panelBg,
      this.swatchGfx,
      this.panelTitle,
      this.panelValue,
      this.btnRot.container,
      this.btnMinus.container,
      this.btnPlus.container,
      this.btnDup.container,
      this.btnDel.container
    ]);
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

  // ---------- layout ----------

  onResize(gameSize) {
    const w = gameSize.width;
    const h = gameSize.height;
    this.cameras.resize(w, h);

    const lay = computeLayout(w, h);
    this.lay = lay;

    const strip = COARSE ? 92 : 62;
    const top = lay.hud.y + BAR_H;
    const area = { x: 0, y: top, w, h: Math.max(140, h - top - strip) };
    this.area = area;
    this.stripH = strip;
    this.zoom = Math.min(area.w / 540, area.h / 960);

    this.tableRoot.setPosition(area.x + area.w / 2, area.y + area.h / 2);
    this.tableRoot.setScale(this.zoom);
    this.tableRoot.setRotation(0);

    this.layoutBars(lay, area, strip);
    this.drawGrid();

    if (this.selected) {
      this.drawWorld();
      this.drawOverlay(this.selectedTime);
    } else {
      this.refresh();
    }
    this.updatePanel();
  }

  layoutBars(lay, area, strip) {
    const w = lay.width;
    const h = lay.height;
    const barTop = lay.hud.y;

    // toolbar
    const g = this.barBg;
    g.clear();
    g.fillStyle(0x0b0e2c, 0.96);
    g.fillRect(0, barTop, w, BAR_H);
    g.fillStyle(0x2ee6ff, 0.9);
    g.fillRect(0, barTop + BAR_H - 2, w / 2, 2);
    g.fillStyle(0xff3fb4, 0.9);
    g.fillRect(w / 2, barTop + BAR_H - 2, w / 2, 2);

    const btns = [this.btnUndo, this.btnClear, this.btnSnap, this.btnBg, this.btnBgClear, this.btnSave, this.btnPlay];
    const pad = 8;
    const bw = Math.min(42, (w - pad * 2) / btns.length - pad);
    const gap = btns.length > 1 ? (w - pad * 2 - bw * btns.length) / (btns.length - 1) : 0;
    const cyTop = barTop + BAR_H / 2 - 1;
    btns.forEach((b, i) => b.setSize(bw).setPos(pad + bw / 2 + i * (bw + gap), cyTop));

    // bottom strip
    const sy = h - strip;
    const sg = this.stripGfx;
    sg.clear();
    sg.fillStyle(0x0b0e2c, 0.96);
    sg.fillRect(0, sy, w, strip);
    sg.fillStyle(0x9a6bff, 0.8);
    sg.fillRect(0, sy, w, 2);

    // palette: two cards with captions
    const cardY = sy + strip * (COARSE ? 0.42 : 0.5) - 2;
    this.bumperChip.setSize(46).setPos(w / 2 - 64, cardY);
    this.slingChip.setPos(w / 2 + 64, cardY);
    this.paletteLabel.setPosition(w / 2 - 30, cardY).setOrigin(0, 0.5);

    this.hintText.setPosition(w / 2, sy + strip - 14);
    this.hintText.setText(
      COARSE ? 'Tap a palette block, then tap the table — drag blocks to move' : 'Drag blocks to move · R rotate · C copy · Del remove · Ctrl+Z undo · G grid · Enter preview'
    );

    this.palette.setVisible(!this.selected);
  }

  // ---------- drawing ----------

  drawGrid() {
    const g = this.gridGfx;
    g.clear();
    if (!this.snapOn) return;
    g.fillStyle(0x8fa2ff, 0.22);
    for (let x = GRID; x < 540; x += GRID) {
      for (let y = GRID; y < 960; y += GRID) g.fillCircle(x, y, 1.6);
    }
    g.lineStyle(1, 0x8fa2ff, 0.06);
    for (let x = GRID * 2; x < 540; x += GRID * 2) g.lineBetween(x, 0, x, 960);
    for (let y = GRID * 2; y < 960; y += GRID * 2) g.lineBetween(0, y, 540, y);
  }

  drawWorld() {
    this.rebuildSprites();

    const g = this.slingGfx;
    g.clear();
    this.layout.slings.forEach((s) => {
      const [A, B, C] = slingPoints(s);
      g.fillStyle(0x160b3a, 0.95);
      g.fillTriangle(A.x, A.y, B.x, B.y, C.x, C.y);
      g.lineStyle(3, s.color, 0.95);
      g.strokeTriangle(A.x, A.y, B.x, B.y, C.x, C.y);
      g.lineStyle(6, 0xffffff, 0.25);
      g.lineBetween(A.x, A.y, C.x, C.y);
      g.lineStyle(3, s.color, 1);
      g.lineBetween(A.x, A.y, C.x, C.y);
      const cx = (A.x + B.x + C.x) / 3;
      const cy = (A.y + B.y + C.y) / 3;
      g.fillStyle(0xffffff, 0.9);
      g.fillCircle(cx, cy, 3);
    });
  }

  drawOverlay(time) {
    const g = this.overlay;
    g.clear();
    const sel = this.selected;
    if (!sel) return;

    const pulse = 0.6 + 0.4 * Math.sin(time / 170);
    if (sel.kind === 'bumper') {
      const b = this.layout.bumpers[sel.index];
      if (!b) return;
      g.lineStyle(3, 0xffffff, pulse);
      g.strokeCircle(b.x, b.y, b.r + 12);
      g.lineStyle(1.5, 0x2ee6ff, 0.9);
      g.strokeCircle(b.x, b.y, b.r + 18);
      const hx = b.x + (b.r + 18) * Math.SQRT1_2;
      const hy = b.y + (b.r + 18) * Math.SQRT1_2;
      g.fillStyle(0xffffff, 1);
      g.fillCircle(hx, hy, 8);
      g.lineStyle(2, 0x2ee6ff, 1);
      g.strokeCircle(hx, hy, 8);
      g.fillStyle(0x0a1030, 1);
      g.fillCircle(hx, hy, 2.5);
    } else {
      const s = this.layout.slings[sel.index];
      if (!s) return;
      const pts = slingPoints(s);
      g.lineStyle(3, 0xffffff, pulse);
      g.strokeTriangle(pts[0].x, pts[0].y, pts[1].x, pts[1].y, pts[2].x, pts[2].y);
      g.lineStyle(2, SLING_COLOR_LUCIDE, pulse);
      g.strokeCircle(s.x, s.y, 26);
      g.fillStyle(0xffffff, 0.9);
      g.fillCircle(s.x, s.y, 4);
    }
  }

  refresh() {
    this.drawWorld();
    this.drawOverlay(this.time ? this.time.now : 0);
    this.updatePalette();
    this.updatePanel();
    this.updateBar();
  }

  updatePalette() {
    this.bumperChip.setActive(this.paletteKind === 'bumper' || this.mode !== 'place');
    this.slingChip.setActive(this.paletteKind === 'sling' || this.mode !== 'place');
    if (this.mode === 'place') {
      this.bumperChip.setActive(this.paletteKind === 'bumper');
      this.slingChip.setActive(this.paletteKind === 'sling');
      this.paletteLabel.setText(this.paletteKind === 'bumper' ? 'TAP THE TABLE TO PLACE A BUMPER' : 'TAP THE TABLE TO PLACE A SLINGSHOT');
    } else {
      this.bumperChip.setActive(true);
      this.slingChip.setActive(true);
      this.paletteLabel.setText('PALETTE');
    }
  }

  updateBar() {
    this.btnUndo.setActive(this.undoStack.length > 0);
    this.btnSnap.setActive(this.snapOn);
    this.btnBgClear.setActive(!!this.layout.bg);
  }

  updatePanel() {
    const sel = this.selected;
    if (!sel || (!this.panel)) {
      this.panel.setVisible(false);
      this.palette.setVisible(true);
      return;
    }
    const isBumper = sel.kind === 'bumper';
    const item = isBumper ? this.layout.bumpers[sel.index] : this.layout.slings[sel.index];
    if (!item) {
      this.selected = null;
      this.panel.setVisible(false);
      this.palette.setVisible(true);
      return;
    }

    this.panel.setVisible(true);
    this.palette.setVisible(false);

    this.panelTitle.setText(isBumper ? 'BUMPER' : 'SLINGSHOT');
    this.panelValue.setText(isBumper ? `${item.points} PTS  ·  SIZE ${item.r}` : `${item.points} PTS`);
    this.btnRot.container.setVisible(!isBumper);

    this.layoutPanel(isBumper);
  }

  layoutPanel(isBumper) {
    const w = this.lay.width;
    const h = this.lay.height;
    const strip = this.stripH;
    const sel = this.selected;

    const pw = Math.min(400, w - 16);
    const ph = isBumper ? 116 : 66;
    const px = w / 2 - pw / 2;
    const py = h - strip - ph - 6;

    const g = this.panelBg;
    g.clear();
    g.fillStyle(0x0d0f2e, 0.96);
    g.fillRoundedRect(px, py, pw, ph, 16);
    g.lineStyle(2, 0x9a6bff, 0.9);
    g.strokeRoundedRect(px, py, pw, ph, 16);
    g.lineStyle(1, 0x2ee6ff, 0.35);
    g.strokeRoundedRect(px + 4, py + 4, pw - 8, ph - 8, 12);

    this.panelTitle.setPosition(px + 16, py + 18);

    const bs = 40;
    const by1 = py + 48;
    let bx = px + 16 + bs / 2;
    this.btnMinus.setSize(bs).setPos(bx, by1);
    bx += bs + 4;
    this.panelValue.setPosition(bx + (pw - 16 - bx - bs - 4 - 2 * (bs + 6)) / 2, by1);
    bx = px + pw - 16;
    this.btnDel.setSize(bs).setPos(bx - bs / 2, by1);
    bx -= bs + 6;
    this.btnDup.setSize(bs).setPos(bx - bs / 2, by1);
    bx -= bs + 6;
    this.btnPlus.setSize(bs).setPos(bx - bs / 2, by1);

    if (!isBumper) {
      this.swatchGfx.clear();
      // center the value between minus and plus
      this.panelValue.setX((px + 16 + bs + 4 + (bx - bs - 12)) / 2);
      return;
    }

    const by2 = py + 88;
    this.btnRot.setSize(bs).setPos(px + 16 + bs / 2, by2);

    const sg = this.swatchGfx;
    sg.clear();
    const item = this.layout.bumpers[sel.index];
    const startX = px + 16 + bs + 18;
    const avail = px + pw - 16 - startX;
    const gap = Math.min(40, avail / this.swatches.length);
    const sw = Math.min(30, gap - 8);
    for (let i = 0; i < this.swatches.length; i++) {
      const x = startX + (i + 0.5) * gap;
      const z = this.swatches[i];
      z.setPosition(x, by2);
      z.setSize(sw + 6, sw + 6);
      if (z.input && z.input.hitArea && z.input.hitArea.setSize) z.input.hitArea.setSize(sw + 6, sw + 6);
      sg.fillStyle(BUMPER_COLORS[i], 1);
      sg.fillCircle(x, by2, sw / 2);
      sg.lineStyle(item.color === BUMPER_COLORS[i] ? 3.5 : 1.5, 0xffffff, item.color === BUMPER_COLORS[i] ? 1 : 0.45);
      sg.strokeCircle(x, by2, sw / 2);
    }
  }

  // ---------- input ----------

  setupInput() {
    this.input.on('pointerdown', (pointer, currentlyOver) => {
      if (currentlyOver && currentlyOver.length) return;
      this.onPointerDown(pointer);
    });
    this.input.on('pointermove', (pointer) => this.onPointerMove(pointer));
    this.input.on('pointerup', () => this.onPointerUp());
    this.input.on('pointerupoutside', () => this.onPointerUp());

    const kb = this.input.keyboard;
    kb.on('keydown-R', () => this.rotateSelected());
    kb.on('keydown-C', () => this.duplicateSelected());
    kb.on('keydown-DELETE', () => this.deleteSelected());
    kb.on('keydown-BACKSPACE', () => this.deleteSelected());
    kb.on('keydown-G', () => this.toggleSnap());
    kb.on('keydown-ENTER', () => this.playTable());
    kb.on('keydown-ESC', () => {
      if (this.mode === 'place') {
        this.mode = 'move';
        this.updatePalette();
      } else if (this.selected) {
        this.selected = null;
        this.refresh();
      }
    });
    kb.on('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        this.undo();
      }
    });
  }

  screenToWorld(px, py) {
    const cx = this.tableRoot.x;
    const cy = this.tableRoot.y;
    const dx = px - cx;
    const dy = py - cy;
    const s = this.tableRoot.scaleX;
    return { x: dx / s + 270, y: dy / s + 480 };
  }

  inTable(pt) {
    return pt.x >= 0 && pt.x <= 540 && pt.y >= 0 && pt.y <= 960;
  }

  clampToTable(x, y) {
    return {
      x: Math.max(34, Math.min(436, x)),
      y: Math.max(40, Math.min(880, y))
    };
  }

  hitTest(pt) {
    for (let i = this.layout.bumpers.length - 1; i >= 0; i--) {
      const b = this.layout.bumpers[i];
      if (Math.hypot(pt.x - b.x, pt.y - b.y) <= b.r + 8) return { kind: 'bumper', index: i };
    }
    for (let i = this.layout.slings.length - 1; i >= 0; i--) {
      if (isSlingHit(this.layout.slings[i], pt.x, pt.y, 2)) return { kind: 'sling', index: i };
    }
    return null;
  }

  onPointerDown(pointer) {
    const pt = this.screenToWorld(pointer.x, pointer.y);
    if (!this.inTable(pt)) return;

    // placing from the palette
    if (this.mode === 'place') {
      const p = this.clampToTable(Math.round(pt.x / GRID) * GRID, Math.round(pt.y / GRID) * GRID);
      this.pushUndo();
      this.addBlock(this.paletteKind, p);
      this.mode = 'move';
      this.updatePalette();
      this.refresh();
      return;
    }

    // resize handle of the selected bumper
    const sel = this.selected;
    if (sel && sel.kind === 'bumper') {
      const b = this.layout.bumpers[sel.index];
      if (b) {
        const hx = b.x + (b.r + 18) * Math.SQRT1_2;
        const hy = b.y + (b.r + 18) * Math.SQRT1_2;
        if (Math.hypot(pt.x - hx, pt.y - hy) < 28) {
          this.drag = { kind: 'resize', index: sel.index, snapshot: JSON.stringify(this.layout), pushed: false };
          return;
        }
      }
    }

    const hit = this.hitTest(pt);
    if (!hit) {
      if (this.selected) {
        this.selected = null;
        this.refresh();
      }
      return;
    }

    this.selected = hit;
    const item = hit.kind === 'bumper' ? this.layout.bumpers[hit.index] : this.layout.slings[hit.index];
    this.drag = {
      kind: 'move',
      hit,
      dx: item.x - pt.x,
      dy: item.y - pt.y,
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
    if (!this.drag) return;
    const pt = this.screenToWorld(pointer.x, pointer.y);

    if (this.drag.kind === 'move') {
      const item =
        this.drag.hit.kind === 'bumper'
          ? this.layout.bumpers[this.drag.hit.index]
          : this.layout.slings[this.drag.hit.index];
      if (!item) return;
      let nx = pt.x + this.drag.dx;
      let ny = pt.y + this.drag.dy;
      if (this.snapOn) {
        nx = Math.round(nx / GRID) * GRID;
        ny = Math.round(ny / GRID) * GRID;
      }
      const p = this.clampToTable(nx, ny);
      if (p.x !== item.x || p.y !== item.y) {
        this.pushDragUndo();
        item.x = p.x;
        item.y = p.y;
        this.drawWorld();
        this.drawOverlay(this.time.now);
      }
    } else if (this.drag.kind === 'resize') {
      const b = this.layout.bumpers[this.drag.index];
      if (!b) return;
      const dist = Math.hypot(pt.x - b.x, pt.y - b.y) - 18;
      let r = Math.round(dist / 4) * 4;
      r = Math.max(24, Math.min(56, r));
      if (r !== b.r) {
        this.pushDragUndo();
        b.r = r;
        this.drawWorld();
        this.drawOverlay(this.time.now);
        this.updatePanel();
      }
    }
  }

  onPointerUp() {
    if (this.drag) {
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
    const prevBg = this.layout.bg;
    this.layout = JSON.parse(this.undoStack.pop());
    if (typeof this.layout.bg !== 'string') this.layout.bg = null;
    this.selected = null;
    if (this.layout.bg !== prevBg) this.applyBg();
    this.refresh();
    haptic('tick');
  }

  addBlock(kind, p) {
    if (kind === 'bumper') {
      this.layout.bumpers.push({
        x: p.x,
        y: p.y,
        r: 30,
        points: 100,
        color: BUMPER_COLORS[this.layout.bumpers.length % BUMPER_COLORS.length]
      });
      this.selected = { kind: 'bumper', index: this.layout.bumpers.length - 1 };
    } else {
      this.layout.slings.push({
        x: p.x,
        y: p.y,
        rot: 0,
        flip: p.x > 270,
        scale: 1,
        points: 50,
        color: SLING_COLOR
      });
      this.selected = { kind: 'sling', index: this.layout.slings.length - 1 };
    }
    haptic('tick');
  }

  setPaletteKind(kind) {
    if (this.mode === 'place' && this.paletteKind === kind) {
      this.mode = 'move';
    } else {
      this.mode = 'place';
      this.paletteKind = kind;
      this.selected = null;
      this.panel.setVisible(false);
      this.palette.setVisible(true);
      this.drawOverlay(0);
    }
    this.updatePalette();
  }

  rotateSelected() {
    const sel = this.selected;
    if (!sel) {
      this.toastMsg('Select a slingshot first');
      return;
    }
    if (sel.kind !== 'sling') {
      this.toastMsg('Only slingshots rotate');
      return;
    }
    this.pushUndo();
    const s = this.layout.slings[sel.index];
    s.rot = (s.rot || 0) + Math.PI / 12;
    this.refresh();
    haptic('tick');
  }

  stepSelected(dir) {
    const sel = this.selected;
    if (!sel) return;
    this.pushUndo();
    if (sel.kind === 'bumper') {
      const b = this.layout.bumpers[sel.index];
      b.points = Math.max(10, Math.min(500, b.points + dir * 10));
    } else {
      const s = this.layout.slings[sel.index];
      s.points = Math.max(10, Math.min(500, s.points + dir * 10));
    }
    this.refresh();
  }

  setSelectedColor(i) {
    const sel = this.selected;
    if (!sel || sel.kind !== 'bumper') return;
    this.pushUndo();
    this.layout.bumpers[sel.index].color = BUMPER_COLORS[i];
    this.refresh();
  }

  duplicateSelected() {
    const sel = this.selected;
    if (!sel) {
      this.toastMsg('Select a piece first');
      return;
    }
    this.pushUndo();
    if (sel.kind === 'bumper') {
      const src = this.layout.bumpers[sel.index];
      const p = this.clampToTable(src.x + GRID * 2, src.y + GRID * 2);
      this.layout.bumpers.push({ ...src, x: p.x, y: p.y });
      this.selected = { kind: 'bumper', index: this.layout.bumpers.length - 1 };
    } else {
      const src = this.layout.slings[sel.index];
      const p = this.clampToTable(src.x + GRID * 2, src.y + GRID * 2);
      this.layout.slings.push({ ...src, x: p.x, y: p.y });
      this.selected = { kind: 'sling', index: this.layout.slings.length - 1 };
    }
    this.refresh();
    haptic('tick');
  }

  deleteSelected() {
    const sel = this.selected;
    if (!sel) {
      this.toastMsg('Select a piece first');
      return;
    }
    this.pushUndo();
    if (sel.kind === 'bumper') this.layout.bumpers.splice(sel.index, 1);
    else this.layout.slings.splice(sel.index, 1);
    this.selected = null;
    this.refresh();
    haptic('tick');
  }

  clearTable() {
    if (!this.layout.bumpers.length && !this.layout.slings.length) {
      this.toastMsg('Table is already empty');
      return;
    }
    this.pushUndo();
    this.layout.bumpers = [];
    this.layout.slings = [];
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

  saveTable() {
    setDraft(this.layout);
    const res = saveActiveLayout(this.layout);
    if (res.ok && res.bgSaved) this.toastMsg('Saved — this is now the active table');
    else if (res.ok) this.toastMsg('Table saved, but the photo is too large to store');
    else this.toastMsg('Could not save on this device');
    if (res.ok) haptic('impact');
    this.updateBar();
  }

  // ---------- background photo ----------

  pickBackground() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/jpg';
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    input.style.top = '0';
    document.body.appendChild(input);

    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      input.remove();
      if (!file) return;
      if (!/^image\/(png|jpe?g)$/i.test(file.type)) {
        this.toastMsg('Please choose a PNG or JPG image');
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => this.toastMsg('Could not read that file');
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => this.toastMsg('Could not read that image');
        img.onload = () => this.setBackgroundFromImage(img);
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });

    input.click();
  }

  // Bake the picked photo into a playfield-sized image (cover-cropped, stored as
  // a compact JPEG) so it survives restarts and fits in device storage.
  setBackgroundFromImage(img) {
    if (!img.width || !img.height) {
      this.toastMsg('Could not read that image');
      return;
    }
    const W = 810;
    const H = 1440;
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
    this.layout.bg = data;
    setDraft(this.layout);
    this.applyBg();
    this.updateBar();
    this.toastMsg('Photo set as table background — Save to keep it');
    haptic('tick');
  }

  clearBackground() {
    if (!this.layout.bg) {
      this.toastMsg('No photo background to remove');
      return;
    }
    this.pushUndo();
    this.layout.bg = null;
    setDraft(this.layout);
    this.applyBg();
    this.updateBar();
    this.toastMsg('Photo background removed');
  }

  playTable() {
    // Live preview: play the layout on screen, saved or not. The draft keeps
    // the edits so returning to the Maker resumes them.
    setDraft(this.layout);
    this.scene.start('Play', { layout: JSON.parse(JSON.stringify(this.layout)) });
  }

  toastMsg(text) {
    if (!this.toast || !this.lay) return;
    this.toast.setText(text);
    this.toast.setPosition(this.lay.width / 2, this.area.y + 44);
    this.toast.setAlpha(1);
    this.tweens.killTweensOf(this.toast);
    this.tweens.add({ targets: this.toast, alpha: 0, delay: 1200, duration: 400 });
  }

  update(time) {
    this.selectedTime = time;
    if (this.selected) this.drawOverlay(time);
  }
}
