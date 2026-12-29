// Phaser-side view of one block: builds its sprites from the baked HD
// textures and updates them from the simulation state (hit flash, spinner
// angle, dropped targets, lit rollovers, blinking lights). The play scene and
// the Table Maker both use this, so a block looks identical in either mode.

import { makeBumperTexture, bumperTexSize } from '../art.js';
import {
  makeSlingTexture,
  makeTargetTexture,
  makeSpinnerTextures,
  makeRolloverTexture,
  makeGuideTexture,
  makeWallTexture,
  makeLightTexture
} from '../blockart.js';
import { targetOffsets } from '../blocks.js';

const ADD = Phaser.BlendModes.ADD;

export class BlockView {
  constructor(scene, world, block) {
    this.scene = scene;
    this.block = block;
    this.root = scene.add.container(block.x, block.y);
    this.root.setRotation(block.rot || 0);
    world.add(this.root);
    this.parts = {};
    this.glow = null;
    this.build();
  }

  addImg(key, x, y, w, h, ox = 0.5, oy = 0.5) {
    const img = this.scene.add.image(x, y, key).setOrigin(ox, oy).setDisplaySize(w, h);
    this.root.add(img);
    return img;
  }

  addGlow(x, y, w, h, color) {
    const glow = this.scene.add
      .image(x, y, 'glow-white')
      .setDisplaySize(w, h)
      .setTint(color)
      .setBlendMode(ADD)
      .setAlpha(0);
    this.root.add(glow);
    return glow;
  }

  build() {
    const b = this.block;
    const s = this.scene;

    if (b.type === 'bumper') {
      const size = bumperTexSize(b.r) / 4;
      this.parts.img = this.addImg(makeBumperTexture(s, b), 0, 0, size, size);
      this.parts.size = size;
      this.glow = this.addGlow(0, 0, size * 1.9, size * 1.9, b.color);
    } else if (b.type === 'sling') {
      const art = makeSlingTexture(s, b);
      this.parts.img = this.addImg(art.key, 0, 0, art.w, art.h, art.ox, art.oy);
      this.parts.size = Math.max(art.w, art.h);
      this.glow = this.addGlow(0, 0, art.w * 1.1, art.h * 1.1, b.color ?? 0xff3fb4);
    } else if (b.type === 'targets') {
      const up = makeTargetTexture(s, false);
      const down = makeTargetTexture(s, true);
      this.parts.targets = targetOffsets(b).map((off) => {
        const img = this.addImg(up.key, off, 0, up.w, up.h);
        const glow = this.addGlow(off, 0, up.w * 1.3, up.h * 1.5, 0xffb31f);
        return { img, glow };
      });
    } else if (b.type === 'spinner') {
      const art = makeSpinnerTextures(s);
      this.parts.frame = this.addImg('blk-spinner-frame', 0, 0, art.frameW, art.frameH);
      this.parts.bar = this.addImg('blk-spinner-bar', 0, 0, art.barW, art.barH).setRotation(Math.PI / 2);
      this.parts.barW = art.barW;
      this.glow = this.addGlow(0, 0, 74, 74, 0x4dffb8);
    } else if (b.type === 'rollover') {
      const off = makeRolloverTexture(s, b.color, false);
      this.parts.img = this.addImg(off.key, 0, 0, off.w, off.h);
      this.glow = this.addGlow(0, 0, off.w * 1.2, off.h * 1.6, b.color);
    } else if (b.type === 'guide') {
      const art = makeGuideTexture(s, b);
      this.parts.img = this.addImg(art.key, 0, 0, art.w, art.h, art.ox, art.oy);
      this.glow = this.addGlow(art.w / 2 - art.ox * art.w, art.h / 2 - art.oy * art.h, art.w, art.h, 0x2ee6ff);
    } else if (b.type === 'wall') {
      const art = makeWallTexture(s, b);
      this.parts.img = this.addImg(art.key, 0, 0, art.w, art.h);
      this.glow = this.addGlow(0, 0, art.w * 1.05, art.h * 2.4, 0xff3fb4);
    } else if (b.type === 'light') {
      const art = makeLightTexture(s, b);
      this.parts.img = this.addImg(art.key, 0, 0, art.w, art.h);
      this.glow = this.addGlow(0, 0, art.w * 1.2, art.h * 1.2, b.color);
    }
  }

  // rt is the simulation's runtime state for this block (may be undefined in
  // the editor); time is the scene clock in ms, used for blinking lights.
  update(rt, time) {
    const b = this.block;
    const flash = rt ? rt.flash : 0;
    if (this.glow) this.glow.setAlpha(0.85 * flash);

    if (b.type === 'bumper') {
      const size = this.parts.size * (1 + 0.13 * flash);
      this.parts.img.setDisplaySize(size, size);
    } else if (b.type === 'targets') {
      const states = rt ? rt.targets : null;
      this.parts.targets.forEach((t, i) => {
        const down = states ? !states[i].up : false;
        const tf = states ? states[i].flash : 0;
        if (t.down !== down) {
          const art = makeTargetTexture(this.scene, down);
          t.img.setTexture(art.key);
          t.down = down;
        }
        t.img.setAlpha(down ? 0.75 : 1);
        t.glow.setAlpha(0.9 * Math.max(tf, flash));
      });
    } else if (b.type === 'spinner') {
      const angle = rt ? rt.angle : 0;
      const squash = Math.max(0.1, Math.abs(Math.cos(angle)));
      this.parts.bar.setScale(squash, 1);
      this.parts.bar.setAlpha(0.55 + 0.45 * squash);
    } else if (b.type === 'rollover') {
      const lit = rt ? rt.lit : false;
      if (this.parts.lit !== lit) {
        const art = makeRolloverTexture(this.scene, b.color, lit);
        this.parts.img.setTexture(art.key);
        this.parts.lit = lit;
      }
    } else if (b.type === 'light') {
      const blink = b.blink ?? 0;
      const base = blink > 0 ? 0.45 + 0.55 * (0.5 + 0.5 * Math.sin((time / 1000) * blink * Math.PI * 2)) : 1;
      this.parts.img.setAlpha(Math.min(1, base + flash * 0.6));
    }
  }

  destroy() {
    this.root.destroy(true);
  }
}
