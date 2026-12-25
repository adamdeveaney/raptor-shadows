// 2x Super-VGA + Hyperrealistic HD Sprite Atlas Loader, Icons & UI Texture Synthesizer
// Loads assets/sprites_hd.png (29 hyperrealistic transparent VFX models) seamlessly over instant fallbacks

import { HD_ATLAS_RECTS } from './atlas_data.js';
import { UI_ICON_RECTS } from './ui_atlas_data.js';

const HD_ATLAS_URL = new URL('../assets/sprites_hd.png?v=6', import.meta.url).href;
const UI_ICONS_URL = new URL('../assets/ui_icons_hd.jpg?v=7', import.meta.url).href;
const UI_BAY_URL = new URL('../assets/ui_hangar_bay.jpg?v=7', import.meta.url).href;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function px(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

// Crisp pixel-level ordered dithering (classic 1994 VGA look)
function ditherRect(ctx, x, y, w, h, colA, colB, density = 0.5) {
  const x0 = Math.round(x);
  const y0 = Math.round(y);
  const rw = Math.round(w);
  const rh = Math.round(h);
  ctx.fillStyle = colA;
  ctx.fillRect(x0, y0, rw, rh);
  ctx.fillStyle = colB;
  const bayer = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5],
  ];
  const threshold = density * 16;
  for (let py = 0; py < rh; py++) {
    for (let px0 = 0; px0 < rw; px0++) {
      if (bayer[(y0 + py) & 3][(x0 + px0) & 3] < threshold) {
        ctx.fillRect(x0 + px0, y0 + py, 1, 1);
      }
    }
  }
}

// Crisp riveted beveled armor plate
function metalPlate(ctx, x, y, w, h, hi, mid, dark, outline = '#121821', rivets = true) {
  const rx = Math.round(x);
  const ry = Math.round(y);
  const rw = Math.round(w);
  const rh = Math.round(h);
  if (outline) {
    ctx.fillStyle = outline;
    ctx.fillRect(rx - 1, ry - 1, rw + 2, rh + 2);
  }
  ctx.fillStyle = mid;
  ctx.fillRect(rx, ry, rw, rh);
  // Top & left specular bevel
  ctx.fillStyle = hi;
  ctx.fillRect(rx, ry, rw, 2);
  ctx.fillRect(rx, ry, 2, rh);
  // Bottom & right deep bevel
  ctx.fillStyle = dark;
  ctx.fillRect(rx, ry + rh - 2, rw, 2);
  ctx.fillRect(rx + rw - 2, ry, 2, rh);
  // Subtle metallic sheen gradient strip
  if (rw > 8 && rh > 8) {
    ditherRect(ctx, rx + 2, ry + 2, rw - 4, Math.min(4, Math.floor(rh / 3)), mid, hi, 0.28);
    ditherRect(ctx, rx + 2, ry + rh - Math.min(5, Math.floor(rh / 3)) - 2, rw - 4, Math.min(4, Math.floor(rh / 3)), mid, dark, 0.35);
  }
  if (rivets && rw >= 10 && rh >= 10) {
    const pts = [
      [rx + 3, ry + 3],
      [rx + rw - 5, ry + 3],
      [rx + 3, ry + rh - 5],
      [rx + rw - 5, ry + rh - 5],
    ];
    for (const [bx, by] of pts) {
      ctx.fillStyle = dark;
      ctx.fillRect(bx, by, 2, 2);
      ctx.fillStyle = hi;
      ctx.fillRect(bx, by, 1, 1);
    }
  }
}

// Crisp integer-rasterized pixel circle (zero anti-aliasing)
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

function pixelEllipse(ctx, cx, cy, rx, ry, color) {
  ctx.fillStyle = color;
  for (let dy = -ry; dy <= ry; dy++) {
    for (let dx = -rx; dx <= rx; dx++) {
      if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1.0) {
        ctx.fillRect(Math.round(cx + dx), Math.round(cy + dy), 1, 1);
      }
    }
  }
}

// Symmetric shaded pixel hull helper (draws horizontal scanlines from center with metallic left-lit shading)
function drawSweptBand(ctx, cx, yStart, yEnd, halfWStart, halfWEnd, pal, shift = 0, bankL = 1, bankR = 1) {
  const rows = yEnd - yStart;
  for (let i = 0; i <= rows; i++) {
    const t = rows === 0 ? 0 : i / rows;
    const hw = halfWStart + (halfWEnd - halfWStart) * t;
    const lw = Math.max(1, Math.round(hw * bankL));
    const rw = Math.max(1, Math.round(hw * bankR));
    const y = Math.round(yStart + i);
    const x0 = Math.round(cx - lw + shift);
    const x1 = Math.round(cx + rw + shift);
    // Dark outline
    px(ctx, x0 - 1, y, 1, 1, pal.out);
    px(ctx, x1, y, 1, 1, pal.out);
    // Left lit metallic gradient
    const leftSpan = x1 - x0;
    for (let dx = 0; dx < leftSpan; dx++) {
      const u = dx / Math.max(1, leftSpan - 1);
      let col = pal.mid;
      if (u < 0.14) col = pal.hi;
      else if (u < 0.36) col = ((dx + y) & 1) ? pal.hi : pal.mid;
      else if (u < 0.62) col = pal.mid;
      else if (u < 0.82) col = ((dx + y) & 1) ? pal.mid : pal.dark;
      else col = pal.dark;
      ctx.fillStyle = col;
      ctx.fillRect(x0 + dx, y, 1, 1);
    }
  }
}

function makeShadow(src) {
  const c = makeCanvas(src.width, src.height);
  const ctx = c.getContext('2d');
  ctx.drawImage(src, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.44)';
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

function makeFlash(src) {
  const c = makeCanvas(src.width, src.height);
  const ctx = c.getContext('2d');
  ctx.drawImage(src, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

// === 2x HI-BIT RAPTOR PLAYER FIGHTER (64 x 72, 5 banking frames) ===
function buildRaptorFrame(bank) {
  const w = 64;
  const h = 72;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const cx = 32;
  const shift = bank * 1.4;
  const bankL = bank < 0 ? 1 - Math.abs(bank) * 0.14 : 1 - Math.abs(bank) * 0.04;
  const bankR = bank > 0 ? 1 - Math.abs(bank) * 0.14 : 1 - Math.abs(bank) * 0.04;

  const steel = { out: '#101721', hi: '#eef6ff', mid: '#9bb3cc', dark: '#4d637d' };
  const wingPal = { out: '#101721', hi: '#d4e3f2', mid: '#7d94ad', dark: '#384a5e' };
  const tailPal = { out: '#101721', hi: '#b5c8dc', mid: '#637891', dark: '#2d3c4d' };

  // Forward canard intakes
  drawSweptBand(ctx, cx, 19, 27, 4, 11, tailPal, shift * 0.4, bankL, bankR);

  // Main swept Raptor wings (classic sharp mercenary silhouette)
  drawSweptBand(ctx, cx, 26, 48, 7, 28, wingPal, shift * 0.25, bankL, bankR);
  // Trailing wing notch cut
  drawSweptBand(ctx, cx, 49, 53, 27, 21, tailPal, shift * 0.25, bankL, bankR);

  // Panel lines & crimson squadron stripes on wings
  const lwTip = Math.round(25 * bankL);
  const rwTip = Math.round(25 * bankR);
  // Leading edge bright titanium glint
  for (let i = 0; i < 20; i++) {
    const t = i / 20;
    px(ctx, cx - (7 + t * 20) * bankL + shift * 0.25, 27 + i, 2, 1, '#f4f9ff');
  }
  // Wing panel seams
  px(ctx, cx - Math.round(14 * bankL), 34, 1, 16, '#2b394a');
  px(ctx, cx + Math.round(14 * bankR), 34, 1, 16, '#232f3d');
  px(ctx, cx - Math.round(20 * bankL), 40, Math.round(14 * bankL), 1, '#314254');
  px(ctx, cx + Math.round(6 * bankR), 40, Math.round(14 * bankR), 1, '#263445');

  // Mercenary red stripes + hardpoint missile rails
  px(ctx, cx - Math.round(17 * bankL), 37, 4, 13, '#d93829');
  px(ctx, cx - Math.round(17 * bankL), 37, 1, 13, '#ff7766');
  px(ctx, cx + Math.round(13 * bankR), 37, 4, 13, '#b5291d');
  px(ctx, cx + Math.round(13 * bankR), 37, 1, 13, '#e85546');

  // Wingtip weapon pods & nav lights (red port, green starboard)
  px(ctx, cx - lwTip - 2, 41, 3, 13, '#334254');
  px(ctx, cx - lwTip - 1, 40, 1, 3, '#ff3344');
  px(ctx, cx + rwTip - 1, 41, 3, 13, '#283545');
  px(ctx, cx + rwTip, 40, 1, 3, '#33ff88');

  // Rear horizontal elevators
  drawSweptBand(ctx, cx, 53, 62, 7, 16, tailPal, shift * 0.2, bankL, bankR);

  // Sculpted central fuselage nose -> tail
  drawSweptBand(ctx, cx, 4, 18, 1, 6, steel, shift * 0.5, 1, 1);
  drawSweptBand(ctx, cx, 19, 57, 6, 7, steel, shift * 0.35, 1, 1);
  // Fuselage panel seams & vents
  px(ctx, cx - 5 + shift * 0.35, 36, 10, 1, '#2b394a');
  px(ctx, cx - 5 + shift * 0.35, 48, 10, 1, '#2b394a');
  px(ctx, cx - 3 + shift * 0.35, 39, 2, 6, '#233040');
  px(ctx, cx + 1 + shift * 0.35, 39, 2, 6, '#233040');
  // Dorsal spine highlight
  px(ctx, cx - 1 + shift * 0.4, 7, 2, 48, '#f0f7ff');

  // Detailed 3-tone curved glass cockpit canopy
  const ccx = Math.round(cx + shift * 0.55);
  pixelEllipse(ctx, ccx, 26, 4, 10, '#102233');
  pixelEllipse(ctx, ccx, 26, 3, 8, '#1775a8');
  pixelEllipse(ctx, ccx - 1, 25, 2, 6, '#4beeff');
  px(ctx, ccx - 1, 20, 1, 5, '#ffffff');
  px(ctx, ccx - 2, 23, 5, 1, '#18344d'); // canopy frame rib

  // Twin canted vertical tail fins
  px(ctx, cx - 9 + shift * 0.4, 48, 3, 15, '#101721');
  px(ctx, cx - 8 + shift * 0.4, 49, 2, 13, '#d0e2f5');
  px(ctx, cx - 7 + shift * 0.4, 49, 1, 13, '#6e849e');

  px(ctx, cx + 6 + shift * 0.4, 48, 3, 15, '#101721');
  px(ctx, cx + 6 + shift * 0.4, 49, 2, 13, '#8da4bd');
  px(ctx, cx + 7 + shift * 0.4, 49, 1, 13, '#3b4e63');

  // Twin metallic afterburner exhaust bells
  for (const ox of [-5, 1]) {
    px(ctx, cx + ox, 58, 4, 6, '#141920');
    px(ctx, cx + ox + 1, 59, 2, 4, '#5e473b');
    px(ctx, cx + ox + 1, 62, 2, 2, '#ff8822');
  }

  return c;
}

// === 2x HI-BIT ENEMY, BUILDING & BOSS SPRITES ===
function buildEnemySprite(id) {
  const steel = { out: '#10161f', hi: '#dce8f5', mid: '#7d91a8', dark: '#3c4b5e' };
  const olive = { out: '#121710', hi: '#c7d9a3', mid: '#778c56', dark: '#3e4d2c' };
  const navy = { out: '#0e1624', hi: '#b8d7f5', mid: '#5982ad', dark: '#2a4666' };
  const bronze = { out: '#1a120d', hi: '#d9bfa8', mid: '#8c725e', dark: '#4a3a2f' };
  const obsidian = { out: '#0c0a14', hi: '#8c7aa8', mid: '#483b63', dark: '#211933' };
  const alien = { out: '#09171a', hi: '#9cf0ed', mid: '#448f94', dark: '#1e4a52' };
  const wraith = { out: '#14091f', hi: '#d99cff', mid: '#743fa6', dark: '#391a59' };

  switch (id) {
    case 'scout_jet': {
      const c = makeCanvas(40, 40);
      const ctx = c.getContext('2d');
      // Nose points DOWN
      drawSweptBand(ctx, 20, 4, 11, 8, 5, olive);
      drawSweptBand(ctx, 20, 11, 21, 17, 7, olive);
      drawSweptBand(ctx, 20, 8, 35, 4, 2, olive);
      px(ctx, 19, 31, 2, 7, '#e8483c');
      // Red stripes
      px(ctx, 8, 12, 3, 6, '#d93829');
      px(ctx, 29, 12, 3, 6, '#a3261b');
      // Cockpit
      pixelEllipse(ctx, 20, 22, 3, 5, '#3b240c');
      pixelEllipse(ctx, 20, 22, 2, 4, '#ffbb33');
      px(ctx, 19, 20, 1, 2, '#fff9cc');
      // Rear exhaust
      px(ctx, 18, 2, 4, 3, '#ff6622');
      px(ctx, 19, 2, 2, 2, '#fff099');
      return c;
    }

    case 'interceptor': {
      const c = makeCanvas(44, 44);
      const ctx = c.getContext('2d');
      drawSweptBand(ctx, 22, 6, 26, 20, 4, navy);
      drawSweptBand(ctx, 22, 5, 38, 5, 2, steel);
      px(ctx, 21, 35, 2, 6, '#ff3d4d');
      // Wingtip fins
      px(ctx, 6, 7, 3, 14, '#d93829');
      px(ctx, 35, 7, 3, 14, '#962218');
      // Cockpit
      pixelEllipse(ctx, 22, 23, 3, 6, '#261408');
      pixelEllipse(ctx, 22, 23, 2, 5, '#ff9922');
      px(ctx, 21, 21, 1, 3, '#fff5b8');
      // Twin jets
      px(ctx, 17, 3, 3, 3, '#3ee6ff');
      px(ctx, 24, 3, 3, 3, '#3ee6ff');
      return c;
    }

    case 'heavy_fighter': {
      const c = makeCanvas(52, 48);
      const ctx = c.getContext('2d');
      // Broad armored wing
      drawSweptBand(ctx, 26, 11, 24, 23, 20, steel);
      // Twin booms
      metalPlate(ctx, 7, 8, 9, 32, '#c5d6e8', '#798b9e', '#384654', '#10161f', true);
      metalPlate(ctx, 36, 8, 9, 32, '#a8b9cc', '#607182', '#2c3845', '#10161f', true);
      // Center armored pod
      drawSweptBand(ctx, 26, 10, 39, 7, 5, steel);
      // Boom cannons
      px(ctx, 10, 39, 3, 6, '#26303b');
      px(ctx, 11, 43, 1, 3, '#ff6622');
      px(ctx, 39, 39, 3, 6, '#26303b');
      px(ctx, 40, 43, 1, 3, '#ff6622');
      // Cockpit
      pixelEllipse(ctx, 26, 26, 4, 6, '#2e1010');
      pixelEllipse(ctx, 26, 26, 3, 5, '#ff4433');
      px(ctx, 25, 24, 1, 3, '#ffd98c');
      return c;
    }

    case 'gunship': {
      const c = makeCanvas(60, 56);
      const ctx = c.getContext('2d');
      // Stub weapon wings
      metalPlate(ctx, 4, 18, 52, 14, '#aec29d', '#68785d', '#35402f', '#101610', true);
      // Armored fuselage
      drawSweptBand(ctx, 30, 6, 49, 11, 8, olive);
      // Side rocket pods
      metalPlate(ctx, 6, 26, 9, 17, '#99a8b8', '#525f6e', '#262e38', '#0e131a', false);
      metalPlate(ctx, 45, 26, 9, 17, '#8493a3', '#434f5c', '#1e262e', '#0e131a', false);
      px(ctx, 8, 43, 5, 4, '#d93829');
      px(ctx, 47, 43, 5, 4, '#d93829');
      // Rotor hub & blades
      pixelCircle(ctx, 30, 22, 6, '#2b3328');
      pixelCircle(ctx, 30, 22, 3, '#9fb094');
      px(ctx, 12, 21, 36, 2, 'rgba(220,235,215,0.45)');
      px(ctx, 29, 8, 2, 28, 'rgba(220,235,215,0.35)');
      // Glazed cockpit nose
      pixelEllipse(ctx, 30, 38, 6, 7, '#26180a');
      pixelEllipse(ctx, 30, 38, 4, 5, '#ff9f29');
      px(ctx, 28, 35, 2, 3, '#fff7c2');
      return c;
    }

    case 'bomber': {
      const c = makeCanvas(68, 60);
      const ctx = c.getContext('2d');
      drawSweptBand(ctx, 34, 14, 34, 31, 26, bronze);
      drawSweptBand(ctx, 34, 6, 16, 16, 11, bronze);
      drawSweptBand(ctx, 34, 5, 55, 10, 7, bronze);
      // 4 engine nacelles
      for (const ex of [10, 19, 43, 52]) {
        metalPlate(ctx, ex, 28, 6, 16, '#c2ad9d', '#6e5c4f', '#362c25', '#17120e', false);
        px(ctx, ex + 1, 25, 4, 3, '#ff6e24');
      }
      // Cockpit window band
      px(ctx, 27, 42, 14, 6, '#142a3d');
      px(ctx, 28, 43, 12, 4, '#3ee6ff');
      px(ctx, 29, 43, 4, 2, '#e6fdff');
      // Dorsal turret dome
      pixelCircle(ctx, 34, 24, 6, '#40342b');
      pixelCircle(ctx, 34, 24, 4, '#a69181');
      px(ctx, 33, 17, 2, 6, '#241c17');
      return c;
    }

    case 'stealth_drone': {
      const c = makeCanvas(40, 40);
      const ctx = c.getContext('2d');
      drawSweptBand(ctx, 20, 7, 28, 18, 2, obsidian);
      // Faceted chevron highlights
      px(ctx, 9, 11, 10, 2, '#9982c2');
      px(ctx, 21, 11, 10, 2, '#624f85');
      // Glowing purple vents & crimson eye
      px(ctx, 11, 15, 4, 4, '#c866ff');
      px(ctx, 25, 15, 4, 4, '#c866ff');
      pixelEllipse(ctx, 20, 21, 3, 5, '#ff2655');
      px(ctx, 19, 19, 2, 2, '#ffd6e0');
      return c;
    }

    case 'laser_corvette': {
      const c = makeCanvas(60, 56);
      const ctx = c.getContext('2d');
      drawSweptBand(ctx, 30, 10, 32, 25, 16, navy);
      drawSweptBand(ctx, 30, 5, 44, 11, 9, steel);
      // Twin laser emitter prongs
      metalPlate(ctx, 15, 30, 8, 22, '#d6e6f7', '#7b94b0', '#384a5e', '#0d141f', true);
      metalPlate(ctx, 37, 30, 8, 22, '#bdd0e3', '#617994', '#2a394a', '#0d141f', true);
      px(ctx, 17, 48, 4, 6, '#ff2a55');
      px(ctx, 18, 49, 2, 4, '#ffd9e0');
      px(ctx, 39, 48, 4, 6, '#ff2a55');
      px(ctx, 40, 49, 2, 4, '#ffd9e0');
      // Energy bridge
      pixelEllipse(ctx, 30, 24, 5, 8, '#102d42');
      pixelEllipse(ctx, 30, 24, 3, 6, '#3ee6ff');
      px(ctx, 29, 21, 1, 3, '#ffffff');
      return c;
    }

    case 'alien_striker': {
      const c = makeCanvas(48, 48);
      const ctx = c.getContext('2d');
      // Swept crescent blades
      drawSweptBand(ctx, 24, 10, 26, 21, 12, alien);
      metalPlate(ctx, 4, 19, 9, 24, '#8de8e3', '#3b8287', '#1a4247', '#08171a', false);
      metalPlate(ctx, 35, 19, 9, 24, '#6ec9c4', '#2e6b70', '#133338', '#08171a', false);
      drawSweptBand(ctx, 24, 6, 36, 9, 6, alien);
      // Glowing emerald bio-core
      pixelCircle(ctx, 24, 24, 6, '#0d3d29');
      pixelCircle(ctx, 24, 24, 4, '#33ff99');
      pixelCircle(ctx, 23, 23, 2, '#e6fff2');
      return c;
    }

    case 'plasma_wraith': {
      const c = makeCanvas(64, 56);
      const ctx = c.getContext('2d');
      drawSweptBand(ctx, 32, 10, 32, 29, 17, wraith);
      metalPlate(ctx, 4, 24, 11, 25, '#c485f0', '#633391', '#2c1347', '#12071f', false);
      metalPlate(ctx, 49, 24, 11, 25, '#a869d4', '#4e2478', '#220d38', '#12071f', false);
      drawSweptBand(ctx, 32, 4, 46, 12, 8, wraith);
      // Cyan energy veins
      px(ctx, 15, 22, 34, 2, '#3ee6ff');
      px(ctx, 7, 45, 5, 5, '#3ee6ff');
      px(ctx, 52, 45, 5, 5, '#3ee6ff');
      // Pulsing core
      pixelEllipse(ctx, 32, 25, 6, 10, '#36104f');
      pixelEllipse(ctx, 32, 25, 4, 7, '#e066ff');
      pixelEllipse(ctx, 31, 24, 2, 4, '#ffffff');
      return c;
    }

    // === GROUND & SEA UNITS ===
    case 'tank': {
      const c = makeCanvas(40, 44);
      const ctx = c.getContext('2d');
      // Cast shadow
      px(ctx, 6, 6, 32, 36, 'rgba(0,0,0,0.35)');
      // Heavy treads with links
      px(ctx, 4, 4, 8, 36, '#1a1c18');
      px(ctx, 28, 4, 8, 36, '#1a1c18');
      for (let y = 6; y < 38; y += 4) {
        px(ctx, 5, y, 6, 2, '#494f43');
        px(ctx, 29, y, 6, 2, '#3c4237');
      }
      // Hull armor
      metalPlate(ctx, 11, 6, 18, 32, '#9eb37f', '#60734a', '#354028', '#151a11', true);
      // Turret & gun barrel
      metalPlate(ctx, 12, 13, 16, 15, '#b6cc95', '#768c5c', '#424f32', '#151a11', false);
      pixelCircle(ctx, 19, 19, 3, '#4c5c3b');
      px(ctx, 18, 28, 4, 14, '#242b1d');
      px(ctx, 19, 28, 1, 13, '#7b8c68');
      px(ctx, 17, 40, 6, 3, '#181c14'); // muzzle brake
      return c;
    }

    case 'missile_truck': {
      const c = makeCanvas(44, 48);
      const ctx = c.getContext('2d');
      px(ctx, 9, 6, 30, 40, 'rgba(0,0,0,0.35)');
      // 6 wheels
      for (const wy of [8, 22, 34]) {
        px(ctx, 5, wy, 4, 8, '#1a1d1c');
        px(ctx, 35, wy, 4, 8, '#1a1d1c');
      }
      metalPlate(ctx, 9, 4, 26, 40, '#96a38e', '#566152', '#2f362d', '#121712', true);
      // Armored cab windshield
      px(ctx, 13, 7, 18, 7, '#1d3242');
      px(ctx, 14, 8, 7, 4, '#5fa3c7');
      // 6-tube SAM rack
      metalPlate(ctx, 11, 19, 22, 22, '#626e62', '#39423a', '#1e241f', '#101410', false);
      for (const rx of [13, 20, 27]) {
        px(ctx, rx, 21, 5, 18, '#e3ebf5');
        px(ctx, rx + 3, 21, 2, 18, '#95a5b8');
        px(ctx, rx, 20, 5, 4, '#e84135');
      }
      return c;
    }

    case 'aa_turret': {
      const c = makeCanvas(40, 40);
      const ctx = c.getContext('2d');
      metalPlate(ctx, 4, 4, 32, 32, '#8b99a8', '#525d69', '#2b323b', '#12171d', true);
      pixelCircle(ctx, 20, 20, 12, '#353e47');
      pixelCircle(ctx, 20, 20, 10, '#7c8b9c');
      pixelCircle(ctx, 18, 18, 6, '#adc0d4');
      // Twin cannons
      px(ctx, 14, 24, 4, 14, '#242b33');
      px(ctx, 15, 24, 1, 13, '#8da0b5');
      px(ctx, 22, 24, 4, 14, '#242b33');
      px(ctx, 23, 24, 1, 13, '#8da0b5');
      // Warning beacon
      pixelCircle(ctx, 20, 19, 3, '#ffb636');
      px(ctx, 19, 18, 2, 1, '#fff9cc');
      return c;
    }

    case 'bunker_turret': {
      const c = makeCanvas(56, 52);
      const ctx = c.getContext('2d');
      px(ctx, 6, 6, 48, 44, 'rgba(0,0,0,0.4)');
      metalPlate(ctx, 4, 4, 48, 42, '#99a8b8', '#596573', '#2e3640', '#12171c', true);
      metalPlate(ctx, 11, 10, 34, 28, '#b8c8d9', '#758596', '#3d4854', '#161d24', true);
      // Targeting slit & crimson sensor
      px(ctx, 18, 16, 20, 9, '#172029');
      px(ctx, 24, 18, 8, 5, '#ff2e44');
      px(ctx, 26, 19, 3, 2, '#ffd6db');
      // Heavy twin barrels
      px(ctx, 17, 36, 6, 14, '#212830');
      px(ctx, 18, 36, 2, 13, '#8fa3b8');
      px(ctx, 33, 36, 6, 14, '#212830');
      px(ctx, 34, 36, 2, 13, '#8fa3b8');
      return c;
    }

    case 'rail_turret': {
      const c = makeCanvas(48, 48);
      const ctx = c.getContext('2d');
      metalPlate(ctx, 5, 5, 38, 38, '#5a73a3', '#2d3c5c', '#161e30', '#090e1a', true);
      pixelCircle(ctx, 24, 22, 13, '#1c2740');
      pixelCircle(ctx, 24, 22, 10, '#4a6499');
      pixelCircle(ctx, 24, 22, 6, '#3ee6ff');
      pixelCircle(ctx, 23, 21, 3, '#ffffff');
      // Magnetic rail prongs
      px(ctx, 18, 26, 4, 19, '#94b8f2');
      px(ctx, 26, 26, 4, 19, '#698bc4');
      px(ctx, 22, 28, 4, 16, '#3ee6ff');
      px(ctx, 23, 28, 2, 16, '#ffffff');
      return c;
    }

    case 'patrol_boat': {
      const c = makeCanvas(40, 60);
      const ctx = c.getContext('2d');
      // Foam wake behind stern
      ditherRect(ctx, 11, 2, 18, 10, 'rgba(180,230,255,0.2)', 'rgba(235,250,255,0.65)', 0.5);
      // Hull
      drawSweptBand(ctx, 20, 10, 44, 10, 10, steel);
      drawSweptBand(ctx, 20, 45, 57, 10, 2, steel);
      // Cabin & gun
      metalPlate(ctx, 13, 18, 14, 18, '#cad8e6', '#7b90a6', '#3d4c5c', '#141c24', false);
      px(ctx, 15, 29, 10, 4, '#1b354a');
      pixelCircle(ctx, 20, 42, 4, '#56697d');
      px(ctx, 19, 44, 2, 10, '#1e2730');
      return c;
    }

    case 'battleship': {
      const c = makeCanvas(60, 104);
      const ctx = c.getContext('2d');
      // Wake
      ditherRect(ctx, 15, 1, 30, 11, 'rgba(170,225,255,0.18)', 'rgba(235,250,255,0.6)', 0.45);
      // Main steel warship hull
      drawSweptBand(ctx, 30, 10, 82, 18, 18, steel);
      drawSweptBand(ctx, 30, 83, 101, 18, 3, steel);
      // Helipad at stern with yellow H
      metalPlate(ctx, 19, 14, 22, 18, '#667585', '#424e59', '#272f38', '#14191f', false);
      px(ctx, 25, 18, 2, 10, '#ffd86b');
      px(ctx, 33, 18, 2, 10, '#ffd86b');
      px(ctx, 27, 22, 6, 2, '#ffd86b');
      // Stepped bridge superstructure
      metalPlate(ctx, 19, 36, 22, 26, '#c5d6e8', '#778ca3', '#3b4a59', '#121921', true);
      metalPlate(ctx, 23, 42, 14, 14, '#e3effa', '#93a9bf', '#495a6e', '#121921', false);
      px(ctx, 25, 49, 10, 3, '#3ee6ff');
      // Forward heavy dual turret
      metalPlate(ctx, 22, 67, 16, 13, '#d0e0f0', '#8398ad', '#425263', '#121921', false);
      px(ctx, 26, 79, 3, 12, '#1e262e');
      px(ctx, 31, 79, 3, 12, '#1e262e');
      return c;
    }

    // === DESTRUCTIBLE BUILDINGS ===
    case 'radar_tower': {
      const c = makeCanvas(44, 44);
      const ctx = c.getContext('2d');
      px(ctx, 5, 5, 36, 36, 'rgba(0,0,0,0.35)');
      metalPlate(ctx, 4, 4, 36, 36, '#909fad', '#596573', '#2e3640', '#14191f', true);
      pixelCircle(ctx, 22, 22, 13, '#35404d');
      pixelCircle(ctx, 22, 22, 11, '#b8c8d9');
      pixelCircle(ctx, 20, 20, 8, '#e3eef7');
      pixelCircle(ctx, 22, 22, 4, '#3ee6ff');
      px(ctx, 21, 9, 2, 13, '#2b3540');
      px(ctx, 13, 21, 18, 2, '#7d90a3');
      return c;
    }

    case 'oil_tank': {
      const c = makeCanvas(48, 48);
      const ctx = c.getContext('2d');
      px(ctx, 5, 6, 40, 38, 'rgba(0,0,0,0.38)');
      metalPlate(ctx, 4, 5, 40, 38, '#7a6859', '#4a3f36', '#26201b', '#120f0d', false);
      // Cylindrical shaded fuel silo
      pixelCircle(ctx, 24, 24, 16, '#6e5229');
      pixelCircle(ctx, 24, 24, 14, '#c79c54');
      pixelCircle(ctx, 20, 20, 9, '#f2d391');
      // Red danger stripe & cap
      px(ctx, 10, 22, 28, 4, '#d93829');
      pixelCircle(ctx, 24, 24, 5, '#7a5c32');
      pixelCircle(ctx, 23, 23, 3, '#e3c07d');
      return c;
    }

    case 'factory': {
      const c = makeCanvas(64, 56);
      const ctx = c.getContext('2d');
      px(ctx, 6, 6, 56, 48, 'rgba(0,0,0,0.38)');
      metalPlate(ctx, 4, 4, 56, 48, '#8fa0b3', '#536170', '#2b343d', '#12171d', true);
      // Sawtooth roof skylight bays
      for (let x = 9; x < 51; x += 10) {
        px(ctx, x, 9, 5, 38, '#9cb0c7');
        px(ctx, x + 5, 9, 3, 38, '#303a45');
        px(ctx, x + 1, 12, 3, 32, '#c5d7eb');
      }
      // Twin smokestacks with furnace glow
      for (const sx of [10, 46]) {
        pixelCircle(ctx, sx + 4, 14, 6, '#232930');
        pixelCircle(ctx, sx + 4, 14, 4, '#593322');
        pixelCircle(ctx, sx + 4, 14, 2, '#ff8822');
      }
      return c;
    }

    case 'power_core': {
      const c = makeCanvas(52, 52);
      const ctx = c.getContext('2d');
      px(ctx, 6, 6, 44, 44, 'rgba(0,0,0,0.42)');
      metalPlate(ctx, 4, 4, 44, 44, '#6e84ad', '#384866', '#1c2538', '#0c101a', true);
      // 4 energy conduits
      px(ctx, 24, 6, 4, 40, '#2ca8cc');
      px(ctx, 6, 24, 40, 4, '#2ca8cc');
      pixelCircle(ctx, 26, 26, 13, '#142236');
      pixelCircle(ctx, 26, 26, 10, '#28b8e8');
      pixelCircle(ctx, 26, 26, 6, '#9cf8ff');
      pixelCircle(ctx, 25, 25, 3, '#ffffff');
      return c;
    }

    // === 2x MASSIVE MULTI-PART BOSSES ===
    case 'boss_bravo_mid':
    case 'boss_tango_mid': {
      const isTango = id === 'boss_tango_mid';
      const w = isTango ? 168 : 136;
      const h = isTango ? 108 : 104;
      const c = makeCanvas(w, h);
      const ctx = c.getContext('2d');
      const hi = isTango ? '#a8bd91' : '#a8bdd4';
      const mid = isTango ? '#60734d' : '#5e7085';
      const dk = isTango ? '#313d26' : '#2e3947';
      px(ctx, 8, 10, w - 10, h - 10, 'rgba(0,0,0,0.45)');
      metalPlate(ctx, 4, 8, w - 8, h - 16, hi, mid, dk, '#10151c', true);
      // Side citadel wings
      metalPlate(ctx, 12, 16, Math.floor(w * 0.28), h - 32, hi, mid, dk, '#141a21', true);
      metalPlate(ctx, w - 12 - Math.floor(w * 0.28), 16, Math.floor(w * 0.28), h - 32, hi, mid, dk, '#141a21', true);
      // Central reactor bunker
      const cx = Math.floor(w / 2);
      const cy = Math.floor(h / 2);
      metalPlate(ctx, cx - 22, 16, 44, h - 32, '#cfdceb', '#7a8ea3', '#384654', '#10161f', true);
      pixelCircle(ctx, cx, cy, 14, '#2b1315');
      pixelCircle(ctx, cx, cy, 10, '#ff3d33');
      pixelCircle(ctx, cx - 2, cy - 2, 6, '#ffdd55');
      pixelCircle(ctx, cx - 3, cy - 3, 2, '#ffffff');
      // Hazard chevron strip along front
      for (let x = 14; x < w - 18; x += 10) {
        px(ctx, x, h - 16, 6, 5, '#ffb636');
        px(ctx, x + 6, h - 16, 4, 5, '#1c1c1c');
      }
      return c;
    }

    case 'boss_bravo_final': {
      const c = makeCanvas(176, 132);
      const ctx = c.getContext('2d');
      // Colossal Aegis Command Dreadnought
      drawSweptBand(ctx, 88, 28, 86, 82, 64, steel);
      drawSweptBand(ctx, 88, 12, 98, 54, 40, steel);
      drawSweptBand(ctx, 88, 4, 120, 26, 18, steel);
      // Armored deck plates & rivets
      metalPlate(ctx, 22, 34, 34, 42, '#c7d9eb', '#758ba3', '#384859', '#10161f', true);
      metalPlate(ctx, 120, 34, 34, 42, '#b3c6d9', '#61768c', '#2c3947', '#10161f', true);
      // Crimson corporate command stripes
      px(ctx, 42, 36, 8, 38, '#d93829');
      px(ctx, 126, 36, 8, 38, '#b3281b');
      // Twin massive nose cannons
      px(ctx, 70, 108, 8, 20, '#232c36');
      px(ctx, 72, 108, 2, 18, '#8fa6bd');
      px(ctx, 98, 108, 8, 20, '#232c36');
      px(ctx, 100, 108, 2, 18, '#8fa6bd');
      // Glowing command bridge
      metalPlate(ctx, 72, 46, 32, 38, '#e3eef8', '#89a0b8', '#405266', '#10161f', true);
      pixelEllipse(ctx, 88, 66, 9, 13, '#10293d');
      pixelEllipse(ctx, 88, 66, 6, 10, '#3ee6ff');
      px(ctx, 85, 60, 3, 6, '#ffffff');
      // Rear engine glow ports
      for (const ex of [64, 84, 104]) {
        px(ctx, ex, 6, 8, 5, '#ff6e24');
        px(ctx, ex + 2, 7, 4, 3, '#fff099');
      }
      return c;
    }

    case 'boss_tango_final': {
      const c = makeCanvas(192, 144);
      const ctx = c.getContext('2d');
      // Valkyrie Heavy Cruiser
      drawSweptBand(ctx, 96, 26, 92, 88, 70, bronze);
      drawSweptBand(ctx, 96, 12, 108, 62, 46, bronze);
      drawSweptBand(ctx, 96, 4, 132, 28, 20, bronze);
      // Forward wingtip ramming blades
      metalPlate(ctx, 12, 68, 16, 44, '#c4ae9c', '#6e5c4e', '#332922', '#17110d', true);
      metalPlate(ctx, 164, 68, 16, 44, '#ab9584', '#59493d', '#29201a', '#17110d', true);
      // Heavy armored plates
      metalPlate(ctx, 42, 36, 32, 48, '#d4bfb0', '#857060', '#42362d', '#17110d', true);
      metalPlate(ctx, 118, 36, 32, 48, '#bfa999', '#705d4f', '#362c24', '#17110d', true);
      // Central blazing plasma furnace
      pixelEllipse(ctx, 96, 66, 14, 18, '#2b0f0c');
      pixelEllipse(ctx, 96, 66, 10, 14, '#ff551a');
      pixelEllipse(ctx, 94, 63, 6, 8, '#ffdd55');
      px(ctx, 92, 60, 4, 4, '#ffffff');
      return c;
    }

    case 'boss_outer_mid': {
      const c = makeCanvas(172, 132);
      const ctx = c.getContext('2d');
      drawSweptBand(ctx, 86, 8, 124, 58, 58, obsidian);
      drawSweptBand(ctx, 86, 28, 104, 80, 80, obsidian);
      metalPlate(ctx, 26, 22, 120, 88, '#7a64a8', '#3c2e5c', '#1c152e', '#0a0714', true);
      // Neon energy bus bars
      px(ctx, 22, 63, 128, 6, '#1f7ba3');
      px(ctx, 22, 65, 128, 2, '#7ef5ff');
      px(ctx, 83, 18, 6, 96, '#1f7ba3');
      px(ctx, 85, 18, 2, 96, '#7ef5ff');
      // Central violet core
      pixelCircle(ctx, 86, 66, 22, '#210d38');
      pixelCircle(ctx, 86, 66, 16, '#c73dff');
      pixelCircle(ctx, 84, 64, 10, '#ff99ff');
      pixelCircle(ctx, 83, 63, 5, '#ffffff');
      return c;
    }

    case 'boss_outer_final': {
      const c = makeCanvas(224, 164);
      const ctx = c.getContext('2d');
      // Shadow Core Dreadnought — massive endgame citadel
      drawSweptBand(ctx, 112, 22, 134, 106, 86, obsidian);
      drawSweptBand(ctx, 112, 12, 146, 86, 72, { out: '#0b101f', hi: '#8aa8de', mid: '#3f5480', dark: '#1e2a45' });
      metalPlate(ctx, 32, 22, 160, 116, '#7d98cc', '#3b4e75', '#1d273d', '#0a0f1c', true);
      // Glowing energy conduits linking all 4 turrets to core
      px(ctx, 26, 78, 172, 8, '#195f85');
      px(ctx, 26, 81, 172, 2, '#7ef5ff');
      px(ctx, 108, 16, 8, 132, '#195f85');
      px(ctx, 111, 16, 2, 132, '#7ef5ff');
      // Forward armored fangs
      metalPlate(ctx, 44, 124, 22, 34, '#94b3eb', '#4c6494', '#22304d', '#0a0f1c', true);
      metalPlate(ctx, 158, 124, 22, 34, '#7d9bd4', '#3d527d', '#1b2740', '#0a0f1c', true);
      // Multi-ring Shadow Core
      pixelCircle(ctx, 112, 82, 32, '#180c29');
      pixelCircle(ctx, 112, 82, 26, '#6e19a8');
      pixelCircle(ctx, 112, 82, 19, '#d633ff');
      pixelCircle(ctx, 110, 80, 12, '#ff77cc');
      pixelCircle(ctx, 109, 79, 6, '#ffffff');
      return c;
    }

    default: {
      const c = makeCanvas(40, 40);
      const ctx = c.getContext('2d');
      metalPlate(ctx, 4, 4, 32, 32, '#ccc', '#888', '#444');
      return c;
    }
  }
}

function buildBossTurret(dead = false) {
  const c = makeCanvas(36, 36);
  const ctx = c.getContext('2d');
  if (dead) {
    pixelCircle(ctx, 18, 18, 14, '#14171c');
    pixelCircle(ctx, 18, 18, 10, '#2e211b');
    pixelCircle(ctx, 18, 18, 5, '#0c0c0e');
    px(ctx, 12, 11, 3, 3, '#525761');
    px(ctx, 22, 21, 4, 3, '#45352d');
    return c;
  }
  pixelCircle(ctx, 18, 18, 15, '#121821');
  pixelCircle(ctx, 18, 18, 13, '#6e849e');
  pixelCircle(ctx, 16, 16, 9, '#b5cae0');
  pixelCircle(ctx, 18, 18, 6, '#ff334d');
  pixelCircle(ctx, 17, 17, 3, '#ffe082');
  // Twin gun barrels
  px(ctx, 12, 21, 4, 13, '#1d242e');
  px(ctx, 13, 21, 1, 12, '#8da4bd');
  px(ctx, 20, 21, 4, 13, '#1d242e');
  px(ctx, 21, 21, 1, 12, '#8da4bd');
  return c;
}

function buildCraterSprite() {
  const c = makeCanvas(52, 52);
  const ctx = c.getContext('2d');
  pixelCircle(ctx, 26, 26, 21, 'rgba(20, 22, 24, 0.72)');
  pixelCircle(ctx, 26, 26, 17, '#303338');
  pixelCircle(ctx, 26, 26, 13, '#17181c');
  pixelCircle(ctx, 27, 27, 7, '#0d0d10');
  // Blasted rubble flecks & glowing embers
  px(ctx, 11, 16, 5, 4, '#5a6069');
  px(ctx, 35, 34, 6, 4, '#4e545c');
  px(ctx, 34, 13, 4, 4, '#545961');
  px(ctx, 23, 25, 3, 3, '#6e2e16');
  px(ctx, 24, 26, 1, 1, '#ff7722');
  return c;
}

function buildPickupSprite(kind) {
  const c = makeCanvas(28, 28);
  const ctx = c.getContext('2d');
  if (kind === 'cash') {
    metalPlate(ctx, 3, 5, 22, 18, '#fff099', '#e8a21e', '#7a4d06', '#211302', true);
    px(ctx, 12, 9, 4, 10, '#4f3000');
    px(ctx, 10, 10, 8, 2, '#4f3000');
    px(ctx, 10, 16, 8, 2, '#4f3000');
  } else if (kind === 'hull') {
    metalPlate(ctx, 3, 3, 22, 22, '#99ffbe', '#28bf62', '#10542a', '#062110', true);
    px(ctx, 12, 7, 4, 14, '#ffffff');
    px(ctx, 7, 12, 14, 4, '#ffffff');
  } else {
    metalPlate(ctx, 3, 3, 22, 22, '#ccfaff', '#22b8e8', '#104b75', '#061c2e', true);
    pixelCircle(ctx, 14, 14, 6, '#e6fdff');
    pixelCircle(ctx, 14, 14, 3, '#3ee6ff');
  }
  return c;
}

// === 7-FRAME 2x PIXEL FIREBALL EXPLOSION SPRITES (64x64) ===
function buildExplosionFrames() {
  const frames = [];
  const S = 64;
  const cx = 32;
  const cy = 32;

  for (let f = 0; f < 7; f++) {
    const c = makeCanvas(S, S);
    const ctx = c.getContext('2d');
    if (f === 0) {
      pixelCircle(ctx, cx, cy, 12, '#ff9922');
      pixelCircle(ctx, cx, cy, 8, '#fff099');
      pixelCircle(ctx, cx, cy, 4, '#ffffff');
    } else if (f === 1) {
      pixelCircle(ctx, cx, cy, 20, '#d94816');
      pixelCircle(ctx, cx - 5, cy - 4, 14, '#ff9922');
      pixelCircle(ctx, cx + 6, cy + 5, 12, '#ff771c');
      pixelCircle(ctx, cx, cy, 11, '#fff088');
      pixelCircle(ctx, cx - 2, cy - 2, 6, '#ffffff');
    } else if (f === 2) {
      pixelCircle(ctx, cx - 7, cy - 5, 16, '#b83214');
      pixelCircle(ctx, cx + 8, cy + 4, 15, '#c93c16');
      pixelCircle(ctx, cx + 5, cy - 8, 13, '#ff8822');
      pixelCircle(ctx, cx - 5, cy + 7, 13, '#ff661c');
      pixelCircle(ctx, cx, cy, 13, '#ffdf66');
      pixelCircle(ctx, cx, cy, 6, '#ffffff');
    } else if (f === 3) {
      pixelCircle(ctx, cx - 10, cy - 8, 15, '#473d3d');
      pixelCircle(ctx, cx + 10, cy + 8, 15, '#3b3333');
      pixelCircle(ctx, cx + 9, cy - 9, 13, '#a62c12');
      pixelCircle(ctx, cx - 8, cy + 9, 13, '#c74216');
      pixelCircle(ctx, cx, cy, 11, '#ff9922');
      pixelCircle(ctx, cx, cy, 5, '#ffe880');
    } else if (f === 4) {
      pixelCircle(ctx, cx - 12, cy - 9, 13, '#383438');
      pixelCircle(ctx, cx + 11, cy + 9, 14, '#2d2a2e');
      pixelCircle(ctx, cx + 10, cy - 10, 11, '#594238');
      pixelCircle(ctx, cx - 10, cy + 10, 11, '#4f3a32');
      pixelCircle(ctx, cx, cy, 8, '#a63b17');
    } else if (f === 5) {
      pixelCircle(ctx, cx - 14, cy - 11, 10, 'rgba(65,62,70,0.75)');
      pixelCircle(ctx, cx + 13, cy + 11, 11, 'rgba(52,50,58,0.7)');
      pixelCircle(ctx, cx + 12, cy - 11, 9, 'rgba(72,66,74,0.65)');
      pixelCircle(ctx, cx - 11, cy + 12, 8, 'rgba(60,55,62,0.65)');
    } else {
      pixelCircle(ctx, cx - 16, cy - 13, 6, 'rgba(70,68,78,0.42)');
      pixelCircle(ctx, cx + 15, cy + 13, 7, 'rgba(60,58,68,0.38)');
      pixelCircle(ctx, cx + 14, cy - 13, 5, 'rgba(70,68,78,0.35)');
    }
    frames.push(c);
  }
  return frames;
}

// === 48x48 (2x) HI-BIT METALLIC WEAPON & TECH SHOP ICONS ===
function buildWeaponIcon(id) {
  const c = makeCanvas(48, 48);
  const ctx = c.getContext('2d');
  // Recessed dark CRT display bay background
  metalPlate(ctx, 2, 2, 44, 44, '#3a4f69', '#0e1929', '#060c14', '#04070d', false);
  // Subtle tactical grid inside icon
  ctx.fillStyle = 'rgba(62, 230, 255, 0.08)';
  for (let i = 10; i < 40; i += 8) {
    ctx.fillRect(i, 5, 1, 38);
    ctx.fillRect(5, i, 38, 1);
  }

  switch (id) {
    case 'machine_gun':
      for (const x of [13, 28]) {
        metalPlate(ctx, x, 11, 7, 28, '#e3eef8', '#8398ad', '#384654', '#080d14', false);
        px(ctx, x + 1, 5, 5, 6, '#ffb636');
        px(ctx, x + 2, 6, 3, 4, '#fff9cc');
      }
      break;
    case 'plasma_cannon':
      metalPlate(ctx, 18, 18, 12, 22, '#b0c8e0', '#58718c', '#29394a', '#080d14', false);
      pixelEllipse(ctx, 24, 15, 7, 10, '#1ca6ff');
      pixelEllipse(ctx, 24, 15, 4, 7, '#a8f8ff');
      px(ctx, 23, 10, 2, 8, '#ffffff');
      break;
    case 'micro_missiles':
      for (const x of [9, 21, 33]) {
        px(ctx, x, 12, 6, 22, '#dce8f5');
        px(ctx, x + 4, 12, 2, 22, '#8295a8');
        px(ctx, x, 7, 6, 6, '#e83f35');
        px(ctx, x + 1, 34, 4, 6, '#ff8822');
      }
      break;
    case 'air_to_air':
      px(ctx, 20, 7, 8, 30, '#e6f0fa');
      px(ctx, 25, 7, 3, 30, '#8ba0b5');
      px(ctx, 20, 6, 8, 8, '#3ee6ff');
      px(ctx, 12, 24, 24, 6, '#6e8399');
      px(ctx, 21, 37, 6, 6, '#ff8822');
      break;
    case 'air_to_ground':
      px(ctx, 18, 9, 12, 28, '#7d8f5e');
      px(ctx, 26, 9, 4, 28, '#465233');
      px(ctx, 18, 7, 12, 8, '#ffb636');
      px(ctx, 11, 28, 26, 6, '#4f5c3b');
      px(ctx, 20, 37, 8, 5, '#ff5522');
      break;
    case 'dumbfire':
      for (const x of [11, 27]) {
        px(ctx, x, 10, 10, 26, '#d9483b');
        px(ctx, x + 7, 10, 3, 26, '#87241c');
        px(ctx, x + 2, 6, 6, 5, '#fff099');
        px(ctx, x + 2, 36, 6, 5, '#ff8822');
      }
      break;
    case 'missile_pod':
      metalPlate(ctx, 9, 10, 30, 28, '#a6bad0', '#586c82', '#2b3847', '#080d14', true);
      for (const [x, y] of [[14, 15], [26, 15], [14, 26], [26, 26]]) {
        pixelCircle(ctx, x + 3, y + 3, 4, '#242c36');
        pixelCircle(ctx, x + 3, y + 3, 3, '#ff4a3d');
        px(ctx, x + 2, y + 2, 2, 2, '#fff099');
      }
      break;
    case 'auto_minigun':
      metalPlate(ctx, 12, 23, 24, 17, '#a8bdd4', '#5c7087', '#2c3947', '#080d14', true);
      for (const x of [17, 23, 29]) {
        px(ctx, x, 7, 3, 18, '#d4e3f2');
        px(ctx, x + 2, 7, 1, 18, '#667b91');
      }
      pixelCircle(ctx, 24, 31, 4, '#43f07d');
      break;
    case 'power_disruptor':
      pixelCircle(ctx, 24, 24, 14, '#185482');
      pixelCircle(ctx, 24, 24, 10, '#3ee6ff');
      pixelCircle(ctx, 24, 24, 5, '#ffffff');
      px(ctx, 8, 23, 32, 2, '#aef9ff');
      px(ctx, 23, 8, 2, 32, '#aef9ff');
      break;
    case 'laser_turret':
      metalPlate(ctx, 13, 24, 22, 16, '#b0c4d9', '#61768c', '#2d3a47', '#080d14', true);
      px(ctx, 21, 5, 6, 21, '#ff2a55');
      px(ctx, 23, 5, 2, 21, '#ffe88c');
      pixelCircle(ctx, 24, 26, 5, '#ffb636');
      break;
    case 'pulse_cannon':
      pixelEllipse(ctx, 24, 12, 9, 6, '#36e87e');
      pixelEllipse(ctx, 24, 12, 5, 3, '#e6fff0');
      pixelEllipse(ctx, 24, 25, 7, 5, '#26c265');
      pixelEllipse(ctx, 24, 36, 5, 4, '#188544');
      break;
    case 'deathray':
      px(ctx, 15, 4, 18, 40, '#8e24d6');
      px(ctx, 18, 4, 12, 40, '#d87aff');
      px(ctx, 21, 4, 6, 40, '#ffffff');
      break;
    case 'twin_laser':
      for (const x of [10, 28]) {
        px(ctx, x, 4, 10, 40, '#1488e8');
        px(ctx, x + 2, 4, 6, 40, '#6ef2ff');
        px(ctx, x + 4, 4, 2, 40, '#ffffff');
      }
      break;
    case 'energy_module':
      metalPlate(ctx, 9, 9, 30, 30, '#8cffb3', '#24a855', '#10542a', '#062110', true);
      px(ctx, 20, 14, 8, 20, '#ffffff');
      px(ctx, 14, 20, 20, 8, '#ffffff');
      break;
    case 'phase_shield':
      pixelCircle(ctx, 24, 24, 15, '#125085');
      pixelCircle(ctx, 24, 24, 12, '#2bc4f7');
      pixelCircle(ctx, 22, 22, 7, '#b8fbff');
      pixelCircle(ctx, 20, 20, 3, '#ffffff');
      break;
    case 'ion_scanner':
      metalPlate(ctx, 7, 9, 34, 30, '#5a9975', '#153826', '#0a1f14', '#040d08', true);
      px(ctx, 10, 23, 28, 2, '#43f07d');
      px(ctx, 23, 12, 2, 24, '#43f07d');
      pixelCircle(ctx, 30, 18, 3, '#ff4055');
      break;
    case 'mega_bomb':
      pixelCircle(ctx, 24, 24, 15, '#8c2212');
      pixelCircle(ctx, 24, 24, 11, '#ff7722');
      pixelCircle(ctx, 24, 24, 7, '#ffdd55');
      pixelCircle(ctx, 24, 24, 3, '#ffffff');
      break;
  }
  return c;
}

// === 2x (64x64) HIGH-DETAIL SCROLLING SECTOR TILES ===
function buildSectorTiles(theme) {
  const tiles = {};
  const S = 64;
  function makeTile(fn) {
    const c = makeCanvas(S, S);
    const ctx = c.getContext('2d');
    fn(ctx, S);
    return c;
  }

  if (theme === 'coastal') {
    tiles.water = makeTile((ctx) => {
      ditherRect(ctx, 0, 0, S, S, '#0d3154', '#123e69', 0.35);
      for (let i = 0; i < 24; i++) {
        const wx = (i * 19 + 5) % 54;
        const wy = (i * 13 + 3) % 60;
        px(ctx, wx, wy, 8, 1, '#1d5a91');
        px(ctx, wx + 2, wy + 1, 5, 1, '#09233d');
      }
    });
    tiles.water2 = makeTile((ctx) => {
      ditherRect(ctx, 0, 0, S, S, '#103c66', '#185085', 0.4);
      for (let i = 0; i < 18; i++) {
        const wx = (i * 23 + 3) % 52;
        const wy = (i * 17 + 4) % 58;
        px(ctx, wx, wy, 10, 1, '#2b74b5');
        px(ctx, wx + 3, wy - 1, 4, 1, '#6bb8e8');
      }
    });
    tiles.land = makeTile((ctx) => {
      // Sandy shoreline border + lush multi-tone foliage
      ditherRect(ctx, 0, 0, S, S, '#285c32', '#357340', 0.45);
      for (let i = 0; i < 16; i++) {
        const tx = 6 + ((i * 17) % 52);
        const ty = 6 + ((i * 23) % 52);
        pixelCircle(ctx, tx + 2, ty + 2, 5, '#193d20');
        pixelCircle(ctx, tx, ty, 5, '#2f6e3a');
        pixelCircle(ctx, tx - 1, ty - 1, 3, '#4c9455');
      }
    });
    tiles.base = makeTile((ctx) => {
      // Riveted concrete military compound plates
      ditherRect(ctx, 0, 0, S, S, '#4b5663', '#566370', 0.3);
      for (let gy = 0; gy < S; gy += 32) {
        for (let gx = 0; gx < S; gx += 32) {
          metalPlate(ctx, gx + 1, gy + 1, 30, 30, '#728191', '#515d6b', '#363f4a', '#262d36', true);
        }
      }
      // Subtle painted utility lines
      px(ctx, 8, 30, 48, 2, '#998945');
    });
    tiles.runway = makeTile((ctx) => {
      ditherRect(ctx, 0, 0, S, S, '#333b45', '#3d4652', 0.4);
      px(ctx, 2, 0, 3, S, '#8fa0b3');
      px(ctx, S - 5, 0, 3, S, '#8fa0b3');
      px(ctx, 30, 6, 4, 20, '#e3d068');
      px(ctx, 30, 38, 4, 20, '#e3d068');
      px(ctx, 10, 4, 4, 12, '#b8c4d1');
      px(ctx, S - 14, 4, 4, 12, '#b8c4d1');
    });
  } else if (theme === 'jungle') {
    tiles.water = makeTile((ctx) => {
      ditherRect(ctx, 0, 0, S, S, '#123d37', '#194f47', 0.4);
      for (let i = 0; i < 20; i++) {
        px(ctx, (i * 19) % 54, (i * 13) % 60, 9, 1, '#2a756b');
      }
    });
    tiles.water2 = makeTile((ctx) => {
      ditherRect(ctx, 0, 0, S, S, '#184a42', '#226157', 0.45);
      for (let i = 0; i < 14; i++) {
        px(ctx, (i * 23) % 52, (i * 17) % 58, 10, 1, '#439c8f');
      }
    });
    tiles.land = makeTile((ctx) => {
      ditherRect(ctx, 0, 0, S, S, '#1c3b1b', '#274f24', 0.45);
      for (let i = 0; i < 22; i++) {
        const tx = 5 + ((i * 15) % 54);
        const ty = 5 + ((i * 21) % 54);
        pixelCircle(ctx, tx + 2, ty + 2, 6, '#122911');
        pixelCircle(ctx, tx, ty, 6, '#275424');
        pixelCircle(ctx, tx - 2, ty - 2, 3, '#417d39');
      }
    });
    tiles.base = makeTile((ctx) => {
      // Canyon rock & camouflaged concrete firebases
      ditherRect(ctx, 0, 0, S, S, '#544336', '#695444', 0.4);
      metalPlate(ctx, 2, 2, 60, 60, '#856c58', '#5c4a3c', '#382c23', '#211914', true);
      px(ctx, 10, 10, 44, 4, '#7a6351');
      px(ctx, 10, 50, 44, 4, '#3d3026');
    });
    tiles.runway = makeTile((ctx) => {
      ditherRect(ctx, 0, 0, S, S, '#3b3530', '#4a433d', 0.35);
      px(ctx, 2, 0, 4, S, '#7d6c5d');
      px(ctx, S - 6, 0, 4, S, '#7d6c5d');
      px(ctx, 29, 4, 6, 22, '#d98f36');
      px(ctx, 29, 36, 6, 22, '#d98f36');
    });
  } else {
    // Outer Regions: deep-space alien megastructure
    tiles.water = makeTile((ctx) => {
      px(ctx, 0, 0, S, S, '#080c17');
      for (let i = 0; i < 18; i++) {
        const sx = (i * 29 + 7) % 62;
        const sy = (i * 17 + 11) % 62;
        px(ctx, sx, sy, i % 5 === 0 ? 2 : 1, i % 5 === 0 ? 2 : 1, i % 3 === 0 ? '#6ee8ff' : '#859cc7');
      }
    });
    tiles.water2 = makeTile((ctx) => {
      px(ctx, 0, 0, S, S, '#0c1224');
      px(ctx, 0, 31, S, 2, '#182442');
      px(ctx, 31, 0, 2, S, '#182442');
      px(ctx, 30, 30, 4, 4, '#275980');
    });
    tiles.land = makeTile((ctx) => {
      metalPlate(ctx, 1, 1, 62, 62, '#3d4f7a', '#202a45', '#121829', '#090d17', true);
      px(ctx, 12, 20, 40, 2, '#151c30');
      px(ctx, 12, 42, 40, 2, '#151c30');
      px(ctx, 16, 30, 32, 2, '#2d476e');
    });
    tiles.base = makeTile((ctx) => {
      metalPlate(ctx, 1, 1, 62, 62, '#4d659c', '#263354', '#141c30', '#090d17', true);
      px(ctx, 10, 10, 44, 44, '#151e36');
      px(ctx, 29, 10, 6, 44, '#1b6485');
      px(ctx, 31, 10, 2, 44, '#5ef2ff');
      px(ctx, 10, 29, 44, 6, '#1b6485');
      px(ctx, 10, 31, 44, 2, '#5ef2ff');
      pixelCircle(ctx, 32, 32, 6, '#7e3ff2');
      pixelCircle(ctx, 32, 32, 3, '#e0a8ff');
    });
    tiles.runway = makeTile((ctx) => {
      ditherRect(ctx, 0, 0, S, S, '#162038', '#1e2c4a', 0.35);
      px(ctx, 4, 0, 4, S, '#28b8e8');
      px(ctx, S - 8, 0, 4, S, '#28b8e8');
      px(ctx, 30, 0, 4, S, '#8c3dff');
      px(ctx, 31, 0, 2, S, '#e8b8ff');
    });
  }

  return tiles;
}

// === 2x METALLIC PIXEL-ART UI TEXTURES (injected into CSS) ===
function buildUiTextures() {
  // 1) Brushed dark riveted steel tile (64x64) for panels & Hangar chrome
  const metalC = makeCanvas(64, 64);
  const mctx = metalC.getContext('2d');
  ditherRect(mctx, 0, 0, 64, 64, '#141d2b', '#192536', 0.4);
  // Subtle horizontal brushed-steel lines
  for (let y = 0; y < 64; y += 2) {
    px(mctx, 0, y, 64, 1, y % 4 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.08)');
  }
  // Recessed panel seam
  px(mctx, 0, 63, 64, 1, '#0b1018');
  px(mctx, 63, 0, 1, 64, '#0b1018');
  px(mctx, 0, 0, 64, 1, 'rgba(180,210,245,0.06)');

  // 2) Hangar Launch Deck background (168x136) for ship bay preview
  const bayC = makeCanvas(168, 136);
  const bctx = bayC.getContext('2d');
  ditherRect(bctx, 0, 0, 168, 136, '#121a26', '#1a2636', 0.4);
  // Steel floor plates & grates
  for (let y = 8; y < 128; y += 24) {
    for (let x = 8; x < 160; x += 38) {
      metalPlate(bctx, x, y, 36, 22, '#2e4057', '#1a2636', '#0e1520', '#080c12', true);
    }
  }
  // Launch pad center octagonal glow pit
  pixelCircle(bctx, 84, 68, 44, '#0b121c');
  pixelCircle(bctx, 84, 68, 40, '#18283d');
  pixelCircle(bctx, 84, 68, 34, '#0d1929');
  // Caution hazard stripes along top & bottom edges
  for (let x = 0; x < 168; x += 12) {
    px(bctx, x, 0, 6, 5, '#e89f24');
    px(bctx, x + 6, 0, 6, 5, '#171a1f');
    px(bctx, x, 131, 6, 5, '#e89f24');
    px(bctx, x + 6, 131, 6, 5, '#171a1f');
  }
  // Subtle spotlight cone
  bctx.fillStyle = 'rgba(62, 230, 255, 0.06)';
  pixelCircle(bctx, 84, 68, 30, 'rgba(62, 230, 255, 0.08)');

  return {
    metalPatternUrl: metalC.toDataURL('image/png'),
    hangarBayCanvas: bayC,
  };
}

function makeSoftShadow(src) {
  const pad = 8;
  const c = makeCanvas(src.width + pad * 2, src.height + pad * 2);
  const ctx = c.getContext('2d');
  ctx.filter = 'blur(3px)';
  ctx.drawImage(src, pad, pad);
  ctx.filter = 'none';
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.52)';
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

function makeBankedRaptor(heroCanvas, bank) {
  // Smooth realistic 3D horizontal foreshortening & metallic wing shading for banking (-2..+2)
  const targetH = 90;
  const scale = targetH / heroCanvas.height;
  const baseW = Math.round(heroCanvas.width * scale);
  const compress = 1 - Math.abs(bank) * 0.11;
  const w = Math.max(24, Math.round(baseW * compress));
  const h = targetH;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(heroCanvas, 0, 0, w, h);

  // Subtle directional sunlight banking sheen on the raised wing
  if (bank !== 0) {
    ctx.globalCompositeOperation = 'source-atop';
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    if (bank < 0) {
      grad.addColorStop(0, 'rgba(0,0,0,0.22)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0)');
      grad.addColorStop(1, 'rgba(255,255,255,0.16)');
    } else {
      grad.addColorStop(0, 'rgba(255,255,255,0.16)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.22)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  return c;
}

function makeDeadTurret(src) {
  const c = makeCanvas(src.width, src.height);
  const ctx = c.getContext('2d');
  ctx.drawImage(src, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = 'rgba(18, 12, 10, 0.78)';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.globalCompositeOperation = 'source-over';
  pixelCircle(ctx, Math.floor(c.width / 2), Math.floor(c.height / 2), 6, 'rgba(255, 90, 20, 0.45)');
  return c;
}

export function createSpriteBank(enemyIds, itemIds, onHdLoaded) {
  const bank = {
    scale: 2, // Native 2x pixel density
    hdReady: false,
    heroHiRes: null,
    player: {},
    playerShadow: {},
    enemies: {},
    enemyShadows: {},
    enemyFlashes: {},
    bossTurret: buildBossTurret(false),
    bossTurretDead: buildBossTurret(true),
    crater: buildCraterSprite(),
    explosions: buildExplosionFrames(),
    pickups: {
      cash: buildPickupSprite('cash'),
      hull: buildPickupSprite('hull'),
      shield: buildPickupSprite('shield'),
    },
    icons: {},
    tiles: {
      coastal: buildSectorTiles('coastal'),
      jungle: buildSectorTiles('jungle'),
      alien: buildSectorTiles('alien'),
    },
    ui: buildUiTextures(),
  };

  for (let b = -2; b <= 2; b++) {
    const frame = buildRaptorFrame(b);
    bank.player[b] = frame;
    bank.playerShadow[b] = makeShadow(frame);
  }

  for (const id of enemyIds) {
    const spr = buildEnemySprite(id);
    bank.enemies[id] = spr;
    bank.enemyShadows[id] = makeShadow(spr);
    bank.enemyFlashes[id] = makeFlash(spr);
  }

  for (const id of itemIds) {
    bank.icons[id] = buildWeaponIcon(id);
  }

  // Load hyperrealistic HD sprite atlas asynchronously and upgrade all sprites seamlessly!
  const atlasImg = new Image();
  const unpackAtlas = () => {
    if (!atlasImg.naturalWidth || bank.hdReady) return;
    const slice = (name) => {
      const r = HD_ATLAS_RECTS[name];
      if (!r) return null;
      const c = makeCanvas(r.w, r.h);
      const ctx = c.getContext('2d');
      ctx.drawImage(atlasImg, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
      return c;
    };

    const hero = slice('hero_raptor');
    if (hero) {
      bank.heroHiRes = hero;
      for (let b = -2; b <= 2; b++) {
        const frame = makeBankedRaptor(hero, b);
        bank.player[b] = frame;
        bank.playerShadow[b] = makeSoftShadow(frame);
      }
    }

    for (const id of enemyIds) {
      const hd = slice(id);
      if (hd) {
        bank.enemies[id] = hd;
        bank.enemyShadows[id] = makeSoftShadow(hd);
        bank.enemyFlashes[id] = makeFlash(hd);
      }
    }

    const hdTurret = slice('boss_turret');
    if (hdTurret) {
      bank.bossTurret = hdTurret;
      bank.bossTurretDead = makeDeadTurret(hdTurret);
    }

    const hdCrater = slice('crater');
    if (hdCrater) bank.crater = hdCrater;

    bank.hdReady = true;
    onHdLoaded?.();
  };

  atlasImg.onload = unpackAtlas;
  atlasImg.decoding = 'async';
  atlasImg.src = HD_ATLAS_URL;
  if (atlasImg.complete && atlasImg.naturalWidth > 0) unpackAtlas();

  // Load 18 hyperrealistic bolted weapon/tech icons (assets/ui_icons_hd.jpg)
  const iconsImg = new Image();
  let iconsUnpacked = false;
  const unpackIcons = () => {
    if (!iconsImg.naturalWidth || iconsUnpacked) return;
    iconsUnpacked = true;
    for (const [id, r] of Object.entries(UI_ICON_RECTS)) {
      const c = makeCanvas(r.w, r.h);
      const ctx = c.getContext('2d');
      ctx.drawImage(iconsImg, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
      bank.icons[id] = c;
    }
    onHdLoaded?.();
  };
  iconsImg.onload = unpackIcons;
  iconsImg.decoding = 'async';
  iconsImg.src = UI_ICONS_URL;
  if (iconsImg.complete && iconsImg.naturalWidth > 0) unpackIcons();

  // Load photorealistic overhead Hangar Launch Turntable deck (assets/ui_hangar_bay.jpg)
  const bayImg = new Image();
  let bayLoaded = false;
  const unpackBay = () => {
    if (!bayImg.naturalWidth || bayLoaded) return;
    bayLoaded = true;
    const c = makeCanvas(bayImg.naturalWidth, bayImg.naturalHeight);
    const ctx = c.getContext('2d');
    ctx.drawImage(bayImg, 0, 0);
    bank.ui.hangarBayCanvas = c;
    onHdLoaded?.();
  };
  bayImg.onload = unpackBay;
  bayImg.decoding = 'async';
  bayImg.src = UI_BAY_URL;
  if (bayImg.complete && bayImg.naturalWidth > 0) unpackBay();

  return bank;
}
