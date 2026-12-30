// HD artwork for every selectable pinball, drawn in code at 2x and cached as
// textures keyed `ball-<id>`. Same 96 x 96 canvas and 11-unit radius as the
// original ball texture, so swapping a ball never changes its size.

const R = 11;
const C = 24;

function ballCanvas(scene, id, draw) {
  const key = `ball-${id}`;
  if (scene.textures.exists(key)) return key;
  const canvas = document.createElement('canvas');
  canvas.width = 96;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  draw(ctx);
  scene.textures.addCanvas(key, canvas);
  return key;
}

function sphere(ctx, stops) {
  const g = ctx.createRadialGradient(18, 17, 1, C, C, R + 1);
  for (const [o, col] of stops) g.addColorStop(o, col);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(C, C, R, 0, Math.PI * 2);
  ctx.fill();
}

function gloss(ctx, alpha = 0.92) {
  ctx.fillStyle = `rgba(255,255,255,${alpha})`;
  ctx.beginPath();
  ctx.ellipse(18.5, 15.5, 2.6, 1.8, -0.6, 0, Math.PI * 2);
  ctx.fill();
}

function rimLight(ctx, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.arc(C, C, R - 0.7, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();
}

export function makeBallTextures(scene) {
  ballCanvas(scene, 'steel', (ctx) => {
    sphere(ctx, [
      [0, '#ffffff'],
      [0.25, '#e8f4ff'],
      [0.55, '#9fb4d8'],
      [0.85, '#4a5a7e'],
      [1, '#1b2238']
    ]);
    rimLight(ctx, 'rgba(160,220,255,0.8)');
    gloss(ctx);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.arc(28, 30, 0.9, 0, Math.PI * 2);
    ctx.fill();
  });

  ballCanvas(scene, 'chrome', (ctx) => {
    sphere(ctx, [
      [0, '#ffffff'],
      [0.22, '#f6fcff'],
      [0.5, '#b9cbe6'],
      [0.8, '#64749b'],
      [1, '#202742']
    ]);
    ctx.save();
    ctx.beginPath();
    ctx.arc(C, C, R - 0.5, 0, Math.PI * 2);
    ctx.clip();
    // horizon reflection band across the lower half
    ctx.fillStyle = 'rgba(12,22,54,0.5)';
    ctx.fillRect(8, 25, 32, 12);
    ctx.fillStyle = 'rgba(210,245,255,0.55)';
    ctx.fillRect(13, 20, 5, 14);
    ctx.restore();
    rimLight(ctx, 'rgba(230,250,255,0.95)');
    gloss(ctx);
  });

  ballCanvas(scene, 'neon', (ctx) => {
    const halo = ctx.createRadialGradient(C, C, R * 0.6, C, C, 23);
    halo.addColorStop(0, 'rgba(83,255,225,0.55)');
    halo.addColorStop(0.55, 'rgba(255,63,180,0.25)');
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, 48, 48);
    sphere(ctx, [
      [0, '#ffffff'],
      [0.22, '#c8fff7'],
      [0.55, '#2ee6ff'],
      [0.82, '#7a3bd0'],
      [1, '#150b38']
    ]);
    ctx.strokeStyle = 'rgba(200,255,250,0.9)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(C, C, R - 1.1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath();
    ctx.arc(C, C, 2.6, 0, Math.PI * 2);
    ctx.fill();
    gloss(ctx);
  });

  ballCanvas(scene, 'gold', (ctx) => {
    sphere(ctx, [
      [0, '#fffbe0'],
      [0.28, '#ffe27a'],
      [0.62, '#e0a024'],
      [0.88, '#8a5a0a'],
      [1, '#3c2402']
    ]);
    ctx.strokeStyle = 'rgba(255,237,170,0.85)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(C, C, R * 0.62, 0, Math.PI * 2);
    ctx.stroke();
    rimLight(ctx, 'rgba(255,220,120,0.85)');
    gloss(ctx);
  });

  ballCanvas(scene, 'rubber', (ctx) => {
    sphere(ctx, [
      [0, '#ffc0c7'],
      [0.35, '#ff6a7d'],
      [0.72, '#c22e49'],
      [1, '#470b1d']
    ]);
    ctx.strokeStyle = 'rgba(90,10,30,0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(C, C, R - 1.3, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(C, C - 2.5, 6.8, 2.6, 0, 0, Math.PI * 2);
    ctx.stroke();
    rimLight(ctx, 'rgba(255,180,190,0.7)');
    gloss(ctx, 0.75);
  });

  ballCanvas(scene, 'iron', (ctx) => {
    sphere(ctx, [
      [0, '#eef2fb'],
      [0.25, '#a9b4c9'],
      [0.58, '#596377'],
      [0.86, '#262c3a'],
      [1, '#0c0f16']
    ]);
    ctx.save();
    ctx.beginPath();
    ctx.arc(C, C, R, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    for (const [x, y, r] of [[16, 24, 1.1], [22, 29, 0.8], [27, 21, 0.9], [19, 31, 0.7], [29, 27, 1]]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(150,165,195,0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(C, C, R - 0.8, 0, Math.PI * 2);
    ctx.stroke();
    gloss(ctx, 0.7);
  });

  ballCanvas(scene, 'comet', (ctx) => {
    const halo = ctx.createRadialGradient(C, C, R * 0.55, C, C, 23);
    halo.addColorStop(0, 'rgba(255,165,61,0.55)');
    halo.addColorStop(0.6, 'rgba(255,90,40,0.18)');
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, 48, 48);
    sphere(ctx, [
      [0, '#fff8d6'],
      [0.22, '#ffc15a'],
      [0.5, '#ff6a3d'],
      [0.78, '#6a38d8'],
      [1, '#160b41']
    ]);
    ctx.strokeStyle = 'rgba(255,244,200,0.9)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(C, C, R * 0.6, Math.PI * 0.7, Math.PI * 1.7);
    ctx.stroke();
    gloss(ctx);
  });

  ballCanvas(scene, 'rainbow', (ctx) => {
    ctx.save();
    ctx.beginPath();
    ctx.arc(C, C, R, 0, Math.PI * 2);
    ctx.clip();
    const g = ctx.createLinearGradient(12, 12, 36, 36);
    g.addColorStop(0, '#ff3b5c');
    g.addColorStop(0.18, '#ff9d2e');
    g.addColorStop(0.36, '#ffe53b');
    g.addColorStop(0.54, '#4dff88');
    g.addColorStop(0.72, '#2ee6ff');
    g.addColorStop(0.88, '#5a7bff');
    g.addColorStop(1, '#c04dff');
    ctx.fillStyle = g;
    ctx.fillRect(10, 10, 28, 28);
    const shade = ctx.createRadialGradient(18, 16, 1, C, C, R + 1);
    shade.addColorStop(0, 'rgba(255,255,255,0.85)');
    shade.addColorStop(0.45, 'rgba(255,255,255,0.12)');
    shade.addColorStop(1, 'rgba(8,6,30,0.55)');
    ctx.fillStyle = shade;
    ctx.fillRect(10, 10, 28, 28);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(C, C, R - 0.7, 0, Math.PI * 2);
    ctx.stroke();
    gloss(ctx);
  });
}
