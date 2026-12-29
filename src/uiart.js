// Neon UI textures: additive glow sprites and the on-screen control buttons.

function addCanvas(scene, key, w, h, draw) {
  if (scene.textures.exists(key)) return;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  scene.textures.addCanvas(key, canvas);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
  ctx.closePath();
}

export function makeGlowTextures(scene) {
  addCanvas(scene, 'glow-white', 128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.3, 'rgba(255,255,255,0.6)');
    g.addColorStop(0.65, 'rgba(255,255,255,0.16)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
}

// Circle button: design 120 x 120 units (texture 240 x 240), ring radius 46.
// At image scale 1 the visible ring radius is 92 px, so scale = R / 92.
export const CIRCLE_BTN_RING_PX = 92;
export const JOY_STICK_RING = 88 / 240;

// Virtual joystick: a neon base ring with a glowing knob puck on top.
export function makeJoystickTextures(scene) {
  addCanvas(scene, 'ui-joystick-base', 240, 240, (ctx) => {
    ctx.scale(2, 2);
    const cx = 60;
    const cy = 60;
    const R = 44;

    const dish = ctx.createRadialGradient(cx, cy, 6, cx, cy, R);
    dish.addColorStop(0, '#171c48');
    dish.addColorStop(0.75, '#0e1238');
    dish.addColorStop(1, '#070a20');
    ctx.fillStyle = dish;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.shadowColor = '#2ee6ff';
    ctx.shadowBlur = 8;
    ctx.strokeStyle = '#2ee6ff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, R - 6, 0, Math.PI * 2);
    ctx.stroke();

    // direction ticks: left, right, up
    ctx.strokeStyle = 'rgba(143,162,255,0.85)';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1]]) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * (R - 16), cy + dy * (R - 16));
      ctx.lineTo(cx + dx * (R - 8), cy + dy * (R - 8));
      ctx.stroke();
    }
  });

  addCanvas(scene, 'ui-joystick-knob', 240, 240, (ctx) => {
    ctx.scale(2, 2);
    const cx = 60;
    const cy = 60;
    const R = 24;

    ctx.save();
    ctx.shadowColor = '#9a6bff';
    ctx.shadowBlur = 10;
    const puck = ctx.createRadialGradient(cx - 6, cy - 8, 2, cx, cy, R);
    puck.addColorStop(0, '#e9e2ff');
    puck.addColorStop(0.45, '#9a6bff');
    puck.addColorStop(1, '#241a5c');
    ctx.fillStyle = puck;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(cx, cy, R - 1, 0, Math.PI * 2);
    ctx.stroke();
  });
}

export function makeCircleButton(scene, key, color, hot) {
  addCanvas(scene, key, 240, 240, (ctx) => {
    ctx.scale(2, 2);
    const cx = 60;
    const cy = 60;
    const R = 46;

    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 8;
    ctx.strokeStyle = color;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    const body = ctx.createRadialGradient(cx - 10, cy - 14, 4, cx, cy, R);
    body.addColorStop(0, '#2a3170');
    body.addColorStop(0.65, '#121740');
    body.addColorStop(1, '#070a20');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, R - 4.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = hot;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(cx, cy, R - 12, Math.PI * 1.12, Math.PI * 1.62);
    ctx.stroke();
    ctx.globalAlpha = 1;
  });
}

// Pill button: design w x h units (texture 2x). At image scale 1 it is 2w px
// wide, so scale = targetWidthPx / (2 * w).
export function makePillButton(scene, key, w, h, color, color2) {
  addCanvas(scene, key, w * 2, h * 2, (ctx) => {
    ctx.scale(2, 2);
    const r = h / 2;

    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 8;
    const rim = ctx.createLinearGradient(0, 0, w, 0);
    rim.addColorStop(0, color);
    rim.addColorStop(1, color2);
    ctx.fillStyle = rim;
    roundRect(ctx, 3, 3, w - 6, h - 6, r - 3);
    ctx.fill();
    ctx.restore();

    const body = ctx.createLinearGradient(0, 0, 0, h);
    body.addColorStop(0, '#241c5c');
    body.addColorStop(1, '#080a20');
    ctx.fillStyle = body;
    roundRect(ctx, 5, 5, w - 10, h - 10, r - 5);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1.6;
    roundRect(ctx, 8, 8, w - 16, h - 16, r - 8);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(r + 4, 15);
    ctx.lineTo(w - r - 4, 15);
    ctx.stroke();
  });
}

// Square chip button for toolbars: 64 x 64 design units (texture 128 x 128).
export function makeChip(scene, key, rim1, rim2) {
  addCanvas(scene, key, 128, 128, (ctx) => {
    ctx.scale(2, 2);
    const W = 64;
    const H = 64;
    const r = 15;

    ctx.save();
    ctx.shadowColor = rim1;
    ctx.shadowBlur = 6;
    const rim = ctx.createLinearGradient(0, 0, W, H);
    rim.addColorStop(0, rim1);
    rim.addColorStop(1, rim2);
    ctx.fillStyle = rim;
    roundRect(ctx, 3, 3, W - 6, H - 6, r - 3);
    ctx.fill();
    ctx.restore();

    const body = ctx.createLinearGradient(0, 0, 0, H);
    body.addColorStop(0, '#2a2470');
    body.addColorStop(1, '#0a0c26');
    ctx.fillStyle = body;
    roundRect(ctx, 6, 6, W - 12, H - 12, r - 5);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 1.2;
    roundRect(ctx, 9, 9, W - 18, H - 18, r - 7);
    ctx.stroke();
  });
}

export function makeUiTextures(scene) {
  makeGlowTextures(scene);
  makeJoystickTextures(scene);
  makeCircleButton(scene, 'ui-btn-left', '#2ee6ff', '#d6fbff');
  makeCircleButton(scene, 'ui-btn-right', '#ff3fb4', '#ffd1ee');
  makePillButton(scene, 'ui-btn-launch', 120, 60, '#ffb31f', '#ff7a1f');
  makePillButton(scene, 'ui-btn-restart', 240, 72, '#ff3fb4', '#ffb31f');
  makeChip(scene, 'ui-chip', '#2ee6ff', '#9a6bff');
  makeChip(scene, 'ui-chip-hot', '#ff3fb4', '#ffb31f');
}
