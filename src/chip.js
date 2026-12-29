// Icon chip button used by the editor toolbars. A chip background plus a
// Lucide icon, with a hit area matched to the chip and press feedback.

export function makeChipButton(scene, { icon, size = 46, hot = false, tint = 0xffffff, onTap, depth = 500 }) {
  const chip = scene.add.image(0, 0, hot ? 'ui-chip-hot' : 'ui-chip').setDepth(depth);
  const ic = scene.add.image(0, 0, `icon-${icon}`).setDepth(depth + 1).setTint(tint);
  const container = scene.add.container(0, 0, [chip, ic]).setDepth(depth);

  const resize = (s) => {
    container.setSize(s, s);
    chip.setDisplaySize(s, s);
    ic.setDisplaySize(s * 0.56, s * 0.56);
  };
  resize(size);

  const zone = scene.add.zone(0, 0, size, size).setDepth(depth + 2);
  container.add(zone);
  zone.setInteractive({ useHandCursor: true });

  const press = () => container.setScale(0.92);
  const release = () => container.setScale(1);
  zone.on('pointerdown', () => press());
  zone.on('pointerup', () => {
    release();
    if (onTap) onTap();
  });
  zone.on('pointerout', () => release());

  return {
    container,
    chip,
    icon: ic,
    zone,
    depth,
    setPos(x, y) {
      container.setPosition(x, y);
      return this;
    },
    setSize(s) {
      resize(s);
      zone.setSize(s, s);
      zone.input.hitArea.setSize(s, s);
      return this;
    },
    setIcon(name) {
      ic.setTexture(`icon-${name}`);
      return this;
    },
    setTint(color) {
      ic.setTint(color);
      return this;
    },
    setHot(isHot) {
      chip.setTexture(isHot ? 'ui-chip-hot' : 'ui-chip');
      return this;
    },
    setActive(isOn) {
      container.setAlpha(isOn ? 1 : 0.45);
      return this;
    }
  };
}
