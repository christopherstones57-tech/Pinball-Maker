// The Tables screen: up to five saved table slots, each with a name, a
// thumbnail preview, its block layout and custom blocks. Create, load, rename,
// duplicate and delete tables here; storage lives in tableData.js.

import { makeUiTextures } from '../uiart.js';
import { registerIcons } from '../icons.js';
import { haptic } from '../haptics.js';
import { makeChipButton } from '../chip.js';
import {
  MAX_TABLES,
  listTables,
  createTable,
  renameTable,
  duplicateTable,
  deleteTable,
  setActiveTable,
  clearDraft
} from '../tableData.js';

const SANS = '-apple-system, system-ui, "Segoe UI", Roboto, sans-serif';

export class TablesScene extends Phaser.Scene {
  constructor() {
    super('Tables');
  }

  init() {
    this.cards = [];
    this.list = [];
    this.pendingDelete = null;
    this.renameId = null;
    this.nameInput = null;
    this.pendingThumbs = new Map();
    this.loadingThumbs = new Set();
    this.lay = null;
  }

  create() {
    makeUiTextures(this);
    registerIcons(
      this,
      ['arrow-left', 'plus', 'folder-open', 'pencil', 'copy', 'trash-2', 'check', 'x'],
      96,
      '#ffffff'
    );

    this.cameras.main.setBackgroundColor(0x04051a);

    this.bgGfx = this.add.graphics().setDepth(1);

    const D = 20;
    this.btnBack = makeChipButton(this, { icon: 'arrow-left', size: 44, depth: D, onTap: () => this.goBack() });
    this.title = this.add
      .text(0, 0, 'TABLES', {
        fontFamily: SANS,
        fontSize: '18px',
        fontStyle: '900',
        color: '#ffffff'
      })
      .setOrigin(0.5)
      .setShadow(0, 0, '#2ee6ff', 12, true, true)
      .setDepth(D);
    this.countText = this.add
      .text(0, 0, '', { fontFamily: SANS, fontSize: '12px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(1, 0.5)
      .setDepth(D);

    this.fullBanner = this.add
      .text(0, 0, 'ALL 5 SLOTS ARE FULL — DELETE A TABLE TO MAKE ROOM', {
        fontFamily: SANS,
        fontSize: '11px',
        fontStyle: '800',
        color: '#ff8ac8',
        align: 'center'
      })
      .setOrigin(0.5)
      .setDepth(D)
      .setVisible(false);

    this.cardLayer = this.add.container(0, 0).setDepth(10);

    this.buildRenameOverlay();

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

    this.input.keyboard.on('keydown-ESC', () => {
      if (this.renameId) this.closeRename();
      else this.goBack();
    });
    this.input.keyboard.on('keydown-ENTER', () => {
      if (this.renameId) this.commitRename();
    });

    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.input.keyboard.removeAllKeys(true);
      this.removeNameInput();
    });

    this.onResize(this.scale.gameSize);
  }

  goBack() {
    this.scene.start('Maker');
  }

  onResize(gameSize) {
    const w = gameSize.width;
    const h = gameSize.height;
    this.cameras.resize(w, h);
    this.lay = { w, h };

    this.drawBackground(w, h);

    this.btnBack.setSize(44).setPos(34, 30);
    this.title.setPosition(w / 2, 28);
    this.countText.setPosition(w - 14, 30);
    this.fullBanner.setPosition(w / 2, 76).setFontSize(w < 380 ? 10 : 11);

    this.refresh();
    if (this.renameId) this.layoutRename();
  }

  drawBackground(w, h) {
    const g = this.bgGfx;
    g.clear();
    g.fillStyle(0x04051a, 1);
    g.fillRect(0, 0, w, h);
    g.fillStyle(0x0b0e2c, 0.95);
    g.fillRect(0, 0, w, 56);
    g.fillStyle(0xffffff, 0.07);
    g.fillRect(0, 0, w, 2);
    g.fillStyle(0x03041a, 0.8);
    g.fillRect(0, 56, w, 4);
    g.fillStyle(0x2ee6ff, 0.9);
    g.fillRect(0, 54, w / 2, 2);
    g.fillStyle(0xff3fb4, 0.9);
    g.fillRect(w / 2, 54, w / 2, 2);
    g.fillStyle(0x9a6bff, 0.07);
    g.fillCircle(w * 0.2, h * 0.25, Math.min(w, h) * 0.45);
    g.fillStyle(0x2ee6ff, 0.06);
    g.fillCircle(w * 0.8, h * 0.75, Math.min(w, h) * 0.5);
  }

  refresh() {
    this.list = listTables();
    this.countText.setText(`${this.list.length} / ${MAX_TABLES} SLOTS`);
    this.fullBanner.setVisible(this.list.length >= MAX_TABLES);
    this.buildCards();
  }

  // ---------- cards ----------

  buildCards() {
    for (const c of this.cards) c.container.destroy(true);
    this.cards = [];
    if (!this.lay) return;

    const w = this.lay.w;
    const h = this.lay.h;
    const full = this.list.length >= MAX_TABLES;
    const top = 56 + (full ? 34 : 14);
    const pad = 10;
    const cols = w >= 760 ? 4 : w >= 520 ? 3 : 2;
    const rows = Math.ceil(MAX_TABLES / cols);
    const gap = 8;
    const availW = w - pad * 2;
    const availH = h - top - pad;
    const cw = Math.min(220, (availW - gap * (cols - 1)) / cols);
    const ch = Math.min(320, Math.floor((availH - gap * (rows - 1)) / rows));

    for (let i = 0; i < MAX_TABLES; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const inRow = Math.min(cols, MAX_TABLES - r * cols);
      const rowW = inRow * cw + (inRow - 1) * gap;
      const x = (w - rowW) / 2 + cw / 2 + c * (cw + gap);
      const y = top + ch / 2 + r * (ch + gap);
      if (i < this.list.length) this.buildTableCard(this.list[i], x, y, cw, ch);
      else this.buildEmptyCard(x, y, cw, ch, i);
    }
  }

  buildTableCard(item, cx, cy, cw, ch) {
    const container = this.add.container(cx, cy);
    this.cardLayer.add(container);
    const g = this.add.graphics();
    container.add(g);
    g.fillStyle(0x03041a, 0.85);
    g.fillRoundedRect(-cw / 2, -ch / 2 + 5, cw, ch, 14);
    g.fillStyle(0x0d0f2e, 0.97);
    g.fillRoundedRect(-cw / 2, -ch / 2, cw, ch, 14);
    g.lineStyle(2, item.active ? 0x2ee6ff : 0x5a4bb8, item.active ? 1 : 0.85);
    g.strokeRoundedRect(-cw / 2, -ch / 2, cw, ch, 14);
    g.lineStyle(1, 0xffffff, 0.13);
    g.strokeRoundedRect(-cw / 2 + 3, -ch / 2 + 3, cw - 6, 16, 8);
    if (item.active) {
      g.fillStyle(0x2ee6ff, 0.1);
      g.fillRoundedRect(-cw / 2 + 3, -ch / 2 + 3, cw - 6, ch - 6, 11);
    }

    const btnSize = Math.max(22, Math.min(34, Math.floor((cw - 16 - 3 * 4) / 4)));
    const btnY = ch / 2 - 10 - btnSize / 2;
    const nameY = btnY - btnSize / 2 - 20;
    const metaY = nameY + 15;

    // thumbnail
    const thumbTop = -ch / 2 + 8;
    const thumbBottom = nameY - 16;
    const maxH = Math.max(20, thumbBottom - thumbTop);
    const thumbH = Math.min(maxH, (cw - 20) / (144 / 512));
    const thumbW = thumbH * (144 / 512);
    const thumbCy = thumbTop + maxH / 2;

    let thumbKey = null;
    if (item.thumb) thumbKey = this.ensureThumbTexture(`thumb-${item.id}-${item.updatedAt}`, item.thumb);
    const thumb = this.add.image(0, thumbCy, thumbKey || 'ui-chip').setDisplaySize(thumbW, thumbH);    container.add(thumb);
    if (!thumbKey && item.thumb) {
      const key = `thumb-${item.id}-${item.updatedAt}`;
      if (!this.pendingThumbs.has(key)) this.pendingThumbs.set(key, []);
      this.pendingThumbs.get(key).push(thumb);
    }

    if (item.active) {
      const badge = this.add
        .text(0, -ch / 2 + 14, 'ACTIVE', {
          fontFamily: SANS,
          fontSize: '9px',
          fontStyle: '800',
          color: '#04141a',
          backgroundColor: '#2ee6ff',
          padding: { x: 5, y: 2 }
        })
        .setOrigin(0.5);
      container.add(badge);
    }

    const name = this.add
      .text(0, nameY, item.name, {
        fontFamily: SANS,
        fontSize: cw < 130 ? '10px' : '12px',
        fontStyle: '800',
        color: '#ffffff',
        align: 'center',
        wordWrap: { width: cw - 14, useAdvancedWrap: true }
      })
      .setOrigin(0.5);
    if (name.height > 30) name.setFontSize(10);
    container.add(name);

    const meta = this.add
      .text(0, metaY, `${item.blockCount} BLOCKS · ${item.customCount} CUSTOM`, {
        fontFamily: SANS,
        fontSize: '8px',
        fontStyle: '700',
        color: '#8fa2ff',
        align: 'center'
      })
      .setOrigin(0.5);
    container.add(meta);

    const mk = (icon, onTap, hot = false) => {
      const chip = makeChipButton(this, { icon, size: btnSize, hot, depth: 20, onTap });
      container.add(chip.container);
      return chip;
    };
    const chips = [
      mk('folder-open', () => this.loadTable(item.id)),
      mk('pencil', () => this.openRename(item.id, item.name)),
      mk('copy', () => this.dupTable(item.id)),
      mk('trash-2', () => this.askDelete(item.id), this.pendingDelete === item.id)
    ];
    const totalW = btnSize * chips.length + 4 * (chips.length - 1);
    chips.forEach((chip, i) => {
      chip.setSize(btnSize).setPos(-totalW / 2 + btnSize / 2 + i * (btnSize + 4), btnY);
    });

    this.cards.push({ container });
  }

  buildEmptyCard(cx, cy, cw, ch, index) {
    const container = this.add.container(cx, cy);
    this.cardLayer.add(container);
    const g = this.add.graphics();
    container.add(g);
    g.fillStyle(0x03041a, 0.8);
    g.fillRoundedRect(-cw / 2, -ch / 2 + 5, cw, ch, 14);
    g.fillStyle(0x090b24, 0.75);
    g.fillRoundedRect(-cw / 2, -ch / 2, cw, ch, 14);
    g.lineStyle(2, 0x353a72, 0.9);
    g.strokeRoundedRect(-cw / 2, -ch / 2, cw, ch, 14);

    const size = Math.min(44, cw * 0.34);
    const chip = makeChipButton(this, {
      icon: 'plus',
      size,
      hot: true,
      depth: 20,
      onTap: () => this.createNew()
    });
    container.add(chip.container);
    chip.setSize(size).setPos(0, -10);

    const label = this.add
      .text(0, 28, `NEW TABLE ${index + 1}`, {
        fontFamily: SANS,
        fontSize: cw < 130 ? '9px' : '11px',
        fontStyle: '800',
        color: '#8fa2ff',
        align: 'center'
      })
      .setOrigin(0.5);
    container.add(label);

    const hint = this.add
      .text(0, 44, 'TAP TO CREATE', {
        fontFamily: SANS,
        fontSize: '8px',
        fontStyle: '700',
        color: '#5f6aa8',
        align: 'center'
      })
      .setOrigin(0.5);
    container.add(hint);

    this.cards.push({ container });
  }

  ensureThumbTexture(key, dataUrl) {
    if (this.textures.exists(key)) return key;
    if (this.loadingThumbs.has(key)) return null;
    this.loadingThumbs.add(key);
    const img = new Image();
    img.onload = () => {
      this.loadingThumbs.delete(key);
      try {
        if (!this.textures.exists(key)) {
          const canvas = document.createElement('canvas');
          canvas.width = img.width || 144;
          canvas.height = img.height || 256;
          canvas.getContext('2d').drawImage(img, 0, 0);
          this.textures.addCanvas(key, canvas);
        }
        const waiting = this.pendingThumbs.get(key) || [];
        for (const sprite of waiting) {
          if (sprite && sprite.active) {
            const dw = sprite.displayWidth;
            const dh = sprite.displayHeight;
            sprite.setTexture(key);
            sprite.setDisplaySize(dw, dh);
          }
        }
        this.pendingThumbs.delete(key);
      } catch (e) {
        // leave the placeholder chip in place
      }
    };
    img.onerror = () => this.loadingThumbs.delete(key);
    img.src = dataUrl;
    return null;
  }

  // ---------- actions ----------

  createNew() {
    const res = createTable();
    this.pendingDelete = null;
    if (res.full) {
      this.toastMsg('All 5 slots are full — delete a table first');
      haptic('tick');
    } else if (!res.ok) {
      this.toastMsg('Could not save on this device');
    } else {
      this.toastMsg(`Created "${res.name}" — tap Load to edit it`);
      haptic('impact');
    }
    this.refresh();
  }

  loadTable(id) {
    setActiveTable(id);
    clearDraft();
    haptic('tick');
    this.scene.start('Maker');
  }

  dupTable(id) {
    const res = duplicateTable(id);
    this.pendingDelete = null;
    if (res.full) {
      this.toastMsg('All 5 slots are full — delete a table first');
      haptic('tick');
    } else if (!res.ok) {
      this.toastMsg('Could not save the copy');
    } else {
      this.toastMsg(`Duplicated as "${res.name}"`);
      haptic('impact');
    }
    this.refresh();
  }

  askDelete(id) {
    if (this.pendingDelete !== id) {
      this.pendingDelete = id;
      const t = this.list.find((x) => x.id === id);
      this.toastMsg(`Tap trash again to delete "${t ? t.name : 'table'}"`);
      haptic('tick');
      this.refresh();
      return;
    }
    const wasActive = this.list.some((x) => x.id === id && x.active);
    const res = deleteTable(id);
    this.pendingDelete = null;
    if (res.last) {
      this.toastMsg('Keep at least one table');
    } else if (!res.ok) {
      this.toastMsg('Could not delete on this device');
    } else {
      if (wasActive) clearDraft();
      this.toastMsg('Table deleted');
      haptic('impact');
    }
    this.refresh();
  }

  // ---------- rename ----------

  buildRenameOverlay() {
    const D = 500;
    this.renameBlocker = this.add.zone(0, 0, 10, 10).setOrigin(0, 0).setInteractive().setDepth(499);
    this.renameBlocker.input.enabled = false;
    this.renameRoot = this.add.container(0, 0).setDepth(D).setVisible(false);
    this.renameBg = this.add.graphics();
    this.renameTitle = this.add
      .text(0, 0, 'RENAME TABLE', { fontFamily: SANS, fontSize: '13px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(0, 0.5);
    this.renameHint = this.add
      .text(0, 0, 'Enter to save', { fontFamily: SANS, fontSize: '11px', color: '#8fa2ff' })
      .setOrigin(0.5);
    this.renameRoot.add([this.renameBg, this.renameTitle, this.renameHint]);

    this.renameSave = makeChipButton(this, {
      icon: 'check',
      size: 34,
      hot: true,
      depth: D + 1,
      onTap: () => this.commitRename()
    });
    this.renameCancel = makeChipButton(this, {
      icon: 'x',
      size: 34,
      depth: D + 1,
      onTap: () => this.closeRename()
    });
    this.renameRoot.add([this.renameSave.container, this.renameCancel.container]);
  }

  openRename(id, name) {
    this.pendingDelete = null;
    this.renameId = id;
    this.renameValue = name;
    this.renameRoot.setVisible(true);
    this.renameBlocker.input.enabled = true;
    this.createNameInput(name);
    this.layoutRename();
    this.refresh();
  }

  commitRename() {
    if (!this.renameId) return;
    const value = this.nameInput ? this.nameInput.value : this.renameValue;
    const res = renameTable(this.renameId, value);
    if (!res.ok) {
      this.toastMsg('Could not save on this device');
    } else {
      this.toastMsg(`Renamed to "${res.name}"`);
      haptic('impact');
    }
    this.closeRename();
    this.refresh();
  }

  closeRename() {
    this.renameId = null;
    this.renameRoot.setVisible(false);
    if (this.renameBlocker && this.renameBlocker.input) this.renameBlocker.input.enabled = false;
    this.removeNameInput();
  }

  createNameInput(value) {
    this.removeNameInput();
    const input = document.createElement('input');
    input.type = 'text';
    input.maxLength = 24;
    input.value = value || '';
    input.placeholder = 'TABLE NAME';
    input.setAttribute('autocapitalize', 'characters');
    input.style.position = 'fixed';
    input.style.zIndex = '20';
    input.style.background = '#141847';
    input.style.color = '#ffffff';
    input.style.border = '2px solid #2ee6ff';
    input.style.borderRadius = '10px';
    input.style.padding = '0 12px';
    input.style.font = '800 15px -apple-system, system-ui, sans-serif';
    input.style.outline = 'none';
    input.style.boxSizing = 'border-box';
    document.body.appendChild(input);
    this.nameInput = input;
  }

  removeNameInput() {
    if (this.nameInput) {
      this.nameInput.remove();
      this.nameInput = null;
    }
  }

  layoutRename() {
    if (!this.renameId || !this.lay) return;
    const w = this.lay.w;
    const h = this.lay.h;
    const pw = Math.min(360, w - 24);
    const ph = 150;
    const px = w / 2 - pw / 2;
    const py = h / 2 - ph / 2;

    const g = this.renameBg;
    g.clear();
    g.fillStyle(0x04051a, 0.72);
    g.fillRect(0, 0, w, h);

    this.renameBlocker.setSize(w, h);
    if (this.renameBlocker.input && this.renameBlocker.input.hitArea) {
      this.renameBlocker.input.hitArea.setSize(w, h);
    }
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

    this.renameTitle.setPosition(px + 16, py + 24);
    this.renameSave.setSize(34).setPos(px + pw - 16 - 17, py + 24);
    this.renameCancel.setSize(34).setPos(px + pw - 16 - 34 - 8 - 17, py + 24);
    this.renameHint.setPosition(w / 2, py + ph - 22);

    const box = { x: px + 16, y: py + 62, w: pw - 32, h: 40 };
    if (this.nameInput) {
      const rect = this.game.canvas.getBoundingClientRect();
      this.nameInput.style.left = `${rect.left + box.x}px`;
      this.nameInput.style.top = `${rect.top + box.y}px`;
      this.nameInput.style.width = `${box.w}px`;
      this.nameInput.style.height = `${box.h}px`;
    }
  }

  toastMsg(text) {
    if (!this.toast || !this.lay) return;
    this.toast.setText(text);
    this.toast.setPosition(this.lay.w / 2, this.lay.h - 22);
    this.toast.setAlpha(1);
    this.tweens.killTweensOf(this.toast);
    this.tweens.add({ targets: this.toast, alpha: 0, delay: 1600, duration: 400 });
  }
}
