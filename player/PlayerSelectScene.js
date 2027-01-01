// The standalone game's table selection screen: every exported table gets a
// card with its preview image, name, short description, high score and a PLAY
// button. Players can switch tables here without restarting the game.

import { makeUiTextures } from '../src/uiart.js';
import { registerIcons } from '../src/icons.js';
import { haptic } from '../src/haptics.js';
import { playSfx, unlockAudio } from '../src/sfx.js';
import { getPlayerConfig, normaliseStartConfig, schemeFor } from '../src/playerBridge.js';
import { setActiveTable, highScoreFor, getTable } from '../src/tableData.js';
import { isBumperBlock, isLightBlock } from '../src/blocks.js';
import {
  SANS,
  drawBackdrop,
  drawMenuButton,
  buttonLabelColor,
  ensureDataUrlTexture,
  addBackChip,
  fitTextWidth,
  formatScore,
  shorten
} from './playerUi.js';

export class PlayerSelectScene extends Phaser.Scene {
  constructor() {
    super('PlayerSelect');
  }

  init() {
    const cfg = getPlayerConfig() || {};
    this.cfg = cfg;
    this.start = normaliseStartConfig(cfg.start);
    this.scheme = schemeFor(this.start.colours);
    this.tables = Array.isArray(cfg.tables) ? cfg.tables : [];
    this.cards = [];
    this.pressedId = null;
    this.hoverId = null;
    this.lay = null;
    this.thumbVersion = 0;
  }

  create() {
    makeUiTextures(this);
    registerIcons(this, ['arrow-left', 'chevron-right'], 96, '#ffffff');
    this.cameras.main.setBackgroundColor(this.scheme.bg);

    this.bgGfx = this.add.graphics().setDepth(1);
    this.cardGfx = this.add.graphics().setDepth(4);
    this.previewGfx = this.add.graphics().setDepth(3);

    this.back = addBackChip(this, {
      depth: 40,
      onTap: () => {
        playSfx('tap');
        haptic('tick');
        this.scene.start('PlayerMenu');
      }
    });
    this.titleText = this.add
      .text(0, 0, 'SELECT TABLE', {
        fontFamily: SANS,
        fontSize: '22px',
        fontStyle: '900',
        color: '#ffffff'
      })
      .setOrigin(0.5)
      .setShadow(0, 0, this.scheme.cssAccent, 14, true, true)
      .setResolution(2)
      .setDepth(40);
    this.subText = this.add
      .text(0, 0, shorten(String(this.cfg.title || 'PINBALL').toUpperCase(), 32), {
        fontFamily: SANS,
        fontSize: '10px',
        fontStyle: '800',
        color: this.scheme.cssDim
      })
      .setOrigin(0.5)
      .setDepth(40);

    this.tables.forEach((t, i) => {
      const idx = i + 1;
      const name = this.add
        .text(0, 0, t.name || `TABLE ${idx}`, {
          fontFamily: SANS,
          fontSize: '16px',
          fontStyle: '900',
          color: '#ffffff',
          align: 'left'
        })
        .setOrigin(0, 0.5)
        .setResolution(2)
        .setDepth(6);
      const desc = this.add
        .text(0, 0, t.description || 'CUSTOM PINBALL TABLE', {
          fontFamily: SANS,
          fontSize: '11px',
          fontStyle: '600',
          color: '#b8c2ff',
          align: 'left'
        })
        .setOrigin(0, 0.5)
        .setDepth(6);
      const high = this.add
        .text(0, 0, '', { fontFamily: SANS, fontSize: '11px', fontStyle: '900', color: '#ffd75e' })
        .setOrigin(0, 0.5)
        .setDepth(6);
      const numText = this.add
        .text(0, 0, `TABLE ${idx}`, { fontFamily: SANS, fontSize: '9px', fontStyle: '900', color: this.scheme.cssAccent })
        .setOrigin(0, 0.5)
        .setDepth(6);
      const playLabel = this.add
        .text(0, 0, 'PLAY', { fontFamily: SANS, fontSize: '15px', fontStyle: '900', color: '#ffffff' })
        .setOrigin(0.5)
        .setResolution(2)
        .setDepth(7);
      const img = this.add.image(0, 0, 'ui-chip').setOrigin(0.5).setDepth(5).setVisible(false);
      const zone = this.add.zone(0, 0, 10, 10).setInteractive({ useHandCursor: true }).setDepth(8);
      const playZone = this.add.zone(0, 0, 10, 10).setInteractive({ useHandCursor: true }).setDepth(9);

      zone.on('pointerover', () => {
        this.hoverId = t.id;
      });
      zone.on('pointerout', () => {
        if (this.hoverId === t.id && this.pressedId !== t.id) this.hoverId = null;
      });
      zone.on('pointerup', () => this.play(t));
      playZone.on('pointerdown', () => {
        this.pressedId = t.id;
        unlockAudio();
      });
      playZone.on('pointerup', () => {
        if (this.pressedId === t.id) {
          this.pressedId = null;
          this.play(t);
        }
      });
      playZone.on('pointerout', () => {
        if (this.pressedId === t.id) this.pressedId = null;
      });

      const card = { t, idx, name, desc, high, numText, playLabel, img, zone, playZone, rect: null, playRect: null, imgRect: null, texKey: null };
      this.loadThumb(card);
      this.cards.push(card);
    });

    this.emptyText = this.add
      .text(0, 0, 'NO TABLES IN THIS GAME', {
        fontFamily: SANS,
        fontSize: '16px',
        fontStyle: '900',
        color: this.scheme.cssDim
      })
      .setOrigin(0.5)
      .setDepth(6)
      .setVisible(this.tables.length === 0);

    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.input.keyboard.removeAllKeys(true);
    });

    this.onResize(this.scale.gameSize);
  }

  loadThumb(card) {
    const dataUrl = card.t && typeof card.t.thumb === 'string' ? card.t.thumb : null;
    if (!dataUrl) return;
    const key = `ptb-${card.t.id}`;
    const ready = ensureDataUrlTexture(this, key, dataUrl, (k) => {
      card.texKey = k;
      if (card.img && card.img.active) {
        card.img.setTexture(k);
        this.layoutCardImage(card);
        this.thumbVersion++;
      }
    });
    if (ready) {
      card.texKey = ready;
      card.img.setTexture(ready);
    }
  }

  play(table) {
    if (!table) return;
    unlockAudio();
    playSfx('tap');
    haptic('impact');
    setActiveTable(table.id);
    this.scene.start('Play');
  }

  onResize(gameSize) {
    this.cameras.resize(gameSize.width, gameSize.height);
    this.layout();
  }

  layout() {
    const w = this.scale.gameSize.width;
    const h = this.scale.gameSize.height;
    this.lay = { w, h };
    const pad = Math.max(10, Math.min(22, Math.round(Math.min(w, h) * 0.03)));

    this.back.setPos(pad + 22, pad + 22);
    this.titleText.setPosition(w / 2, pad + 20);
    this.subText.setPosition(w / 2, pad + 42);

    const n = this.tables.length;
    const top = pad + 60;
    const bottom = h - pad;
    const availW = w - pad * 2;
    const availH = bottom - top;
    const gap = Math.max(8, Math.round(Math.min(16, Math.min(w, h) * 0.02)));

    // Row of vertical cards when there is enough room, otherwise a compact
    // list of horizontal cards that always fits without scrolling.
    const cardWIfRow = (availW - gap * (n - 1)) / Math.max(1, n);
    const rowMode = n > 0 && cardWIfRow >= 150 && availH >= 330;
    let cardH = 0;
    if (rowMode) {
      cardH = Math.min(availH, Math.max(330, Math.min(520, cardWIfRow * 1.5)));
    } else {
      cardH = Math.max(54, Math.min(160, Math.floor((availH - gap * Math.max(0, n - 1)) / Math.max(1, n))));
    }
    const totalH = rowMode ? cardH : n * cardH + Math.max(0, n - 1) * gap;
    const startY = top + Math.max(0, (availH - totalH) / 2);

    this.emptyText.setPosition(w / 2, h / 2);
    this.cards.forEach((card, i) => {
      let rect;
      if (rowMode) {
        const cw = Math.min(300, (availW - gap * (n - 1)) / n);
        const rowW = cw * n + gap * (n - 1);
        const x = (w - rowW) / 2 + i * (cw + gap);
        rect = { x, y: startY, w: cw, h: cardH };
      } else {
        rect = { x: pad, y: startY + i * (cardH + gap), w: availW, h: cardH };
      }
      card.rect = rect;
      card.zone.setPosition(rect.x + rect.w / 2, rect.y + rect.h / 2).setSize(rect.w, rect.h);
      if (card.zone.input && card.zone.input.hitArea) card.zone.input.hitArea.setSize(rect.w, rect.h);

      const padIn = Math.max(6, Math.min(12, Math.round(rect.h * 0.07)));
      if (rowMode) {
        const innerW = rect.w - padIn * 2;
        const imgH = Math.min(rect.h * 0.44, innerW * 1.4);
        const imgW = Math.min(innerW, imgH * 0.58);
        const imgCx = rect.x + rect.w / 2;
        const imgCy = rect.y + padIn + imgH / 2;
        card.imgRect = { x: imgCx - imgW / 2, y: imgCy - imgH / 2, w: imgW, h: imgH, cy: imgCy, cx: imgCx };
        card.layoutMode = 'row';
        const textX = rect.x + padIn;
        const textW = innerW;
        card.numText.setPosition(textX, rect.y + padIn + imgH + 12).setFontSize(9).setVisible(true);
        card.name.setPosition(textX, rect.y + padIn + imgH + 28).setFontSize(Math.max(12, Math.min(18, Math.round(rect.w * 0.11))));
        card.name.setWordWrapWidth(textW, true);
        fitTextWidth(card.name, textW, 11);
        card.desc.setPosition(textX, rect.y + padIn + imgH + 50).setFontSize(10);
        card.desc.setWordWrapWidth(100000, false);
        card.desc.setText(shorten(this.cardDescription(card), Math.max(10, Math.floor(textW / 6.2))));
        card.high.setPosition(textX, rect.y + padIn + imgH + 68).setFontSize(10);
        const btnW = Math.min(180, innerW);
        const btnH = Math.max(30, Math.min(46, Math.round(rect.h * 0.11)));
        const btnY = rect.y + rect.h - padIn - btnH;
        card.playRect = { x: rect.x + (rect.w - btnW) / 2, y: btnY, w: btnW, h: btnH };
        card.playLabel.setPosition(card.playRect.x + btnW / 2, btnY + btnH / 2 - 1).setFontSize(Math.max(12, Math.min(18, Math.round(btnH * 0.42))));
        // keep the description/high score clear of the button
        const room = btnY - (rect.y + padIn + imgH + 78);
        card.high.setVisible(room > 8);
      } else {
        const imgW = Math.max(34, Math.min(84, Math.round(rect.h * 0.58)));
        const imgH = Math.min(rect.h - padIn * 2, imgW * 1.52);
        card.imgRect = {
          x: rect.x + padIn,
          y: rect.y + (rect.h - imgH) / 2,
          w: imgW,
          h: imgH,
          cy: rect.y + rect.h / 2,
          cx: rect.x + padIn + imgW / 2
        };
        card.layoutMode = 'list';
        const gapX = Math.max(8, Math.round(rect.w * 0.02));
        const btnW = Math.max(62, Math.min(118, Math.round(rect.w * 0.2)));
        const btnH = Math.max(24, Math.min(40, Math.round(rect.h * 0.5)));
        const btnX = rect.x + rect.w - padIn - btnW;
        const btnY = rect.y + (rect.h - btnH) / 2;
        card.playRect = { x: btnX, y: btnY, w: btnW, h: btnH };
        card.playLabel.setPosition(btnX + btnW / 2, btnY + btnH / 2 - 1).setFontSize(Math.max(11, Math.min(16, Math.round(btnH * 0.44))));

        const textX = card.imgRect.x + imgW + gapX;
        const textW = Math.max(40, btnX - gapX - textX);
        const nameSize = Math.max(11, Math.min(17, Math.round(rect.h * 0.2)));
        const showNum = rect.h >= 86;
        card.numText.setVisible(showNum);
        card.numText.setPosition(textX, rect.y + Math.max(10, rect.h * 0.11)).setFontSize(8);
        const nameY = showNum ? 0.34 : 0.3;
        card.name.setPosition(textX, rect.y + rect.h * nameY).setFontSize(nameSize).setWordWrapWidth(100000, false);
        card.name.setText(shorten(card.t.name || `TABLE ${card.idx}`, 26));
        fitTextWidth(card.name, textW, 10);
        const descY = rect.h < 78 ? 0.68 : 0.58;
        card.desc.setPosition(textX, rect.y + rect.h * descY).setFontSize(rect.h < 78 ? 9 : 10);
        card.desc.setWordWrapWidth(100000, false);
        card.desc.setText(
          shorten(this.cardDescription(card), Math.max(10, Math.floor(textW / (rect.h < 78 ? 5.4 : 6))))
        );
        card.high.setPosition(textX, rect.y + rect.h * 0.82).setFontSize(rect.h < 78 ? 9 : 11);
        card.high.setVisible(rect.h >= 66);
      }
      card.zone.playRect = card.playRect;
      card.playZone
        .setPosition(card.playRect.x + card.playRect.w / 2, card.playRect.y + card.playRect.h / 2)
        .setSize(card.playRect.w, card.playRect.h);
      if (card.playZone.input && card.playZone.input.hitArea) {
        card.playZone.input.hitArea.setSize(card.playRect.w, card.playRect.h);
      }
      this.layoutCardImage(card);
    });
  }

  cardDescription(card) {
    const d = String((card.t && card.t.description) || '').trim();
    return d || 'CUSTOM PINBALL TABLE';
  }

  layoutCardImage(card) {
    if (!card.imgRect) return;
    if (card.texKey) {
      const src = this.textures.get(card.texKey).getSourceImage();
      const iw = src.width || 144;
      const ih = src.height || 256;
      const k = Math.min(card.imgRect.w / iw, card.imgRect.h / ih);
      card.img
        .setTexture(card.texKey)
        .setVisible(true)
        .setPosition(card.imgRect.cx, card.imgRect.cy)
        .setDisplaySize(iw * k, ih * k);
    } else {
      card.img.setVisible(false);
    }
  }

  update(time, delta) {
    if (!this.lay) return;
    const w = this.lay.w;
    const h = this.lay.h;
    drawBackdrop(this.bgGfx, this.start.bg, this.scheme, w, h, time);

    const g = this.cardGfx;
    g.clear();
    const pg = this.previewGfx;
    pg.clear();

    this.cards.forEach((card) => {
      if (!card.rect) return;
      const r = card.rect;
      const hover = this.hoverId === card.t.id;
      const rad = Math.min(16, Math.max(8, r.h * 0.08));

      // card body
      g.fillStyle(0x02030e, 0.8);
      g.fillRoundedRect(r.x, r.y + 5, r.w, r.h, rad);
      g.fillStyle(this.scheme.panel, 0.94);
      g.fillRoundedRect(r.x, r.y, r.w, r.h, rad);
      g.fillStyle(this.scheme.accent, hover ? 0.12 : 0.04);
      g.fillRoundedRect(r.x, r.y, r.w, r.h, rad);
      g.lineStyle(hover ? 2.5 : 1.8, hover ? this.scheme.accent : this.scheme.dim, hover ? 1 : 0.55);
      g.strokeRoundedRect(r.x, r.y, r.w, r.h, rad);
      g.lineStyle(1, 0xffffff, 0.1);
      g.strokeRoundedRect(r.x + 3, r.y + 3, r.w - 6, r.h - 6, Math.max(3, rad - 3));

      // preview area
      if (card.imgRect) {
        const ir = card.imgRect;
        if (card.texKey) {
          g.fillStyle(0x02030e, 0.85);
          g.fillRoundedRect(ir.x - 2, ir.y - 2, ir.w + 4, ir.h + 4, 6);
          g.lineStyle(1.5, this.scheme.accent, 0.6);
          g.strokeRoundedRect(ir.x - 2, ir.y - 2, ir.w + 4, ir.h + 4, 6);
        } else {
          this.drawPlaceholderPreview(pg, card, ir);
        }
      }

      // PLAY button
      if (card.playRect) {
        const pr = card.playRect;
        const active = this.pressedId === card.t.id || hover;
        drawMenuButton(
          g,
          pr.x,
          pr.y,
          pr.w,
          pr.h,
          this.start.buttons === 'arcade' ? 'arcade' : 'neon',
          this.scheme,
          this.pressedId === card.t.id ? 'pressed' : active ? 'active' : 'idle',
          time
        );
        card.playLabel.setColor(
          buttonLabelColor(this.start.buttons === 'arcade' ? 'arcade' : 'neon', this.scheme, active)
        );
      }

      // high score
      const hs = highScoreFor(card.t.id);
      card.high.setText(`HIGH SCORE  ${formatScore(hs)}`);
    });
  }

  drawPlaceholderPreview(g, card, ir) {
    const r = ir.w;
    g.fillStyle(0x070a24, 0.95);
    g.fillRoundedRect(ir.x, ir.y, ir.w, ir.h, 5);
    g.fillStyle(this.scheme.accent, 0.16);
    g.fillRect(ir.x + 3, ir.y + 3, ir.w - 6, Math.round(ir.h * 0.28));
    g.lineStyle(1.5, this.scheme.accent, 0.45);
    g.strokeRoundedRect(ir.x + 1, ir.y + 1, ir.w - 2, ir.h - 2, 5);
    // simplified playfield art from the table's blocks (falls back to a ball)
    let layout = null;
    try {
      const t = getTable(card.t.id);
      layout = t && t.layout;
    } catch (e) {
      layout = null;
    }
    const blocks = layout && Array.isArray(layout.blocks) ? layout.blocks : [];
    const sx = (ir.w - 8) / 540;
    const sy = (ir.h - 8) / 1920;
    const ox = ir.x + 4;
    const oy = ir.y + 4;
    const cols = [this.scheme.accent, this.scheme.accent2, this.scheme.warm, 0x4dffb8];
    let drawn = 0;
    for (const b of blocks) {
      if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.y)) continue;
      const shape = b.type === 'custom' ? b.shape : isBumperBlock(b) ? 'bumper' : isLightBlock(b) ? 'light' : b.type;
      if (!['bumper', 'sling', 'light', 'targets', 'targetSingle', 'targetDrop', 'jumpRamp', 'jumpTarget', 'rollover', 'spinner'].includes(shape)) continue;
      const x = ox + b.x * sx;
      const y = oy + b.y * sy;
      const col = typeof b.color === 'number' ? b.color : cols[drawn % cols.length];
      if (shape === 'bumper' || shape === 'light' || shape === 'spinner') {
        g.fillStyle(col, 0.9);
        g.fillCircle(x, y, Math.max(1.5, Math.min(r * 0.12, (shape === 'light' ? 12 : 26) * sx)));
      } else if (shape === 'targetDrop') {
        g.fillStyle(col, 0.85);
        g.fillRect(x - 5 * sx, y - 9 * sy, 10 * sx, 18 * sy);
        g.fillStyle(0xffffff, 0.85);
        g.fillRect(x - 3 * sx, y - 7 * sy, 6 * sx, 11 * sy);
      } else if (shape === 'jumpTarget') {
        g.fillStyle(0xd72626, 0.9);
        g.fillCircle(x, y, Math.max(2, 12 * sx));
        g.fillStyle(0xf4ebd7, 0.9);
        g.fillCircle(x, y, Math.max(1, 6 * sx));
      } else if (shape === 'jumpRamp') {
        g.fillStyle(0xbfd6e6, 0.65);
        g.fillRect(x - 5 * sx, y - 12 * sy, 10 * sx, 24 * sy);
      } else {
        g.fillStyle(col, 0.85);
        g.fillRect(x - 8 * sx, y - 3 * sy, 16 * sx, Math.max(2, 6 * sy));
      }
      drawn++;
    }
    // ball dot
    g.fillStyle(0xffffff, 0.85);
    g.fillCircle(ox + 480 * sx, oy + 1780 * sy, Math.max(1.6, r * 0.06));
  }
}
