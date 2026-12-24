// Continuous Seamless 2x Hi-Bit Landscape & Parallax Atmosphere Generator
// Renders a long, unbroken 540x3072 (3.2 screens tall) painted world per sector & wave
// with periodic heightmap relief shading, shorelines, roads, bridges, harbors, trees, canyons, and megastructures.

const MAP_W = 540;
const MAP_H = 3072; // Seamless vertical loop, safely under 4096 mobile GPU texture limit
const TWO_PI = Math.PI * 2;

const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Fast seeded PRNG (Mulberry32)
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

// Smooth vertically-periodic 2D fBM noise using harmonic waves (guarantees zero loop seam at y=0 / y=MAP_H!)
function createPeriodicNoise(seed) {
  const rng = makeRng(seed);
  const octaves = [];
  // Vertical frequency ky MUST be an integer so sin/cos wraps seamlessly over [0, MAP_H]
  const configs = [
    { kx: 1.4, ky: 2, amp: 0.44 },
    { kx: 2.3, ky: 3, amp: 0.28 },
    { kx: 3.7, ky: 5, amp: 0.17 },
    { kx: 6.2, ky: 9, amp: 0.085 },
    { kx: 11.5, ky: 17, amp: 0.045 },
    { kx: 19.0, ky: 29, amp: 0.025 },
  ];
  for (const cfg of configs) {
    octaves.push({
      kx: cfg.kx,
      ky: cfg.ky,
      amp: cfg.amp,
      p1: rng() * TWO_PI,
      p2: rng() * TWO_PI,
      skew: (rng() - 0.5) * 1.6,
    });
  }

  return function sample(nx, ny) {
    // nx in [0, 1], ny in [0, 1) periodic
    let sum = 0;
    const ty = ny * TWO_PI;
    const tx = nx * TWO_PI;
    for (let i = 0; i < octaves.length; i++) {
      const o = octaves[i];
      const a = Math.sin(tx * o.kx + ty * o.ky + o.p1);
      const b = Math.cos(tx * o.kx * 0.85 - ty * o.ky + o.p2 + o.skew * Math.sin(ty * Math.max(1, Math.floor(o.ky / 2))));
      sum += (a * 0.55 + b * 0.45) * o.amp;
    }
    return sum; // approx [-1, 1]
  };
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerpColor(a, b, t) {
  return [
    Math.round(a[0] + (b[0] - a[0]) * t),
    Math.round(a[1] + (b[1] - a[1]) * t),
    Math.round(a[2] + (b[2] - a[2]) * t),
  ];
}

function setRgb(data, idx, r, g, b) {
  data[idx] = clamp(r, 0, 255);
  data[idx + 1] = clamp(g, 0, 255);
  data[idx + 2] = clamp(b, 0, 255);
  data[idx + 3] = 255;
}

function px(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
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

// Helper to draw seamlessly across top/bottom seam of MAP_H
function drawWrapped(ctx, y, fn) {
  fn(y);
  if (y < 260) fn(y + MAP_H);
  if (y > MAP_H - 260) fn(y - MAP_H);
}

// Detailed pixel-art tree cluster with directional cast shadow
function drawTreeCluster(ctx, x, y, r, dark, mid, hi) {
  pixelCircle(ctx, x + 4, y + 5, r, 'rgba(8, 18, 12, 0.48)');
  pixelCircle(ctx, x, y, r, dark);
  pixelCircle(ctx, x - 1, y - 1, Math.max(2, r - 2), mid);
  pixelCircle(ctx, x - Math.ceil(r * 0.35), y - Math.ceil(r * 0.35), Math.max(1, Math.floor(r * 0.45)), hi);
}

// Detailed concrete airbase / helipad / harbor architecture
function drawAirbaseRunway(ctx, x, y, w, h, theme) {
  const tarmac = theme === 'jungle' ? '#3d3731' : '#353e47';
  const rim = theme === 'jungle' ? '#6e6052' : '#7b8a99';
  const stripe = theme === 'jungle' ? '#e39e36' : '#f0df78';

  // Cast embankment border
  px(ctx, x - 6, y - 6, w + 12, h + 12, 'rgba(10,14,18,0.45)');
  px(ctx, x - 4, y - 4, w + 8, h + 8, rim);
  px(ctx, x, y, w, h, tarmac);

  // Subtle asphalt grain seams
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  for (let sy = y + 16; sy < y + h - 8; sy += 24) {
    ctx.fillRect(x, sy, w, 1);
  }
  // Edge lines
  px(ctx, x + 4, y + 4, 2, h - 8, '#c5d0db');
  px(ctx, x + w - 6, y + 4, 2, h - 8, '#c5d0db');
  // Threshold zebra bars at both ends
  for (let bx = x + 10; bx < x + w - 12; bx += 8) {
    px(ctx, bx, y + 10, 4, 18, '#dce4ed');
    px(ctx, bx, y + h - 28, 4, 18, '#dce4ed');
  }
  // Center dashed line
  for (let cy = y + 42; cy < y + h - 42; cy += 30) {
    px(ctx, x + w / 2 - 2, cy, 4, 16, stripe);
  }
  // Runway approach amber/red lights
  for (let ly = y + 16; ly < y + h - 16; ly += 36) {
    px(ctx, x - 3, ly, 3, 3, '#ffae36');
    px(ctx, x + w, ly, 3, 3, '#ffae36');
  }
}

function drawHelipad(ctx, cx, cy, r) {
  px(ctx, cx - r - 3, cy - r - 3, (r + 3) * 2, (r + 3) * 2, 'rgba(0,0,0,0.42)');
  px(ctx, cx - r, cy - r, r * 2, r * 2, '#5a6673');
  px(ctx, cx - r + 2, cy - r + 2, r * 2 - 4, r * 2 - 4, '#3d4752');
  // Yellow octagonal pad circle & H
  pixelCircle(ctx, cx, cy, r - 6, '#505b66');
  px(ctx, cx - 8, cy - 10, 3, 20, '#ffd86b');
  px(ctx, cx + 5, cy - 10, 3, 20, '#ffd86b');
  px(ctx, cx - 5, cy - 2, 10, 3, '#ffd86b');
  // Corner beacons
  px(ctx, cx - r + 3, cy - r + 3, 3, 3, '#43f07d');
  px(ctx, cx + r - 6, cy - r + 3, 3, 3, '#43f07d');
  px(ctx, cx - r + 3, cy + r - 6, 3, 3, '#43f07d');
  px(ctx, cx + r - 6, cy + r - 6, 3, 3, '#43f07d');
}

function drawBridge(ctx, x1, x2, y, h, theme) {
  const w = x2 - x1;
  if (w < 24) return;
  const deck = theme === 'jungle' ? '#4a433b' : '#4a5561';
  const rail = theme === 'jungle' ? '#857564' : '#96a8ba';
  // Shadow on water below bridge
  px(ctx, x1, y + h, w, 12, 'rgba(0, 8, 16, 0.45)');
  // Structural deck
  px(ctx, x1, y, w, h, deck);
  px(ctx, x1, y, w, 3, rail);
  px(ctx, x1, y + h - 3, w, 3, '#252d36');
  // Center road divider
  for (let rx = x1 + 8; rx < x2 - 8; rx += 16) {
    px(ctx, rx, y + Math.floor(h / 2) - 1, 8, 2, '#e3cb66');
  }
  // Support pylons
  for (let px0 = x1 + 20; px0 < x2 - 16; px0 += 42) {
    px(ctx, px0, y - 3, 6, h + 6, '#758799');
    px(ctx, px0 + 1, y - 2, 2, h + 4, '#c2d4e8');
  }
}

function drawHarborPier(ctx, x, y, w, h) {
  px(ctx, x + 3, y + 4, w, h, 'rgba(0,10,20,0.42)');
  px(ctx, x, y, w, h, '#697685');
  px(ctx, x, y, w, 2, '#a3b4c7');
  px(ctx, x, y + h - 2, w, 2, '#343e4a');
  // Mooring bollards & crates
  for (let bx = x + 6; bx < x + w - 6; bx += 14) {
    px(ctx, bx, y + 3, 3, 3, '#262d36');
    px(ctx, bx, y + h - 6, 3, 3, '#262d36');
  }
}

// =========================================================================
// 1) BRAVO SECTOR — CONTINUOUS COASTAL ARCHIPELAGO & CORPORATE AIRBASES
// =========================================================================
function buildBravoBackdrop(seed) {
  const c = makeCanvas(MAP_W, MAP_H);
  const ctx = c.getContext('2d');
  const rng = makeRng(seed * 97 + 11);
  const nLand = createPeriodicNoise(seed * 13 + 3);
  const nDetail = createPeriodicNoise(seed * 29 + 19);

  // Evaluate continuous heightfield at crisp 2px pixel-art grid (270 x 1536) for razor-sharp VGA dithering
  const GW = MAP_W / 2;
  const GH = MAP_H / 2;
  const heights = new Float32Array(GW * GH);

  for (let gy = 0; gy < GH; gy++) {
    const ny = gy / GH;
    for (let gx = 0; gx < GW; gx++) {
      const nx = gx / GW;
      // Shape archipelago islands along left/right & center clusters with open ocean channels
      const ridge = nLand(nx, ny);
      const micro = nDetail(nx * 2.1, (ny * 2) % 1) * 0.22;
      // Slight coastline bias so we get sweeping bays, peninsulas, and islands
      const coastBias = Math.sin(ny * TWO_PI * 2 + nx * 3.2) * 0.16;
      heights[gy * GW + gx] = ridge + micro + coastBias;
    }
  }

  // Paint ImageData with elevation bands, directional hillshade, ocean waves & Bayer VGA dithering
  const img = ctx.createImageData(MAP_W, MAP_H);
  const data = img.data;

  const deepSea = [9, 36, 68];
  const midSea = [15, 56, 98];
  const shallowSea = [26, 96, 134];
  const foam = [194, 232, 245];
  const wetSand = [150, 128, 84];
  const drySand = [196, 173, 120];
  const coastGrass = [58, 114, 62];
  const lushGrass = [42, 92, 48];
  const highland = [72, 108, 60];
  const rockRidge = [108, 104, 92];

  for (let gy = 0; gy < GH; gy++) {
    const gyUp = (gy - 1 + GH) % GH;
    const gyDn = (gy + 1) % GH;
    for (let gx = 0; gx < GW; gx++) {
      const h = heights[gy * GW + gx];
      const hL = heights[gy * GW + Math.max(0, gx - 1)];
      const hR = heights[gy * GW + Math.min(GW - 1, gx + 1)];
      const hU = heights[gyUp * GW + gx];
      const hD = heights[gyDn * GW + gx];

      // Northwest directional sunlight hillshade
      const shade = clamp(((hL - hR) + (hU - hD)) * 2.4, -0.35, 0.35);
      const bayerVal = BAYER4[gy & 3][gx & 3] / 16;
      const hd = h + (bayerVal - 0.5) * 0.032; // subtle VGA dithering across band edges!

      let col;
      if (hd < -0.14) {
        // Deep ocean with subtle wave swells
        const wave = Math.sin(gy * 0.28 + Math.sin(gx * 0.14) * 2.2) * 0.5 + 0.5;
        col = lerpColor(deepSea, midSea, clamp((h + 0.7) * 0.9, 0, 1) * 0.7 + wave * 0.22);
      } else if (hd < 0.02) {
        // Shallow coastal shelf
        const t = clamp((hd + 0.14) / 0.16, 0, 1);
        col = lerpColor(midSea, shallowSea, t);
      } else if (hd < 0.055) {
        // Surf foam crest hugging shoreline
        col = bayerVal < 0.62 ? foam : shallowSea;
      } else if (hd < 0.095) {
        col = wetSand;
      } else if (hd < 0.145) {
        col = drySand;
      } else if (hd < 0.30) {
        const t = clamp((hd - 0.145) / 0.155, 0, 1);
        col = lerpColor(coastGrass, lushGrass, t);
      } else if (hd < 0.48) {
        const t = clamp((hd - 0.30) / 0.18, 0, 1);
        col = lerpColor(lushGrass, highland, t);
      } else {
        col = rockRidge;
      }

      // Apply relief lighting to land (subtle specular wave shimmer on sea)
      let r = col[0];
      let g = col[1];
      let b = col[2];
      if (hd >= 0.055) {
        const lBoost = shade * 95;
        r += lBoost;
        g += lBoost * 0.96;
        b += lBoost * 0.88;
      } else if (hd < 0.02) {
        // Crisp pixel ocean wave highlights
        const crest = Math.sin(gy * 0.45 + gx * 0.09 + Math.sin(gy * 0.06) * 4);
        if (crest > 0.93 && ((gx + gy) & 1) === 0) {
          r += 26;
          g += 36;
          b += 44;
        }
      }

      // Write crisp 2x2 pixel block onto 540x3072 backing image
      const x0 = gx * 2;
      const y0 = gy * 2;
      const idx0 = (y0 * MAP_W + x0) * 4;
      const idx1 = idx0 + 4;
      const idx2 = ((y0 + 1) * MAP_W + x0) * 4;
      const idx3 = idx2 + 4;
      setRgb(data, idx0, r, g, b);
      setRgb(data, idx1, r, g, b);
      setRgb(data, idx2, r, g, b);
      setRgb(data, idx3, r, g, b);
    }
  }
  ctx.putImageData(img, 0, 0);

  // Paint hand-crafted coastal military installations, runways, bridges, harbors & dense trees!
  const sampleH = (x, y) => {
    const gx = clamp(Math.floor(x / 2), 0, GW - 1);
    const gy = ((Math.floor(y / 2) % GH) + GH) % GH;
    return heights[gy * GW + gx];
  };

  // 1) Long asphalt airbase runways placed on large island plateaus
  let runwaysPlaced = 0;
  for (let attempt = 0; attempt < 40 && runwaysPlaced < 3; attempt++) {
    const rx = Math.round(70 + rng() * (MAP_W - 190));
    const ry = Math.round(180 + rng() * (MAP_H - 420));
    if (sampleH(rx + 28, ry + 50) > 0.16 && sampleH(rx + 28, ry + 180) > 0.16) {
      drawWrapped(ctx, ry, (wy) => {
        drawAirbaseRunway(ctx, rx, wy, 56, 220, 'coastal');
        // Connecting concrete apron + helipad beside runway
        px(ctx, rx + 56, wy + 70, 44, 64, '#596673');
        px(ctx, rx + 58, wy + 72, 40, 60, '#46515c');
        drawHelipad(ctx, rx + 78, wy + 102, 18);
      });
      runwaysPlaced++;
    }
  }

  // 2) Concrete coastal bridges spanning ocean straits
  for (let by = 220; by < MAP_H - 220; by += 440) {
    const y = by + Math.round((rng() - 0.5) * 90);
    // Find a water gap bounded by land
    let waterStart = -1;
    for (let x = 30; x < MAP_W - 30; x += 4) {
      const h = sampleH(x, y);
      if (waterStart === -1 && h < 0.02 && sampleH(x - 10, y) > 0.08) {
        waterStart = x - 8;
      } else if (waterStart !== -1 && h > 0.08) {
        const span = x + 8 - waterStart;
        if (span >= 44 && span <= 220) {
          drawBridge(ctx, waterStart, x + 8, y, 18, 'coastal');
          break;
        }
        waterStart = -1;
      }
    }
  }

  // 3) Harbor piers jutting out from island shores + standalone helipads
  for (let i = 0; i < 18; i++) {
    const px0 = Math.round(40 + rng() * (MAP_W - 80));
    const py0 = Math.round(80 + rng() * (MAP_H - 160));
    const h = sampleH(px0, py0);
    if (h > 0.04 && h < 0.14) {
      const dir = sampleH(px0 + 30, py0) < 0 ? 1 : -1;
      drawWrapped(ctx, py0, (wy) => {
        drawHarborPier(ctx, dir > 0 ? px0 : px0 - 38, wy, 38, 12);
      });
    } else if (h > 0.22 && i % 3 === 0) {
      drawWrapped(ctx, py0, (wy) => drawHelipad(ctx, px0, wy, 17));
    }
  }

  // 4) Lush layered tropical/coastal trees across island interiors
  for (let i = 0; i < 420; i++) {
    const tx = Math.round(10 + rng() * (MAP_W - 20));
    const ty = Math.round(rng() * MAP_H);
    const h = sampleH(tx, ty);
    if (h > 0.18 && h < 0.45) {
      const r = 4 + Math.floor(rng() * 5);
      drawWrapped(ctx, ty, (wy) => {
        drawTreeCluster(ctx, tx, wy, r, '#183d1f', '#2c6b36', '#54a357');
      });
    }
  }

  return c;
}

// =========================================================================
// 2) TANGO SECTOR — CONTINUOUS JUNGLE CANYONS, WINDING RIVER & FIREBASES
// =========================================================================
function buildTangoBackdrop(seed) {
  const c = makeCanvas(MAP_W, MAP_H);
  const ctx = c.getContext('2d');
  const rng = makeRng(seed * 73 + 29);
  const nCanyon = createPeriodicNoise(seed * 17 + 7);
  const nDetail = createPeriodicNoise(seed * 31 + 41);

  const GW = MAP_W / 2;
  const GH = MAP_H / 2;
  const heights = new Float32Array(GW * GH);
  const riverCenter = new Float32Array(GH);

  for (let gy = 0; gy < GH; gy++) {
    const ny = gy / GH;
    // Dramatic meandering canyon river (strictly periodic vertically!)
    const rc = 0.5 + Math.sin(ny * TWO_PI * 2 + seed) * 0.22 + Math.cos(ny * TWO_PI * 3 + seed * 1.7) * 0.11;
    riverCenter[gy] = rc;
    for (let gx = 0; gx < GW; gx++) {
      const nx = gx / GW;
      const distRiver = Math.abs(nx - rc);
      const noise = nCanyon(nx, ny) * 0.45 + nDetail(nx * 2.2, (ny * 2) % 1) * 0.16;
      // Carve deep canyon gorge along river, rising into terraced jungle cliffs & plateaus
      const gorge = clamp((distRiver - 0.085) * 4.2, -0.45, 0.85);
      heights[gy * GW + gx] = gorge + noise * 0.55;
    }
  }

  const img = ctx.createImageData(MAP_W, MAP_H);
  const data = img.data;

  const deepRiver = [14, 58, 52];
  const shallowRiver = [28, 92, 82];
  const rapids = [158, 214, 204];
  const mudBank = [84, 68, 48];
  const canyonWall = [118, 86, 58];
  const canyonTop = [146, 112, 76];
  const jungleFloor = [30, 62, 28];
  const jungleCanopy = [44, 88, 36];

  for (let gy = 0; gy < GH; gy++) {
    const gyUp = (gy - 1 + GH) % GH;
    const gyDn = (gy + 1) % GH;
    for (let gx = 0; gx < GW; gx++) {
      const h = heights[gy * GW + gx];
      const hL = heights[gy * GW + Math.max(0, gx - 1)];
      const hR = heights[gy * GW + Math.min(GW - 1, gx + 1)];
      const hU = heights[gyUp * GW + gx];
      const hD = heights[gyDn * GW + gx];
      const shade = clamp(((hL - hR) + (hU - hD)) * 3.1, -0.42, 0.42);
      const bayerVal = BAYER4[gy & 3][gx & 3] / 16;
      const hd = h + (bayerVal - 0.5) * 0.028;

      let col;
      if (hd < -0.05) {
        const flow = Math.sin(gy * 0.42 + gx * 0.25) * 0.5 + 0.5;
        col = lerpColor(deepRiver, shallowRiver, flow * 0.65);
      } else if (hd < -0.01) {
        col = bayerVal < 0.5 ? rapids : shallowRiver;
      } else if (hd < 0.07) {
        col = mudBank;
      } else if (hd < 0.24) {
        // Steep rocky terraced canyon walls!
        const terrace = Math.floor(hd * 28) & 1;
        col = terrace ? canyonWall : canyonTop;
      } else if (hd < 0.46) {
        const t = clamp((hd - 0.24) / 0.22, 0, 1);
        col = lerpColor(jungleFloor, jungleCanopy, t);
      } else {
        col = lerpColor(jungleCanopy, canyonTop, clamp((hd - 0.46) * 1.4, 0, 0.55));
      }

      let r = col[0];
      let g = col[1];
      let b = col[2];
      if (hd >= -0.01) {
        const boost = shade * 115;
        r += boost;
        g += boost * 0.92;
        b += boost * 0.8;
      }

      const x0 = gx * 2;
      const y0 = gy * 2;
      const idx0 = (y0 * MAP_W + x0) * 4;
      const idx1 = idx0 + 4;
      const idx2 = ((y0 + 1) * MAP_W + x0) * 4;
      const idx3 = idx2 + 4;
      setRgb(data, idx0, r, g, b);
      setRgb(data, idx1, r, g, b);
      setRgb(data, idx2, r, g, b);
      setRgb(data, idx3, r, g, b);
    }
  }
  ctx.putImageData(img, 0, 0);

  const sampleH = (x, y) => {
    const gx = clamp(Math.floor(x / 2), 0, GW - 1);
    const gy = ((Math.floor(y / 2) % GH) + GH) % GH;
    return heights[gy * GW + gx];
  };

  // Fortified jungle bridges spanning the river gorge
  for (let by = 240; by < MAP_H - 180; by += 520) {
    const y = by + Math.round((rng() - 0.5) * 80);
    const gy = clamp(Math.floor(y / 2), 0, GH - 1);
    const rx = Math.round(riverCenter[gy] * MAP_W);
    drawBridge(ctx, clamp(rx - 78, 12, MAP_W - 140), clamp(rx + 78, 140, MAP_W - 12), y, 20, 'jungle');
  }

  // Cleared military canyon airstrips & firebase pads on upper plateaus
  for (let i = 0; i < 6; i++) {
    const side = i % 2 === 0 ? 0.14 : 0.74;
    const fx = Math.round(side * MAP_W + (rng() - 0.5) * 35);
    const fy = Math.round(160 + i * 480 + rng() * 80) % MAP_H;
    if (sampleH(fx + 26, fy + 60) > 0.22) {
      drawWrapped(ctx, fy, (wy) => {
        if (i % 2 === 0) {
          drawAirbaseRunway(ctx, clamp(fx, 14, MAP_W - 72), wy, 50, 180, 'jungle');
        } else {
          px(ctx, fx - 24, wy - 24, 68, 68, '#4a3d31');
          px(ctx, fx - 20, wy - 20, 60, 60, '#594b3d');
          drawHelipad(ctx, fx + 10, wy + 10, 18);
        }
      });
    }
  }

  // Dense multi-layered jungle canopy trees across plateaus
  for (let i = 0; i < 620; i++) {
    const tx = Math.round(8 + rng() * (MAP_W - 16));
    const ty = Math.round(rng() * MAP_H);
    const h = sampleH(tx, ty);
    if (h > 0.26) {
      const r = 5 + Math.floor(rng() * 6);
      drawWrapped(ctx, ty, (wy) => {
        drawTreeCluster(ctx, tx, wy, r, '#122b12', '#235220', '#458738');
      });
    }
  }

  return c;
}

// =========================================================================
// 3) OUTER REGIONS — CONTINUOUS ALIEN MEGASTRUCTURE OVER DEEP SPACE NEBULA
// =========================================================================
function buildOuterBackdrop(seed) {
  const c = makeCanvas(MAP_W, MAP_H);
  const ctx = c.getContext('2d');
  const rng = makeRng(seed * 113 + 53);
  const nNeb = createPeriodicNoise(seed * 23 + 9);
  const nStruct = createPeriodicNoise(seed * 41 + 17);

  // Layer 1: Deep cosmic starfield + swirling alien space nebula
  const GW = MAP_W / 2;
  const GH = MAP_H / 2;
  const img = ctx.createImageData(MAP_W, MAP_H);
  const data = img.data;

  for (let gy = 0; gy < GH; gy++) {
    const ny = gy / GH;
    for (let gx = 0; gx < GW; gx++) {
      const nx = gx / GW;
      const neb = nNeb(nx, ny);
      const neb2 = nStruct(nx * 1.4, (ny * 2) % 1);
      const bayer = BAYER4[gy & 3][gx & 3] / 16;
      const nv = clamp((neb + 0.65) * 0.72 + (bayer - 0.5) * 0.04, 0, 1);

      // Deep space void blending into rich indigo/violet/teal cosmic nebula clouds
      let r = 6 + nv * 26 + Math.max(0, neb2) * 28;
      let g = 8 + nv * 16 + Math.max(0, -neb2) * 24;
      let b = 18 + nv * 58 + Math.abs(neb2) * 22;

      const x0 = gx * 2;
      const y0 = gy * 2;
      const idx0 = (y0 * MAP_W + x0) * 4;
      setRgb(data, idx0, r, g, b);
      setRgb(data, idx0 + 4, r, g, b);
      setRgb(data, ((y0 + 1) * MAP_W + x0) * 4, r, g, b);
      setRgb(data, ((y0 + 1) * MAP_W + x0) * 4 + 4, r, g, b);
    }
  }
  ctx.putImageData(img, 0, 0);

  // Crisp twinkling deep-space stars
  for (let i = 0; i < 420; i++) {
    const sx = Math.floor(rng() * MAP_W);
    const sy = Math.floor(rng() * MAP_H);
    const sz = rng() < 0.12 ? 2 : 1;
    const cols = ['#ffffff', '#a8e6ff', '#d9b8ff', '#ffe6b8'];
    px(ctx, sx, sy, sz, sz, cols[Math.floor(rng() * cols.length)]);
  }

  // Layer 2: Colossal continuous orbital megastructure corridors, plating & glowing energy conduits!
  // Left & right towering fortress walls + sweeping cross-girders & reactor decks over the void
  for (let y = 0; y < MAP_H; y += 96) {
    const ny = y / MAP_H;
    const leftW = Math.round(78 + Math.sin(ny * TWO_PI * 3 + seed) * 48 + Math.cos(ny * TWO_PI * 5) * 22);
    const rightW = Math.round(78 + Math.cos(ny * TWO_PI * 2 + seed * 2) * 48 + Math.sin(ny * TWO_PI * 6) * 22);

    // Lower deck shadow ribs
    px(ctx, 0, y, leftW + 14, 96, '#0d1324');
    px(ctx, MAP_W - rightW - 14, y, rightW + 14, 96, '#0d1324');

    // Main beveled obsidian-steel megastructure plating
    px(ctx, 0, y + 2, leftW, 92, '#1d2742');
    px(ctx, 0, y + 2, leftW, 3, '#4c659c');
    px(ctx, leftW - 3, y + 2, 3, 92, '#0d1324');
    px(ctx, 0, y + 91, leftW, 3, '#101729');

    const rx = MAP_W - rightW;
    px(ctx, rx, y + 2, rightW, 92, '#1d2742');
    px(ctx, rx, y + 2, rightW, 3, '#4c659c');
    px(ctx, rx, y + 2, 3, 92, '#5c78b5');
    px(ctx, rx, y + 91, rightW, 3, '#101729');

    // Interior recessed tech vents & glowing cyan circuit rails
    px(ctx, 14, y + 18, Math.max(12, leftW - 32), 60, '#141c33');
    px(ctx, 16, y + 46, Math.max(8, leftW - 36), 3, '#2699bd');
    px(ctx, 16, y + 47, Math.max(8, leftW - 36), 1, '#9cf8ff');

    px(ctx, rx + 18, y + 18, Math.max(12, rightW - 32), 60, '#141c33');
    px(ctx, rx + 20, y + 46, Math.max(8, rightW - 36), 3, '#2699bd');
    px(ctx, rx + 20, y + 47, Math.max(8, rightW - 36), 1, '#9cf8ff');
  }

  // Central suspended alien highway spine + octagonal reactor platforms spanning the chasm!
  for (let sy = 120; sy < MAP_H; sy += 384) {
    // Massive horizontal girder bridge connecting left & right megastructure walls
    px(ctx, 40, sy, MAP_W - 80, 44, '#131b30');
    px(ctx, 40, sy + 2, MAP_W - 80, 4, '#5875b3');
    px(ctx, 40, sy + 38, MAP_W - 80, 4, '#090d1a');
    px(ctx, 40, sy + 19, MAP_W - 80, 6, '#1a5a7a');
    px(ctx, 40, sy + 21, MAP_W - 80, 2, '#6ef2ff');

    // Central octagonal reactor bay with pulsing violet/cyan rings
    const cx = Math.round(MAP_W / 2 + Math.sin((sy / MAP_H) * TWO_PI * 2) * 58);
    const cy = sy + 22;
    pixelCircle(ctx, cx, cy, 46, '#0b1020');
    pixelCircle(ctx, cx, cy, 42, '#283659');
    pixelCircle(ctx, cx, cy, 36, '#18223b');
    pixelCircle(ctx, cx, cy, 24, '#1d567a');
    pixelCircle(ctx, cx, cy, 18, '#3ee6ff');
    pixelCircle(ctx, cx, cy, 11, '#7e3ff2');
    pixelCircle(ctx, cx, cy, 5, '#ffffff');
  }

  // Vertical glowing plasma conduit spine running along center-left / center-right chasms
  for (let cy = 0; cy < MAP_H; cy += 32) {
    px(ctx, 266, cy, 8, 32, '#1a2540');
    px(ctx, 268, cy, 4, 24, '#36b8e0');
    px(ctx, 269, cy + 4, 2, 16, '#c7fcff');
  }

  return c;
}

// =========================================================================
// PARALLAX HIGH-ALTITUDE PIXEL CLOUDS / SPACE DUST LAYER (540 x 1920)
// =========================================================================
function buildCloudLayer(theme, seed) {
  const H = 1920;
  const c = makeCanvas(MAP_W, H);
  const ctx = c.getContext('2d');
  const rng = makeRng(seed * 199 + 7);

  if (theme === 'alien') {
    // High-speed subtle parallax foreground star flecks & faint cosmic aurora wisps
    for (let i = 0; i < 90; i++) {
      const x = Math.floor(rng() * MAP_W);
      const y = Math.floor(rng() * H);
      px(ctx, x, y, 2, 2, i % 3 === 0 ? 'rgba(130,240,255,0.45)' : 'rgba(210,160,255,0.38)');
    }
    return c;
  }

  // Soft translucent multi-puff pixel clouds (classic vertical shmup flight altitude feel!)
  const cloudCount = theme === 'jungle' ? 14 : 11;
  const baseCol = theme === 'jungle' ? 'rgba(215, 238, 225, 0.14)' : 'rgba(235, 246, 255, 0.18)';
  const hiCol = theme === 'jungle' ? 'rgba(240, 255, 245, 0.12)' : 'rgba(255, 255, 255, 0.16)';

  for (let i = 0; i < cloudCount; i++) {
    const cx = Math.floor(rng() * MAP_W);
    const cy = Math.floor(rng() * H);
    const puffs = 4 + Math.floor(rng() * 4);
    for (let p = 0; p < puffs; p++) {
      const ox = Math.round((rng() - 0.5) * 90);
      const oy = Math.round((rng() - 0.5) * 44);
      const r = 18 + Math.floor(rng() * 24);
      const drawAt = (wy) => {
        pixelCircle(ctx, cx + ox, wy + oy, r, baseCol);
        pixelCircle(ctx, cx + ox - 5, wy + oy - 5, Math.floor(r * 0.65), hiCol);
      };
      drawAt(cy);
      if (cy < 120) drawAt(cy + H);
      if (cy > H - 120) drawAt(cy - H);
    }
  }
  return c;
}

export class BackdropCache {
  constructor() {
    this.cache = new Map();
  }

  get(theme, seed) {
    const key = `${theme}:${seed}`;
    if (this.cache.has(key)) return this.cache.get(key);

    // Keep cache compact on mobile memory (at most 2 worlds cached at once)
    if (this.cache.size >= 2) {
      const oldest = this.cache.keys().next().value;
      this.cache.delete(oldest);
    }

    let ground;
    if (theme === 'coastal') ground = buildBravoBackdrop(seed);
    else if (theme === 'jungle') ground = buildTangoBackdrop(seed);
    else ground = buildOuterBackdrop(seed);

    const clouds = buildCloudLayer(theme, seed);
    const entry = { ground, clouds };
    this.cache.set(key, entry);
    return entry;
  }
}
