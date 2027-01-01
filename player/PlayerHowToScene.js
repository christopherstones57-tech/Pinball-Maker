// HOW TO PLAY screen from the standalone game's main menu: the table controls
// on keyboard and gamepad, including flippers, launcher, nudge and tilt.

import { makeUiTextures } from '../src/uiart.js';
import { registerIcons } from '../src/icons.js';
import { haptic } from '../src/haptics.js';
import { playSfx } from '../src/sfx.js';
import { getPlayerConfig, normaliseStartConfig, schemeFor } from '../src/playerBridge.js';
import { COARSE } from '../src/layout.js';
import { SANS, drawBackdrop, addBackChip } from './playerUi.js';

const ROWS = [
  { keys: ['←', '→'], alt: 'A / D', text: 'LEFT & RIGHT FLIPPERS' },
  { keys: ['SPACE'], alt: 'HOLD · RELEASE', text: 'PULL & LAUNCH THE BALL' },
  { keys: ['N'], alt: 'SHIFT + ← / →', text: 'NUDGE THE TABLE (TILT WARNING AT 2, TILT AT 3)' },
  { keys: ['P'], alt: 'ESC', text: 'PAUSE / RESUME' },
  { keys: ['R'], alt: '', text: 'RESTART AFTER GAME OVER' },
  { keys: ['M'], alt: '', text: 'RETURN TO THE MAIN MENU' },
  { keys: ['T'], alt: '', text: 'ROTATE THE TABLE' },
  { keys: ['B'], alt: '', text: 'CHOOSE YOUR BALL' }
];

export class PlayerHowToScene extends Phaser.Scene {
  constructor() {
    super('PlayerHowTo');
  }

  init() {
    const cfg = getPlayerConfig() || {};
    this.cfg = cfg;
    this.start = normaliseStartConfig(cfg.start);
    this.scheme = schemeFor(this.start.colours);
  }

  create() {
    makeUiTextures(this);
    registerIcons(this, ['arrow-left'], 96, '#ffffff');
    this.cameras.main.setBackgroundColor(this.scheme.bg);
    this.bgGfx = this.add.graphics().setDepth(1);
    this.panelGfx = this.add.graphics().setDepth(2);

    this.back = addBackChip(this, {
      depth: 40,
      onTap: () => this.goBack()
    });
    this.titleText = this.add
      .text(0, 0, 'HOW TO PLAY', { fontFamily: SANS, fontSize: '22px', fontStyle: '900', color: '#ffffff' })
      .setOrigin(0.5)
      .setShadow(0, 0, this.scheme.cssAccent, 14, true, true)
      .setResolution(2)
      .setDepth(40);
    this.gamepadText = this.add
      .text(0, 0, 'GAMEPAD: LT / RT FLIPPERS  ·  A LAUNCH  ·  Y NUDGE', {
        fontFamily: SANS,
        fontSize: '10px',
        fontStyle: '800',
        color: this.scheme.cssDim
      })
      .setOrigin(0.5)
      .setDepth(8);
    this.touchText = this.add
      .text(0, 0, 'TOUCH: FLIPPER PADS, JOYSTICK, AND THE NUDGE BUTTONS ON THE PLAYFIELD', {
        fontFamily: SANS,
        fontSize: '10px',
        fontStyle: '800',
        color: this.scheme.cssDim,
        align: 'center'
      })
      .setOrigin(0.5)
      .setDepth(8);

    this.keyEsc = this.input.keyboard.addKey('ESC');
    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.input.keyboard.removeAllKeys(true);
    });
    this.onResize(this.scale.gameSize);
  }

  goBack() {
    playSfx('tap');
    haptic('tick');
    this.scene.start('PlayerMenu');
  }

  onResize(gameSize) {
    this.cameras.resize(gameSize.width, gameSize.height);
    this.layout();
  }

  layout() {
    const w = this.scale.gameSize.width;
    const h = this.scale.gameSize.height;
    const pad = Math.max(10, Math.min(22, Math.round(Math.min(w, h) * 0.03)));
    this.back.setPos(pad + 22, pad + 22);
    this.titleText.setPosition(w / 2, pad + 20);

    const top = pad + 54;
    const pw = Math.min(w - pad * 2, 560);
    const px = (w - pw) / 2;
    const bottomTextH = COARSE ? 48 : 32;
    const available = Math.max(140, h - pad - bottomTextH - top);
    const rows = ROWS;
    const rowH = Math.min(46, Math.max(22, Math.floor(available / rows.length)));
    const gap = Math.max(3, Math.min(8, Math.round(rowH * 0.14)));
    const total = rows.length * rowH + (rows.length - 1) * gap;
    const startY = top + Math.max(0, (available - total) / 2);
    this.rowsLayout = { x: px, w: pw, startY, rowH, gap, count: rows.length, rows };
    this.gamepadText.setPosition(w / 2, h - pad - (COARSE ? 38 : 22)).setFontSize(pw < 380 ? 8 : 10);
    this.touchText.setPosition(w / 2, h - pad - 8).setFontSize(pw < 380 ? 8 : 9).setVisible(COARSE);
    this.gamepadText.setVisible(!COARSE);
  }

  update(time) {
    const w = this.scale.gameSize.width;
    const h = this.scale.gameSize.height;
    drawBackdrop(this.bgGfx, this.start.bg, this.scheme, w, h, time);

    const pg = this.panelGfx;
    pg.clear();
    const L = this.rowsLayout;
    if (!L) return;
    const rowsNow = L.rows;
    // Rows are drawn every frame using the current row set so the layout stays
    // simple even if the pointer type changes.
    pg.fillStyle(0x02030e, 0.68);
    pg.fillRoundedRect(L.x, L.startY - 6, L.w, L.count * (L.rowH + L.gap) + 12, 16);
    pg.fillStyle(this.scheme.panel, 0.92);
    pg.fillRoundedRect(L.x + 1, L.startY - 5, L.w - 2, L.count * (L.rowH + L.gap) + 10, 15);
    pg.lineStyle(2, this.scheme.accent2, 0.8);
    pg.strokeRoundedRect(L.x, L.startY - 6, L.w, L.count * (L.rowH + L.gap) + 12, 16);

    const keyH = Math.max(16, Math.min(26, Math.round(L.rowH * 0.56)));
    const keyFont = Math.max(8, Math.min(12, Math.round(keyH * 0.46)));
    const labelFont = Math.max(8, Math.min(12, Math.round(L.rowH * 0.34)));

    if (!this.rowLabels) this.rowLabels = [];
    while (this.rowLabels.length < ROWS.length) {
      const keyText = this.add
        .text(0, 0, '', { fontFamily: SANS, fontSize: '11px', fontStyle: '900', color: '#ffffff' })
        .setOrigin(0.5)
        .setDepth(6);
      const altText = this.add
        .text(0, 0, '', { fontFamily: SANS, fontSize: '9px', fontStyle: '800', color: this.scheme.cssDim })
        .setOrigin(0, 0.5)
        .setDepth(6);
      const descText = this.add
        .text(0, 0, '', { fontFamily: SANS, fontSize: '11px', fontStyle: '800', color: '#dfe4ff' })
        .setOrigin(0, 0.5)
        .setDepth(6);
      const gfx = this.add.graphics().setDepth(5);
      this.rowLabels.push({ keyText, altText, descText, gfx });
    }

    const active = rowsNow;
    this.rowLabels.forEach((rl, i) => {
      const row = active[i];
      if (!row) {
        rl.keyText.setVisible(false);
        rl.altText.setVisible(false);
        rl.descText.setVisible(false);
        rl.gfx.clear();
        return;
      }
      const y = L.startY + i * (L.rowH + L.gap);
      const x = L.x + 14;
      // key caps for the first key combo
      let kx = x;
      const keyLabel = row.keys.join(' ');
      const kw = Math.max(keyH + 10, keyLabel.length * keyFont * 0.72 + 16);
      rl.gfx.clear();
      rl.gfx.fillStyle(0x02030e, 0.85);
      rl.gfx.fillRoundedRect(kx, y + (L.rowH - keyH) / 2 + 3, kw, keyH, 6);
      rl.gfx.fillStyle(0x151a44, 0.98);
      rl.gfx.fillRoundedRect(kx, y + (L.rowH - keyH) / 2, kw, keyH, 6);
      rl.gfx.lineStyle(1.5, this.scheme.accent, 0.85);
      rl.gfx.strokeRoundedRect(kx, y + (L.rowH - keyH) / 2, kw, keyH, 6);
      rl.keyText
        .setVisible(true)
        .setText(keyLabel)
        .setFontSize(keyFont)
        .setPosition(kx + kw / 2, y + L.rowH / 2)
        .setColor('#ffffff');
      kx += kw + 8;
      const alt = COARSE ? '' : row.alt;
      rl.altText
        .setVisible(!!alt)
        .setText(alt)
        .setFontSize(Math.max(8, keyFont - 2))
        .setPosition(kx, y + L.rowH / 2)
        .setColor(this.scheme.cssAccent);
      const altW = alt ? rl.altText.width + 10 : 0;
      rl.descText
        .setVisible(true)
        .setText(row.text)
        .setFontSize(labelFont)
        .setPosition(kx + altW, y + L.rowH / 2)
        .setColor('#dfe4ff');
      if (rl.descText.width > L.x + L.w - 14 - rl.descText.x) {
        const size = Number(rl.descText.style.fontSize) || 10;
        const maxW = L.x + L.w - 14 - rl.descText.x;
        rl.descText.setFontSize(Math.max(7, Math.floor((size * maxW) / rl.descText.width)));
      }
    });

    if (Phaser.Input.Keyboard.JustDown(this.keyEsc)) this.goBack();
  }
}
