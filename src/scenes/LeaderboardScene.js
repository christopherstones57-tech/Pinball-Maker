// Full-screen HIGH SCORES leaderboard for the active table: a deep navy
// cabinet with violet and cyan neon trim, a large pixel-art title, the table
// name and a centred ten-row LED board with RANK, INITIALS, SCORE and BALL.
// The top three ranks get gold, silver and bronze accents and the newest
// entry is highlighted in cyan. Fits portrait and landscape without scrolling.

import { makeUiTextures } from '../uiart.js';
import { registerIcons } from '../icons.js';
import { makeChipButton } from '../chip.js';
import { haptic } from '../haptics.js';
import { playSfx } from '../sfx.js';
import { drawPixelText, pixelTextWidth } from '../pixelfont.js';
import {
  MAX_SCORES,
  loadLeaderboard,
  clearLeaderboard,
  getActiveTableId,
  getActiveTableName
} from '../tableData.js';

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
const VIOLET = 0x9a6bff;
const CYAN = 0x2ee6ff;

export class LeaderboardScene extends Phaser.Scene {
  constructor() {
    super('Leaderboard');
  }

  init(data) {
    this.returnTo = (data && data.returnTo) || 'Play';
    this.tableId = getActiveTableId();
    this.tableName = String(getActiveTableName() || 'MY TABLE').toUpperCase();
    this.entries = [];
    this.newestIndex = -1;
    this.confirmOpen = false;
    this.layout = null;
  }

  create() {
    makeUiTextures(this);
    registerIcons(this, ['arrow-left'], 96, '#ffffff');
    this.cameras.main.setBackgroundColor(0x04051a);

    this.bgGfx = this.add.graphics().setDepth(1);
    this.panelGfx = this.add.graphics().setDepth(2);
    this.textGfx = this.add.graphics().setDepth(3);
    this.confirmGfx = this.add.graphics().setDepth(40);
    this.confirmTextGfx = this.add.graphics().setDepth(41);

    this.btnBack = makeChipButton(this, {
      icon: 'arrow-left',
      size: 44,
      depth: 30,
      onTap: () => this.goBack()
    });

    this.clearZone = this.add.zone(0, 0, 10, 10).setInteractive({ useHandCursor: true }).setDepth(30);
    this.clearZone.on('pointerup', () => this.askClear());

    this.confirmBlocker = this.add.zone(0, 0, 10, 10).setOrigin(0, 0).setInteractive().setDepth(50);
    this.confirmBlocker.on('pointerup', () => this.closeConfirm());
    this.confirmYesZone = this.add.zone(0, 0, 10, 10).setInteractive({ useHandCursor: true }).setDepth(60);
    this.confirmYesZone.on('pointerup', () => this.doClear());
    this.confirmNoZone = this.add.zone(0, 0, 10, 10).setInteractive({ useHandCursor: true }).setDepth(60);
    this.confirmNoZone.on('pointerup', () => this.closeConfirm());
    this.setConfirmZones(false);

    this.input.keyboard.on('keydown-ESC', () => {
      if (this.confirmOpen) this.closeConfirm();
      else this.goBack();
    });
    this.input.keyboard.on('keydown-BACKSPACE', () => {
      if (this.confirmOpen) this.closeConfirm();
      else this.goBack();
    });
    this.input.keyboard.on('keydown-ENTER', () => {
      if (this.confirmOpen) this.doClear();
    });

    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.input.keyboard.removeAllKeys(true);
    });

    this.refresh();
    this.draw();
  }

  onResize(gameSize) {
    this.cameras.resize(gameSize.width, gameSize.height);
    this.draw(gameSize.width, gameSize.height);
  }

  goBack() {
    playSfx('tap');
    haptic('tick');
    this.scene.start(this.returnTo || 'Play');
  }

  refresh() {
    this.entries = loadLeaderboard(this.tableId);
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
    if (this.bgGfx) this.draw();
  }

  setConfirmZones(on) {
    for (const z of [this.confirmBlocker, this.confirmYesZone, this.confirmNoZone]) {
      if (z && z.input) z.input.enabled = on;
    }
  }

  askClear() {
    if (this.confirmOpen) return;
    playSfx('tap');
    haptic('tick');
    if (!this.entries.length) return;
    this.confirmOpen = true;
    this.setConfirmZones(true);
    this.draw();
  }

  closeConfirm() {
    if (!this.confirmOpen) return;
    playSfx('tap');
    haptic('tick');
    this.confirmOpen = false;
    this.setConfirmZones(false);
    this.draw();
  }

  doClear() {
    if (!this.entries.length) {
      this.confirmOpen = false;
      this.setConfirmZones(false);
      this.draw();
      return;
    }
    clearLeaderboard(this.tableId);
    this.confirmOpen = false;
    this.setConfirmZones(false);
    playSfx('tap');
    haptic('impact');
    this.refresh();
  }

  draw(sizeW, sizeH) {
    const w = sizeW || this.scale.gameSize.width;
    const h = sizeH || this.scale.gameSize.height;
    this.layout = { w, h };
    const bg = this.bgGfx;
    const pg = this.panelGfx;
    const tg = this.textGfx;
    const cg = this.confirmGfx;
    const ctg = this.confirmTextGfx;
    bg.clear();
    pg.clear();
    tg.clear();
    cg.clear();
    ctg.clear();

    // ---- deep navy cabinet with violet and cyan neon trim
    bg.fillStyle(0x04061c, 1);
    bg.fillRect(0, 0, w, h);
    bg.fillStyle(0x0a0f36, 0.85);
    bg.fillRect(0, 0, w, Math.round(h * 0.34));
    bg.fillStyle(0x060925, 0.85);
    bg.fillRect(0, Math.round(h * 0.34), w, h);
    bg.fillStyle(0x000000, 0.08);
    for (let y = 0; y < h; y += 4) bg.fillRect(0, y, w, 1);
    bg.fillStyle(0x2ee6ff, 0.05);
    for (let x = 0; x < w; x += 16) {
      for (let y = 0; y < h; y += 16) bg.fillRect(x, y, 1, 1);
    }
    bg.lineStyle(3, VIOLET, 0.9);
    bg.strokeRoundedRect(4, 4, w - 8, h - 8, 14);
    bg.lineStyle(1.5, CYAN, 0.6);
    bg.strokeRoundedRect(10, 10, w - 20, h - 20, 10);
    const bolt = Math.max(4, Math.round(Math.min(w, h) * 0.011));
    for (const [lx, ly] of [
      [17, 17],
      [w - 17, 17],
      [17, h - 17],
      [w - 17, h - 17]
    ]) {
      bg.fillStyle(CYAN, 0.85);
      bg.fillRect(lx - bolt / 2, ly - bolt / 2, bolt, bolt);
    }

    // ---- back chip and title
    const pad = Math.max(8, Math.round(Math.min(18, Math.min(w, h) * 0.03)));
    const backSize = Math.max(34, Math.min(46, Math.round(Math.min(w, h) * 0.085)));
    this.btnBack.setSize(backSize).setPos(pad + backSize / 2 + 2, pad + backSize / 2 + 2);

    const title = 'HIGH SCORES';
    const availTitleW = w - 2 * (pad + backSize + 10);
    const titlePx = Math.max(2, Math.min(9, Math.floor(Math.min(availTitleW / (title.length * 6 - 1), (h * 0.1) / 7))));
    const titleY = pad + 2;
    drawPixelText(tg, title, w / 2, titleY, {
      px: titlePx,
      color: CYAN,
      shadow: VIOLET,
      shadowOffset: Math.max(1, Math.round(titlePx * 0.5)),
      align: 'center'
    });

    const nameLen = Math.max(1, this.tableName.length);
    const namePx = Math.max(1, Math.min(3, Math.floor((w - pad * 2 - 16) / (nameLen * 6 - 1))));
    const nameY = titleY + 7 * titlePx + Math.max(3, Math.round(pad * 0.35));
    drawPixelText(tg, this.tableName, w / 2, nameY, { px: namePx, color: 0xdfe4ff, align: 'center' });

    // ---- geometry: board between the header and the clear button
    const clearH = Math.max(26, Math.min(42, Math.round(h * 0.07)));
    const clearW = Math.max(170, Math.min(260, Math.round(w * 0.5)));
    const clearX = Math.round((w - clearW) / 2);
    const clearY = Math.round(h - pad - clearH - 4);
    const gap = Math.max(5, Math.round(pad * 0.55));
    const boardTop = nameY + 7 * namePx + gap;
    const boardBottom = Math.max(boardTop + 70, clearY - gap);
    const bw = Math.min(w - pad * 2, 780);
    const bx = Math.round((w - bw) / 2);
    const bh = boardBottom - boardTop;

    pg.fillStyle(0x02030e, 0.72);
    pg.fillRoundedRect(bx, boardTop + 5, bw, bh, 16);
    pg.fillStyle(0x060a26, 0.97);
    pg.fillRoundedRect(bx, boardTop, bw, bh, 16);
    pg.lineStyle(2, VIOLET, 0.95);
    pg.strokeRoundedRect(bx, boardTop, bw, bh, 16);
    pg.lineStyle(1.2, CYAN, 0.55);
    pg.strokeRoundedRect(bx + 5, boardTop + 5, bw - 10, bh - 10, 12);

    const innerPad = Math.max(5, Math.round(bw * 0.018));
    const innerX = bx + innerPad;
    const innerW = bw - innerPad * 2;
    const innerTop = boardTop + Math.max(4, Math.round(bh * 0.02));
    const innerBottom = boardTop + bh - Math.max(4, Math.round(bh * 0.02));
    const headH = Math.max(11, Math.min(34, Math.round((innerBottom - innerTop) * 0.08)));
    const rowsTop = innerTop + headH + 2;
    const rowsH = Math.max(20, innerBottom - rowsTop);
    const rowH = rowsH / MAX_SCORES;

    const cols = [
      { header: 'RANK', x0: 0, x1: 0.15 },
      { header: 'INITIALS', x0: 0.15, x1: 0.38 },
      { header: 'SCORE', x0: 0.38, x1: 0.72 },
      { header: 'BALL', x0: 0.72, x1: 1 }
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
    for (let cand = 4; cand >= 1; cand--) {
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
      const halfs = cols.map((c) => pixelTextWidth(c.header, cand, 1) / 2);
      for (let i = 0; ok && i < cols.length; i++) {
        if (centers[i] - halfs[i] < bx + 4 || centers[i] + halfs[i] > bx + bw - 4) ok = false;
        if (i > 0 && centers[i] - halfs[i] < centers[i - 1] + halfs[i - 1] + 6) ok = false;
      }
      if (ok) {
        headPx = cand;
        break;
      }
    }

    // column headers
    const headTop = innerTop + Math.max(0, (headH - 7 * headPx) / 2);
    for (let i = 0; i < cols.length; i++) {
      drawPixelText(tg, cols[i].header, centers[i], headTop, { px: headPx, color: 0x8fa2ff, align: 'center' });
    }
    pg.lineStyle(1, VIOLET, 0.55);
    pg.lineBetween(innerX + 2, innerTop + headH, innerX + innerW - 2, innerTop + headH);

    // row strips, top-three accents and the cyan highlight on the newest entry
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
        pg.fillStyle(CYAN, 0.16);
        pg.fillRoundedRect(innerX + 2, ry + 2, innerW - 4, stripH, stripR);
        pg.lineStyle(1.5, CYAN, 0.9);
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
      const rankCol = isNew ? CYAN : i < 3 ? RANK_COLORS[i] : 0x9fb0ff;
      const initCol = isNew ? CYAN : 0xffffff;
      const scoreCol = isNew ? CYAN : 0xffd75e;
      const ballCol = isNew ? CYAN : 0x9fb0ff;
      drawPixelText(tg, rankVals[i], centers[0], y, { px: dataPx, color: rankCol, align: 'center' });
      drawPixelText(tg, initVals[i], centers[1], y, { px: dataPx, color: initCol, align: 'center' });
      drawPixelText(tg, scoreVals[i], centers[2], y, { px: dataPx, color: scoreCol, align: 'center' });
      drawPixelText(tg, ballVals[i], centers[3], y, { px: dataPx, color: ballCol, align: 'center' });
    }

    // empty-state message
    if (!this.entries.length) {
      const midY = rowsTop + rowsH / 2;
      const line1 = 'NO HIGH SCORES YET';
      const px1 = Math.max(2, Math.min(5, Math.floor((innerW * 0.82) / (line1.length * 6 - 1))));
      drawPixelText(tg, line1, w / 2, midY - px1 * 10, {
        px: px1,
        color: CYAN,
        shadow: VIOLET,
        shadowOffset: 1,
        align: 'center'
      });
      const line2 = 'PLAY A GAME TO SET ONE';
      const px2 = Math.max(1, Math.min(3, Math.floor((innerW * 0.86) / (line2.length * 6 - 1))));
      drawPixelText(tg, line2, w / 2, midY + px1 * 2, { px: px2, color: 0x8fa2ff, align: 'center' });
    }

    // ---- bottom CLEAR SCORES button
    pg.fillStyle(0x03041a, 0.85);
    pg.fillRoundedRect(clearX, clearY + 3, clearW, clearH, clearH / 2);
    pg.fillStyle(0x1a0f3c, 0.96);
    pg.fillRoundedRect(clearX, clearY, clearW, clearH, clearH / 2);
    pg.lineStyle(2, 0xff3fb4, 0.9);
    pg.strokeRoundedRect(clearX, clearY, clearW, clearH, clearH / 2);
    pg.lineStyle(1, CYAN, 0.5);
    pg.strokeRoundedRect(clearX + 4, clearY + 4, clearW - 8, clearH - 8, Math.max(4, clearH / 2 - 4));
    const clearLabel = 'CLEAR SCORES';
    const clearPx = Math.max(1, Math.min(3, Math.floor((clearW - 18) / (clearLabel.length * 6 - 1))));
    drawPixelText(tg, clearLabel, w / 2, clearY + (clearH - 7 * clearPx) / 2, {
      px: clearPx,
      color: this.entries.length ? 0xffffff : 0x6f79b8,
      align: 'center'
    });
    this.clearZone.setPosition(w / 2, clearY + clearH / 2).setSize(clearW, clearH);
    if (this.clearZone.input && this.clearZone.input.hitArea) {
      this.clearZone.input.hitArea.setSize(clearW, clearH);
    }

    // ---- confirmation dialog for CLEAR SCORES
    if (this.confirmOpen) {
      cg.fillStyle(0x02030e, 0.72);
      cg.fillRect(0, 0, w, h);
      const cw = Math.min(w - 28, 330);
      const ch = Math.min(h - 24, Math.max(122, Math.round(cw * 0.52)));
      const cx0 = Math.round((w - cw) / 2);
      const cy0 = Math.round((h - ch) / 2);
      cg.fillStyle(0x03041a, 0.9);
      cg.fillRoundedRect(cx0, cy0 + 5, cw, ch, 16);
      cg.fillStyle(0x0d0f2e, 0.98);
      cg.fillRoundedRect(cx0, cy0, cw, ch, 16);
      cg.lineStyle(2, 0xff3fb4, 1);
      cg.strokeRoundedRect(cx0, cy0, cw, ch, 16);
      cg.lineStyle(1, CYAN, 0.5);
      cg.strokeRoundedRect(cx0 + 5, cy0 + 5, cw - 10, ch - 10, 12);

      const qLabel = 'CLEAR ALL SCORES?';
      const qPx = Math.max(2, Math.min(4, Math.floor((cw - 26) / (qLabel.length * 6 - 1))));
      const qY = cy0 + Math.round(ch * 0.18);
      drawPixelText(ctg, qLabel, w / 2, qY, { px: qPx, color: 0xffffff, align: 'center' });
      const subLabel = 'THIS CANNOT BE UNDONE';
      const subPx = Math.max(1, Math.min(2, Math.floor((cw - 26) / (subLabel.length * 6 - 1))));
      drawPixelText(ctg, subLabel, w / 2, qY + 7 * qPx + 8, { px: subPx, color: 0x8fa2ff, align: 'center' });

      const bw2 = Math.floor((cw - 36 - 12) / 2);
      const bh2 = Math.max(26, Math.round(ch * 0.24));
      const byTop = cy0 + ch - bh2 - Math.round(ch * 0.14);
      const byMid = byTop + bh2 / 2;
      const yesX = cx0 + 18 + bw2 / 2;
      const noX = cx0 + cw - 18 - bw2 / 2;
      cg.fillStyle(0x0c2a3a, 0.95);
      cg.fillRoundedRect(yesX - bw2 / 2, byTop, bw2, bh2, bh2 / 2);
      cg.lineStyle(2, CYAN, 1);
      cg.strokeRoundedRect(yesX - bw2 / 2, byTop, bw2, bh2, bh2 / 2);
      cg.fillStyle(0x191043, 0.95);
      cg.fillRoundedRect(noX - bw2 / 2, byTop, bw2, bh2, bh2 / 2);
      cg.lineStyle(2, VIOLET, 1);
      cg.strokeRoundedRect(noX - bw2 / 2, byTop, bw2, bh2, bh2 / 2);
      const btnPx = Math.max(1, Math.min(3, Math.floor((bw2 - 16) / (3 * 6 - 1))));
      drawPixelText(ctg, 'YES', yesX, byMid - (7 * btnPx) / 2, { px: btnPx, color: CYAN, align: 'center' });
      drawPixelText(ctg, 'NO', noX, byMid - (7 * btnPx) / 2, { px: btnPx, color: 0xffffff, align: 'center' });
      this.confirmYesZone.setPosition(yesX, byMid).setSize(bw2, bh2);
      if (this.confirmYesZone.input && this.confirmYesZone.input.hitArea) {
        this.confirmYesZone.input.hitArea.setSize(bw2, bh2);
      }
      this.confirmNoZone.setPosition(noX, byMid).setSize(bw2, bh2);
      if (this.confirmNoZone.input && this.confirmNoZone.input.hitArea) {
        this.confirmNoZone.input.hitArea.setSize(bw2, bh2);
      }
      this.confirmBlocker.setSize(w, h);
      if (this.confirmBlocker.input && this.confirmBlocker.input.hitArea) {
        this.confirmBlocker.input.hitArea.setSize(w, h);
      }
    }
  }
}
