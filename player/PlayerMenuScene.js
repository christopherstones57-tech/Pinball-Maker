// The exported game's custom start screen: game title, logo, animated
// backdrop, menu music and the six main menu buttons (PLAY GAME, SELECT TABLE,
// OPTIONS, HIGH SCORES, HOW TO PLAY, EXIT GAME) in the style chosen when the
// game was exported. Also runs as a live preview inside Pinball Maker.

import { makeUiTextures } from '../src/uiart.js';
import { registerIcons } from '../src/icons.js';
import { haptic } from '../src/haptics.js';
import { playSfx, unlockAudio } from '../src/sfx.js';
import { setActiveTable } from '../src/tableData.js';
import { getPlayerConfig, normaliseStartConfig, schemeFor, PLAYER_MENU_ITEMS } from '../src/playerBridge.js';
import { isBuiltinBg } from '../src/backgrounds.js';
import { loadBuiltinBackgroundImage, drawBuiltinBackdropImage } from '../src/art.js';
import { COARSE } from '../src/layout.js';
import {
  SANS,
  drawBackdrop,
  drawMenuButton,
  buttonLabelColor,
  ensureDataUrlTexture,
  isImageDataUrl,
  addBackChip,
  hashKey,
  shorten
} from './playerUi.js';
import { exitGame } from './playerRuntime.js';

export class PlayerMenuScene extends Phaser.Scene {
  constructor() {
    super('PlayerMenu');
  }

  init(data) {
    const d = data || {};
    this.preview = !!d.preview;
    this.returnTo = d.returnTo || 'Tables';
    this.cfg = d.config || getPlayerConfig() || {};
    this.start = normaliseStartConfig(this.cfg.start);
    this.scheme = schemeFor(this.start.colours);
    this.tables = Array.isArray(this.cfg.tables) ? this.cfg.tables : [];
    this.buttonStyle = this.start.buttons;
    this.selected = 0;
    this.pressedId = null;
    this.menuIds = PLAYER_MENU_ITEMS.map((m) => m.id);
    this.lay = null;
    this.t = 0;
    this.bgKey = null;
    this.logoKey = null;
    this.previewNote = '';
  }

  create() {
    makeUiTextures(this);
    registerIcons(this, ['play', 'layout-grid', 'settings', 'trophy', 'circle-help', 'log-out', 'arrow-left'], 96, '#ffffff');
    this.cameras.main.setBackgroundColor(this.scheme.bg);

    this.bgImage = this.add.image(0, 0, 'ui-chip').setDepth(0).setOrigin(0.5).setVisible(false);
    this.bgGfx = this.add.graphics().setDepth(1);
    this.decoGfx = this.add.graphics().setDepth(2);
    this.btnGfx = this.add.graphics().setDepth(6);

    this.titleText = this.add
      .text(0, 0, String(this.cfg.title || 'PINBALL').toUpperCase(), {
        fontFamily: SANS,
        fontSize: '54px',
        fontStyle: '900',
        color: '#ffffff',
        align: 'center',
        stroke: '#05061a',
        strokeThickness: 8
      })
      .setOrigin(0.5)
      .setShadow(0, 0, this.scheme.cssAccent2, 20, true, true)
      .setResolution(2)
      .setDepth(8);

    this.devText = this.add
      .text(0, 0, '', { fontFamily: SANS, fontSize: '12px', fontStyle: '800', color: this.scheme.cssDim })
      .setOrigin(0.5)
      .setResolution(2)
      .setDepth(8);

    this.badgeText = this.add
      .text(0, 0, '', { fontFamily: SANS, fontSize: '11px', fontStyle: '900', color: '#04121a' })
      .setOrigin(0.5)
      .setResolution(2)
      .setDepth(12)
      .setVisible(false);

    this.logoImage = this.add.image(0, 0, 'ui-chip').setOrigin(0.5).setDepth(9).setVisible(false);

    const dev = String(this.cfg.developer || '').trim();
    const ver = String(this.cfg.version || '').trim();
    const parts = [];
    if (dev) parts.push(dev.toUpperCase());
    if (ver) parts.push(`V${ver.replace(/^v/i, '')}`);
    this.devText.setText(parts.join(' · '));

    this.buttons = PLAYER_MENU_ITEMS.map((def, i) => {
      const label = this.add
        .text(0, 0, def.label, {
          fontFamily: SANS,
          fontSize: '18px',
          fontStyle: '900',
          color: '#ffffff',
          align: 'center'
        })
        .setOrigin(0.5)
        .setResolution(2)
        .setDepth(9);
      const zone = this.add.zone(0, 0, 10, 10).setInteractive({ useHandCursor: true }).setDepth(10);
      zone.on('pointerover', () => {
        if (this.selected !== i) {
          this.selected = i;
          haptic('tick');
        }
      });
      zone.on('pointerdown', () => {
        this.selected = i;
        this.pressedId = def.id;
        unlockAudio();
      });
      zone.on('pointerup', () => {
        const wasPressed = this.pressedId === def.id;
        this.pressedId = null;
        if (wasPressed) this.activate(def.id);
      });
      zone.on('pointerout', () => {
        if (this.pressedId === def.id) this.pressedId = null;
      });
      return { def, label, zone };
    });

    this.previewChip = this.preview
      ? addBackChip(this, {
          depth: 60,
          label: 'BACK',
          onTap: () => this.leavePreview()
        })
      : null;
    this.badgeText.setVisible(this.preview);
    if (this.preview) this.badgeText.setText('START SCREEN PREVIEW');

    this.footerText = this.add
      .text(0, 0, '', { fontFamily: SANS, fontSize: '10px', fontStyle: '800', color: this.scheme.cssDim })
      .setOrigin(0.5)
      .setAlpha(0.75)
      .setDepth(8);
    this.noteText = this.add
      .text(0, 0, '', { fontFamily: SANS, fontSize: '12px', fontStyle: '900', color: '#ffd75e' })
      .setOrigin(0.5)
      .setDepth(12)
      .setAlpha(0);

    this.cursors = this.input.keyboard.createCursorKeys();
    this.keyEnter = this.input.keyboard.addKey('ENTER');
    this.keySpace = this.input.keyboard.addKey('SPACE');

    this.scale.on('resize', this.onResize, this);
    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.input.keyboard.removeAllKeys(true);
    });

    this.preparePictures();
    this.onResize(this.scale.gameSize);
  }

  preparePictures() {
    const bg = this.start.bg;
    if (typeof bg === 'string' && isBuiltinBg(bg)) {
      this.prepareBuiltinBackdrop(bg.slice(8));
    } else if (isImageDataUrl(bg)) {
      const key = `pbg-${hashKey(bg)}`;
      const ready = ensureDataUrlTexture(this, key, bg, (k) => {
        this.bgKey = k;
        if (this.bgImage && this.bgImage.active) {
          this.bgImage.setTexture(k).setVisible(true);
          this.layout();
        }
      });
      if (ready) {
        this.bgKey = ready;
        this.bgImage.setTexture(ready).setVisible(true);
      }
    }
    const logo = this.start.logo;
    if (isImageDataUrl(logo)) {
      const key = `plogo-${hashKey(logo)}`;
      const ready = ensureDataUrlTexture(this, key, logo, (k) => {
        this.logoKey = k;
        if (this.logoImage && this.logoImage.active) {
          this.logoImage.setTexture(k).setVisible(true);
          this.layout();
        }
      });
      if (ready) {
        this.logoKey = ready;
        this.logoImage.setTexture(ready).setVisible(true);
      }
    }
  }

  // Draw a built-in table backdrop into a landscape menu picture, cropping
  // the part of the tall playfield artwork that shows its main subject.
  prepareBuiltinBackdrop(id) {
    const key = `pbg-builtin-${id}`;
    if (this.textures.exists(key)) {
      this.bgKey = key;
      this.bgImage.setTexture(key).setVisible(true);
      return;
    }
    const paint = (src) => {
      try {
        const out = document.createElement('canvas');
        out.width = 960;
        out.height = 540;
        const octx = out.getContext('2d');
        const cropH = (540 * 540) / 960;
        const focals = { cyberpunk: 360, gothic: 330, sphinx: 320, arcade: 320, dragon: 250 };
        const focal = focals[id] || 320;
        const sy = Math.max(0, Math.min(1920 - cropH, focal - cropH / 2));
        octx.drawImage(src, 0, sy, 540, cropH, 0, 0, 960, 540);
        if (!this.textures.exists(key)) this.textures.addCanvas(key, out);
        this.bgKey = key;
        if (this.bgImage && this.bgImage.active) {
          this.bgImage.setTexture(key).setVisible(true);
          if (this.lay) this.layout();
        }
      } catch (e) {
        // keep the code-drawn menu backdrop
      }
    };
    const src = document.createElement('canvas');
    src.width = 540;
    src.height = 1920;
    const paintImage = (img) => {
      drawBuiltinBackdropImage(src.getContext('2d'), img);
      paint(src);
    };
    const ready = loadBuiltinBackgroundImage(id, (img) => {
      if (img) paintImage(img);
    });
    if (ready) paintImage(ready);
  }

  onResize(gameSize) {
    const w = gameSize.width;
    const h = gameSize.height;
    this.cameras.resize(w, h);
    this.layout();
  }

  layout() {
    const w = this.scale.gameSize.width;
    const h = this.scale.gameSize.height;
    this.lay = { w, h };

    if (this.bgKey && this.bgKey !== 'ui-chip') {
      const src = this.textures.get(this.bgKey).getSourceImage();
      const iw = src.width || 1;
      const ih = src.height || 1;
      const scale = Math.max(w / iw, h / ih);
      this.bgImage.setPosition(w / 2, h / 2).setDisplaySize(iw * scale, ih * scale);
    }

    const pad = Math.max(12, Math.round(Math.min(w, h) * 0.035));
    if (this.previewChip) this.previewChip.setPos(pad + 22, pad + 22);
    this.badgeText.setPosition(w - pad - 74, pad + 22);
    this.badgeText.setVisible(this.preview);
    this.badgeText.setPadding(8, 4).setBackgroundColor(this.scheme.cssAccent);

    // ---- header: logo, title, developer line
    const title = String(this.cfg.title || 'PINBALL').toUpperCase();
    const hasLogo = !!this.logoKey && this.logoKey !== 'ui-chip';
    const maxTitleW = Math.max(140, Math.min(w - pad * 2 - 16, 680));
    let titleSize = Math.max(24, Math.min(72, Math.round(Math.min(w * 0.105, h * 0.105))));
    if (title.length > 18) titleSize = Math.round(titleSize * Math.min(1, 18 / title.length + 0.18));
    this.titleText.setFontSize(titleSize);
    this.titleText.setWordWrapWidth(maxTitleW, true);
    this.titleText.setPosition(w / 2, 0);
    if (this.titleText.width > maxTitleW) {
      const k = maxTitleW / this.titleText.width;
      this.titleText.setFontSize(Math.max(16, Math.floor(titleSize * k)));
    }
    const titleH = this.titleText.height;
    const topStart = this.preview ? pad + 44 : pad + 6;

    let cursorY = topStart;
    if (hasLogo) {
      const src = this.textures.get(this.logoKey).getSourceImage();
      const iw = src.width || 1;
      const ih = src.height || 1;
      const maxLogoH = Math.max(36, Math.min(110, Math.round(h * 0.16)));
      const maxLogoW = Math.max(80, Math.min(w - pad * 2 - 24, 360));
      const k = Math.min(maxLogoW / iw, maxLogoH / ih);
      this.logoImage.setDisplaySize(iw * k, ih * k).setVisible(true);
      this.logoImage.setPosition(w / 2, cursorY + (ih * k) / 2);
      cursorY += ih * k + Math.max(4, Math.round(h * 0.012));
    } else {
      this.logoImage.setVisible(false);
    }
    this.titleText.setPosition(w / 2, cursorY + titleH / 2);
    cursorY += titleH + 4;
    const showSub = this.devText.text.length > 0;
    this.devText.setVisible(showSub);
    if (showSub) {
      this.devText.setPosition(w / 2, cursorY + 8);
      cursorY += 20;
    }

    // ---- menu buttons: one or two columns, sized to fit the screen
    const footerH = 24;
    const bottomLimit = h - footerH - this.previewFoot();
    const availH = Math.max(120, bottomLimit - cursorY - 8);
    const count = this.buttons.length;
    const twoCols = h < 470 && w >= 520;
    const cols = twoCols ? 2 : 1;
    const rows = Math.ceil(count / cols);
    const gapY = Math.max(5, Math.round(Math.min(14, (availH / rows) * 0.16)));
    const rawH = Math.floor((availH - gapY * (rows - 1)) / rows);
    const btnH = Math.max(26, Math.min(58, rawH));
    const btnW = Math.min(
      twoCols ? (w - pad * 2 - 16) / 2 : w - pad * 2,
      twoCols ? 320 : 420
    );
    const gapX = 14;
    const totalH = rows * btnH + (rows - 1) * gapY;
    const startY = cursorY + Math.max(6, (availH - totalH) / 2);
    const labelSize = Math.max(11, Math.min(21, Math.round(btnH * 0.42)));

    this.buttons.forEach((b, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const rowCount = col === 0 ? Math.ceil(count / cols) : count - Math.ceil(count / cols);
      const rowOffset = twoCols && col === 1 && rowCount < rows ? gapY * 0.5 : 0;
      const x = twoCols
        ? w / 2 - (btnW + gapX) / 2 + col * (btnW + gapX)
        : w / 2;
      const y = startY + row * (btnH + gapY) + btnH / 2 + rowOffset;
      b.rect = { x: x - btnW / 2, y: y - btnH / 2, w: btnW, h: btnH };
      b.label.setPosition(x, y - 1).setFontSize(labelSize);
      if (b.label.width > btnW - 24) {
        b.label.setFontSize(Math.max(9, Math.floor((labelSize * (btnW - 24)) / b.label.width)));
      }
      b.zone.setPosition(x, y).setSize(btnW, btnH);
      if (b.zone.input && b.zone.input.hitArea) b.zone.input.hitArea.setSize(btnW, btnH);
    });

    this.footerText.setPosition(w / 2, h - 12);
    this.footerText.setText(
      this.preview
        ? 'TAP BACK TO RETURN TO THE EXPORTER'
        : COARSE
          ? 'TAP A BUTTON TO START'
          : '↑ ↓ CHOOSE  ·  ENTER TO START'
    );
    this.footerText.setVisible(!twoCols || h > 300);
    this.noteText.setPosition(w / 2, h - 36);
  }

  previewFoot() {
    return 0;
  }

  leavePreview() {
    if (this.returnTo === 'Tables') window.__pinballReopenExport = true;
    this.scene.start(this.returnTo);
  }

  showNote(text) {
    this.noteText.setText(text).setAlpha(1);
    this.tweens.killTweensOf(this.noteText);
    this.tweens.add({ targets: this.noteText, alpha: 0, delay: 900, duration: 500 });
  }

  activate(id) {
    unlockAudio();
    haptic('tick');
    if (this.preview) {
      playSfx('tap');
      this.showNote('START SCREEN PREVIEW');
      return;
    }
    if (id === 'exit') {
      playSfx('tap');
      exitGame();
      return;
    }
    playSfx('tap');
    if (id === 'play') {
      if (this.tables.length === 1) this.playTable(this.tables[0].id);
      else this.scene.start('PlayerSelect');
    } else if (id === 'select') {
      this.scene.start('PlayerSelect');
    } else if (id === 'options') {
      this.scene.start('PlayerOptions');
    } else if (id === 'scores') {
      this.scene.start('PlayerScores');
    } else if (id === 'howto') {
      this.scene.start('PlayerHowTo');
    }
  }

  playTable(id) {
    setActiveTable(id);
    this.scene.start('Play');
  }

  update(time, delta) {
    this.t += Math.min(50, delta || 16) / 1000;
    const w = this.scale.gameSize.width;
    const h = this.scale.gameSize.height;
    if (!this.lay) return;

    // animated backdrop + veil
    if (this.bgGfx) drawBackdrop(this.bgGfx, this.start.bg, this.scheme, w, h, time, !!this.bgKey);
    if (this.bgImage && this.bgImage.visible && this.bgKey) {
      // gentle slow zoom keeps a custom background alive
      const src = this.textures.get(this.bgKey).getSourceImage();
      const iw = src.width || 1;
      const ih = src.height || 1;
      const scale = Math.max(w / iw, h / ih) * (1.02 + 0.012 * Math.sin(this.t * 0.5));
      this.bgImage.setDisplaySize(iw * scale, ih * scale);
    }

    // title glow pulse
    if (this.titleText) {
      this.titleText.setScale(1 + 0.012 * Math.sin(this.t * 2.2));
      this.titleText.setAlpha(0.93 + 0.07 * (0.5 + 0.5 * Math.sin(this.t * 1.6)));
    }

    // animated buttons
    const g = this.btnGfx;
    g.clear();
    for (let i = 0; i < this.buttons.length; i++) {
      const b = this.buttons[i];
      if (!b.rect) continue;
      let state = 'idle';
      if (this.pressedId === b.def.id) state = 'pressed';
      else if (i === this.selected) state = 'active';
      drawMenuButton(g, b.rect.x, b.rect.y, b.rect.w, b.rect.h, this.buttonStyle, this.scheme, state, time);
      b.label.setColor(buttonLabelColor(this.buttonStyle, this.scheme, i === this.selected));
    }

    // keyboard navigation
    const k = this.input.keyboard;
    const cols = this.lay && h < 470 && w >= 520 ? 2 : 1;
    if (Phaser.Input.Keyboard.JustDown(this.cursors.up)) this.moveSelection(-cols);
    if (Phaser.Input.Keyboard.JustDown(this.cursors.down)) this.moveSelection(cols);
    if (cols === 2) {
      if (Phaser.Input.Keyboard.JustDown(this.cursors.left)) this.moveSelection(-1);
      if (Phaser.Input.Keyboard.JustDown(this.cursors.right)) this.moveSelection(1);
    }
    if (
      Phaser.Input.Keyboard.JustDown(this.keyEnter) ||
      Phaser.Input.Keyboard.JustDown(this.keySpace)
    ) {
      const b = this.buttons[this.selected];
      if (b) this.activate(b.def.id);
    }
  }

  moveSelection(step) {
    const n = this.buttons.length;
    if (!n) return;
    this.selected = ((this.selected + step) % n + n) % n;
    playSfx('tap');
    haptic('tick');
  }
}
