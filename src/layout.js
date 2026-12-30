// Shared screen layout: the HUD strip at the top, the playfield area, and an
// optional touch-control band (at the bottom in portrait, on the left in
// landscape, where the table is laid out sideways).

export const COARSE = window.matchMedia('(any-pointer: coarse)').matches;

const ORIENT_KEY = 'pinballMaker.orientation';

// 'h' for horizontal play (table turned sideways), 'v' for vertical play, or
// null to follow the device's own shape.
export function getOrientation() {
  try {
    const v = window.localStorage.getItem(ORIENT_KEY);
    return v === 'h' || v === 'v' ? v : null;
  } catch (e) {
    return null;
  }
}

export function setOrientation(v) {
  try {
    window.localStorage.setItem(ORIENT_KEY, v);
  } catch (e) {
    // storage unavailable: the choice lasts this session
  }
}

export function computeLayout(width, height, orientation = getOrientation()) {
  const landscape = orientation ? orientation === 'h' : width > height * 1.15;
  const coarse = COARSE;

  if (!landscape) {
    const hud = Math.round(Math.min(100, Math.max(74, height * 0.105)));
    const bandH = coarse ? Math.round(Math.min(150, Math.max(112, height * 0.17))) : 0;
    const area = { x: 0, y: hud, w: width, h: Math.max(160, height - hud - bandH) };
    return {
      width,
      height,
      coarse,
      landscape: false,
      hud: { x: 0, y: 0, w: width, h: hud },
      area,
      zoom: Math.min(area.w / 540, area.h / 1920),
      rotation: 0,
      band: coarse ? { x: 0, y: height - bandH, w: width, h: bandH } : null
    };
  }

  const hud = Math.round(Math.min(64, Math.max(52, height * 0.13)));
  const bandW = coarse ? Math.round(Math.min(132, Math.max(92, width * 0.15))) : 0;
  const area = { x: bandW, y: hud, w: width - bandW, h: Math.max(120, height - hud) };
  return {
    width,
    height,
    coarse,
    landscape: true,
    hud: { x: 0, y: 0, w: width, h: hud },
    area,
    zoom: Math.min(area.w / 1920, area.h / 540),
    rotation: Math.PI / 2,
    band: coarse ? { x: 0, y: hud, w: bandW, h: height - hud } : null
  };
}
