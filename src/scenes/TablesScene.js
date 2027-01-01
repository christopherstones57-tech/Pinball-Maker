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
import { prepareTableShare, parseTableShare, SHARE_LIMITS } from '../tableShare.js';
import { ExportWindow } from '../export/ExportWindow.js';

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
    this.shareOpen = false;
    this.shareLoading = false;
    this.shareId = null;
    this.shareCode = '';
    this.shareJson = '';
    this.shareFilename = 'table.pinball-table.json';
    this.shareName = '';
    this.shareInput = null;
    this.importOpen = false;
    this.importBusy = false;
    this.importInput = null;
    this.exportWin = null;
  }

  create() {
    makeUiTextures(this);
    registerIcons(
      this,
      ['arrow-left', 'plus', 'folder-open', 'pencil', 'copy', 'trash-2', 'check', 'x', 'share-2'],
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

    // top toolbar: quick hint on the left, Import button on the right
    this.toolbarHint = this.add
      .text(0, 0, 'SHARE: TAP THE SHARE ICON ON A TABLE', {
        fontFamily: SANS,
        fontSize: '9px',
        fontStyle: '800',
        color: '#8fa2ff'
      })
      .setOrigin(0, 0.5)
      .setDepth(21);
    this.importGfx = this.add.graphics().setDepth(20);
    this.importText = this.add
      .text(0, 0, 'IMPORT', { fontFamily: SANS, fontSize: '11px', fontStyle: '900', color: '#ffffff' })
      .setOrigin(0.5)
      .setDepth(22);
    this.importZone = this.add.zone(0, 0, 10, 28).setInteractive({ useHandCursor: true }).setDepth(22);
    this.importZone.on('pointerup', () => this.openImport());

    // EXPORT AS WINDOWS GAME (.EXE) button
    this.exportGfx = this.add.graphics().setDepth(20);
    this.exportText = this.add
      .text(0, 0, 'EXPORT AS WINDOWS GAME (.EXE)', {
        fontFamily: SANS,
        fontSize: '11px',
        fontStyle: '900',
        color: '#ffffff'
      })
      .setOrigin(0.5)
      .setDepth(22)
      .setShadow(0, 0, '#ff3fb4', 8, true, true);
    this.exportZone = this.add.zone(0, 0, 10, 30).setInteractive({ useHandCursor: true }).setDepth(23);
    this.exportZone.on('pointerup', () => this.openExport());

    this.buildRenameOverlay();
    this.buildShareOverlay();
    this.buildImportOverlay();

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
      if (this.shareOpen) this.closeShare();
      else if (this.importOpen) this.closeImport();
      else if (this.renameId) this.closeRename();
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
      this.removeShareInput();
      this.removeImportInput();
      if (this.exportWin) {
        this.exportWin.destroy();
        this.exportWin = null;
      }
    });

    this.onResize(this.scale.gameSize);
    if (window.__pinballReopenExport) {
      window.__pinballReopenExport = false;
      this.openExport();
    }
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
    this.fullBanner.setPosition(w / 2, 132).setFontSize(w < 380 ? 10 : 11);
    this.layoutToolbar(w, h);

    this.refresh();
    if (this.renameId) this.layoutRename();
    if (this.shareOpen) this.layoutShare();
    if (this.importOpen) this.layoutImport();
  }

  layoutToolbar(w, h) {
    const rowY = 74;
    const bw = Math.min(112, Math.max(88, Math.round(w * 0.24)));
    const bh = 28;
    const bx = w - 12 - bw / 2;
    this.importZone.setPosition(bx, rowY).setSize(bw, bh);
    if (this.importZone.input && this.importZone.input.hitArea) this.importZone.input.hitArea.setSize(bw, bh);
    this.importText.setPosition(bx, rowY - 1).setFontSize(bw < 98 ? 10 : 11);
    const g = this.importGfx;
    g.clear();
    g.fillStyle(0x03041a, 0.85);
    g.fillRoundedRect(bx - bw / 2, rowY - bh / 2 + 3, bw, bh, 14);
    g.fillStyle(0x141a44, 0.96);
    g.fillRoundedRect(bx - bw / 2, rowY - bh / 2, bw, bh, 14);
    g.lineStyle(2, 0x2ee6ff, 0.9);
    g.strokeRoundedRect(bx - bw / 2, rowY - bh / 2, bw, bh, 14);

    const hintW = bx - bw / 2 - 12 - 8;
    const showHint = hintW >= 70;
    this.toolbarHint.setVisible(showHint);
    this.toolbarHint.setPosition(12, rowY).setFontSize(w < 380 ? 8 : 9).setWordWrapWidth(Math.max(40, hintW));
    if (showHint) {
      this.toolbarHint.setText(
        this.list && this.list.length >= MAX_TABLES
          ? 'ALL SLOTS FULL — DELETE A TABLE TO IMPORT'
          : 'SHARE: TAP THE SHARE ICON ON A TABLE'
      );
    }

    // Export button spans the row below the toolbar buttons
    const ey = 108;
    const eh = 30;
    const ew = Math.min(360, w - 24);
    const ex = w / 2;
    this.exportZone.setPosition(ex, ey).setSize(ew, eh);
    if (this.exportZone.input && this.exportZone.input.hitArea) this.exportZone.input.hitArea.setSize(ew, eh);
    this.exportText.setPosition(ex, ey - 1).setFontSize(ew < 280 ? 9 : 11);
    const eg = this.exportGfx;
    eg.clear();
    eg.fillStyle(0x03041a, 0.85);
    eg.fillRoundedRect(ex - ew / 2, ey - eh / 2 + 3, ew, eh, 15);
    eg.fillStyle(0x22114a, 0.97);
    eg.fillRoundedRect(ex - ew / 2, ey - eh / 2, ew, eh, 15);
    eg.lineStyle(2, 0xff3fb4, 0.95);
    eg.strokeRoundedRect(ex - ew / 2, ey - eh / 2, ew, eh, 15);
    eg.lineStyle(1, 0x2ee6ff, 0.55);
    eg.strokeRoundedRect(ex - ew / 2 + 4, ey - eh / 2 + 4, ew - 8, eh - 8, 11);
  }

  openExport() {
    if (this.exportWin) return;
    haptic('tick');
    this.exportWin = new ExportWindow(this, {
      onClose: () => {
        this.exportWin = null;
      },
      onPreview: (config) => {
        if (this.exportWin) {
          this.exportWin.destroy();
          this.exportWin = null;
        }
        this.scene.start('PlayerMenu', { preview: true, config, returnTo: 'Tables' });
      }
    });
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
    if (this.lay) this.layoutToolbar(this.lay.w, this.lay.h);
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
    const top = full ? 146 : 128;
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

    const btnSize = Math.max(20, Math.min(34, Math.floor((cw - 16 - 4 * 4) / 5)));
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
      mk('share-2', () => this.openShare(item.id)),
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

  // ---------- share and import ----------

  placeDomInput(input, box) {
    if (!input) return;
    const rect = this.game.canvas.getBoundingClientRect();
    input.style.left = `${rect.left + box.x}px`;
    input.style.top = `${rect.top + box.y}px`;
    input.style.width = `${box.w}px`;
    input.style.height = `${box.h}px`;
  }

  styleShareTextarea(input, readOnly) {
    input.readOnly = !!readOnly;
    input.spellcheck = false;
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('autocorrect', 'off');
    input.style.position = 'fixed';
    input.style.zIndex = '21';
    input.style.background = '#0a0c28';
    input.style.color = '#dfe4ff';
    input.style.border = '2px solid #2ee6ff';
    input.style.borderRadius = '10px';
    input.style.padding = '8px 10px';
    input.style.font = '600 11px ui-monospace, "SF Mono", Menlo, Consolas, monospace';
    input.style.lineHeight = '1.35';
    input.style.resize = 'none';
    input.style.outline = 'none';
    input.style.boxSizing = 'border-box';
    input.style.whiteSpace = 'pre-wrap';
    input.style.overflowWrap = 'anywhere';
    input.style.overflowY = 'auto';
    input.style.userSelect = 'text';
    input.style.webkitUserSelect = 'text';
    input.setAttribute('wrap', 'soft');
  }

  buildShareOverlay() {
    const D = 520;
    this.shareBlocker = this.add.zone(0, 0, 10, 10).setOrigin(0, 0).setInteractive().setDepth(499);
    this.shareBlocker.input.enabled = false;
    this.shareRoot = this.add.container(0, 0).setDepth(D).setVisible(false);
    this.shareBg = this.add.graphics();
    this.shareTitle = this.add
      .text(0, 0, 'SHARE TABLE', { fontFamily: SANS, fontSize: '13px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(0, 0.5);
    this.shareSub = this.add
      .text(0, 0, '', { fontFamily: SANS, fontSize: '10px', fontStyle: '800', color: '#ffffff' })
      .setOrigin(0, 0.5);
    this.shareInfo = this.add
      .text(0, 0, '', { fontFamily: SANS, fontSize: '9px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(1, 0.5);
    this.shareActionGfx = this.add.graphics();
    this.shareCopyText = this.add
      .text(0, 0, 'COPY CODE', { fontFamily: SANS, fontSize: '11px', fontStyle: '900', color: '#ffffff' })
      .setOrigin(0.5);
    this.shareDownloadText = this.add
      .text(0, 0, 'DOWNLOAD JSON', { fontFamily: SANS, fontSize: '11px', fontStyle: '900', color: '#ffffff' })
      .setOrigin(0.5);
    this.shareCopyZone = this.add.zone(0, 0, 10, 30).setInteractive({ useHandCursor: true }).setDepth(D + 1);
    this.shareCopyZone.on('pointerup', () => this.copyShareCode());
    this.shareDownloadZone = this.add.zone(0, 0, 10, 30).setInteractive({ useHandCursor: true }).setDepth(D + 1);
    this.shareDownloadZone.on('pointerup', () => this.downloadShareJson());
    this.shareClose = makeChipButton(this, {
      icon: 'x',
      size: 34,
      depth: D + 1,
      onTap: () => this.closeShare()
    });
    this.shareRoot.add([
      this.shareBg,
      this.shareTitle,
      this.shareSub,
      this.shareInfo,
      this.shareActionGfx,
      this.shareCopyZone,
      this.shareCopyText,
      this.shareDownloadZone,
      this.shareDownloadText,
      this.shareClose.container
    ]);
  }

  buildImportOverlay() {
    const D = 520;
    this.importBlocker = this.add.zone(0, 0, 10, 10).setOrigin(0, 0).setInteractive().setDepth(499);
    this.importBlocker.input.enabled = false;
    this.importRoot = this.add.container(0, 0).setDepth(D).setVisible(false);
    this.importBg = this.add.graphics();
    this.importTitle = this.add
      .text(0, 0, 'IMPORT TABLE', { fontFamily: SANS, fontSize: '13px', fontStyle: '800', color: '#8fa2ff' })
      .setOrigin(0, 0.5);
    this.importHint = this.add
      .text(0, 0, 'PASTE A SHARE CODE BELOW, OR CHOOSE A DOWNLOADED JSON FILE.', {
        fontFamily: SANS,
        fontSize: '9px',
        fontStyle: '800',
        color: '#8fa2ff'
      })
      .setOrigin(0, 0.5);
    this.importNote = this.add
      .text(0, 0, '', { fontFamily: SANS, fontSize: '10px', fontStyle: '800', color: '#8fa2ff', align: 'center' })
      .setOrigin(0.5);
    this.importActionGfx = this.add.graphics();
    this.importCodeText = this.add
      .text(0, 0, 'IMPORT CODE', { fontFamily: SANS, fontSize: '11px', fontStyle: '900', color: '#ffffff' })
      .setOrigin(0.5);
    this.importFileText = this.add
      .text(0, 0, 'CHOOSE JSON FILE', { fontFamily: SANS, fontSize: '11px', fontStyle: '900', color: '#ffffff' })
      .setOrigin(0.5);
    this.importCodeZone = this.add.zone(0, 0, 10, 30).setInteractive({ useHandCursor: true }).setDepth(D + 1);
    this.importCodeZone.on('pointerup', () => {
      const text = this.importInput ? this.importInput.value : '';
      this.importFromText(text);
    });
    this.importFileZone = this.add.zone(0, 0, 10, 30).setInteractive({ useHandCursor: true }).setDepth(D + 1);
    this.importFileZone.on('pointerup', () => this.pickImportFile());
    this.importClose = makeChipButton(this, {
      icon: 'x',
      size: 34,
      depth: D + 1,
      onTap: () => this.closeImport()
    });
    this.importRoot.add([
      this.importBg,
      this.importTitle,
      this.importHint,
      this.importNote,
      this.importActionGfx,
      this.importCodeZone,
      this.importCodeText,
      this.importFileZone,
      this.importFileText,
      this.importClose.container
    ]);
  }

  async openShare(id) {
    if (this.shareOpen || this.shareLoading || this.importOpen || this.renameId) return;
    this.pendingDelete = null;
    this.shareLoading = true;
    this.toastMsg('Preparing share code…');
    let res;
    try {
      res = await prepareTableShare(id);
    } catch (e) {
      res = { ok: false, message: 'Could not build the share code.' };
    }
    this.shareLoading = false;
    if (!res || !res.ok) {
      this.toastMsg((res && res.message) || 'Could not build the share code');
      haptic('tick');
      return;
    }
    this.shareId = id;
    this.shareName = res.name;
    this.shareCode = res.code;
    this.shareJson = res.json;
    this.shareFilename = res.filename;
    this.shareOpen = true;
    this.shareRoot.setVisible(true);
    this.shareBlocker.input.enabled = true;
    this.createShareInput(res.code);
    this.layoutShare();
    this.setShareInfo(`${Math.max(1, Math.round(res.code.length / 1024))} KB · READY`, '#2ee6ff');
    haptic('tick');
  }

  closeShare() {
    if (!this.shareOpen) return;
    this.shareOpen = false;
    this.shareId = null;
    this.shareRoot.setVisible(false);
    if (this.shareBlocker && this.shareBlocker.input) this.shareBlocker.input.enabled = false;
    this.removeShareInput();
  }

  createShareInput(code) {
    this.removeShareInput();
    const input = document.createElement('textarea');
    this.styleShareTextarea(input, true);
    input.value = code || '';
    document.body.appendChild(input);
    this.shareInput = input;
  }

  removeShareInput() {
    if (this.shareInput) {
      this.shareInput.remove();
      this.shareInput = null;
    }
  }

  setShareInfo(text, color = '#8fa2ff') {
    if (this.shareInfo) this.shareInfo.setText(text).setColor(color);
  }

  layoutShare() {
    if (!this.shareOpen || !this.lay) return;
    const w = this.lay.w;
    const h = this.lay.h;
    const pw = Math.min(470, w - 16);
    const ph = Math.min(470, h - 16);
    const px = w / 2 - pw / 2;
    const py = h / 2 - ph / 2;

    this.shareBlocker.setSize(w, h);
    if (this.shareBlocker.input && this.shareBlocker.input.hitArea) {
      this.shareBlocker.input.hitArea.setSize(w, h);
    }
    const g = this.shareBg;
    g.clear();
    g.fillStyle(0x04051a, 0.74);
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

    this.shareTitle.setPosition(px + 16, py + 24);
    this.shareClose.setSize(34).setPos(px + pw - 16 - 17, py + 24);
    this.shareSub.setPosition(px + 16, py + 50).setFontSize(pw < 340 ? 9 : 10);
    const maxName = Math.max(80, pw - 32 - 100);
    let subName = `TABLE: ${this.shareName}`;
    if (subName.length > 30 && maxName < 180) subName = subName.slice(0, 29) + '…';
    this.shareSub.setText(subName);
    this.shareInfo.setPosition(px + pw - 16, py + 50);

    const box = { x: px + 16, y: py + 68, w: pw - 32, h: Math.max(58, ph - 68 - 70) };
    g.fillStyle(0x0a0c28, 0.95);
    g.fillRoundedRect(box.x - 2, box.y - 2, box.w + 4, box.h + 4, 10);
    this.placeDomInput(this.shareInput, box);

    const ag = this.shareActionGfx;
    ag.clear();
    const bh = 34;
    const bw = Math.floor((pw - 32 - 8) / 2);
    const by = py + ph - 38;
    const left = px + 16;
    const right = left + bw + 8;
    ag.fillStyle(0x03041a, 0.85);
    ag.fillRoundedRect(left, by - bh / 2 + 3, bw, bh, 16);
    ag.fillStyle(0x141a44, 0.96);
    ag.fillRoundedRect(left, by - bh / 2, bw, bh, 16);
    ag.lineStyle(2, 0x2ee6ff, 0.9);
    ag.strokeRoundedRect(left, by - bh / 2, bw, bh, 16);
    ag.fillStyle(0x03041a, 0.85);
    ag.fillRoundedRect(right, by - bh / 2 + 3, bw, bh, 16);
    ag.fillStyle(0x2a1048, 0.96);
    ag.fillRoundedRect(right, by - bh / 2, bw, bh, 16);
    ag.lineStyle(2, 0xff3fb4, 0.9);
    ag.strokeRoundedRect(right, by - bh / 2, bw, bh, 16);

    const placeBtn = (zone, text, x, label) => {
      zone.setPosition(x + bw / 2, by).setSize(bw, bh);
      if (zone.input && zone.input.hitArea) zone.input.hitArea.setSize(bw, bh);
      text.setPosition(x + bw / 2, by - 1).setText(label).setFontSize(bw < 118 ? 9 : 11);
    };
    placeBtn(this.shareCopyZone, this.shareCopyText, left, 'COPY CODE');
    placeBtn(this.shareDownloadZone, this.shareDownloadText, right, 'DOWNLOAD JSON');
  }

  copyShareCode() {
    const code = this.shareCode || '';
    if (!code) return;
    const done = () => {
      this.setShareInfo('COPIED TO CLIPBOARD', '#4dffb8');
      this.toastMsg('Share code copied');
      haptic('impact');
    };
    const fallback = () => {
      try {
        if (this.shareInput) {
          this.shareInput.focus();
          this.shareInput.select();
          document.execCommand('copy');
          done();
        } else this.toastMsg('Could not copy automatically — select the code and copy it');
      } catch (e) {
        this.toastMsg('Could not copy automatically — select the code and copy it');
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(done).catch(fallback);
    } else {
      fallback();
    }
  }

  downloadShareJson() {
    if (!this.shareJson) return;
    try {
      const blob = new Blob([this.shareJson], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = this.shareFilename || 'table.pinball-table.json';
      a.style.position = 'fixed';
      a.style.left = '-9999px';
      a.style.top = '0';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        a.remove();
        URL.revokeObjectURL(url);
      }, 1500);
      this.setShareInfo('JSON DOWNLOADED', '#4dffb8');
      this.toastMsg('Table JSON downloaded');
      haptic('tick');
    } catch (e) {
      this.toastMsg('Could not download the JSON file');
    }
  }

  openImport() {
    if (this.importOpen || this.shareOpen || this.renameId) return;
    this.pendingDelete = null;
    if (this.list.length >= MAX_TABLES) {
      this.toastMsg('All 5 slots are full — delete a table first');
      haptic('tick');
      return;
    }
    this.importOpen = true;
    this.importBusy = false;
    this.importRoot.setVisible(true);
    this.importBlocker.input.enabled = true;
    this.createImportInput();
    this.setImportNote('Paste a share code or choose a .json file.', '#8fa2ff');
    this.layoutImport();
    haptic('tick');
  }

  closeImport() {
    if (!this.importOpen) return;
    this.importOpen = false;
    this.importBusy = false;
    this.importRoot.setVisible(false);
    if (this.importBlocker && this.importBlocker.input) this.importBlocker.input.enabled = false;
    this.removeImportInput();
  }

  createImportInput() {
    this.removeImportInput();
    const input = document.createElement('textarea');
    this.styleShareTextarea(input, false);
    input.placeholder = 'Paste a PMT1: share code or table JSON here';
    document.body.appendChild(input);
    this.importInput = input;
  }

  removeImportInput() {
    if (this.importInput) {
      this.importInput.remove();
      this.importInput = null;
    }
  }

  setImportNote(text, color = '#8fa2ff') {
    if (this.importNote) this.importNote.setText(text).setColor(color);
  }

  layoutImport() {
    if (!this.importOpen || !this.lay) return;
    const w = this.lay.w;
    const h = this.lay.h;
    const pw = Math.min(440, w - 16);
    const ph = Math.min(430, h - 16);
    const px = w / 2 - pw / 2;
    const py = h / 2 - ph / 2;

    this.importBlocker.setSize(w, h);
    if (this.importBlocker.input && this.importBlocker.input.hitArea) {
      this.importBlocker.input.hitArea.setSize(w, h);
    }
    const g = this.importBg;
    g.clear();
    g.fillStyle(0x04051a, 0.74);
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

    this.importTitle.setPosition(px + 16, py + 24);
    this.importClose.setSize(34).setPos(px + pw - 16 - 17, py + 24);
    this.importHint
      .setPosition(px + 16, py + 50)
      .setFontSize(pw < 340 ? 8 : 9)
      .setWordWrapWidth(pw - 32);

    const box = { x: px + 16, y: py + 70, w: pw - 32, h: Math.max(54, ph - 70 - 102) };
    g.fillStyle(0x0a0c28, 0.95);
    g.fillRoundedRect(box.x - 2, box.y - 2, box.w + 4, box.h + 4, 10);
    this.placeDomInput(this.importInput, box);

    this.importNote.setPosition(w / 2, py + ph - 74).setFontSize(pw < 340 ? 9 : 10).setWordWrapWidth(pw - 32);

    const ag = this.importActionGfx;
    ag.clear();
    const bh = 34;
    const bw = Math.floor((pw - 32 - 8) / 2);
    const by = py + ph - 34;
    const left = px + 16;
    const right = left + bw + 8;
    ag.fillStyle(0x03041a, 0.85);
    ag.fillRoundedRect(left, by - bh / 2 + 3, bw, bh, 16);
    ag.fillStyle(0x141a44, 0.96);
    ag.fillRoundedRect(left, by - bh / 2, bw, bh, 16);
    ag.lineStyle(2, 0x2ee6ff, 0.9);
    ag.strokeRoundedRect(left, by - bh / 2, bw, bh, 16);
    ag.fillStyle(0x03041a, 0.85);
    ag.fillRoundedRect(right, by - bh / 2 + 3, bw, bh, 16);
    ag.fillStyle(0x2a1048, 0.96);
    ag.fillRoundedRect(right, by - bh / 2, bw, bh, 16);
    ag.lineStyle(2, 0xff3fb4, 0.9);
    ag.strokeRoundedRect(right, by - bh / 2, bw, bh, 16);

    const placeBtn = (zone, text, x, label) => {
      zone.setPosition(x + bw / 2, by).setSize(bw, bh);
      if (zone.input && zone.input.hitArea) zone.input.hitArea.setSize(bw, bh);
      text.setPosition(x + bw / 2, by - 1).setText(label).setFontSize(bw < 118 ? 9 : 11);
    };
    placeBtn(this.importCodeZone, this.importCodeText, left, 'IMPORT CODE');
    placeBtn(this.importFileZone, this.importFileText, right, 'CHOOSE JSON FILE');
  }

  pickImportFile() {
    if (this.importBusy || !this.importOpen) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json,.txt,text/plain';
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    input.style.top = '0';
    document.body.appendChild(input);
    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      input.remove();
      if (!file) return;
      if (file.size > SHARE_LIMITS.maxImportTextChars) {
        this.setImportNote('That file is too large to import — its images are oversized.', '#ff8ac8');
        this.toastMsg('Oversized images — cannot import');
        haptic('tick');
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => this.setImportNote('Could not read that file.', '#ff8ac8');
      reader.onload = () => this.importFromText(String(reader.result || ''));
      reader.readAsText(file);
    });
    input.click();
  }

  importFromText(text) {
    if (this.importBusy) return;
    if (this.list.length >= MAX_TABLES) {
      const msg = 'All 5 slots are full — delete a table first.';
      this.setImportNote(msg, '#ff8ac8');
      this.toastMsg('All 5 slots are full — delete a table first');
      haptic('tick');
      return;
    }
    const parsed = parseTableShare(text);
    if (!parsed.ok) {
      const msg =
        parsed.errorType === 'oversized'
          ? parsed.message || 'This table has oversized images to import.'
          : parsed.message || 'That is not a valid Pinball Maker share code.';
      this.setImportNote(msg, '#ff8ac8');
      this.toastMsg(parsed.errorType === 'oversized' ? 'Oversized images — cannot import' : 'Invalid table code');
      haptic('tick');
      return;
    }
    this.importBusy = true;
    const res = createTable(parsed.name, parsed.layout);
    this.importBusy = false;
    if (res.full) {
      const msg = 'All 5 slots are full — delete a table first.';
      this.setImportNote(msg, '#ff8ac8');
      this.toastMsg(msg);
      haptic('tick');
      return;
    }
    if (!res.ok) {
      this.setImportNote('Could not save on this device — the images may be too large.', '#ff8ac8');
      this.toastMsg('Could not save the imported table');
      haptic('tick');
      return;
    }
    if (!res.bgSaved) {
      deleteTable(res.id);
      const msg = 'Oversized images — this device ran out of room to store them.';
      this.setImportNote(msg, '#ff8ac8');
      this.toastMsg('Oversized images — import failed');
      haptic('tick');
      this.refresh();
      return;
    }
    this.toastMsg(`Imported "${res.name}" into a free slot`);
    haptic('impact');
    this.closeImport();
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
