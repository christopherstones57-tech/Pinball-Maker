// Options screen from the standalone game's main menu: master volume, mute,
// music track and on/off, fullscreen toggle, plus the game's credits line.

import { makeUiTextures } from '../src/uiart.js';
import { registerIcons } from '../src/icons.js';
import { haptic } from '../src/haptics.js';
import { playSfx, unlockAudio, getAudioSettings, setMasterVolume, toggleMuted } from '../src/sfx.js';
import { getMusicSettings, nextMusicTrack, prevMusicTrack, toggleMusic, unlockMusic } from '../src/music.js';
import { getPlayerConfig, normaliseStartConfig, schemeFor } from '../src/playerBridge.js';
import { COARSE } from '../src/layout.js';
import { SANS, drawBackdrop, drawMenuButton, buttonLabelColor, addBackChip, shorten } from './playerUi.js';
import { setFullscreen } from './playerRuntime.js';

export class PlayerOptionsScene extends Phaser.Scene {
  constructor() {
    super('PlayerOptions');
  }

  init() {
    const cfg = getPlayerConfig() || {};
    this.cfg = cfg;
    this.start = normaliseStartConfig(cfg.start);
    this.scheme = schemeFor(this.start.colours);
    this.fullscreen = !!(cfg.window && cfg.window.fullscreen);
    this.rows = [];
  }

  create() {
    makeUiTextures(this);
    registerIcons(this, ['arrow-left', 'volume-2', 'volume-x', 'rotate-ccw', 'rotate-cw', 'maximize', 'music'], 96, '#ffffff');
    this.cameras.main.setBackgroundColor(this.scheme.bg);

    this.bgGfx = this.add.graphics().setDepth(1);
    this.panelGfx = this.add.graphics().setDepth(3);
    this.btnGfx = this.add.graphics().setDepth(5);

    this.back = addBackChip(this, {
      depth: 40,
      onTap: () => this.goBack()
    });
    this.titleText = this.add
      .text(0, 0, 'OPTIONS', { fontFamily: SANS, fontSize: '22px', fontStyle: '900', color: '#ffffff' })
      .setOrigin(0.5)
      .setShadow(0, 0, this.scheme.cssAccent, 14, true, true)
      .setResolution(2)
      .setDepth(40);

    const defs = [
      { id: 'volDown', label: '◀', action: () => this.changeVolume(-0.1) },
      { id: 'volUp', label: '▶', action: () => this.changeVolume(0.1) },
      { id: 'mute', label: '', action: () => this.toggleMute() },
      { id: 'musicPrev', label: '◀', action: () => this.changeTrack(-1) },
      { id: 'musicNext', label: '▶', action: () => this.changeTrack(1) },
      { id: 'musicOn', label: '', action: () => this.toggleMusic() },
      { id: 'fullscreen', label: '', action: () => this.toggleFullscreen() }
    ];
    this.buttons = {};
    for (const d of defs) {
      const label = this.add
        .text(0, 0, d.label, { fontFamily: SANS, fontSize: '15px', fontStyle: '900', color: '#ffffff' })
        .setOrigin(0.5)
        .setResolution(2)
        .setDepth(6);
      const zone = this.add.zone(0, 0, 10, 10).setInteractive({ useHandCursor: true }).setDepth(7);
      zone.on('pointerdown', () => {
        unlockAudio();
        d.action();
      });
      this.buttons[d.id] = { def: d, label, zone, rect: null };
    }

    this.rows = [
      { id: 'volume', title: 'MASTER VOLUME', kind: 'value' },
      { id: 'mute', title: 'SOUND', kind: 'toggle' },
      { id: 'music', title: 'MUSIC TRACK', kind: 'value' },
      { id: 'musicOn', title: 'MUSIC', kind: 'toggle' },
      { id: 'display', title: 'DISPLAY', kind: 'toggle' },
      { id: 'credits', title: 'GAME', kind: 'info' }
    ];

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

  changeVolume(delta) {
    unlockAudio();
    const cur = getAudioSettings().volume;
    const next = Math.max(0, Math.min(1, Math.round((cur + delta) * 20) / 20));
    setMasterVolume(next);
    playSfx('tap');
    haptic('tick');
  }

  toggleMute() {
    unlockAudio();
    toggleMuted();
    playSfx('tap');
    haptic('tick');
  }

  changeTrack(dir) {
    unlockAudio();
    unlockMusic();
    if (dir < 0) prevMusicTrack();
    else nextMusicTrack();
    playSfx('tap');
    haptic('tick');
  }

  toggleMusic() {
    unlockAudio();
    unlockMusic();
    toggleMusic();
    playSfx('tap');
    haptic('tick');
  }

  async toggleFullscreen() {
    this.fullscreen = !this.fullscreen;
    await setFullscreen(this.fullscreen);
    playSfx('tap');
    haptic('tick');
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

    const top = pad + 58;
    const bottom = h - pad;
    const pw = Math.min(w - pad * 2, 560);
    const px = (w - pw) / 2;
    const ph = Math.max(200, bottom - top);
    const rowH = Math.min(72, Math.max(42, Math.floor((ph - 24) / this.rows.length)));
    const gap = Math.max(4, Math.min(10, Math.round(rowH * 0.12)));
    const startY = top + Math.max(0, (ph - this.rows.length * (rowH + gap)) / 2);

    this.panelRect = { x: px, y: top, w: pw, h: ph };
    const btnW = Math.max(34, Math.min(54, Math.round(pw * 0.11)));
    const btnH = Math.max(24, Math.min(38, Math.round(rowH * 0.56)));

    this.rows.forEach((row, i) => {
      const y = startY + i * (rowH + gap);
      row.rect = { x: px, y, w: pw, h: rowH };
      if (row.id === 'volume') {
        const cy = y + rowH / 2;
        const bx1 = px + pw - 12 - btnW;
        const bx0 = bx1 - btnW - 54 - 8;
        this.buttons.volDown.rect = { x: bx0, y: cy - btnH / 2, w: btnW, h: btnH };
        this.buttons.volUp.rect = { x: bx1, y: cy - btnH / 2, w: btnW, h: btnH };
      } else if (row.id === 'mute') {
        const cy = y + rowH / 2;
        this.buttons.mute.rect = { x: px + pw - 12 - btnW * 2, y: cy - btnH / 2, w: btnW * 2, h: btnH };
      } else if (row.id === 'music') {
        const cy = y + rowH / 2;
        const bx1 = px + pw - 12 - btnW;
        this.buttons.musicNext.rect = { x: bx1, y: cy - btnH / 2, w: btnW, h: btnH };
        this.buttons.musicPrev.rect = { x: bx1 - btnW - 8, y: cy - btnH / 2, w: btnW, h: btnH };
      } else if (row.id === 'musicOn') {
        const cy = y + rowH / 2;
        this.buttons.musicOn.rect = { x: px + pw - 12 - btnW * 2, y: cy - btnH / 2, w: btnW * 2, h: btnH };
      } else if (row.id === 'display') {
        const cy = y + rowH / 2;
        this.buttons.fullscreen.rect = { x: px + pw - 12 - btnW * 2.4, y: cy - btnH / 2, w: btnW * 2.4, h: btnH };
      }
    });

    for (const key of Object.keys(this.buttons)) {
      const b = this.buttons[key];
      if (!b.rect) continue;
      b.zone.setPosition(b.rect.x + b.rect.w / 2, b.rect.y + b.rect.h / 2).setSize(b.rect.w, b.rect.h);
      if (b.zone.input && b.zone.input.hitArea) b.zone.input.hitArea.setSize(b.rect.w, b.rect.h);
    }
  }

  update(time) {
    const w = this.scale.gameSize.width;
    const h = this.scale.gameSize.height;
    drawBackdrop(this.bgGfx, this.start.bg, this.scheme, w, h, time);

    const pg = this.panelGfx;
    pg.clear();
    if (this.panelRect) {
      pg.fillStyle(0x02030e, 0.7);
      pg.fillRoundedRect(this.panelRect.x, this.panelRect.y + 5, this.panelRect.w, this.panelRect.h, 16);
      pg.fillStyle(this.scheme.panel, 0.94);
      pg.fillRoundedRect(this.panelRect.x, this.panelRect.y, this.panelRect.w, this.panelRect.h, 16);
      pg.lineStyle(2, this.scheme.accent2, 0.8);
      pg.strokeRoundedRect(this.panelRect.x, this.panelRect.y, this.panelRect.w, this.panelRect.h, 16);
    }

    const audio = getAudioSettings();
    const music = getMusicSettings();
    const g = this.btnGfx;
    g.clear();

    this.rows.forEach((row) => {
      if (!row.rect) return;
      const r = row.rect;
      const cy = r.y + r.h / 2;
      pg.fillStyle(0x0a0d2a, 0.85);
      pg.fillRoundedRect(r.x + 8, r.y + 4, r.w - 16, r.h - 8, 10);
      pg.lineStyle(1, this.scheme.accent, 0.25);
      pg.strokeRoundedRect(r.x + 8, r.y + 4, r.w - 16, r.h - 8, 10);
      const titleSize = Math.max(9, Math.min(12, Math.round(r.h * 0.2)));
      // row title drawn fresh via text objects created lazily
      row.label = row.label || this.add
        .text(0, 0, row.title, { fontFamily: SANS, fontSize: '11px', fontStyle: '800', color: this.scheme.cssDim })
        .setOrigin(0, 0.5)
        .setDepth(6);
      row.label.setFontSize(titleSize).setPosition(r.x + 20, r.y + r.h * 0.3);

      const valueText = (text, color) => {
        row.value = row.value || this.add
          .text(0, 0, '', { fontFamily: SANS, fontSize: '14px', fontStyle: '900', color: '#ffffff' })
          .setOrigin(0, 0.5)
          .setDepth(6);
        row.value.setText(text).setColor(color || '#ffffff');
        row.value.setPosition(r.x + 20, r.y + r.h * 0.66);
        return row.value;
      };

      if (row.id === 'volume') {
        valueText(`VOLUME  ${Math.round(audio.volume * 100)}%`);
        const trackX0 = r.x + 150;
        const trackX1 = r.x + r.w - 12 - Math.max(34, Math.min(54, Math.round(r.w * 0.11))) * 2 - 62;
        const ty = r.y + r.h * 0.66;
        if (trackX1 > trackX0 + 20) {
          pg.fillStyle(0x1c2250, 1);
          pg.fillRoundedRect(trackX0, ty - 4, trackX1 - trackX0, 8, 4);
          pg.fillStyle(this.scheme.accent, 0.95);
          pg.fillRoundedRect(trackX0, ty - 4, Math.max(6, (trackX1 - trackX0) * audio.volume), 8, 4);
          pg.fillStyle(0xffffff, 0.9);
          pg.fillCircle(trackX0 + (trackX1 - trackX0) * audio.volume, ty, 7);
        }
      } else if (row.id === 'mute') {
        valueText(audio.muted ? 'MUTED' : 'SOUND ON', audio.muted ? '#ff8ac8' : '#4dffb8');
      } else if (row.id === 'music') {
        const name = shorten(String(music.name || ''), COARSE ? 16 : 24);
        valueText(`${music.track} / ${music.count}  ·  ${name}`, this.scheme.cssAccent);
      } else if (row.id === 'musicOn') {
        valueText(music.playing ? 'MUSIC ON' : 'MUSIC OFF', music.playing ? '#4dffb8' : '#ff8ac8');
      } else if (row.id === 'display') {
        valueText(this.fullscreen ? 'FULLSCREEN' : 'WINDOWED', this.scheme.cssAccent);
      } else if (row.id === 'credits') {
        const dev = String(this.cfg.developer || '').trim() || 'PINBALL MAKER';
        const ver = String(this.cfg.version || '').trim();
        valueText(`${shorten(dev.toUpperCase(), 26)}${ver ? `  ·  V${ver.replace(/^v/i, '')}` : ''}`, '#dfe4ff');
      }
    });

    // buttons
    const drawBtn = (key, label, active) => {
      const b = this.buttons[key];
      if (!b || !b.rect) return;
      const r = b.rect;
      drawMenuButton(g, r.x, r.y, r.w, r.h, 'neon', this.scheme, active ? 'active' : 'idle', time);
      b.label.setText(label).setPosition(r.x + r.w / 2, r.y + r.h / 2 - 1);
      b.label.setFontSize(Math.max(10, Math.min(15, Math.round(r.h * 0.42))));
      b.label.setColor(buttonLabelColor('neon', this.scheme, false));
    };
    drawBtn('volDown', '−', false);
    drawBtn('volUp', '+', false);
    drawBtn('mute', audio.muted ? 'UNMUTE' : 'MUTE', audio.muted);
    drawBtn('musicPrev', '◀', false);
    drawBtn('musicNext', '▶', false);
    drawBtn('musicOn', music.playing ? 'ON' : 'OFF', !music.playing);
    drawBtn('fullscreen', this.fullscreen ? 'FULLSCREEN' : 'WINDOWED', false);

    if (Phaser.Input.Keyboard.JustDown(this.keyEsc)) this.goBack();
  }
}
