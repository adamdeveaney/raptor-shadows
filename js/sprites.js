// Programmatic 16-bit VGA Pixel-Art Sprite & Tile Synthesizer for Raptor: Call of the Shadows

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Helper to draw symmetric or custom pixel art from an ASCII grid + palette
function drawPixelGrid(grid, palette, scale = 1) {
  const h = grid.length;
  const w = grid[0].length;
  const c = makeCanvas(w * scale, h * scale);
  const ctx = c.getContext('2d');
  for (let y = 0; y < h; y++) {
    const row = grid[y];
    for (let x = 0; x < w; x++) {
      const ch = row[x];
      const col = palette[ch];
      if (!col) continue;
      ctx.fillStyle = col;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  }
  return c;
}

// Create a dark silhouette shadow from any sprite canvas
function makeShadow(src) {
  const c = makeCanvas(src.width, src.height);
  const ctx = c.getContext('2d');
  ctx.drawImage(src, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

// Create a bright white hit-flash copy from any sprite canvas
function makeFlash(src) {
  const c = makeCanvas(src.width, src.height);
  const ctx = c.getContext('2d');
  ctx.drawImage(src, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

// Procedural pixel plotting helpers for crisp metallic shapes
function px(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function buildRaptorFrame(bank) {
  // bank: -2 (hard left), -1 (left), 0 (center), 1 (right), 2 (hard right)
  const w = 30;
  const h = 34;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const cx = 15;
  const wingShrink = Math.abs(bank) * 2;
  const shift = bank;

  // Metallic palette
  const hi = '#e3edf8';
  const mid = '#9eb3c9';
  const base = '#6f859e';
  const dark = '#3e5166';
  const deep = '#233040';
  const accent = '#d93829';
  const glass = '#3ee6ff';
  const glassHi = '#ccfaff';

  // Main swept delta wings
  const leftSpan = 13 - (bank < 0 ? wingShrink : Math.floor(wingShrink * 0.4));
  const rightSpan = 13 - (bank > 0 ? wingShrink : Math.floor(wingShrink * 0.4));

  for (let row = 0; row < 14; row++) {
    const t = row / 13;
    const lw = Math.max(2, Math.round(2 + t * leftSpan));
    const rw = Math.max(2, Math.round(2 + t * rightSpan));
    const y = 12 + row;
    // Left wing (lit side)
    px(ctx, cx - lw + shift * 0.3, y, lw, 1, row < 3 ? hi : row < 8 ? mid : base);
    // Right wing (shaded side)
    px(ctx, cx + shift * 0.3, y, rw, 1, row < 3 ? mid : row < 8 ? base : dark);
    // Leading edge highlight
    px(ctx, cx - lw + shift * 0.3, y, 2, 1, hi);
    px(ctx, cx + rw - 1 + shift * 0.3, y, 1, 1, deep);
  }

  // Wing red mercenary stripes & missile pylons
  px(ctx, cx - Math.max(4, leftSpan - 3), 18, 2, 6, accent);
  px(ctx, cx + Math.max(3, rightSpan - 4), 18, 2, 6, accent);
  px(ctx, cx - Math.max(6, leftSpan - 1), 19, 1, 5, deep);
  px(ctx, cx + Math.max(5, rightSpan - 2), 19, 1, 5, deep);

  // Rear stabilizers
  const tailL = Math.max(4, 7 - (bank < 0 ? 1 : 0));
  const tailR = Math.max(4, 7 - (bank > 0 ? 1 : 0));
  px(ctx, cx - tailL, 26, tailL, 4, dark);
  px(ctx, cx, 26, tailR, 4, deep);
  px(ctx, cx - tailL, 26, tailL - 1, 1, mid);

  // Central fuselage spine
  px(ctx, cx - 1, 2, 2, 5, hi);
  px(ctx, cx - 2, 5, 4, 5, mid);
  px(ctx, cx - 3, 9, 6, 18, base);
  px(ctx, cx - 2, 9, 2, 18, hi);
  px(ctx, cx + 1, 9, 2, 18, dark);
  px(ctx, cx - 3, 25, 6, 4, deep);

  // Cockpit canopy
  px(ctx, cx - 2 + Math.round(shift * 0.4), 9, 4, 8, '#16374d');
  px(ctx, cx - 1 + Math.round(shift * 0.4), 10, 2, 6, glass);
  px(ctx, cx - 1 + Math.round(shift * 0.4), 10, 1, 3, glassHi);

  // Twin vertical tail fins
  px(ctx, cx - 4 + Math.round(shift * 0.3), 23, 2, 7, hi);
  px(ctx, cx + 2 + Math.round(shift * 0.3), 23, 2, 7, dark);

  // Twin engine nozzles
  px(ctx, cx - 3, 29, 2, 2, '#5a3220');
  px(ctx, cx + 1, 29, 2, 2, '#5a3220');

  return c;
}

function buildEnemySprite(id) {
  switch (id) {
    case 'scout_jet': {
      const c = makeCanvas(20, 20);
      const ctx = c.getContext('2d');
      // Nose points DOWN (toward player)
      px(ctx, 9, 15, 2, 4, '#d9534f');
      px(ctx, 8, 5, 4, 11, '#8c9c70');
      px(ctx, 8, 5, 2, 10, '#b9c99b');
      // Wings
      px(ctx, 2, 6, 16, 4, '#5a6946');
      px(ctx, 3, 6, 14, 2, '#91a373');
      px(ctx, 5, 2, 10, 3, '#434f34');
      // Cockpit
      px(ctx, 9, 9, 2, 4, '#ffcc33');
      // Engine glow
      px(ctx, 9, 1, 2, 2, '#ff7722');
      return c;
    }

    case 'interceptor': {
      const c = makeCanvas(22, 22);
      const ctx = c.getContext('2d');
      // Swept forward-pointing delta facing down
      for (let i = 0; i < 11; i++) {
        const w = Math.max(2, 20 - i * 2);
        px(ctx, 11 - w / 2, 4 + i, w, 1, i < 4 ? '#4d6f96' : '#7ea6d1');
      }
      px(ctx, 9, 3, 4, 16, '#b0c9e3');
      px(ctx, 10, 15, 2, 5, '#ff4d4d');
      px(ctx, 9, 10, 4, 4, '#ffaa22');
      px(ctx, 10, 11, 2, 2, '#fff099');
      px(ctx, 4, 4, 2, 6, '#d93829');
      px(ctx, 16, 4, 2, 6, '#992218');
      return c;
    }

    case 'heavy_fighter': {
      const c = makeCanvas(26, 24);
      const ctx = c.getContext('2d');
      // Twin-boom armored fighter
      px(ctx, 3, 5, 20, 7, '#616c78');
      px(ctx, 4, 5, 18, 3, '#9aa8b8');
      px(ctx, 4, 4, 4, 16, '#7a8796');
      px(ctx, 18, 4, 4, 16, '#505b66');
      px(ctx, 5, 18, 2, 3, '#ff6622');
      px(ctx, 19, 18, 2, 3, '#ff6622');
      px(ctx, 10, 6, 6, 14, '#8d9bab');
      px(ctx, 11, 11, 4, 5, '#ff4433');
      px(ctx, 12, 12, 2, 2, '#ffd480');
      return c;
    }

    case 'gunship': {
      const c = makeCanvas(30, 28);
      const ctx = c.getContext('2d');
      // Wide armored assault craft
      px(ctx, 2, 9, 26, 8, '#5a6354');
      px(ctx, 3, 9, 24, 3, '#8f9c85');
      px(ctx, 7, 3, 16, 21, '#6f7a68');
      px(ctx, 9, 3, 6, 20, '#9ba892');
      px(ctx, 11, 17, 8, 6, '#3b4238');
      px(ctx, 12, 15, 6, 5, '#ff9922');
      px(ctx, 13, 16, 2, 2, '#fff5b8');
      // Side gun pods
      px(ctx, 3, 14, 4, 8, '#383f45');
      px(ctx, 23, 14, 4, 8, '#383f45');
      px(ctx, 4, 21, 2, 3, '#d93829');
      px(ctx, 24, 21, 2, 3, '#d93829');
      return c;
    }

    case 'bomber': {
      const c = makeCanvas(34, 30);
      const ctx = c.getContext('2d');
      // Massive heavy wing bomber
      px(ctx, 1, 9, 32, 9, '#5e5047');
      px(ctx, 2, 9, 30, 3, '#998477');
      px(ctx, 7, 4, 20, 12, '#756459');
      px(ctx, 12, 2, 10, 26, '#8c786b');
      px(ctx, 13, 3, 4, 24, '#bfa99b');
      px(ctx, 14, 20, 6, 5, '#3ee6ff');
      // Quad engine nacelles
      px(ctx, 5, 16, 4, 6, '#38322e');
      px(ctx, 25, 16, 4, 6, '#38322e');
      px(ctx, 9, 2, 3, 4, '#ff6622');
      px(ctx, 22, 2, 3, 4, '#ff6622');
      return c;
    }

    case 'stealth_drone': {
      const c = makeCanvas(20, 20);
      const ctx = c.getContext('2d');
      // Flying wing obsidian drone
      for (let y = 0; y < 12; y++) {
        const half = Math.max(1, 9 - Math.floor(y * 0.8));
        px(ctx, 10 - half, 4 + y, half * 2, 2, y < 3 ? '#524470' : '#2e2542');
      }
      px(ctx, 9, 10, 2, 5, '#ff2a55');
      px(ctx, 6, 8, 2, 2, '#c866ff');
      px(ctx, 12, 8, 2, 2, '#c866ff');
      return c;
    }

    case 'laser_corvette': {
      const c = makeCanvas(30, 28);
      const ctx = c.getContext('2d');
      px(ctx, 4, 6, 22, 10, '#44556b');
      px(ctx, 6, 6, 18, 4, '#7e99bd');
      px(ctx, 10, 2, 10, 22, '#627894');
      px(ctx, 12, 3, 4, 20, '#b5cce6');
      // Twin laser prongs
      px(ctx, 8, 16, 4, 10, '#9fb7d4');
      px(ctx, 18, 16, 4, 10, '#50647d');
      px(ctx, 9, 24, 2, 3, '#ff3355');
      px(ctx, 19, 24, 2, 3, '#ff3355');
      px(ctx, 13, 12, 4, 5, '#3ee6ff');
      return c;
    }

    case 'alien_striker': {
      const c = makeCanvas(24, 24);
      const ctx = c.getContext('2d');
      // Crescent chrome alien fighter
      px(ctx, 3, 6, 18, 8, '#305459');
      px(ctx, 2, 10, 5, 11, '#4d8a8f');
      px(ctx, 17, 10, 5, 11, '#26464a');
      px(ctx, 8, 3, 8, 15, '#599aa1');
      px(ctx, 10, 4, 3, 12, '#a8f0f0');
      px(ctx, 10, 11, 4, 5, '#33ff99');
      px(ctx, 11, 12, 2, 2, '#ffffff');
      return c;
    }

    case 'plasma_wraith': {
      const c = makeCanvas(32, 28);
      const ctx = c.getContext('2d');
      // Alien manta heavy warship
      px(ctx, 2, 6, 28, 10, '#4a2966');
      px(ctx, 4, 6, 24, 4, '#8852b5');
      px(ctx, 1, 12, 7, 12, '#6a3b91');
      px(ctx, 24, 12, 7, 12, '#3a1d54');
      px(ctx, 10, 2, 12, 22, '#5c3480');
      px(ctx, 13, 8, 6, 10, '#d65cff');
      px(ctx, 14, 11, 4, 5, '#fff0ff');
      px(ctx, 3, 22, 3, 3, '#3ee6ff');
      px(ctx, 26, 22, 3, 3, '#3ee6ff');
      return c;
    }

    // === GROUND & SEA ===
    case 'tank': {
      const c = makeCanvas(20, 22);
      const ctx = c.getContext('2d');
      // Treads
      px(ctx, 2, 2, 4, 18, '#2b2d28');
      px(ctx, 14, 2, 4, 18, '#2b2d28');
      for (let y = 3; y < 19; y += 3) {
        px(ctx, 2, y, 4, 1, '#4b4f46');
        px(ctx, 14, y, 4, 1, '#4b4f46');
      }
      // Armored hull
      px(ctx, 5, 3, 10, 16, '#5c6b48');
      px(ctx, 6, 4, 4, 14, '#7d8f64');
      // Turret + barrel
      px(ctx, 6, 7, 8, 8, '#73855a');
      px(ctx, 7, 8, 4, 4, '#9cb080');
      px(ctx, 9, 14, 2, 7, '#3b4232');
      return c;
    }

    case 'missile_truck': {
      const c = makeCanvas(22, 24);
      const ctx = c.getContext('2d');
      px(ctx, 4, 2, 14, 20, '#4f574b');
      px(ctx, 5, 3, 12, 6, '#7a8575'); // cab
      px(ctx, 7, 4, 8, 3, '#263847');
      // Missile rack
      px(ctx, 5, 10, 12, 10, '#363d34');
      px(ctx, 6, 11, 3, 8, '#d9d9d9');
      px(ctx, 10, 11, 3, 8, '#d9d9d9');
      px(ctx, 14, 11, 2, 8, '#d9d9d9');
      px(ctx, 6, 11, 3, 2, '#ff4433');
      px(ctx, 10, 11, 3, 2, '#ff4433');
      return c;
    }

    case 'aa_turret': {
      const c = makeCanvas(20, 20);
      const ctx = c.getContext('2d');
      px(ctx, 2, 2, 16, 16, '#4a525c');
      px(ctx, 4, 4, 12, 12, '#697482');
      px(ctx, 6, 6, 8, 8, '#8f9dad');
      px(ctx, 7, 13, 2, 6, '#2b323b');
      px(ctx, 11, 13, 2, 6, '#2b323b');
      px(ctx, 8, 8, 4, 4, '#ffb636');
      return c;
    }

    case 'bunker_turret': {
      const c = makeCanvas(28, 26);
      const ctx = c.getContext('2d');
      px(ctx, 2, 2, 24, 22, '#3c454f');
      px(ctx, 4, 4, 20, 18, '#5f6c7a');
      px(ctx, 4, 4, 20, 3, '#90a0b0');
      px(ctx, 8, 7, 12, 11, '#798899');
      px(ctx, 10, 9, 8, 6, '#28323d');
      px(ctx, 12, 10, 4, 4, '#ff3333');
      px(ctx, 9, 17, 3, 8, '#2b3138');
      px(ctx, 16, 17, 3, 8, '#2b3138');
      return c;
    }

    case 'rail_turret': {
      const c = makeCanvas(24, 24);
      const ctx = c.getContext('2d');
      px(ctx, 3, 3, 18, 18, '#222b3d');
      px(ctx, 5, 5, 14, 14, '#3a4b6b');
      px(ctx, 8, 8, 8, 8, '#6684ba');
      px(ctx, 10, 10, 4, 4, '#3ee6ff');
      px(ctx, 10, 14, 4, 9, '#94c4ff');
      px(ctx, 11, 16, 2, 7, '#ffffff');
      return c;
    }

    case 'patrol_boat': {
      const c = makeCanvas(20, 30);
      const ctx = c.getContext('2d');
      // White water wake
      px(ctx, 6, 1, 8, 4, 'rgba(200,235,255,0.55)');
      // Hull
      px(ctx, 5, 4, 10, 20, '#5a6b7c');
      px(ctx, 7, 24, 6, 4, '#7d92a8');
      px(ctx, 9, 28, 2, 2, '#b0c4d9');
      px(ctx, 7, 8, 6, 10, '#8ba0b5');
      px(ctx, 8, 18, 4, 4, '#35424f');
      px(ctx, 9, 21, 2, 5, '#1d2630');
      return c;
    }

    case 'battleship': {
      const c = makeCanvas(30, 52);
      const ctx = c.getContext('2d');
      px(ctx, 8, 1, 14, 4, 'rgba(200,240,255,0.45)');
      px(ctx, 6, 4, 18, 40, '#4f5e6e');
      px(ctx, 8, 6, 7, 38, '#778a9e');
      px(ctx, 9, 44, 12, 5, '#66788a');
      px(ctx, 12, 49, 6, 3, '#96abc0');
      // Superstructure & dual turrets
      px(ctx, 10, 12, 10, 16, '#8ea3b8');
      px(ctx, 12, 15, 6, 8, '#364452');
      px(ctx, 11, 31, 8, 7, '#a5bad0');
      px(ctx, 13, 37, 4, 7, '#27313b');
      px(ctx, 11, 6, 8, 5, '#9cb0c4');
      px(ctx, 13, 1, 4, 5, '#27313b');
      return c;
    }

    // === BUILDINGS ===
    case 'radar_tower': {
      const c = makeCanvas(22, 22);
      const ctx = c.getContext('2d');
      px(ctx, 2, 2, 18, 18, '#4a5259');
      px(ctx, 4, 4, 14, 14, '#727e8a');
      px(ctx, 7, 7, 8, 8, '#c9d6e3');
      px(ctx, 9, 9, 4, 4, '#3ee6ff');
      px(ctx, 10, 4, 2, 7, '#e6eef8');
      return c;
    }

    case 'oil_tank': {
      const c = makeCanvas(24, 24);
      const ctx = c.getContext('2d');
      px(ctx, 2, 3, 20, 18, '#54463c');
      px(ctx, 4, 5, 16, 14, '#b58d53');
      px(ctx, 6, 6, 12, 5, '#e8c484');
      px(ctx, 4, 11, 16, 2, '#d93829');
      px(ctx, 10, 9, 4, 6, '#755c3c');
      return c;
    }

    case 'factory': {
      const c = makeCanvas(32, 28);
      const ctx = c.getContext('2d');
      px(ctx, 2, 2, 28, 24, '#3d454f');
      px(ctx, 4, 4, 24, 20, '#687687');
      // Sawtooth roof ribs
      for (let x = 5; x < 26; x += 5) {
        px(ctx, x, 5, 2, 18, '#9cb0c7');
        px(ctx, x + 2, 5, 1, 18, '#3b444f');
      }
      // Smokestacks
      px(ctx, 5, 5, 4, 4, '#242930');
      px(ctx, 6, 6, 2, 2, '#ff7722');
      px(ctx, 23, 5, 4, 4, '#242930');
      px(ctx, 24, 6, 2, 2, '#ff7722');
      return c;
    }

    case 'power_core': {
      const c = makeCanvas(26, 26);
      const ctx = c.getContext('2d');
      px(ctx, 2, 2, 22, 22, '#2a3347');
      px(ctx, 4, 4, 18, 18, '#4e6185');
      px(ctx, 7, 7, 12, 12, '#1a2738');
      px(ctx, 9, 9, 8, 8, '#3ee6ff');
      px(ctx, 11, 11, 4, 4, '#ffffff');
      return c;
    }

    // === BOSSES ===
    case 'boss_bravo_mid':
    case 'boss_tango_mid': {
      const isTango = id === 'boss_tango_mid';
      const w = isTango ? 84 : 68;
      const h = isTango ? 54 : 52;
      const c = makeCanvas(w, h);
      const ctx = c.getContext('2d');
      const main = isTango ? '#5c6b4d' : '#586778';
      const hi = isTango ? '#93a67e' : '#94a7bd';
      const dk = isTango ? '#323b29' : '#2d3742';
      px(ctx, 2, 4, w - 4, h - 8, dk);
      px(ctx, 5, 7, w - 10, h - 14, main);
      px(ctx, 5, 7, w - 10, 4, hi);
      // Armored plating seams
      px(ctx, Math.floor(w / 2) - 10, 10, 20, h - 20, dk);
      px(ctx, Math.floor(w / 2) - 7, 13, 14, h - 26, hi);
      // Glowing central reactor core
      px(ctx, Math.floor(w / 2) - 5, Math.floor(h / 2) - 5, 10, 10, '#ff4433');
      px(ctx, Math.floor(w / 2) - 3, Math.floor(h / 2) - 3, 6, 6, '#ffdd55');
      // Caution stripes
      for (let x = 8; x < w - 10; x += 6) {
        px(ctx, x, h - 9, 3, 3, '#ffb636');
      }
      return c;
    }

    case 'boss_bravo_final': {
      const c = makeCanvas(88, 66);
      const ctx = c.getContext('2d');
      // Aegis Command Dreadnought
      px(ctx, 4, 16, 80, 22, '#4a5a6e');
      px(ctx, 6, 16, 76, 6, '#8ea4bd');
      px(ctx, 16, 6, 56, 42, '#62768f');
      px(ctx, 18, 8, 22, 38, '#8da4bf');
      px(ctx, 32, 2, 24, 58, '#758aa3');
      px(ctx, 35, 4, 8, 54, '#b8cce0');
      // Nose cannons
      px(ctx, 36, 56, 4, 8, '#2d3742');
      px(ctx, 48, 56, 4, 8, '#2d3742');
      // Bridge & core
      px(ctx, 38, 26, 12, 16, '#1a2f42');
      px(ctx, 40, 29, 8, 10, '#3ee6ff');
      px(ctx, 41, 30, 3, 4, '#ffffff');
      // Red insignia stripes
      px(ctx, 20, 18, 4, 18, '#d93829');
      px(ctx, 64, 18, 4, 18, '#d93829');
      return c;
    }

    case 'boss_tango_final': {
      const c = makeCanvas(96, 72);
      const ctx = c.getContext('2d');
      // Valkyrie Heavy Cruiser
      px(ctx, 4, 14, 88, 26, '#5c4d42');
      px(ctx, 6, 14, 84, 6, '#a38b79');
      px(ctx, 14, 6, 68, 48, '#756254');
      px(ctx, 18, 8, 24, 44, '#9c8574');
      px(ctx, 34, 2, 28, 64, '#877263');
      px(ctx, 38, 4, 10, 58, '#c7b2a1');
      // Wingtip forward spikes
      px(ctx, 6, 36, 8, 20, '#3d332c');
      px(ctx, 82, 36, 8, 20, '#3d332c');
      // Central plasma core
      px(ctx, 41, 24, 14, 18, '#361614');
      px(ctx, 43, 27, 10, 12, '#ff6622');
      px(ctx, 45, 29, 6, 6, '#fff099');
      return c;
    }

    case 'boss_outer_mid': {
      const c = makeCanvas(86, 66);
      const ctx = c.getContext('2d');
      // Obsidian Hex Defense Grid
      px(ctx, 12, 4, 62, 58, '#281f3d');
      px(ctx, 4, 14, 78, 38, '#3d2f5e');
      px(ctx, 10, 10, 66, 46, '#564385');
      px(ctx, 16, 16, 54, 34, '#241b38');
      // Glowing energy conduits
      px(ctx, 12, 31, 62, 4, '#3ee6ff');
      px(ctx, 41, 10, 4, 46, '#3ee6ff');
      px(ctx, 33, 23, 20, 20, '#d94dff');
      px(ctx, 37, 27, 12, 12, '#ffffff');
      return c;
    }

    case 'boss_outer_final': {
      const c = makeCanvas(112, 82);
      const ctx = c.getContext('2d');
      // Shadow Core Dreadnought — iconic massive cores-and-turrets finale
      px(ctx, 4, 12, 104, 52, '#222b3d');
      px(ctx, 8, 8, 96, 60, '#374663');
      px(ctx, 14, 12, 84, 52, '#4e6287');
      px(ctx, 20, 4, 72, 72, '#3a4b6b');
      // Metallic highlight bevels
      px(ctx, 10, 10, 92, 4, '#8ba6d6');
      px(ctx, 22, 6, 68, 4, '#b5cef7');
      // Energy channels connecting turrets to core
      px(ctx, 14, 38, 84, 6, '#1b263b');
      px(ctx, 16, 40, 80, 2, '#3ee6ff');
      px(ctx, 53, 10, 6, 64, '#1b263b');
      px(ctx, 55, 12, 2, 60, '#3ee6ff');
      // Central Shadow Core
      px(ctx, 40, 25, 32, 32, '#1d102b');
      px(ctx, 44, 29, 24, 24, '#c726ff');
      px(ctx, 48, 33, 16, 16, '#ff66aa');
      px(ctx, 52, 37, 8, 8, '#ffffff');
      // Forward fangs
      px(ctx, 22, 66, 10, 14, '#7a95c4');
      px(ctx, 80, 66, 10, 14, '#7a95c4');
      return c;
    }

    default: {
      const c = makeCanvas(20, 20);
      const ctx = c.getContext('2d');
      px(ctx, 2, 2, 16, 16, '#888');
      return c;
    }
  }
}

function buildBossTurret(dead = false) {
  const c = makeCanvas(18, 18);
  const ctx = c.getContext('2d');
  if (dead) {
    px(ctx, 2, 2, 14, 14, '#1c1f24');
    px(ctx, 4, 4, 10, 10, '#302520');
    px(ctx, 6, 6, 6, 6, '#121212');
    return c;
  }
  px(ctx, 2, 2, 14, 14, '#2c3747');
  px(ctx, 3, 3, 12, 12, '#7389a6');
  px(ctx, 4, 4, 5, 5, '#bfd2e8');
  px(ctx, 6, 6, 6, 6, '#ff3d4d');
  px(ctx, 7, 11, 4, 6, '#232c38');
  return c;
}

function buildCraterSprite(w = 24, h = 24) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  px(ctx, 3, 3, w - 6, h - 6, '#232629');
  px(ctx, 5, 5, w - 10, h - 10, '#141618');
  px(ctx, 2, 6, 3, 3, '#4a4e54');
  px(ctx, w - 6, h - 7, 4, 3, '#4a4e54');
  px(ctx, Math.floor(w / 2) - 2, Math.floor(h / 2) - 2, 4, 4, '#362318');
  return c;
}

function buildPickupSprite(kind) {
  const c = makeCanvas(14, 14);
  const ctx = c.getContext('2d');
  if (kind === 'cash') {
    px(ctx, 1, 2, 12, 10, '#7a5208');
    px(ctx, 2, 3, 10, 8, '#ffb636');
    px(ctx, 3, 4, 8, 2, '#fff099');
    px(ctx, 6, 5, 2, 5, '#543500');
  } else if (kind === 'hull') {
    px(ctx, 1, 1, 12, 12, '#144d2a');
    px(ctx, 2, 2, 10, 10, '#36d975');
    px(ctx, 6, 4, 2, 6, '#ffffff');
    px(ctx, 4, 6, 6, 2, '#ffffff');
  } else {
    // shield
    px(ctx, 1, 1, 12, 12, '#134066');
    px(ctx, 2, 2, 10, 10, '#3ee6ff');
    px(ctx, 4, 4, 6, 6, '#d9fcff');
  }
  return c;
}

function buildWeaponIcon(id) {
  const c = makeCanvas(24, 24);
  const ctx = c.getContext('2d');
  px(ctx, 1, 1, 22, 22, '#0b1524');
  switch (id) {
    case 'machine_gun':
      px(ctx, 7, 5, 3, 14, '#c2d4e8');
      px(ctx, 14, 5, 3, 14, '#c2d4e8');
      px(ctx, 7, 3, 3, 3, '#ffb636');
      px(ctx, 14, 3, 3, 3, '#ffb636');
      break;
    case 'plasma_cannon':
      px(ctx, 9, 4, 6, 16, '#1f91d9');
      px(ctx, 11, 5, 2, 14, '#aef9ff');
      break;
    case 'micro_missiles':
      for (const x of [5, 11, 17]) {
        px(ctx, x, 6, 2, 11, '#dce8f5');
        px(ctx, x, 4, 2, 3, '#ff4d4d');
        px(ctx, x, 17, 2, 3, '#ff9922');
      }
      break;
    case 'air_to_air':
      px(ctx, 10, 3, 4, 15, '#e8f1fa');
      px(ctx, 10, 3, 4, 4, '#3ee6ff');
      px(ctx, 6, 12, 12, 3, '#8aa0b8');
      px(ctx, 11, 18, 2, 3, '#ff8822');
      break;
    case 'air_to_ground':
      px(ctx, 9, 4, 6, 14, '#8b9c6e');
      px(ctx, 9, 4, 6, 4, '#ffb636');
      px(ctx, 6, 14, 12, 3, '#5c6b47');
      px(ctx, 10, 18, 4, 3, '#ff5522');
      break;
    case 'dumbfire':
      px(ctx, 6, 5, 4, 14, '#d9534f');
      px(ctx, 14, 5, 4, 14, '#d9534f');
      px(ctx, 7, 3, 2, 3, '#fff099');
      px(ctx, 15, 3, 2, 3, '#fff099');
      break;
    case 'missile_pod':
      px(ctx, 5, 6, 14, 13, '#5f738a');
      for (const [x, y] of [[7, 8], [13, 8], [7, 13], [13, 13]]) {
        px(ctx, x, y, 4, 4, '#ff5544');
        px(ctx, x + 1, y + 1, 2, 2, '#fff099');
      }
      break;
    case 'auto_minigun':
      px(ctx, 6, 11, 12, 9, '#62768c');
      px(ctx, 9, 3, 2, 10, '#d0e0f0');
      px(ctx, 13, 3, 2, 10, '#d0e0f0');
      px(ctx, 11, 14, 2, 2, '#43f07d');
      break;
    case 'power_disruptor':
      px(ctx, 6, 6, 12, 12, '#1d5e8a');
      px(ctx, 8, 8, 8, 8, '#3ee6ff');
      px(ctx, 10, 10, 4, 4, '#ffffff');
      break;
    case 'laser_turret':
      px(ctx, 7, 12, 10, 8, '#667b91');
      px(ctx, 11, 2, 2, 12, '#ff3355');
      px(ctx, 10, 10, 4, 4, '#ffb636');
      break;
    case 'pulse_cannon':
      px(ctx, 8, 3, 8, 6, '#5eff9c');
      px(ctx, 9, 11, 6, 4, '#36d975');
      px(ctx, 10, 17, 4, 4, '#1d8a4b');
      break;
    case 'deathray':
      px(ctx, 8, 2, 8, 20, '#b53dff');
      px(ctx, 10, 2, 4, 20, '#f2c7ff');
      px(ctx, 11, 2, 2, 20, '#ffffff');
      break;
    case 'twin_laser':
      px(ctx, 5, 2, 5, 20, '#1ca6ff');
      px(ctx, 7, 2, 1, 20, '#ffffff');
      px(ctx, 14, 2, 5, 20, '#1ca6ff');
      px(ctx, 16, 2, 1, 20, '#ffffff');
      break;
    case 'energy_module':
      px(ctx, 5, 5, 14, 14, '#248f4d');
      px(ctx, 10, 7, 4, 10, '#ffffff');
      px(ctx, 7, 10, 10, 4, '#ffffff');
      break;
    case 'phase_shield':
      px(ctx, 5, 4, 14, 15, '#1e88d9');
      px(ctx, 7, 6, 10, 11, '#5ef2ff');
      px(ctx, 9, 8, 6, 7, '#e6fdff');
      break;
    case 'ion_scanner':
      px(ctx, 4, 5, 16, 14, '#1b4731');
      px(ctx, 6, 7, 12, 10, '#0a1f15');
      px(ctx, 6, 11, 12, 2, '#43f07d');
      px(ctx, 11, 7, 2, 10, '#43f07d');
      px(ctx, 14, 9, 2, 2, '#ff4d4d');
      break;
    case 'mega_bomb':
      px(ctx, 6, 6, 12, 12, '#d9481f');
      px(ctx, 8, 8, 8, 8, '#ffb636');
      px(ctx, 10, 10, 4, 4, '#fff9d6');
      break;
    default:
      px(ctx, 6, 6, 12, 12, '#667788');
  }
  return c;
}

// Pre-render rich 32x32 pixel terrain tiles for each sector theme
function buildSectorTiles(theme) {
  const tiles = {};
  const S = 32;

  function makeTile(fn) {
    const c = makeCanvas(S, S);
    const ctx = c.getContext('2d');
    fn(ctx, S);
    return c;
  }

  if (theme === 'coastal') {
    // Deep water, island grass, sandy base, concrete tarmac, runway
    tiles.water = makeTile((ctx) => {
      px(ctx, 0, 0, S, S, '#0f365c');
      for (let i = 0; i < 12; i++) {
        px(ctx, (i * 11) % 28, (i * 7) % 30, 4, 1, '#184b7a');
        px(ctx, (i * 13 + 3) % 28, (i * 9 + 4) % 30, 3, 1, '#0b2947');
      }
    });
    tiles.water2 = makeTile((ctx) => {
      px(ctx, 0, 0, S, S, '#113c66');
      for (let i = 0; i < 10; i++) {
        px(ctx, (i * 9 + 2) % 28, (i * 11 + 1) % 30, 5, 1, '#23639c');
      }
    });
    tiles.land = makeTile((ctx) => {
      px(ctx, 0, 0, S, S, '#2b5e35');
      for (let i = 0; i < 16; i++) {
        px(ctx, (i * 7) % 30, (i * 11) % 30, 3, 3, i % 2 ? '#397543' : '#214a29');
      }
    });
    tiles.base = makeTile((ctx) => {
      px(ctx, 0, 0, S, S, '#4d5863');
      px(ctx, 0, 0, S, 1, '#687685');
      px(ctx, 0, 0, 1, S, '#687685');
      px(ctx, 15, 0, 1, S, '#3a434d');
      px(ctx, 0, 15, S, 1, '#3a434d');
      px(ctx, 3, 3, 3, 3, '#3c4652');
    });
    tiles.runway = makeTile((ctx) => {
      px(ctx, 0, 0, S, S, '#373f47');
      px(ctx, 1, 0, 1, S, '#7c8a99');
      px(ctx, S - 2, 0, 1, S, '#7c8a99');
      px(ctx, 15, 4, 2, 10, '#d9c866');
      px(ctx, 15, 20, 2, 10, '#d9c866');
    });
  } else if (theme === 'jungle') {
    tiles.water = makeTile((ctx) => {
      px(ctx, 0, 0, S, S, '#15423d');
      for (let i = 0; i < 10; i++) {
        px(ctx, (i * 11) % 28, (i * 7) % 30, 5, 1, '#215e57');
      }
    });
    tiles.water2 = makeTile((ctx) => {
      px(ctx, 0, 0, S, S, '#1b4f48');
      for (let i = 0; i < 8; i++) {
        px(ctx, (i * 13) % 27, (i * 9) % 30, 4, 1, '#2d756d');
      }
    });
    tiles.land = makeTile((ctx) => {
      px(ctx, 0, 0, S, S, '#224522');
      for (let i = 0; i < 18; i++) {
        px(ctx, (i * 5) % 28, (i * 9) % 28, 4, 4, i % 3 === 0 ? '#366931' : '#183318');
      }
    });
    tiles.base = makeTile((ctx) => {
      px(ctx, 0, 0, S, S, '#59483b');
      px(ctx, 0, 0, S, 2, '#786251');
      for (let i = 0; i < 10; i++) {
        px(ctx, (i * 9) % 28, (i * 13) % 28, 4, 2, '#42352b');
      }
    });
    tiles.runway = makeTile((ctx) => {
      px(ctx, 0, 0, S, S, '#423c37');
      px(ctx, 0, 0, 2, S, '#736559');
      px(ctx, S - 2, 0, 2, S, '#736559');
      px(ctx, 14, 2, 4, 12, '#c98838');
      px(ctx, 14, 18, 4, 12, '#c98838');
    });
  } else {
    // Alien / Outer Regions
    tiles.water = makeTile((ctx) => {
      px(ctx, 0, 0, S, S, '#0a0f1c');
      for (let i = 0; i < 8; i++) {
        px(ctx, (i * 13) % 30, (i * 17) % 30, 1, 1, i % 2 ? '#5974a6' : '#3ee6ff');
      }
    });
    tiles.water2 = makeTile((ctx) => {
      px(ctx, 0, 0, S, S, '#0e1526');
      px(ctx, 0, 15, S, 1, '#1a2742');
      px(ctx, 15, 0, 1, S, '#1a2742');
    });
    tiles.land = makeTile((ctx) => {
      px(ctx, 0, 0, S, S, '#1b2236');
      px(ctx, 1, 1, S - 2, S - 2, '#232d47');
      px(ctx, 3, 3, 26, 1, '#394973');
      px(ctx, 6, 16, 20, 1, '#151c2e');
    });
    tiles.base = makeTile((ctx) => {
      px(ctx, 0, 0, S, S, '#222b45');
      px(ctx, 0, 0, S, 1, '#44588a');
      px(ctx, 0, 0, 1, S, '#44588a');
      px(ctx, 6, 6, 20, 20, '#182036');
      px(ctx, 14, 6, 4, 20, '#2a3d66');
      px(ctx, 15, 8, 2, 16, '#269eb8');
    });
    tiles.runway = makeTile((ctx) => {
      px(ctx, 0, 0, S, S, '#1a243b');
      px(ctx, 2, 0, 2, S, '#3ee6ff');
      px(ctx, S - 4, 0, 2, S, '#3ee6ff');
      px(ctx, 15, 0, 2, S, '#7e3ff2');
    });
  }

  return tiles;
}

export function createSpriteBank(enemyIds, itemIds) {
  const bank = {
    player: {},
    playerShadow: {},
    enemies: {},
    enemyShadows: {},
    enemyFlashes: {},
    bossTurret: buildBossTurret(false),
    bossTurretDead: buildBossTurret(true),
    crater: buildCraterSprite(24, 24),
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

  return bank;
}
