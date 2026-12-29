// The HUD strip above the playfield: the score on the left and the ball
// counter on the right.

const SANS = '-apple-system, system-ui, "Segoe UI", Roboto, sans-serif';
const MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

export class Hud {
  constructor(scene) {
    this.scene = scene;
    this.root = scene.add.container(0, 0).setDepth(100);
    this.bg = scene.add.graphics();

    this.scoreLabel = scene.add
      .text(0, 0, 'SCORE', { fontFamily: SANS, fontSize: '11px', fontStyle: '700', color: '#8fa2ff' })
      .setOrigin(0, 0);

    this.scoreText = scene.add
      .text(0, 0, '0', {
        fontFamily: MONO,
        fontSize: '28px',
        fontStyle: '700',
        color: '#ffffff',
        shadow: { offsetX: 0, offsetY: 0, color: '#2ee6ff', blur: 12, fill: true, stroke: false }
      })
      .setOrigin(0, 1);

    this.ballsLabel = scene.add
      .text(0, 0, 'BALLS', { fontFamily: SANS, fontSize: '11px', fontStyle: '700', color: '#8fa2ff' })
      .setOrigin(1, 0);

    this.ballsText = scene.add
      .text(0, 0, '3 / 3', {
        fontFamily: MONO,
        fontSize: '28px',
        fontStyle: '700',
        color: '#ffb31f',
        shadow: { offsetX: 0, offsetY: 0, color: '#ff7a1f', blur: 12, fill: true, stroke: false }
      })
      .setOrigin(1, 1);

    this.root.add([this.bg, this.scoreLabel, this.scoreText, this.ballsLabel, this.ballsText]);

    // Table Maker entry: a chip with a pencil-ruler icon, right of centre.
    this.makerBtn = scene.add.image(0, 0, 'ui-chip').setInteractive({ useHandCursor: true });
    this.makerIcon = scene.add.image(0, 0, 'icon-pencil-ruler').setTint(0xffffff);
    this.root.add([this.makerBtn, this.makerIcon]);
    this.makerBtn.on('pointerdown', () => {
      if (this.onMaker) this.onMaker();
    });

    // Rotate the table between vertical and horizontal play.
    this.rotBtn = scene.add.image(0, 0, 'ui-chip').setInteractive({ useHandCursor: true });
    this.rotIcon = scene.add.image(0, 0, 'icon-rotate-cw').setTint(0xffffff);
    this.root.add([this.rotBtn, this.rotIcon]);
    this.rotBtn.on('pointerdown', () => {
      if (this.onRotate) this.onRotate();
    });
  }

  layout(lay) {
    const h = lay.hud;
    const g = this.bg;
    g.clear();

    g.fillStyle(0x0b0e2c, 1);
    g.fillRect(0, 0, h.w, h.h);
    g.fillGradientStyle(0x1a1450, 0x24105a, 0x0b0e2c, 0x0b0e2c, 1, 1, 1, 1);
    g.fillRect(0, 0, h.w, h.h);

    // neon underline: cyan half, pink half
    g.fillStyle(0x2ee6ff, 0.95);
    g.fillRect(0, h.h - 2, h.w / 2, 2);
    g.fillStyle(0xff3fb4, 0.95);
    g.fillRect(h.w / 2, h.h - 2, h.w / 2, 2);

    const big = Math.round(Math.min(30, Math.max(18, h.h * 0.46)));
    this.scoreText.setFontSize(big);
    this.ballsText.setFontSize(big);

    const pad = 14;
    this.scoreLabel.setPosition(pad, h.y + 6);
    this.scoreText.setPosition(pad, h.y + h.h - 6);
    this.ballsLabel.setPosition(h.w - pad, h.y + 6);
    this.ballsText.setPosition(h.w - pad, h.y + h.h - 6);

    // maker chip beside the score, clear of both readouts
    const size = Math.min(40, h.h * 0.52);
    const mx = pad + 150;
    this.makerBtn.setPosition(mx, h.y + h.h / 2).setDisplaySize(size, size);
    this.makerIcon.setPosition(mx, h.y + h.h / 2).setDisplaySize(size * 0.56, size * 0.56);

    const rx = mx + size + 8;
    this.rotBtn.setPosition(rx, h.y + h.h / 2).setDisplaySize(size, size);
    this.rotIcon.setPosition(rx, h.y + h.h / 2).setDisplaySize(size * 0.56, size * 0.56);
  }

  setScore(n) {
    this.scoreText.setText(String(n));
  }

  setBalls(remaining, total) {
    this.ballsText.setText(`${Math.max(0, remaining)} / ${total}`);
  }
}
