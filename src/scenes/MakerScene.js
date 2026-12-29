// The Table Maker: pick any built-in block from the palette, drag it onto the
// table, move and rotate it, and tweak its own settings panel (radius, bounce,
// points, colours, counts, delays, spin speed, ...). Duplicate, delete, grid
// snapping, undo, clear, save (the saved layout becomes the active table) and
// a live Preview button that plays the table at once.

import { TABLE } from '../table.js';
import { computeLayout, COARSE } from '../layout.js';
import {
  makeTableBackdrop,
  applyTableBackdrop,
  makeBallTexture,
  makeFlipperTextures,
  flipperOrigin
} from '../art.js';
import { makeUiTextures } from '../uiart.js';
import { registerIcons } from '../icons.js';
import { haptic } from '../haptics.js';
import { makeChipButton } from '../chip.js';
import { GRID, loadActiveLayout, saveActiveLayout, getDraft, setDraft } from '../tableData.js';
import { BLOCK_TYPES, BLOCK_KINDS, makeBlock } from '../blocks.js';
import { makeBlockTextures } from '../blockart.js';
import { BlockView } from '../blockview.js';

const SANS = '-apple-system, system-ui, "Segoe UI", Roboto, sans-serif';
const BAR_H = 50;
const ROW_H = 34;
const NUM_ROWS = 4;

export class MakerScene extends Phaser.Scene {
  constructor() {
    super('Maker');
  }

  init() {
    this.layout = getDraft() || loadActiveLayout();
    this.undoStack = [];
    this.selected = null; // index into layout.blocks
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
    makeBlockTextures(this, this.layout.blocks);
    registerIcons(
      this,
      [
        'undo-2', 'trash-2', 'save', 'play', 'copy', 'minus', 'plus', 'rotate-cw', 'grid-3x3',
        'image-up', 'image-off', ...BLOCK_KINDS.map((k) => BLOCK_TYPES[k].icon)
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

    this.blockLayer = this.add.container(0, 0);
    this.world.add(this.blockLayer);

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

    this.blockViews = [];
    this.rebuildBlocks();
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
    this.btnBg = mk('image-up', () => this.pickBackground());
    this.btnBgClear = mk('image-off', () => this.clearBackground());
    this.btnSave = mk('save', () => this.saveTable());
    this.btnPlay = mk('play', () => this.playTable(), true);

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
    for (const kind of BLOCK_KINDS) {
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

    // one colour-swatch row, shared by every colour field
    this.swatchRow = { label: this.add.text(0, 0, '', {
      fontFamily: SANS, fontSize: '11px', fontStyle: '800', color: '#8fa2ff'
    }).setOrigin(0, 0.5), field: null, zones: [], colors: [] };
    this.swatchGfx = this.add.graphics();
    this.panel.add([this.swatchRow.label, this.swatchGfx]);
    for (let i = 0; i < 5; i++) {
      const zone = this.add.zone(0, 0, 34, 34).setInteractive({ useHandCursor: true });
      zone.on('pointerup', () => this.setSwatch(i));
      this.panel.add(zone);
      this.swatchRow.zones.push(zone);
    }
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
    this.refresh();
  }

  layoutBars(lay, area, strip) {
    const w = lay.width;
    const h = lay.height;
    const barTop = lay.hud.y;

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

    // bottom strip with the block palette
    const sy = h - strip;
    const sg = this.stripGfx;
    sg.clear();
    sg.fillStyle(0x0b0e2c, 0.96);
    sg.fillRect(0, sy, w, strip);
    sg.fillStyle(0x9a6bff, 0.8);
    sg.fillRect(0, sy, w, 2);

    const n = BLOCK_KINDS.length;
    const chipPad = 10;
    const chipGap = 5;
    const size = Math.min(44, (w - chipPad * 2 - chipGap * (n - 1)) / n);
    const total = size * n + chipGap * (n - 1);
    const cy = sy + (COARSE ? strip * 0.4 : strip * 0.46);
    BLOCK_KINDS.forEach((kind, i) => {
      this.chips[kind].setSize(size).setPos(w / 2 - total / 2 + size / 2 + i * (size + chipGap), cy);
    });

    this.hintText.setPosition(w / 2, sy + strip - 14);
    this.hintText.setFontSize(w < 420 ? 10 : 11);
    this.updatePalette();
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

  drawOverlay(time) {
    const g = this.overlay;
    g.clear();
    const b = this.selectedBlock();
    if (!b) return;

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

    if (b.type === 'bumper') {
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
    this.rebuildBlocks();
    this.drawOverlay(this.time ? this.time.now : 0);
    this.updatePalette();
    this.updatePanel();
    this.updateBar();
  }

  updatePalette() {
    for (const kind of BLOCK_KINDS) {
      this.chips[kind].setActive(this.mode !== 'place' || this.paletteKind === kind);
      this.chips[kind].setHot(this.mode === 'place' && this.paletteKind === kind);
    }
    if (this.mode === 'place') {
      this.hintText.setText(`TAP THE TABLE TO PLACE: ${BLOCK_TYPES[this.paletteKind].label}`);
    } else {
      this.hintText.setText(
        COARSE
          ? 'Tap a block, then tap the table — drag blocks to move, tap to edit'
          : 'Drag to move · R rotate · C copy · Del remove · Ctrl+Z undo · G grid · Enter preview'
      );
    }
    this.palette.setVisible(!this.selectedBlock());
  }

  updateBar() {
    this.btnUndo.setActive(this.undoStack.length > 0);
    this.btnSnap.setActive(this.snapOn);
    this.btnBgClear.setActive(!!this.layout.bg);
  }

  selectedBlock() {
    return this.selected === null ? null : this.layout.blocks[this.selected] || null;
  }

  fieldValue(b, f) {
    return f.get ? f.get(b) : b[f.key] ?? 0;
  }

  formatField(f, v) {
    const dec = f.decimals ?? 0;
    const text = dec > 0 ? v.toFixed(dec) : String(Math.round(v));
    return text + (f.suffix || '');
  }

  // ---------- settings panel ----------

  updatePanel() {
    const b = this.selectedBlock();
    if (!b) {
      this.panel.setVisible(false);
      this.palette.setVisible(true);
      return;
    }

    const type = BLOCK_TYPES[b.type];
    this.panel.setVisible(true);
    this.palette.setVisible(false);
    this.panelTitle.setText(type.label);
    this.btnRot.container.setVisible(type.rotatable);

    const numeric = type.fields.filter((f) => f.kind === 'number');
    const color = type.fields.find((f) => f.kind === 'color') || null;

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
    this.swatchRow.zones.forEach((z) => z.setVisible(!!color));
    if (color) this.swatchRow.label.setText(color.label);
    this.swatchRow.colors = color ? color.colors : [];

    this.layoutPanel(numeric.length, !!color);
  }

  layoutPanel(numCount, hasColor) {
    const w = this.lay.width;
    const h = this.lay.height;
    const b = this.selectedBlock();
    if (!b) return;

    const pw = Math.min(430, w - 12);
    const ph = 46 + numCount * ROW_H + (hasColor ? 38 : 0) + 8;
    const px = w / 2 - pw / 2;
    const py = h - this.stripH - ph - 6;

    const g = this.panelBg;
    g.clear();
    g.fillStyle(0x0d0f2e, 0.97);
    g.fillRoundedRect(px, py, pw, ph, 16);
    g.lineStyle(2, 0x9a6bff, 0.9);
    g.strokeRoundedRect(px, py, pw, ph, 16);
    g.lineStyle(1, 0x2ee6ff, 0.35);
    g.strokeRoundedRect(px + 4, py + 4, pw - 8, ph - 8, 12);

    this.panelTitle.setPosition(px + 14, py + 22);

    // title-row action buttons, right aligned
    const bs = 32;
    let bx = px + pw - 14 - bs / 2;
    this.btnDel.setSize(bs).setPos(bx, py + 22);
    bx -= bs + 6;
    this.btnDup.setSize(bs).setPos(bx, py + 22);
    bx -= bs + 6;
    this.btnRot.setSize(bs).setPos(bx, py + 22);

    const plusX = px + pw - 30;
    const minusX = px + pw - 104;
    const valueX = (plusX + minusX) / 2;

    this.rows.forEach((row, i) => {
      if (!row.field) return;
      const cy = py + 46 + i * ROW_H + ROW_H / 2 - 4;
      row.label.setPosition(px + 14, cy);
      row.value.setPosition(valueX, cy);
      row.minus.setSize(30).setPos(minusX, cy);
      row.plus.setSize(30).setPos(plusX, cy);
    });

    const sg = this.swatchGfx;
    sg.clear();
    if (hasColor) {
      const f = this.swatchRow.field;
      const cy = py + 46 + numCount * ROW_H + 16;
      this.swatchRow.label.setPosition(px + 14, cy);
      const startX = px + 104;
      const avail = px + pw - 20 - startX;
      const gap = Math.min(44, avail / this.swatchRow.zones.length);
      const sw = Math.min(26, gap - 8);
      this.swatchRow.zones.forEach((z, i) => {
        const color = this.swatchRow.colors[i];
        const x = startX + (i + 0.5) * gap;
        z.setPosition(x, cy);
        z.setSize(sw + 8, sw + 8);
        if (z.input && z.input.hitArea) z.input.hitArea.setSize(sw + 8, sw + 8);
        sg.fillStyle(color, 1);
        sg.fillCircle(x, cy, sw / 2);
        const active = this.fieldValue(b, f) === color;
        sg.lineStyle(active ? 3 : 1.5, 0xffffff, active ? 1 : 0.45);
        sg.strokeCircle(x, cy, sw / 2);
      });
    }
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

  setSwatch(i) {
    const b = this.selectedBlock();
    const f = this.swatchRow.field;
    if (!b || !f) return;
    const color = this.swatchRow.colors[i];
    if (color === undefined) return;
    this.pushUndo();
    b[f.key] = color;
    this.refresh();
    haptic('tick');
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
      } else if (this.selected !== null) {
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
    for (let i = this.layout.blocks.length - 1; i >= 0; i--) {
      const b = this.layout.blocks[i];
      if (BLOCK_TYPES[b.type].hit(b, pt.x, pt.y, 8)) return i;
    }
    return -1;
  }

  onPointerDown(pointer) {
    const pt = this.screenToWorld(pointer.x, pointer.y);
    if (!this.inTable(pt)) return;

    if (this.mode === 'place') {
      const p = this.clampToTable(Math.round(pt.x / GRID) * GRID, Math.round(pt.y / GRID) * GRID);
      this.pushUndo();
      this.addBlock(this.paletteKind, p);
      this.mode = 'move';
      this.refresh();
      return;
    }

    // resize handle of the selected bumper
    const sel = this.selectedBlock();
    if (sel && sel.type === 'bumper') {
      const hx = sel.x + (sel.r + 18) * Math.SQRT1_2;
      const hy = sel.y + (sel.r + 18) * Math.SQRT1_2;
      if (Math.hypot(pt.x - hx, pt.y - hy) < 28) {
        this.drag = { kind: 'resize', snapshot: JSON.stringify(this.layout), pushed: false };
        return;
      }
    }

    const hit = this.hitTest(pt);
    if (hit < 0) {
      if (this.selected !== null) {
        this.selected = null;
        this.refresh();
      }
      return;
    }

    this.selected = hit;
    const b = this.layout.blocks[hit];
    this.drag = {
      kind: 'move',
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
    if (!this.drag) return;
    const pt = this.screenToWorld(pointer.x, pointer.y);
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
    const count = this.layout.blocks.filter((b) => b.type === kind).length;
    this.layout.blocks.push(makeBlock(kind, p.x, p.y, count));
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
      this.drawOverlay(0);
    }
    this.updatePalette();
    this.updatePanel();
  }

  rotateSelected() {
    const b = this.selectedBlock();
    if (!b) {
      this.toastMsg('Select a block first');
      return;
    }
    if (!BLOCK_TYPES[b.type].rotatable) {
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
      this.toastMsg('Select a block first');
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
    this.drawOverlay(time);
    for (const v of this.blockViews) v.update(null, time);
  }
}
