// High scores from the standalone game's main menu: a table picker above an
// LED-style top-ten board for each exported table. Scores are read from the
// same per-table leaderboard the table uses during play.

import { makeUiTextures } from '../src/uiart.js';
import { registerIcons } from '../src/icons.js';
import { haptic } from '../src/haptics.js';
import { playSfx } from '../src/sfx.js';
import { getPlayerConfig, normaliseStartConfig, schemeFor } from '../src/playerBridge.js';
import { MAX_SCORES, loadLeaderboard } from '../src/tableData.js';
import { drawPixelText } from '../src/pixelfont.js';
import { SANS, drawBackdrop, addBackChip, shorten, formatScore } from './playerUi.js';

const BALL_SHORT = {
  steel: 'STEEL',
  chrome: 'CHROME',
  neon: 'NEON',
  gold: 'GOLD',
  rubber: 'RUBBER',
  iron: 'IRON',
  comet: 'COMET',
  rainbow: 'RAINBOW'
};
const RANK_COLORS = [0xffd24a, 0xd6e2f2, 0xd98a4e];

export class PlayerScoresScene extends Phaser.Scene {
  constructor() {
    super('PlayerScores');
  }

  init() {
    const cfg = getPlayerConfig() || {};
    this.cfg = cfg;
    this.start = normaliseStartConfig(cfg.start);
    this.scheme = schemeFor(this.start.colours);
    this.tables = Array.isArray(cfg.tables) ? cfg.tables : [];
    this.selected = 0;
    this.entries = [];
    this.newestIndex = -1;
    this.lay = null;
    this.tabs = [];
    this.tabZones = [];
  }

  create() {
    makeUiTextures(this);
    registerIcons(this, ['arrow-left'], 96, '#ffffff');
    this.cameras.main.setBackgroundColor(this.scheme.bg);

    this.bgGfx = this.add.graphics().setDepth(1);
    this.panelGfx = this.add.graphics().setDepth(2);
    this.textGfx = this.add.graphics().setDepth(3);

    this.back = addBackChip(this, {
      depth: 30,
      onTap: () => {
        playSfx('tap');
        haptic('tick');
        this.scene.start('PlayerMenu');
      }
    });

    this.tables.forEach((t, i) => {
      const label = this.add
        .text(0, 0, shorten(String(t.name || `TABLE ${i + 1}`).toUpperCase(), 16), {
          fontFamily: SANS,
          fontSize: '11px',
          fontStyle: '900',
          color: '#dfe4ff'
        })
        .setOrigin(0.5)
        .setResolution(2)
        .setDepth(31);
      const zone = this.add.zone(0, 0, 10, 10).setInteractive({ useHandCursor: true }).setDepth(32);
      zone.on('pointerup', () => {
        if (this.selected === i) return;
        this.selected = i;
        playSfx('tap');
        haptic('tick');
        this.refresh();
        this.draw();
      });
      this.tabs.push({ t, label, zone, rect: null });
    });

    this.cursorLeft = this.input.keyboard.addKey('LEFT');
    this.cursorRight = this.input.keyboard.addKey('RIGHT');
    this.keyEsc = this.input.keyboard.addKey('ESC');

    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.input.keyboard.removeAllKeys(true);
    });

    this.refresh();
    this.onResize(this.scale.gameSize);
  }

  refresh() {
    const t = this.tables[this.selected];
    this.entries = t ? loadLeaderboard(t.id) : [];
    let newest = -1;
    let bestAt = 0;
    for (let i = 0; i < this.entries.length; i++) {
      const at = this.entries[i].at || 0;
      if (at > bestAt) {
        bestAt = at;
        newest = i;
      }
    }
    this.newestIndex = newest;
  }

  onResize(gameSize) {
    this.cameras.resize(gameSize.width, gameSize.height);
    this.draw(gameSize.width, gameSize.height);
  }

  update() {
    const n = this.tables.length;
    if (!n) return;
    if (n > 1) {
      if (Phaser.Input.Keyboard.JustDown(this.cursorLeft)) this.stepTab(-1);
      if (Phaser.Input.Keyboard.JustDown(this.cursorRight)) this.stepTab(1);
    }
    if (Phaser.Input.Keyboard.JustDown(this.keyEsc)) {
      playSfx('tap');
      haptic('tick');
      this.scene.start('PlayerMenu');
    }
  }

  stepTab(dir) {
    this.selected = ((this.selected + dir) % this.tables.length + this.tables.length) % this.tables.length;
    playSfx('tap');
    haptic('tick');
    this.refresh();
    this.draw();
  }

  draw(sizeW, sizeH) {
    const w = sizeW || this.scale.gameSize.width;
    const h = sizeH || this.scale.gameSize.height;
    this.lay = { w, h };
    const bg = this.bgGfx;
    const pg = this.panelGfx;
    const tg = this.textGfx;
    bg.clear();
    pg.clear();
    tg.clear();

    drawBackdrop(bg, this.start.bg, this.scheme, w, h, this.time.now);
    // extra dark veil so the LED board pops
    bg.fillStyle(0x02030e, 0.52);
    bg.fillRect(0, 0, w, h);

    const pad = Math.max(10, Math.min(22, Math.round(Math.min(w, h) * 0.03)));
    this.back.setPos(pad + 22, pad + 22);

    const title = 'HIGH SCORES';
    const availTitleW = w - 2 * (pad + 52);
    const titlePx = Math.max(2, Math.min(8, Math.floor(Math.min(availTitleW / (title.length * 6 - 1), (h * 0.085) / 7))));
    const titleTop = pad + 10;
    drawPixelText(tg, title, w / 2, titleTop, {
      px: titlePx,
      color: this.scheme.accent,
      shadow: this.scheme.accent2,
      shadowOffset: Math.max(1, Math.round(titlePx * 0.5)),
      align: 'center'
    });

    // table tabs
    const n = Math.max(1, this.tables.length);
    const tabsW = Math.min(w - pad * 2, 760);
    const tabGap = 6;
    const tabH = Math.max(24, Math.min(38, Math.round(h * 0.055)));
    const tabW = (tabsW - tabGap * (n - 1)) / n;
    const tabsX0 = (w - tabsW) / 2;
    const tabsY = titleTop + 7 * titlePx + Math.max(8, Math.round(pad * 0.5));
    this.tabs.forEach((tab, i) => {
      const x = tabsX0 + i * (tabW + tabGap);
      tab.rect = { x, y: tabsY, w: tabW, h: tabH };
      const on = i === this.selected;
      pg.fillStyle(0x02030e, 0.8);
      pg.fillRoundedRect(x, tabsY + 3, tabW, tabH, tabH / 2);
      pg.fillStyle(on ? this.scheme.accent : this.scheme.panel, on ? 0.9 : 0.92);
      pg.fillRoundedRect(x, tabsY, tabW, tabH, tabH / 2);
      pg.lineStyle(2, on ? this.scheme.accent : this.scheme.dim, on ? 1 : 0.5);
      pg.strokeRoundedRect(x, tabsY, tabW, tabH, tabH / 2);
      tab.label
        .setText(shorten(String(tab.t.name || `TABLE ${i + 1}`).toUpperCase(), tabW < 90 ? 9 : 16))
        .setColor(on ? '#04121a' : '#dfe4ff')
        .setFontSize(tabW < 70 ? 8 : tabW < 110 ? 9 : 11)
        .setPosition(x + tabW / 2, tabsY + tabH / 2 - 1);
      if (tab.label.width > tabW - 10) {
        const size = Number(tab.label.style.fontSize) || 11;
        tab.label.setFontSize(Math.max(7, Math.floor((size * (tabW - 10)) / tab.label.width)));
      }
      tab.zone.setPosition(x + tabW / 2, tabsY + tabH / 2).setSize(tabW, tabH);
      if (tab.zone.input && tab.zone.input.hitArea) tab.zone.input.hitArea.setSize(tabW, tabH);
    });

    // board panel
    const boardTop = tabsY + tabH + Math.max(8, Math.round(pad * 0.45));
    const boardBottom = h - pad;
    const bw = Math.min(w - pad * 2, 760);
    const bx = Math.round((w - bw) / 2);
    const bh = Math.max(80, boardBottom - boardTop);
    pg.fillStyle(0x02030e, 0.74);
    pg.fillRoundedRect(bx, boardTop + 5, bw, bh, 16);
    pg.fillStyle(0x060a26, 0.96);
    pg.fillRoundedRect(bx, boardTop, bw, bh, 16);
    pg.lineStyle(2, this.scheme.accent2, 0.9);
    pg.strokeRoundedRect(bx, boardTop, bw, bh, 16);
    pg.lineStyle(1.2, this.scheme.accent, 0.5);
    pg.strokeRoundedRect(bx + 5, boardTop + 5, bw - 10, bh - 10, 12);

    const innerPad = Math.max(6, Math.round(bw * 0.018));
    const innerX = bx + innerPad;
    const innerW = bw - innerPad * 2;
    const innerTop = boardTop + Math.max(5, Math.round(bh * 0.02));
    const innerBottom = boardTop + bh - Math.max(5, Math.round(bh * 0.02));
    const headH = Math.max(12, Math.min(34, Math.round((innerBottom - innerTop) * 0.08)));
    const rowsTop = innerTop + headH + 2;
    const rowsH = Math.max(20, innerBottom - rowsTop);
    const rowH = rowsH / MAX_SCORES;

    const cols = [
      { header: 'RANK', x0: 0, x1: 0.16 },
      { header: 'INITIALS', x0: 0.16, x1: 0.38 },
      { header: 'SCORE', x0: 0.38, x1: 0.74 },
      { header: 'BALL', x0: 0.74, x1: 1 }
    ];
    const centers = cols.map((c) => innerX + ((c.x0 + c.x1) / 2) * innerW);
    const slotWidths = cols.map((c) => (c.x1 - c.x0) * innerW);

    const rankVals = this.entries.map((_, i) => String(i + 1));
    const initVals = this.entries.map((e) => e.initials);
    const scoreVals = this.entries.map((e) => String(e.score));
    const ballVals = this.entries.map((e) => BALL_SHORT[e.ball] || '-');
    const maxLens = [
      Math.max(1, ...rankVals.map((s) => s.length)),
      3,
      Math.max(1, ...scoreVals.map((s) => s.length)),
      Math.max(3, ...ballVals.map((s) => s.length))
    ];

    let dataPx = 1;
    for (let cand = 5; cand >= 1; cand--) {
      let ok = 7 * cand <= Math.max(9, rowH - 4);
      if (ok) {
        for (let c = 0; c < cols.length; c++) {
          if ((maxLens[c] * 6 - 1) * cand > slotWidths[c] - 4) {
            ok = false;
            break;
          }
        }
      }
      if (ok) {
        dataPx = cand;
        break;
      }
    }
    let headPx = 1;
    for (let cand = Math.min(4, Math.max(2, dataPx)); cand >= 1; cand--) {
      let ok = 7 * cand <= headH - 2;
      for (let i = 0; ok && i < cols.length; i++) {
        const half = cols[i].header.length * 6 * cand * 0.5;
        if (centers[i] - half < bx + 4 || centers[i] + half > bx + bw - 4) ok = false;
      }
      if (ok) {
        headPx = cand;
        break;
      }
    }
    const headTop = innerTop + Math.max(0, (headH - 7 * headPx) / 2);
    for (let i = 0; i < cols.length; i++) {
      drawPixelText(tg, cols[i].header, centers[i], headTop, { px: headPx, color: this.scheme.dim, align: 'center' });
    }
    pg.lineStyle(1, this.scheme.accent2, 0.5);
    pg.lineBetween(innerX + 2, innerTop + headH, innerX + innerW - 2, innerTop + headH);

    for (let i = 0; i < MAX_SCORES; i++) {
      const ry = rowsTop + i * rowH;
      const has = i < this.entries.length;
      const isNew = has && i === this.newestIndex;
      const stripH = Math.max(4, rowH - 4);
      const stripR = Math.min(8, stripH * 0.35);
      if (!has) {
        pg.fillStyle(0x080c2a, 0.45);
        pg.fillRoundedRect(innerX + 2, ry + 2, innerW - 4, stripH, stripR);
        continue;
      }
      if (isNew) {
        pg.fillStyle(this.scheme.accent, 0.16);
        pg.fillRoundedRect(innerX + 2, ry + 2, innerW - 4, stripH, stripR);
        pg.lineStyle(1.5, this.scheme.accent, 0.9);
        pg.strokeRoundedRect(innerX + 2, ry + 2, innerW - 4, stripH, stripR);
      } else if (i % 2 === 1) {
        pg.fillStyle(0x0c1138, 0.55);
        pg.fillRoundedRect(innerX + 2, ry + 2, innerW - 4, stripH, stripR);
      }
      if (i < 3) {
        pg.fillStyle(RANK_COLORS[i], 0.95);
        pg.fillRect(innerX + 5, ry + 4, Math.max(2, Math.round(rowH * 0.12)), Math.max(3, rowH - 8));
      }
    }

    const textOffset = (rowH - 7 * dataPx) / 2;
    for (let i = 0; i < this.entries.length && i < MAX_SCORES; i++) {
      const y = rowsTop + i * rowH + Math.max(0, textOffset);
      const isNew = i === this.newestIndex;
      const rankCol = isNew ? this.scheme.accent : i < 3 ? RANK_COLORS[i] : 0x9fb0ff;
      const initCol = isNew ? this.scheme.accent : 0xffffff;
      const scoreCol = isNew ? this.scheme.accent : 0xffd75e;
      const ballCol = isNew ? this.scheme.accent : 0x9fb0ff;
      drawPixelText(tg, rankVals[i], centers[0], y, { px: dataPx, color: rankCol, align: 'center' });
      drawPixelText(tg, initVals[i], centers[1], y, { px: dataPx, color: initCol, align: 'center' });
      drawPixelText(tg, scoreVals[i], centers[2], y, { px: dataPx, color: scoreCol, align: 'center' });
      drawPixelText(tg, ballVals[i], centers[3], y, { px: dataPx, color: ballCol, align: 'center' });
    }

    // table name under the board / empty state
    const cur = this.tables[this.selected];
    if (cur && !this.entries.length) {
      const midY = rowsTop + rowsH / 2;
      const line1 = 'NO HIGH SCORES YET';
      const px1 = Math.max(2, Math.min(5, Math.floor((innerW * 0.8) / (line1.length * 6 - 1))));
      drawPixelText(tg, line1, w / 2, midY - px1 * 9, {
        px: px1,
        color: this.scheme.accent,
        shadow: this.scheme.accent2,
        shadowOffset: 1,
        align: 'center'
      });
      const line2 = `PLAY ${shorten(String(cur.name || 'THIS TABLE').toUpperCase(), 22)} TO SET ONE`;
      const px2 = Math.max(1, Math.min(2, Math.floor((innerW * 0.86) / (line2.length * 6 - 1))));
      drawPixelText(tg, line2, w / 2, midY + px1 * 2, { px: px2, color: this.scheme.dim, align: 'center' });
    }
  }
}
