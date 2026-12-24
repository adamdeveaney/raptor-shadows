// Hyperrealistic Continuous Seamless Sector Backdrops + Parallax Atmosphere Layer
// Loads stitched 540x1696 photorealistic top-down industrial worlds per sector
// with instant zero-flicker fallback while images decode and subtle high-altitude parallax clouds.

const MAP_W = 540;
const CLOUD_H = 1920;

const THEME_URLS = {
  coastal: new URL('../assets/bg_coastal.jpg?v=5', import.meta.url).href,
  jungle: new URL('../assets/bg_jungle.jpg?v=5', import.meta.url).href,
  alien: new URL('../assets/bg_alien.jpg?v=5', import.meta.url).href,
};

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pixelCircle(ctx, cx, cy, r, color) {
  ctx.fillStyle = color;
  const r2 = r * r;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (dx * dx + dy * dy <= r2) {
        ctx.fillRect(Math.round(cx + dx), Math.round(cy + dy), 1, 1);
      }
    }
  }
}

function buildFallbackGround(theme) {
  const c = makeCanvas(MAP_W, 960);
  const ctx = c.getContext('2d');
  ctx.fillStyle = theme === 'coastal' ? '#2c353d' : theme === 'jungle' ? '#243624' : '#161b26';
  ctx.fillRect(0, 0, MAP_W, 960);
  return c;
}

function buildCloudLayer(theme, seed) {
  const c = makeCanvas(MAP_W, CLOUD_H);
  const ctx = c.getContext('2d');
  const rng = makeRng(seed * 199 + 7);

  if (theme === 'alien') {
    for (let i = 0; i < 65; i++) {
      const x = Math.floor(rng() * MAP_W);
      const y = Math.floor(rng() * CLOUD_H);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(130,240,255,0.38)' : 'rgba(210,160,255,0.32)';
      ctx.fillRect(x, y, 2, 2);
    }
    return c;
  }

  // Subtle translucent high-altitude clouds so photoreal infrastructure stays crystal-clear
  const cloudCount = theme === 'jungle' ? 10 : 8;
  const baseCol = theme === 'jungle' ? 'rgba(220, 240, 228, 0.09)' : 'rgba(240, 248, 255, 0.10)';
  const hiCol = theme === 'jungle' ? 'rgba(242, 255, 245, 0.08)' : 'rgba(255, 255, 255, 0.09)';

  for (let i = 0; i < cloudCount; i++) {
    const cx = Math.floor(rng() * MAP_W);
    const cy = Math.floor(rng() * CLOUD_H);
    const puffs = 4 + Math.floor(rng() * 3);
    for (let p = 0; p < puffs; p++) {
      const ox = Math.round((rng() - 0.5) * 95);
      const oy = Math.round((rng() - 0.5) * 44);
      const r = 18 + Math.floor(rng() * 24);
      const drawAt = (wy) => {
        pixelCircle(ctx, cx + ox, wy + oy, r, baseCol);
        pixelCircle(ctx, cx + ox - 5, wy + oy - 5, Math.floor(r * 0.65), hiCol);
      };
      drawAt(cy);
      if (cy < 120) drawAt(cy + CLOUD_H);
      if (cy > CLOUD_H - 120) drawAt(cy - CLOUD_H);
    }
  }
  return c;
}

export class BackdropCache {
  constructor() {
    this.images = {};
    this.fallbacks = {};
    this.clouds = {};

    // Preload all 3 hyperrealistic sector backdrops immediately at startup
    for (const [theme, url] of Object.entries(THEME_URLS)) {
      this.fallbacks[theme] = buildFallbackGround(theme);
      this.clouds[theme] = buildCloudLayer(theme, theme.charCodeAt(0) * 13);

      const img = new Image();
      const bake = () => {
        if (!img.naturalWidth || this.images[theme]) return;
        const c = makeCanvas(img.naturalWidth, img.naturalHeight);
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        this.images[theme] = c;
      };
      img.onload = bake;
      img.decoding = 'async';
      img.src = url;
      if (img.complete && img.naturalWidth > 0) bake();
    }
  }

  get(theme) {
    const t = THEME_URLS[theme] ? theme : 'coastal';
    return {
      ground: this.images[t] || this.fallbacks[t],
      clouds: this.clouds[t],
    };
  }
}
