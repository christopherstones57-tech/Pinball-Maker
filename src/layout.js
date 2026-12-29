// Shared screen layout: the HUD strip at the top, the playfield area, and an
// optional touch-control band (at the bottom in portrait, on the left in
// landscape, where the table is laid out sideways).

export const COARSE = window.matchMedia('(any-pointer: coarse)').matches;

export function computeLayout(width, height) {
  const landscape = width > height * 1.15;
  const coarse = COARSE;

  if (!landscape) {
    const hud = Math.round(Math.min(84, Math.max(56, height * 0.085)));
    const bandH = coarse ? Math.round(Math.min(150, Math.max(112, height * 0.17))) : 0;
    const area = { x: 0, y: hud, w: width, h: Math.max(160, height - hud - bandH) };
    return {
      width,
      height,
      coarse,
      landscape: false,
      hud: { x: 0, y: 0, w: width, h: hud },
      area,
      zoom: Math.min(area.w / 540, area.h / 960),
      rotation: 0,
      band: coarse ? { x: 0, y: height - bandH, w: width, h: bandH } : null
    };
  }

  const hud = Math.round(Math.min(48, Math.max(36, height * 0.11)));
  const bandW = coarse ? Math.round(Math.min(132, Math.max(92, width * 0.15))) : 0;
  const area = { x: bandW, y: hud, w: width - bandW, h: Math.max(120, height - hud) };
  return {
    width,
    height,
    coarse,
    landscape: true,
    hud: { x: 0, y: 0, w: width, h: hud },
    area,
    zoom: Math.min(area.w / 960, area.h / 540),
    rotation: Math.PI / 2,
    band: coarse ? { x: 0, y: hud, w: bandW, h: height - hud } : null
  };
}
