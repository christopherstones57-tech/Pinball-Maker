// Phaser-side view of one block: builds its sprites from the baked HD
// textures and updates them from the simulation state (hit flash, spinner
// angle, dropped targets, lit rollovers, blinking lights). The play scene and
// the Table Maker both use this, so a block looks identical in either mode.

import { makeBumperTexture, bumperTexSize } from './art.js';
import {
  makeSlingTexture,
  makeTargetTexture,
  makeSpinnerTextures,
  makeRolloverTexture,
  makeGuideTexture,
  makeRampTexture,
  makeJumpRampTexture,
  makeJumpTargetTextures,
  makeRailsTexture,
  makeUphillTexture,
  makeCraneTextures,
  makeWallTexture,
  makeLightTexture,
  makeCustomTextures
} from './blockart.js';
import { targetOffsets, targetSpec, isBumperBlock, isLightBlock, dropTargetSize } from './blocks.js';
import { TARGET_UP_KEY, TARGET_DOWN_KEY } from './targetart.js';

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
    // a soft drop shadow makes every block sit raised off the playfield
    const shadow = this.scene.add
      .image(x + 3, y + 5, key)
      .setOrigin(ox, oy)
      .setDisplaySize(w, h)
      .setTint(0x02030c)
      .setAlpha(0.42);
    this.root.add(shadow);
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

    if (b.type === 'custom') {
      this.buildCustom();
      return;
    }

    if (isBumperBlock(b)) {
      const size = bumperTexSize(b.r) / 4;
      this.parts.img = this.addImg(makeBumperTexture(s, b), 0, 0, size, size);
      this.parts.size = size;
      this.glow = this.addGlow(0, 0, size * 1.9, size * 1.9, b.color);
    } else if (b.type === 'sling') {
      const art = makeSlingTexture(s, b);
      this.parts.img = this.addImg(art.key, 0, 0, art.w, art.h, art.ox, art.oy);
      this.parts.size = Math.max(art.w, art.h);
      this.glow = this.addGlow(0, 0, art.w * 1.1, art.h * 1.1, b.color ?? 0xff3fb4);
    } else if (b.type === 'targetDrop') {
      const { w, h } = dropTargetSize(b);
      this.targetKeys = { up: TARGET_UP_KEY, down: TARGET_DOWN_KEY };
      const img = this.addImg(TARGET_UP_KEY, 0, 0, w, h);
      const glow = this.addGlow(0, 0, w * 1.5, h * 1.12, 0xe6212b);
      this.parts.targets = [{ img, glow }];
    } else if (
      b.type === 'targets' ||
      b.type === 'targetsMini' ||
      b.type === 'targetSingle' ||
      b.type === 'targetStar'
    ) {
      const tcol = b.color ?? (b.type === 'targetStar' ? 0xffe066 : 0xffb31f);
      const spec = targetSpec(b);
      const style = b.type === 'targetStar' ? 'star' : 'bar';
      const up = makeTargetTexture(s, false, tcol, spec.halfW, style);
      const down = makeTargetTexture(s, true, tcol, spec.halfW, style);
      this.targetKeys = { up: up.key, down: down.key };
      this.parts.targets = spec.offsets.map((off) => {
        const img = this.addImg(up.key, off, 0, up.w, up.h);
        const glow = this.addGlow(off, 0, up.w * 1.3, up.h * 1.5, tcol);
        return { img, glow };
      });
    } else if (b.type === 'crane') {
      const art = makeCraneTextures(s, b);
      this.parts.base = this.addImg(art.baseKey, 0, 0, 64, 64);
      this.parts.arm = this.addImg(art.armKey, 0, 0, art.armW, art.armH, art.armOx, art.armOy);
      this.craneGlow = this.addGlow(0, 0, 64, 64, b.color ?? 0xffb31f);
      this.glow = this.addGlow(0, 0, 96, 96, b.color ?? 0xffb31f);
    } else if (b.type === 'spinner') {
      const scol = b.color ?? 0x4dffb8;
      const art = makeSpinnerTextures(s, scol);
      this.parts.frame = this.addImg(art.frameKey, 0, 0, art.frameW, art.frameH);
      this.parts.bar = this.addImg(art.barKey, 0, 0, art.barW, art.barH).setRotation(Math.PI / 2);
      this.parts.barW = art.barW;
      this.glow = this.addGlow(0, 0, 74, 74, scol);
    } else if (b.type === 'rollover') {
      const rcol = b.color ?? 0x9a6bff;
      const off = makeRolloverTexture(s, rcol, false);
      this.parts.img = this.addImg(off.key, 0, 0, off.w, off.h);
      this.glow = this.addGlow(0, 0, off.w * 1.2, off.h * 1.6, rcol);
    } else if (b.type === 'guide') {
      const art = makeGuideTexture(s, b);
      this.parts.img = this.addImg(art.key, 0, 0, art.w, art.h, art.ox, art.oy);
      this.glow = this.addGlow(art.w / 2 - art.ox * art.w, art.h / 2 - art.oy * art.h, art.w, art.h, b.color ?? 0x2ee6ff);
    } else if (b.type === 'ramp') {
      const art = makeRampTexture(s, b);
      this.parts.img = this.addImg(art.key, 0, 0, art.w, art.h, art.ox, art.oy);
      this.glow = this.addGlow(art.w / 2 - art.ox * art.w, art.h / 2 - art.oy * art.h, art.w, art.h, b.color ?? 0x2ee6ff);
    } else if (b.type === 'jumpRamp') {
      const art = makeJumpRampTexture(s, b);
      this.parts.img = this.addImg(art.key, 0, 0, art.w, art.h, art.ox, art.oy);
      this.glow = this.addGlow(
        art.w / 2 - art.ox * art.w,
        art.h / 2 - art.oy * art.h,
        art.w * 0.9,
        art.h * 0.95,
        0xbfe4ff
      );
    } else if (b.type === 'jumpTarget') {
      const art = makeJumpTargetTextures(s, b);
      this.parts.img = this.addImg(art.key, 0, 0, art.w, art.h);
      this.parts.baseW = art.w;
      this.parts.baseH = art.h;
      this.parts.flashGlow = this.addGlow(0, art.targetY, art.targetR * 4.4, art.targetR * 4.4, 0xffd2c0);
      this.glow = this.addGlow(0, 0, art.w * 1.12, art.h * 1.6, 0xff4638);
    } else if (b.type === 'rails' || b.type === 'loopL' || b.type === 'loopR') {
      const art = makeRailsTexture(s, b);
      this.parts.img = this.addImg(art.key, 0, 0, art.w, art.h, art.ox, art.oy);
      const glowColor = b.color ?? (b.type === 'loopL' ? 0x2ee6ff : 0xff3fb4);
      this.glow = this.addGlow(art.w / 2 - art.ox * art.w, art.h / 2 - art.oy * art.h, art.w, art.h, glowColor);
    } else if (b.type === 'uphillL' || b.type === 'uphillR') {
      const art = makeUphillTexture(s, b);
      this.parts.img = this.addImg(art.key, 0, 0, art.w, art.h, art.ox, art.oy);
      const glowColor = b.color ?? (b.type === 'uphillL' ? 0x2ee6ff : 0xff3fb4);
      this.glow = this.addGlow(art.w / 2 - art.ox * art.w, art.h / 2 - art.oy * art.h, art.w, art.h, glowColor);
    } else if (b.type === 'wall') {
      const art = makeWallTexture(s, b);
      this.parts.img = this.addImg(art.key, 0, 0, art.w, art.h);
      this.glow = this.addGlow(0, 0, art.w * 1.05, art.h * 2.4, b.color ?? 0xff3fb4);
    } else if (isLightBlock(b)) {
      const art = makeLightTexture(s, b);
      this.parts.img = this.addImg(art.key, 0, 0, art.w, art.h);
      this.glow = this.addGlow(0, 0, art.w * 1.2, art.h * 1.2, b.color ?? 0xffb31f);
    }
  }

  buildCustom() {
    const b = this.block;
    const s = this.scene;
    const color = b.color ?? 0x2ee6ff;
    const info = makeCustomTextures(s, b);

    if (info.kind === 'bumper') {
      const r = b.size ?? 30;
      const size = bumperTexSize(r) / 4;
      this.parts.img = this.addImg(makeBumperTexture(s, { r, color }), 0, 0, size, size);
      this.parts.size = size;
      this.glow = this.addGlow(0, 0, size * 1.9, size * 1.9, color);
    } else if (info.kind === 'target') {
      this.targetKeys = { up: info.upKey, down: info.downKey };
      const img = this.addImg(info.upKey, 0, 0, info.w, info.h);
      const glow = this.addGlow(0, 0, info.w * 1.5, info.h * 2, color);
      this.parts.targets = [{ img, glow }];
    } else if (info.kind === 'spinner') {
      this.parts.frame = this.addImg(info.frameKey, 0, 0, info.frameW, info.frameH);
      this.parts.bar = this.addImg(info.barKey, 0, 0, info.barW, info.barH).setRotation(Math.PI / 2);
      this.parts.barW = info.barW;
      this.glow = this.addGlow(0, 0, info.barW * 1.5, info.barW * 1.5, color);
    } else if (info.kind === 'wall') {
      this.parts.img = this.addImg(info.key, 0, 0, info.w, info.h);
      this.glow = this.addGlow(0, 0, info.w * 1.05, info.h * 2.4, color);
    } else if (info.kind === 'light') {
      this.parts.img = this.addImg(info.key, 0, 0, info.w, info.h);
      this.glow = this.addGlow(0, 0, info.w * 1.2, info.h * 1.2, color);
    }
  }

  // rt is the simulation's runtime state for this block (may be undefined in
  // the editor); time is the scene clock in ms, used for blinking lights.
  update(rt, time) {
    const b = this.block;
    const kind = b.type === 'custom' ? b.shape : isBumperBlock(b) ? 'bumper' : isLightBlock(b) ? 'light' : b.type;
    const flash = rt ? rt.flash : 0;
    if (this.glow) {
      const t = time || 0;
      let ambient = 0;
      if (b.type === 'custom') {
        ambient = 0.22 * (b.glow ?? 0.5);
      } else if (kind === 'light') {
        const blink = b.blink ?? 0;
        const base = blink > 0 ? 0.45 + 0.55 * (0.5 + 0.5 * Math.sin((t / 1000) * blink * Math.PI * 2)) : 1;
        ambient = 0.24 * base;
      } else if (kind === 'bumper') {
        ambient = 0.1 + 0.04 * Math.sin(t / 520 + b.x * 0.01);
      } else if (kind === 'rollover') {
        ambient = rt && rt.lit ? 0.32 : 0.06;
      } else if (kind === 'sling') {
        ambient = 0.08;
      } else if (kind === 'spinner') {
        ambient = 0.08 + 0.06 * Math.abs(Math.cos(rt ? rt.angle : 0));
      } else if (
        kind === 'targets' ||
        kind === 'target' ||
        kind === 'targetSingle' ||
        kind === 'targetStar' ||
        kind === 'targetsMini' ||
        kind === 'targetDrop'
      ) {
        ambient = rt && rt.multiballLit
          ? 0.24 + 0.14 * (0.5 + 0.5 * Math.sin(t / 150 + b.x * 0.01))
          : 0.05;
      } else if (kind === 'rails' || kind === 'loopL' || kind === 'loopR') {
        ambient = 0.06;
      } else if (kind === 'jumpRamp') {
        ambient = 0.04;
      } else if (kind === 'jumpTarget') {
        ambient = 0.05 + 0.025 * Math.sin(t / 430 + b.x * 0.01);
      } else if (kind === 'uphillL' || kind === 'uphillR') {
        ambient = 0.07 + 0.04 * Math.sin(t / 480 + b.x * 0.01);
      } else if (kind === 'crane') {
        ambient = 0.08 + 0.04 * Math.sin(t / 420 + b.x * 0.01);
      }
      this.glow.setAlpha(Math.min(1, ambient + 0.9 * (flash || 0)));
    }

    if (this.parts.flashGlow) this.parts.flashGlow.setAlpha(Math.min(1, (flash || 0) * 1.15));

    if (kind === 'bumper') {
      const size = this.parts.size * (1 + 0.13 * flash);
      this.parts.img.setDisplaySize(size, size);
    } else if (kind === 'jumpTarget') {
      const k = 1 + 0.08 * (flash || 0);
      this.parts.img.setDisplaySize(this.parts.baseW * k, this.parts.baseH * k);
    } else if (
      kind === 'targets' ||
      kind === 'target' ||
      kind === 'targetSingle' ||
      kind === 'targetStar' ||
      kind === 'targetsMini' ||
      kind === 'targetDrop'
    ) {
      const states = rt ? rt.targets : null;
      const downAlpha = b.type === 'targetDrop' ? 0.9 : 0.75;
      this.parts.targets.forEach((t, i) => {
        const down = states ? !states[i].up : false;
        const tf = states ? states[i].flash : 0;
        if (t.down !== down) {
          t.img.setTexture(this.targetKeys[down ? 'down' : 'up']);
          t.down = down;
        }
        t.img.setAlpha(down ? downAlpha : 1);
        t.glow.setAlpha(0.9 * Math.max(tf, flash));
      });
    } else if (kind === 'crane') {
      const len = b.len ?? 120;
      const swing = b.swing ?? (140 * Math.PI) / 180;
      const armT = rt ? rt.armT ?? 0 : 0;
      const a = swing * armT;
      if (this.parts.arm) this.parts.arm.setRotation(a);
      if (this.craneGlow) {
        this.craneGlow.setPosition(Math.cos(a) * len, Math.sin(a) * len);
        const active = rt ? rt.craneActive ?? 0 : 0;
        this.craneGlow.setAlpha(
          Math.min(1, 0.16 + active * 0.55 + (flash || 0) * 0.5 + 0.07 * Math.sin(((time || 0) / 220) + b.x * 0.01))
        );
      }
    } else if (kind === 'spinner') {
      const angle = rt ? rt.angle : 0;
      const squash = Math.max(0.1, Math.abs(Math.cos(angle)));
      this.parts.bar.setScale(squash, 1);
      this.parts.bar.setAlpha(0.55 + 0.45 * squash);
    } else if (kind === 'rollover') {
      const lit = rt ? rt.lit : false;
      if (this.parts.lit !== lit) {
        const art = makeRolloverTexture(this.scene, this.block.color ?? 0x9a6bff, lit);
        this.parts.img.setTexture(art.key);
        this.parts.lit = lit;
      }
    } else if (kind === 'light') {
      const blink = b.blink ?? 0;
      const base = blink > 0 ? 0.45 + 0.55 * (0.5 + 0.5 * Math.sin((time / 1000) * blink * Math.PI * 2)) : 1;
      this.parts.img.setAlpha(Math.min(1, base + flash * 0.6));
    }
  }

  destroy() {
    this.root.destroy(true);
  }
}
