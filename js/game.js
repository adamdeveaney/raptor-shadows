// Core Raptor: Call of the Shadows 60 FPS Simulation & Rendering Engine

import {
  LOGICAL_WIDTH,
  LOGICAL_HEIGHT,
  DIFFICULTIES,
  ITEM_BY_ID,
  ENEMY_TYPES,
  SECTOR_BY_ID,
} from './data.js';
import { BackdropCache } from './backdrop.js';

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// Deterministic hash for sector terrain tile layouts
function tileHash(x, y, seed) {
  let n = Math.imul(x + 37, 374761393) + Math.imul(y + 91, 668265263) + Math.imul(seed + 13, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

export class RaptorGame {
  constructor(canvas, sprites, audio, input, hooks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.sprites = sprites;
    this.backdrops = new BackdropCache();
    this.audio = audio;
    this.input = input;
    this.hooks = hooks; // { onHudUpdate, onWaveEnd, onBanner, onBossHud }

    this.state = 'idle'; // 'idle' | 'playing' | 'paused' | 'victory_delay' | 'dead_delay'
    this.rafId = null;
    this.lastTime = 0;

    // Campaign / wave runtime state
    this.profile = null;
    this.sector = null;
    this.waveDef = null;
    this.diff = DIFFICULTIES.veteran;
    this.scrollY = 0;
    this.scrollSpeed = 38;
    this.waveTime = 0;
    this.bossSpawned = false;
    this.bossDefeated = false;
    this.endDelay = 0;
    this.screenShake = 0;
    this.flashAlpha = 0;
    this.bombWave = null; // expanding shockwave ring

    // Spawners
    this.airSpawnTimer = 0.8;
    this.groundSpawnTimer = 1.4;
    this.mapSeed = 1;

    // Entities
    this.player = null;
    this.enemies = [];
    this.craters = [];
    this.playerBullets = [];
    this.enemyBullets = [];
    this.beams = [];
    this.muzzleFlashes = [];
    this.explosions = [];
    this.particles = [];
    this.pickups = [];
    this.popups = [];

    // Run stats
    this.stats = {
      cashEarned: 0,
      airKills: 0,
      groundKills: 0,
      buildingsDestroyed: 0,
      damageTaken: 0,
    };

    // Weapon cooldown timers
    this.weaponTimers = {};
    this.autoFireEnabled = true;

    this._loop = this._loop.bind(this);
  }

  startLoop() {
    if (this.rafId !== null) return;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this._loop);
  }

  startWave(profile, sectorId, waveNum) {
    this.profile = profile;
    this.sector = SECTOR_BY_ID[sectorId];
    this.waveDef = this.sector.waves[waveNum - 1];
    this.diff = DIFFICULTIES[profile.difficulty] || DIFFICULTIES.veteran;

    this.state = 'playing';
    // Offset starting scroll position per wave so each wave begins over a distinct landmark!
    this.scrollY = ((waveNum - 1) * 424) % 848;
    this.scrollSpeed = sectorId === 'outer' ? 44 : 38;
    this.waveTime = 0;
    this.bossSpawned = false;
    this.bossDefeated = false;
    this.endDelay = 0;
    this.screenShake = 0;
    this.flashAlpha = 0;
    this.bombWave = null;
    this.mapSeed = (sectorId.charCodeAt(0) * 31) + waveNum * 17;

    this.enemies = [];
    this.craters = [];
    this.playerBullets = [];
    this.enemyBullets = [];
    this.beams = [];
    this.muzzleFlashes = [];
    this.explosions = [];
    this.particles = [];
    this.pickups = [];
    this.popups = [];
    this.weaponTimers = {};

    this.stats = {
      cashEarned: 0,
      airKills: 0,
      groundKills: 0,
      buildingsDestroyed: 0,
      damageTaken: 0,
    };

    this.player = {
      x: LOGICAL_WIDTH / 2,
      y: LOGICAL_HEIGHT - 74,
      w: 22,
      h: 26,
      bank: 0,
      bankSmooth: 0,
      hull: Math.max(20, profile.hull),
      maxHull: 100,
      shields: profile.shields,
      shieldHitFlash: 0,
      invuln: 1.5,
      hitFlash: 0,
      thrusterAnim: 0,
    };

    this.airSpawnTimer = 1.0;
    this.groundSpawnTimer = 1.6;
    this.input.reset();

    this.audio.startMusic(this.sector.musicKey, false);
    this.hooks.onBanner?.(
      this.sector.name,
      `WAVE ${this.waveDef.wave} — ${this.waveDef.title.toUpperCase()}`,
      this.waveDef.bossNote || 'AUTOFIRE ENGAGED • DRAG ANYWHERE TO STEER',
      2.6
    );
    this._emitHud();
  }

  pause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.input.reset();
    }
  }

  resume() {
    if (this.state === 'paused') {
      this.state = 'playing';
      this.lastTime = performance.now();
    }
  }

  stopToMenu() {
    this.state = 'idle';
    this.input.reset();
    this.audio.stopMusic();
  }

  triggerMegaBomb() {
    if (this.state !== 'playing' || !this.profile || this.profile.bombs <= 0) return false;
    this.profile.bombs -= 1;
    this.audio.playMegaBomb();
    this.screenShake = 12;
    this.flashAlpha = 0.85;
    this.bombWave = { x: this.player.x, y: this.player.y, r: 8, maxR: 360 };
    this.enemyBullets = [];

    // Damage / destroy all visible enemies & bosses
    for (const e of this.enemies) {
      if (e.dead || e.y < -40 || e.y > LOGICAL_HEIGHT + 40) continue;
      if (e.isBoss) {
        this._damageEnemy(e, 260, true);
        if (e.turrets) {
          for (const t of e.turrets) {
            if (!t.dead) {
              t.hp -= 180;
              if (t.hp <= 0) this._destroyBossTurret(e, t);
            }
          }
        }
      } else {
        this._damageEnemy(e, 9999, true);
      }
    }
    this._emitHud();
    return true;
  }

  _loop(now) {
    this.rafId = requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.state === 'playing' || this.state === 'victory_delay' || this.state === 'dead_delay') {
      this._update(dt);
      this._render();
    } else if (this.state === 'paused') {
      this._render();
    } else {
      // Idle animated starfield/ocean backdrop behind menus
      this.scrollY += 20 * dt;
      this._renderBackdropIdle();
    }
  }

  _update(dt) {
    this.scrollY += this.scrollSpeed * dt;
    this.waveTime += dt;
    this.beams = [];

    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - 28 * dt);
    if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - 2.2 * dt);

    if (this.bombWave) {
      this.bombWave.r += 560 * dt;
      if (this.bombWave.r > this.bombWave.maxR) this.bombWave = null;
    }

    // Update craters scrolling with ground
    for (let i = this.craters.length - 1; i >= 0; i--) {
      const c = this.craters[i];
      c.y += this.scrollSpeed * dt;
      if (c.y > LOGICAL_HEIGHT + 40) this.craters.splice(i, 1);
    }

    // Player movement & autofire
    if (this.state === 'playing' && this.player) {
      this._updatePlayer(dt);
      if (this.autoFireEnabled) this._updateAutofire(dt);
      this._updateSpawners(dt);
    }

    // Update bullets, enemies, pickups, particles
    this._updatePlayerBullets(dt);
    this._updateEnemies(dt);
    this._updateEnemyBullets(dt);
    this._updatePickups(dt);
    this._updateParticles(dt);

    // Check victory / defeat end delays
    if (this.state === 'playing') {
      const hasBoss = Boolean(this.waveDef.boss);
      if (!hasBoss && this.waveTime >= this.waveDef.duration && this.enemies.every((e) => e.dead || e.isBuilding)) {
        this._beginVictory();
      } else if (hasBoss && this.bossDefeated) {
        this._beginVictory();
      }
    } else if (this.state === 'victory_delay') {
      this.endDelay -= dt;
      // Fly Raptor upward off screen smoothly at victory
      if (this.player) this.player.y -= 115 * dt;
      if (this.endDelay <= 0) {
        this.state = 'idle';
        this.audio.stopMusic();
        this._finishWave(true);
      }
    } else if (this.state === 'dead_delay') {
      this.endDelay -= dt;
      if (this.endDelay <= 0) {
        this.state = 'idle';
        this.audio.stopMusic();
        this._finishWave(false);
      }
    }

    this._emitHud();
  }

  _beginVictory() {
    this.state = 'victory_delay';
    this.endDelay = 2.0;
    this.enemyBullets = [];
    this.audio.playVictory();
    this.hooks.onBanner?.(
      this.sector.name,
      `WAVE ${this.waveDef.wave} CLEARED!`,
      `MISSION BONUS: +$${this.waveDef.bonus.toLocaleString()}`,
      2.0
    );
  }

  _finishWave(victory) {
    // Sync persistent hull & shields back to profile
    if (victory) {
      this.profile.hull = Math.max(10, Math.round(this.player.hull));
      this.profile.shields = this.player.shields;
      this.profile.cash += this.waveDef.bonus;
      this.stats.cashEarned += this.waveDef.bonus;
    } else {
      // On crash, restore basic 100% reserve hull back at Hangar (classic arcade friendly)
      this.profile.hull = 100;
      this.profile.shields = Math.max(0, this.player.shields);
    }
    this.hooks.onWaveEnd?.({
      victory,
      sectorId: this.sector.id,
      wave: this.waveDef.wave,
      stats: { ...this.stats },
      bonus: victory ? this.waveDef.bonus : 0,
    });
  }

  _updatePlayer(dt) {
    const p = this.player;
    const move = this.input.consumeMovement(dt);
    p.x = clamp(p.x + move.dx, 16, LOGICAL_WIDTH - 16);
    p.y = clamp(p.y + move.dy, 48, LOGICAL_HEIGHT - 44);

    // Smooth banking frame (-2..+2)
    p.bankSmooth += (move.vxNorm * 2.2 - p.bankSmooth) * Math.min(1, dt * 14);
    p.bank = clamp(Math.round(p.bankSmooth), -2, 2);

    p.thrusterAnim += dt * 24;
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);
    if (p.shieldHitFlash > 0) p.shieldHitFlash = Math.max(0, p.shieldHitFlash - dt);
  }

  _updateAutofire(dt) {
    const p = this.player;
    const prof = this.profile;

    // 1) Always-equipped primary weapons
    for (const wid of prof.ownedPrimary) {
      const def = ITEM_BY_ID[wid];
      if (!def) continue;
      this.weaponTimers[wid] = (this.weaponTimers[wid] || 0) - dt;
      if (this.weaponTimers[wid] <= 0) {
        this.weaponTimers[wid] = def.cooldown;
        this._fireWeapon(wid, def, p);
      }
    }

    // 2) Active selectable secondary weapon
    const secId = prof.activeSecondary;
    if (secId && prof.ownedSecondary.includes(secId)) {
      const def = ITEM_BY_ID[secId];
      if (def) {
        this.weaponTimers[secId] = (this.weaponTimers[secId] || 0) - dt;
        if (this.weaponTimers[secId] <= 0) {
          this.weaponTimers[secId] = def.cooldown;
          this._fireWeapon(secId, def, p);
        }
      }
    }
  }

  _findNearestTarget(layerFilter, maxDist = 420) {
    const p = this.player;
    let best = null;
    let bestD = maxDist;
    for (const e of this.enemies) {
      if (e.dead || e.y < -10 || e.y > LOGICAL_HEIGHT - 10) continue;
      if (layerFilter === 'air' && e.layer !== 'air') continue;
      if (layerFilter === 'ground' && e.layer !== 'ground') continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  _fireWeapon(id, def, p) {
    switch (id) {
      case 'machine_gun':
        this.playerBullets.push(
          { x: p.x - 6, y: p.y - 12, vx: 0, vy: -370, dmg: def.damage, target: 'both', kind: 'mg', r: 2.5 },
          { x: p.x + 6, y: p.y - 12, vx: 0, vy: -370, dmg: def.damage, target: 'both', kind: 'mg', r: 2.5 }
        );
        this.muzzleFlashes.push(
          { x: p.x - 6, y: p.y - 13, r: 6, color: '#ffcf66', life: 0.055, maxLife: 0.055 },
          { x: p.x + 6, y: p.y - 13, r: 6, color: '#ffcf66', life: 0.055, maxLife: 0.055 }
        );
        this.audio.playShot('mg');
        break;

      case 'plasma_cannon':
        this.playerBullets.push(
          { x: p.x - 10, y: p.y - 6, vx: -6, vy: -390, dmg: def.damage, target: 'air', kind: 'plasma', r: 3.5 },
          { x: p.x + 10, y: p.y - 6, vx: 6, vy: -390, dmg: def.damage, target: 'air', kind: 'plasma', r: 3.5 }
        );
        this.muzzleFlashes.push(
          { x: p.x - 10, y: p.y - 8, r: 9, color: '#3ee6ff', life: 0.08, maxLife: 0.08 },
          { x: p.x + 10, y: p.y - 8, r: 9, color: '#3ee6ff', life: 0.08, maxLife: 0.08 }
        );
        this.audio.playShot('plasma');
        break;

      case 'micro_missiles':
        this.playerBullets.push(
          { x: p.x - 12, y: p.y - 2, vx: -36, vy: -220, speed: 270, turn: 7.5, dmg: def.damage, target: 'air', kind: 'micro', homing: true, r: 3 },
          { x: p.x + 12, y: p.y - 2, vx: 36, vy: -220, speed: 270, turn: 7.5, dmg: def.damage, target: 'air', kind: 'micro', homing: true, r: 3 }
        );
        this.audio.playShot('missile');
        break;

      case 'air_to_air':
        this.playerBullets.push(
          { x: p.x - 11, y: p.y - 4, vx: -20, vy: -230, speed: 295, turn: 6.5, dmg: def.damage, target: 'air', kind: 'a2a', homing: true, r: 4 },
          { x: p.x + 11, y: p.y - 4, vx: 20, vy: -230, speed: 295, turn: 6.5, dmg: def.damage, target: 'air', kind: 'a2a', homing: true, r: 4 }
        );
        this.audio.playShot('missile');
        break;

      case 'air_to_ground':
        this.playerBullets.push(
          { x: p.x - 9, y: p.y - 4, vx: -14, vy: -195, speed: 245, turn: 7.5, dmg: def.damage, target: 'ground', kind: 'a2g', homing: true, r: 4.5 },
          { x: p.x + 9, y: p.y - 4, vx: 14, vy: -195, speed: 245, turn: 7.5, dmg: def.damage, target: 'ground', kind: 'a2g', homing: true, r: 4.5 }
        );
        this.audio.playShot('missile');
        break;

      case 'dumbfire':
        this.playerBullets.push(
          { x: p.x - 9, y: p.y - 8, vx: 0, vy: -330, dmg: def.damage, target: 'both', kind: 'dumbfire', r: 4.5 },
          { x: p.x + 9, y: p.y - 8, vx: 0, vy: -330, dmg: def.damage, target: 'both', kind: 'dumbfire', r: 4.5 }
        );
        this.audio.playShot('missile');
        break;

      case 'missile_pod': {
        const angles = [-0.42, -0.15, 0.15, 0.42];
        for (const a of angles) {
          this.playerBullets.push({
            x: p.x + Math.sin(a) * 14,
            y: p.y - 6,
            vx: Math.sin(a) * 230,
            vy: -Math.cos(a) * 230,
            speed: 280,
            turn: 7.0,
            dmg: def.damage,
            target: 'air',
            kind: 'a2a',
            homing: true,
            r: 3.5,
          });
        }
        this.audio.playShot('missile');
        break;
      }

      case 'auto_minigun': {
        const tgt = this._findNearestTarget('air', 380);
        let vx = 0;
        let vy = -410;
        if (tgt) {
          const ang = Math.atan2(tgt.y - p.y, tgt.x - p.x);
          vx = Math.cos(ang) * 420;
          vy = Math.sin(ang) * 420;
        }
        this.playerBullets.push({
          x: p.x + rand(-2, 2),
          y: p.y - 8,
          vx,
          vy,
          dmg: def.damage,
          target: 'air',
          kind: 'minigun',
          r: 2.5,
        });
        this.audio.playShot('mg');
        break;
      }

      case 'power_disruptor':
        this.playerBullets.push({
          x: p.x,
          y: p.y - 14,
          vx: 0,
          vy: -310,
          dmg: def.damage,
          target: 'air',
          kind: 'emp',
          stun: 2.8,
          r: 6,
        });
        this.audio.playShot('emp');
        break;

      case 'laser_turret': {
        const tgt = this._findNearestTarget('air', 360);
        if (tgt) {
          this.beams.push({
            x1: p.x,
            y1: p.y - 6,
            x2: tgt.x,
            y2: tgt.y,
            color: '#ff3b5c',
            core: '#ffe082',
            width: 3,
          });
          this._damageEnemy(tgt, def.damage, false);
          this._spawnSparks(tgt.x, tgt.y, '#ff6e7a', 4);
          this.audio.playShot('laser');
        }
        break;
      }

      case 'pulse_cannon':
        this.playerBullets.push(
          { x: p.x - 8, y: p.y - 10, vx: 0, vy: -390, dmg: def.damage, target: 'both', kind: 'pulse', r: 5 },
          { x: p.x + 8, y: p.y - 10, vx: 0, vy: -390, dmg: def.damage, target: 'both', kind: 'pulse', r: 5 }
        );
        this.muzzleFlashes.push(
          { x: p.x - 8, y: p.y - 11, r: 10, color: '#43f07d', life: 0.08, maxLife: 0.08 },
          { x: p.x + 8, y: p.y - 11, r: 10, color: '#43f07d', life: 0.08, maxLife: 0.08 }
        );
        this.audio.playShot('plasma');
        break;

      case 'deathray':
        this._firePiercingBeam(p.x, p.y - 14, 14, def.damage, '#c74dff', '#ffffff', 7);
        this.audio.playShot('beam');
        break;

      case 'twin_laser':
        this._firePiercingBeam(p.x - 10, p.y - 10, 10, def.damage * 0.62, '#1ca6ff', '#e0fbff', 5);
        this._firePiercingBeam(p.x + 10, p.y - 10, 10, def.damage * 0.62, '#1ca6ff', '#e0fbff', 5);
        this.audio.playShot('beam');
        break;
    }
  }

  _firePiercingBeam(bx, by, halfWidth, dmg, color, core, width) {
    this.beams.push({ x1: bx, y1: by, x2: bx, y2: 0, color, core, width });
    for (const e of this.enemies) {
      if (e.dead || e.y > by) continue;
      if (Math.abs(e.x - bx) <= e.w * 0.5 + halfWidth) {
        this._damageEnemy(e, dmg, false);
        this._spawnSparks(bx, e.y + e.h * 0.25, color, 2);
      }
      // Also check boss turrets
      if (e.isBoss && e.turrets) {
        for (const t of e.turrets) {
          if (t.dead) continue;
          const tx = e.x + t.ox;
          const ty = e.y + t.oy;
          if (ty <= by && Math.abs(tx - bx) <= 10 + halfWidth) {
            t.hp -= dmg;
            t.flash = 0.08;
            this._spawnSparks(tx, ty, color, 2);
            if (t.hp <= 0) this._destroyBossTurret(e, t);
          }
        }
      }
    }
  }

  _updateSpawners(dt) {
    const wd = this.waveDef;

    // Trigger Boss when wave duration reached
    if (wd.boss && !this.bossSpawned && this.waveTime >= wd.duration) {
      this.bossSpawned = true;
      this._spawnBoss(wd.boss);
      return;
    }

    // Stop regular enemy spawns once wave timer finishes
    if (this.waveTime >= wd.duration) return;

    // Air squadrons
    this.airSpawnTimer -= dt;
    if (this.airSpawnTimer <= 0) {
      const rate = Math.max(0.85, 2.35 - wd.intensity * 0.28);
      this.airSpawnTimer = rate * rand(0.75, 1.25);
      this._spawnAirFormation();
    }

    // Ground units & destructible corporate buildings
    this.groundSpawnTimer -= dt;
    if (this.groundSpawnTimer <= 0) {
      this.groundSpawnTimer = Math.max(1.2, 2.7 - wd.intensity * 0.22) * rand(0.8, 1.25);
      this._spawnGroundUnit();
    }
  }

  _spawnAirFormation() {
    const pool = this.waveDef.airPool;
    const typeId = pool[Math.floor(Math.random() * pool.length)];
    const def = ENEMY_TYPES[typeId];
    const patternRoll = Math.random();

    if (def.hp <= 65 && patternRoll < 0.55) {
      // V-formation or diagonal sweep of 3–4 light fighters
      const count = 3 + (Math.random() < 0.35 ? 1 : 0);
      const startX = rand(46, LOGICAL_WIDTH - 46);
      const motion = Math.random() < 0.5 ? 'sine' : 'dive';
      for (let i = 0; i < count; i++) {
        const offset = (i - (count - 1) / 2) * 24;
        this._spawnEnemy(typeId, clamp(startX + offset, 20, LOGICAL_WIDTH - 20), -20 - Math.abs(offset) * 0.8 - i * 12, motion, i * 0.5);
      }
    } else if (patternRoll < 0.8) {
      // Flanking pair from left & right
      this._spawnEnemy(typeId, rand(28, 85), -24, 'swoop', 0);
      this._spawnEnemy(typeId, rand(LOGICAL_WIDTH - 85, LOGICAL_WIDTH - 28), -38, 'swoop', Math.PI);
    } else {
      // Single heavy/gunship entering center-ish
      this._spawnEnemy(typeId, rand(42, LOGICAL_WIDTH - 42), -28, 'strafe', rand(0, 6));
    }
  }

  _spawnGroundUnit() {
    const pool = this.waveDef.groundPool;
    const typeId = pool[Math.floor(Math.random() * pool.length)];
    const x = rand(26, LOGICAL_WIDTH - 26);
    this._spawnEnemy(typeId, x, -32, 'ground', 0);

    // Sometimes pair a cash building next to a turret (authentic Raptor base cluster!)
    if (Math.random() < 0.45) {
      const bldgs = ['radar_tower', 'oil_tank', 'factory', 'power_core'];
      const bId = bldgs[Math.floor(Math.random() * (this.sector.id === 'outer' ? 4 : 3))];
      const bx = x < LOGICAL_WIDTH / 2 ? x + rand(34, 64) : x - rand(34, 64);
      this._spawnEnemy(bId, clamp(bx, 24, LOGICAL_WIDTH - 24), -36 - rand(0, 18), 'ground', 0);
    }
  }

  _spawnEnemy(typeId, x, y, motion, phase = 0) {
    const def = ENEMY_TYPES[typeId];
    const hpScale = this.diff.hpMult * (1 + (this.waveDef.wave - 1) * 0.05);
    const maxHp = Math.round(def.hp * hpScale);
    this.enemies.push({
      id: typeId,
      name: def.name,
      layer: def.layer,
      isBuilding: Boolean(def.isBuilding),
      isBoss: false,
      x,
      y,
      baseX: x,
      w: def.w,
      h: def.h,
      hp: maxHp,
      maxHp,
      cash: Math.round(def.cash * this.diff.cashMult),
      speed: def.speed,
      motion,
      phase,
      age: 0,
      fireTimer: rand(0.45, def.fireRate || 1.5),
      fireRate: (def.fireRate || 2.0) / this.diff.fireRateMult,
      firePattern: def.firePattern || 'none',
      bulletSpeed: (def.bulletSpeed || 140) * this.diff.bulletSpeedMult,
      bulletDmg: Math.round((def.bulletDmg || 10) * this.diff.damageMult),
      dropChance: def.dropChance || 0,
      flash: 0,
      stunTimer: 0,
      dead: false,
    });
  }

  _spawnBoss(bossId) {
    const def = ENEMY_TYPES[bossId];
    const maxHp = Math.round(def.hp * this.diff.hpMult);
    const turrets = (def.turrets || []).map((t) => ({
      ...t,
      hp: Math.round(t.hp * this.diff.hpMult),
      maxHp: Math.round(t.hp * this.diff.hpMult),
      dead: false,
      flash: 0,
      fireTimer: rand(0.8, 1.8),
    }));

    this.enemies.push({
      id: bossId,
      name: def.name,
      layer: def.layer,
      isBuilding: false,
      isBoss: true,
      x: LOGICAL_WIDTH / 2,
      y: -70,
      targetY: 94,
      baseX: LOGICAL_WIDTH / 2,
      w: def.w,
      h: def.h,
      hp: maxHp,
      maxHp,
      cash: Math.round(def.cash * this.diff.cashMult),
      speed: def.speed,
      motion: 'boss',
      phase: 0,
      age: 0,
      fireTimer: 1.6,
      fireRate: def.fireRate / this.diff.fireRateMult,
      firePattern: def.firePattern,
      bulletSpeed: def.bulletSpeed * this.diff.bulletSpeedMult,
      bulletDmg: Math.round(def.bulletDmg * this.diff.damageMult),
      turrets,
      flash: 0,
      stunTimer: 0,
      dead: false,
    });

    this.audio.startMusic(this.sector.musicKey, true);
    this.audio.playBossWarning();
    this.hooks.onBanner?.('WARNING • HOSTILE BOSS', def.name, this.waveDef.bossNote || 'DESTROY ALL TURRETS AND CORE', 2.4);
  }

  _updatePlayerBullets(dt) {
    for (let i = this.playerBullets.length - 1; i >= 0; i--) {
      const b = this.playerBullets[i];

      // Homing steering
      if (b.homing) {
        const tgt = this._findNearestTarget(b.target, 340);
        if (tgt) {
          const desired = Math.atan2(tgt.y - b.y, tgt.x - b.x);
          const cur = Math.atan2(b.vy, b.vx);
          let diff = desired - cur;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const nextAng = cur + clamp(diff, -b.turn * dt, b.turn * dt);
          b.vx = Math.cos(nextAng) * b.speed;
          b.vy = Math.sin(nextAng) * b.speed;
        }
        // Volumetric billowing rocket exhaust smoke puffs
        if (Math.random() < 0.7) {
          this.particles.push({
            x: b.x + rand(-1.5, 1.5),
            y: b.y + 4,
            vx: rand(-10, 10),
            vy: rand(16, 36),
            life: 0.34,
            maxLife: 0.34,
            size: rand(2.5, 4.5),
            smoke: true,
            color: b.kind === 'a2g' ? '#d9c29c' : '#d2dce6',
          });
        }
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.y < -20 || b.y > LOGICAL_HEIGHT + 20 || b.x < -20 || b.x > LOGICAL_WIDTH + 20) {
        this.playerBullets.splice(i, 1);
        continue;
      }

      // Collision check against enemies & boss turrets
      let hit = false;
      for (const e of this.enemies) {
        if (e.dead) continue;

        // Check boss turrets first
        if (e.isBoss && e.turrets) {
          const canHitBossLayer = b.target === 'both' || b.target === e.layer || e.isBoss;
          if (canHitBossLayer) {
            for (const t of e.turrets) {
              if (t.dead) continue;
              const tx = e.x + t.ox;
              const ty = e.y + t.oy;
              if (Math.abs(b.x - tx) <= 10 + b.r && Math.abs(b.y - ty) <= 10 + b.r) {
                t.hp -= b.dmg;
                t.flash = 0.08;
                this._spawnSparks(b.x, b.y, '#ffd86b', 4);
                if (t.hp <= 0) this._destroyBossTurret(e, t);
                hit = true;
                break;
              }
            }
          }
          if (hit) break;
        }

        // Layer rule: Air-only can't hit ground, Ground-only can't hit air (bosses accept all weapons for ground-boss fairness if turrets or weak core, though ground weapons get +25% bonus on ground bosses!)
        if (!e.isBoss) {
          if (b.target === 'air' && e.layer !== 'air') continue;
          if (b.target === 'ground' && e.layer !== 'ground') continue;
        } else {
          if (b.target === 'ground' && e.layer === 'air') continue;
        }

        if (Math.abs(b.x - e.x) <= e.w * 0.5 + b.r && Math.abs(b.y - e.y) <= e.h * 0.5 + b.r) {
          let dmg = b.dmg;
          if (e.isBoss && e.layer === 'ground' && b.target === 'air') {
            // Air-only weapons do reduced 45% glancing damage to armored ground bosses, encouraging Ground/Both weapons without soft-locking!
            dmg = Math.max(2, Math.round(dmg * 0.45));
          }
          if (b.stun) e.stunTimer = Math.max(e.stunTimer, b.stun);
          this._damageEnemy(e, dmg, false);
          this._spawnSparks(b.x, b.y, b.kind === 'emp' ? '#3ee6ff' : '#ffb636', 4);
          hit = true;
          break;
        }
      }

      if (hit) this.playerBullets.splice(i, 1);
    }
  }

  _destroyBossTurret(boss, turret) {
    if (turret.dead) return;
    turret.dead = true;
    const tx = boss.x + turret.ox;
    const ty = boss.y + turret.oy;
    this._spawnExplosion(tx, ty, 1.3);
    this.audio.playExplosion(true);
    this.screenShake = Math.max(this.screenShake, 5);
    const bonus = Math.round(4500 * this.diff.cashMult);
    this._awardCash(bonus, tx, ty);
  }

  _damageEnemy(e, dmg, fromBomb) {
    if (e.dead) return;
    e.hp -= dmg;
    e.flash = 0.08;
    if (e.hp <= 0) {
      e.dead = true;
      if (e.isBoss) {
        this.bossDefeated = true;
        this.screenShake = 14;
        this.flashAlpha = 0.7;
        for (let k = 0; k < 7; k++) {
          this._spawnExplosion(e.x + rand(-e.w * 0.4, e.w * 0.4), e.y + rand(-e.h * 0.4, e.h * 0.4), 1.6);
        }
        this.audio.playExplosion(true);
      } else {
        this._spawnExplosion(e.x, e.y, e.w > 26 ? 1.2 : 0.85);
        this.audio.playExplosion(e.w > 26);
        if (e.layer === 'ground') {
          this.craters.push({ x: e.x, y: e.y });
        }
      }

      this._awardCash(e.cash, e.x, e.y);

      if (e.isBuilding) this.stats.buildingsDestroyed += 1;
      else if (e.layer === 'ground') this.stats.groundKills += 1;
      else this.stats.airKills += 1;

      // Occasional pickup drop
      if (!fromBomb && (e.dropChance > 0 && Math.random() < e.dropChance)) {
        const roll = Math.random();
        const kind = roll < 0.5 ? 'cash' : roll < 0.82 ? 'hull' : 'shield';
        this.pickups.push({ x: e.x, y: e.y, vy: 52, kind });
      }
    }
  }

  _awardCash(amount, x, y) {
    this.profile.cash += amount;
    this.stats.cashEarned += amount;
    this.popups.push({
      x,
      y: y - 6,
      text: `+$${amount.toLocaleString()}`,
      life: 0.9,
      maxLife: 0.9,
    });
  }

  _updateEnemies(dt) {
    const p = this.player;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dead) {
        this.enemies.splice(i, 1);
        continue;
      }

      e.age += dt;
      if (e.flash > 0) e.flash = Math.max(0, e.flash - dt);
      if (e.stunTimer > 0) e.stunTimer = Math.max(0, e.stunTimer - dt);

      // Movement by pattern
      if (e.motion === 'ground') {
        e.y += this.scrollSpeed * dt;
      } else if (e.motion === 'sine') {
        e.y += e.speed * dt;
        e.x = clamp(e.baseX + Math.sin(e.age * 3.1 + e.phase) * 38, 16, LOGICAL_WIDTH - 16);
      } else if (e.motion === 'dive') {
        e.y += e.speed * 1.15 * dt;
        if (p && e.y < p.y - 40) {
          e.x += Math.sign(p.x - e.x) * 28 * dt;
        }
      } else if (e.motion === 'swoop') {
        e.y += e.speed * 0.85 * dt;
        e.x = clamp(LOGICAL_WIDTH / 2 + Math.cos(e.age * 1.9 + e.phase) * (LOGICAL_WIDTH * 0.36), 18, LOGICAL_WIDTH - 18);
      } else if (e.motion === 'strafe') {
        if (e.y < 110) {
          e.y += e.speed * 1.4 * dt;
        } else {
          e.y += e.speed * 0.35 * dt;
          e.x = clamp(e.baseX + Math.sin(e.age * 2.1 + e.phase) * 58, 22, LOGICAL_WIDTH - 22);
        }
      } else if (e.motion === 'boss') {
        if (e.y < e.targetY) {
          e.y += 42 * dt;
        } else {
          e.x = LOGICAL_WIDTH / 2 + Math.sin(e.age * (e.layer === 'ground' ? 0.55 : 0.95)) * (LOGICAL_WIDTH / 2 - e.w * 0.55);
          e.y = e.targetY + Math.cos(e.age * 1.2) * (e.layer === 'ground' ? 4 : 14);
        }
      }

      // Remove offscreen non-boss enemies
      if (!e.isBoss && e.y > LOGICAL_HEIGHT + 45) {
        this.enemies.splice(i, 1);
        continue;
      }

      // Firing logic (skipped if stunned by Power Disruptor or offscreen)
      if (this.state === 'playing' && e.stunTimer <= 0 && e.firePattern !== 'none' && e.y > 6 && e.y < LOGICAL_HEIGHT - 60) {
        e.fireTimer -= dt;
        if (e.fireTimer <= 0) {
          e.fireTimer = e.fireRate * rand(0.85, 1.15);
          this._enemyFire(e);
        }
        // Boss turret individual firing
        if (e.isBoss && e.turrets) {
          for (const t of e.turrets) {
            if (t.dead) continue;
            if (t.flash > 0) t.flash = Math.max(0, t.flash - dt);
            t.fireTimer -= dt;
            if (t.fireTimer <= 0) {
              t.fireTimer = (1.35 / this.diff.fireRateMult) * rand(0.8, 1.25);
              this._fireAimedBullet(e.x + t.ox, e.y + t.oy + 4, e.bulletSpeed * 0.95, e.bulletDmg, '#ff5c72');
            }
          }
        }
      }

      // Air collision with player
      if (this.state === 'playing' && p && e.layer === 'air' && p.invuln <= 0) {
        if (Math.abs(p.x - e.x) < (p.w + e.w) * 0.36 && Math.abs(p.y - e.y) < (p.h + e.h) * 0.36) {
          this._damagePlayer(22);
          if (!e.isBoss) this._damageEnemy(e, 45, false);
        }
      }
    }
  }

  _fireAimedBullet(x, y, speed, dmg, color = '#ff8833') {
    const p = this.player;
    if (!p) return;
    const ang = Math.atan2(p.y - y, p.x - x);
    this.enemyBullets.push({
      x, y,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      dmg,
      color,
      r: 3,
    });
  }

  _enemyFire(e) {
    const x = e.x;
    const y = e.y + e.h * 0.4;
    const spd = e.bulletSpeed;
    const dmg = e.bulletDmg;

    switch (e.firePattern) {
      case 'single':
        this.enemyBullets.push({ x, y, vx: 0, vy: spd, dmg, color: '#ffae36', r: 3 });
        break;
      case 'aimed':
        this._fireAimedBullet(x, y, spd, dmg, '#ff8833');
        break;
      case 'twin':
        this.enemyBullets.push(
          { x: x - 7, y, vx: 0, vy: spd, dmg, color: '#ff9633', r: 3 },
          { x: x + 7, y, vx: 0, vy: spd, dmg, color: '#ff9633', r: 3 }
        );
        break;
      case 'twin_aimed':
        this._fireAimedBullet(x - 6, y, spd, dmg, '#ff5544');
        this._fireAimedBullet(x + 6, y, spd, dmg, '#ff5544');
        break;
      case 'spread3':
        for (const a of [-0.28, 0, 0.28]) {
          this.enemyBullets.push({ x, y, vx: Math.sin(a) * spd, vy: Math.cos(a) * spd, dmg, color: '#ff6644', r: 3.2 });
        }
        break;
      case 'spread5':
        for (const a of [-0.45, -0.22, 0, 0.22, 0.45]) {
          this.enemyBullets.push({ x, y, vx: Math.sin(a) * spd, vy: Math.cos(a) * spd, dmg, color: '#d95cff', r: 3.2 });
        }
        break;
      case 'laser_burst':
        this._fireAimedBullet(x, y, spd * 1.12, dmg, '#ff2e55');
        break;
      case 'boss_battery':
        for (const a of [-0.4, -0.15, 0.15, 0.4]) {
          this.enemyBullets.push({ x, y, vx: Math.sin(a) * spd, vy: Math.cos(a) * spd, dmg, color: '#ffb636', r: 3.5 });
        }
        break;
      case 'boss_aegis':
        this._fireAimedBullet(x - 12, y, spd, dmg, '#3ee6ff');
        this._fireAimedBullet(x + 12, y, spd, dmg, '#3ee6ff');
        for (const a of [-0.36, 0, 0.36]) {
          this.enemyBullets.push({ x, y, vx: Math.sin(a) * spd * 0.9, vy: Math.cos(a) * spd * 0.9, dmg, color: '#ff7733', r: 3.5 });
        }
        break;
      case 'boss_valkyrie':
        for (const a of [-0.52, -0.26, 0, 0.26, 0.52]) {
          this.enemyBullets.push({ x, y, vx: Math.sin(a) * spd, vy: Math.cos(a) * spd, dmg, color: '#ff4466', r: 3.5 });
        }
        this._fireAimedBullet(x, y, spd * 1.15, dmg, '#3ee6ff');
        break;
      case 'boss_shadow': {
        const spin = Math.sin(e.age * 2.4) * 0.35;
        for (const a of [-0.6, -0.3, 0, 0.3, 0.6]) {
          this.enemyBullets.push({
            x, y,
            vx: Math.sin(a + spin) * spd,
            vy: Math.cos(a + spin) * spd,
            dmg,
            color: '#e05cff',
            r: 3.8,
          });
        }
        this._fireAimedBullet(x - 16, y, spd * 1.1, dmg, '#3ee6ff');
        this._fireAimedBullet(x + 16, y, spd * 1.1, dmg, '#3ee6ff');
        break;
      }
    }
  }

  _updateEnemyBullets(dt) {
    const p = this.player;
    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const b = this.enemyBullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y < -15 || b.y > LOGICAL_HEIGHT + 15 || b.x < -15 || b.x > LOGICAL_WIDTH + 15) {
        this.enemyBullets.splice(i, 1);
        continue;
      }
      if (this.state === 'playing' && p && p.invuln <= 0) {
        // Forgiving retro shmup core hitbox (slightly smaller than visual wings)
        if (Math.abs(b.x - p.x) <= 8 + b.r && Math.abs(b.y - p.y) <= 10 + b.r) {
          this.enemyBullets.splice(i, 1);
          this._damagePlayer(b.dmg);
        }
      }
    }
  }

  _damagePlayer(dmg) {
    const p = this.player;
    if (!p || p.invuln > 0) return;

    this.stats.damageTaken += dmg;
    this.screenShake = Math.max(this.screenShake, 5);

    if (p.shields > 0) {
      // Phase Shield absorbs a burst cleanly!
      p.shields -= 1;
      this.profile.shields = p.shields;
      p.shieldHitFlash = 0.45;
      p.invuln = 0.7;
      this._spawnSparks(p.x, p.y, '#3ee6ff', 10);
      this.audio.playShieldHit();
      return;
    }

    p.hull -= dmg;
    p.hitFlash = 0.16;
    p.invuln = 0.25;
    this._spawnSparks(p.x, p.y, '#ff6633', 7);
    this.audio.playPlayerHit();

    if (p.hull <= 0) {
      p.hull = 0;
      this.state = 'dead_delay';
      this.endDelay = 1.8;
      this.screenShake = 14;
      this.flashAlpha = 0.7;
      this._spawnExplosion(p.x, p.y, 1.8);
      this.audio.playExplosion(true);
      this.hooks.onBanner?.('MAYDAY • RAPTOR DESTROYED', 'MISSION FAILED', 'RETURNING TO HANGAR WITH SALVAGED CREDITS', 1.8);
    }
  }

  _updatePickups(dt) {
    const p = this.player;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.y += pk.vy * dt;

      // Subtle magnetic pull when player flies near
      if (this.state === 'playing' && p) {
        const dx = p.x - pk.x;
        const dy = p.y - pk.y;
        const d = Math.hypot(dx, dy);
        if (d < 46) {
          pk.x += (dx / Math.max(1, d)) * 140 * dt;
          pk.y += (dy / Math.max(1, d)) * 140 * dt;
        }
        if (d < 18) {
          this.audio.playPickup();
          if (pk.kind === 'cash') {
            this._awardCash(5000, pk.x, pk.y);
          } else if (pk.kind === 'hull') {
            p.hull = Math.min(100, p.hull + 25);
            this.popups.push({ x: pk.x, y: pk.y, text: '+25 HULL', life: 0.9, maxLife: 0.9, color: '#43f07d' });
          } else if (pk.kind === 'shield') {
            if (p.shields < 5) {
              p.shields += 1;
              this.profile.shields = p.shields;
              this.popups.push({ x: pk.x, y: pk.y, text: '+1 SHIELD', life: 0.9, maxLife: 0.9, color: '#3ee6ff' });
            } else {
              this._awardCash(7500, pk.x, pk.y);
            }
          }
          this.pickups.splice(i, 1);
          continue;
        }
      }

      if (pk.y > LOGICAL_HEIGHT + 20) this.pickups.splice(i, 1);
    }
  }

  _spawnSparks(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      const ang = rand(0, Math.PI * 2);
      const spd = rand(25, 110);
      this.particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: rand(0.14, 0.3),
        maxLife: 0.3,
        size: 2,
        color,
      });
    }
  }

  _spawnExplosion(x, y, scale = 1) {
    // Volumetric hyperrealistic multi-puff fireball + shockwave ring
    const puffs = [];
    const puffCount = Math.max(4, Math.round(5 + scale * 3));
    for (let i = 0; i < puffCount; i++) {
      const ang = rand(0, Math.PI * 2);
      const dist = rand(0, 11 * scale);
      puffs.push({
        ox: Math.cos(ang) * dist,
        oy: Math.sin(ang) * dist,
        vx: Math.cos(ang) * rand(8, 32 * scale),
        vy: Math.sin(ang) * rand(8, 32 * scale),
        r: rand(9, 17) * scale,
        delay: rand(0, 0.09),
      });
    }
    this.explosions.push({
      x,
      y,
      scale,
      age: 0,
      dur: 0.58 + scale * 0.14,
      puffs,
    });
    // Fiery streaming sparks & billowing dark smoke particles
    const colors = ['#ffffff', '#fff3a8', '#ffae36', '#ff521c'];
    const count = Math.round(14 * scale);
    for (let i = 0; i < count; i++) {
      const ang = rand(0, Math.PI * 2);
      const spd = rand(36, 145 * scale);
      const life = rand(0.24, 0.56);
      this.particles.push({
        x: x + rand(-4, 4) * scale,
        y: y + rand(-4, 4) * scale,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life,
        maxLife: life,
        size: Math.max(1.5, rand(1.5, 3.2) * scale),
        spark: true,
        color: colors[Math.floor(Math.random() * colors.length)],
      });
    }
    // Rising dark smoke cloud plumes
    for (let i = 0; i < Math.round(5 * scale); i++) {
      const ang = rand(0, Math.PI * 2);
      const spd = rand(8, 28 * scale);
      const life = rand(0.55, 0.95);
      this.particles.push({
        x: x + rand(-8, 8) * scale,
        y: y + rand(-8, 8) * scale,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd + this.scrollSpeed * 0.35,
        life,
        maxLife: life,
        size: rand(7, 13) * scale,
        smoke: true,
        color: '#1b1d21',
      });
    }
  }

  _updateParticles(dt) {
    for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
      this.muzzleFlashes[i].life -= dt;
      if (this.muzzleFlashes[i].life <= 0) this.muzzleFlashes.splice(i, 1);
    }
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.age += dt;
      ex.y += this.scrollSpeed * 0.25 * dt;
      if (ex.age >= ex.dur) this.explosions.splice(i, 1);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pp = this.popups[i];
      pp.y -= 26 * dt;
      pp.life -= dt;
      if (pp.life <= 0) this.popups.splice(i, 1);
    }
  }

  _emitHud() {
    if (!this.player || !this.profile) return;
    const boss = this.enemies.find((e) => e.isBoss && !e.dead) || null;
    let bossInfo = null;
    if (boss) {
      let curHp = Math.max(0, boss.hp);
      let maxHp = boss.maxHp;
      if (boss.turrets) {
        for (const t of boss.turrets) {
          curHp += Math.max(0, t.hp);
          maxHp += t.maxHp;
        }
      }
      bossInfo = {
        name: boss.name,
        pct: Math.max(0, Math.min(100, Math.round((curHp / Math.max(1, maxHp)) * 100))),
        hasScanner: this.profile.ionScanner,
      };
    }

    this.hooks.onHudUpdate?.({
      hull: Math.round(this.player.hull),
      shields: this.player.shields,
      cash: this.profile.cash,
      bombs: this.profile.bombs,
      waveLabel: `${this.sector.short} W${this.waveDef.wave}`,
      activeSecondary: this.profile.activeSecondary,
      bossInfo,
    });
  }

  // === NATIVE 2x (540x960) HIGH-DETAIL PIXEL RENDERING ===
  _renderBackdropIdle() {
    const ctx = this.ctx;
    const S = this.sprites.scale || 2;
    this._renderTerrain(ctx, 'coastal', 7);
    ctx.fillStyle = 'rgba(4, 8, 16, 0.42)';
    ctx.fillRect(0, 0, LOGICAL_WIDTH * S, LOGICAL_HEIGHT * S);
  }

  _renderTerrain(ctx, theme) {
    const S = this.sprites.scale || 2;
    const W = LOGICAL_WIDTH * S;
    const H = LOGICAL_HEIGHT * S;
    const { ground } = this.backdrops.get(theme);
    const mapH = ground.height;
    // Scroll downwards smoothly with zero-seam modulo wrapping
    const scrollPx = Math.floor((this.scrollY * S) % mapH);
    const srcStart = (mapH - scrollPx) % mapH;
    const firstChunk = Math.min(H, mapH - srcStart);
    ctx.drawImage(ground, 0, srcStart, ground.width, firstChunk, 0, 0, W, firstChunk);
    if (firstChunk < H) {
      const rem = H - firstChunk;
      ctx.drawImage(ground, 0, 0, ground.width, rem, 0, firstChunk, W, rem);
    }
  }

  _renderParallaxClouds(ctx, theme) {
    const S = this.sprites.scale || 2;
    const W = LOGICAL_WIDTH * S;
    const H = LOGICAL_HEIGHT * S;
    const { clouds } = this.backdrops.get(theme);
    const mapH = clouds.height;
    // Clouds drift 1.55x faster than ground for crisp 3D altitude parallax
    const scrollPx = Math.floor((this.scrollY * S * 1.55) % mapH);
    const srcStart = (mapH - scrollPx) % mapH;
    const firstChunk = Math.min(H, mapH - srcStart);
    ctx.drawImage(clouds, 0, srcStart, W, firstChunk, 0, 0, W, firstChunk);
    if (firstChunk < H) {
      const rem = H - firstChunk;
      ctx.drawImage(clouds, 0, 0, W, rem, 0, firstChunk, W, rem);
    }
  }

  _render() {
    const ctx = this.ctx;
    const S = this.sprites.scale || 2;
    const W = LOGICAL_WIDTH * S;
    const H = LOGICAL_HEIGHT * S;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.save();
    if (this.screenShake > 0.2) {
      ctx.translate(
        Math.round(rand(-this.screenShake, this.screenShake) * S),
        Math.round(rand(-this.screenShake, this.screenShake) * S)
      );
    }

    // 1) Scrolling hyperrealistic Sector Terrain
    this._renderTerrain(ctx, this.sector ? this.sector.theme : 'coastal');

    // 2) Smoking scorched HD craters from destroyed ground buildings/tanks
    const cr = this.sprites.crater;
    for (const c of this.craters) {
      ctx.drawImage(cr, Math.round(c.x * S - cr.width / 2), Math.round(c.y * S - cr.height / 2));
    }

    // 3) Ground layer enemies (tanks, turrets, ships, buildings, ground bosses)
    for (const e of this.enemies) {
      if (e.layer !== 'ground') continue;
      this._drawEnemy(ctx, e, S);
    }

    // 3.5) High-altitude parallax cloud / atmosphere wisps gliding between ground and aircraft
    this._renderParallaxClouds(ctx, this.sector ? this.sector.theme : 'coastal');

    // 4) Soft realistic drop shadows of airborne enemies & player
    for (const e of this.enemies) {
      if (e.layer !== 'air') continue;
      const sh = this.sprites.enemyShadows[e.id];
      if (sh) ctx.drawImage(sh, Math.round(e.x * S - sh.width / 2 + 18), Math.round(e.y * S - sh.height / 2 + 24));
    }
    if (this.player && this.state !== 'dead_delay') {
      const pSh = this.sprites.playerShadow[this.player.bank];
      if (pSh) ctx.drawImage(pSh, Math.round(this.player.x * S - pSh.width / 2 + 22), Math.round(this.player.y * S - pSh.height / 2 + 28));
    }

    // 5) Pickups with subtle beacon glow
    for (const pk of this.pickups) {
      const spr = this.sprites.pickups[pk.kind];
      if (spr) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const gx = pk.x * S;
        const gy = pk.y * S;
        const g = ctx.createRadialGradient(gx, gy, 2, gx, gy, 22);
        g.addColorStop(0, pk.kind === 'cash' ? 'rgba(255,210,80,0.45)' : pk.kind === 'hull' ? 'rgba(67,240,125,0.45)' : 'rgba(62,230,255,0.5)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(gx - 22, gy - 22, 44, 44);
        ctx.restore();
        ctx.drawImage(spr, Math.round(gx - spr.width / 2), Math.round(gy - spr.height / 2));
      }
    }

    // 6) Hyperrealistic Additive Multi-Core Laser / Deathray Beams + Origin Flares
    if (this.beams.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (const bm of this.beams) {
        const x1 = bm.x1 * S;
        const y1 = bm.y1 * S;
        const x2 = bm.x2 * S;
        const y2 = bm.y2 * S;

        // Wide volumetric outer glow sheath
        ctx.strokeStyle = bm.color;
        ctx.globalAlpha = 0.34;
        ctx.lineWidth = bm.width * S + 14;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        // Main intense energy beam
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = bm.width * S + 2;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        // Incandescent white-hot inner filament
        ctx.strokeStyle = bm.core;
        ctx.globalAlpha = 1;
        ctx.lineWidth = Math.max(2.5, bm.width * S - 5);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        // Blazing radial muzzle flare at beam origin
        const fg = ctx.createRadialGradient(x1, y1, 2, x1, y1, bm.width * S + 16);
        fg.addColorStop(0, '#ffffff');
        fg.addColorStop(0.4, bm.color);
        fg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(x1, y1, bm.width * S + 16, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 7) Hyperrealistic Weapon Fire Projectiles (Rotated Missiles, Glowing Tracers, Volumetric Plasma)
    this._renderPlayerBullets(ctx, S);

    // 8) Airborne HD enemies & air bosses
    for (const e of this.enemies) {
      if (e.layer !== 'air') continue;
      this._drawEnemy(ctx, e, S);
    }

    // 9) HD Hero Raptor Ship + Mach-Diamond Afterburners + Muzzle Flashes
    if (this.player && this.state !== 'dead_delay') {
      this._drawPlayer(ctx, this.player, S);
    }

    // 9.5) Additive Wing Muzzle Flashes
    if (this.muzzleFlashes.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const mf of this.muzzleFlashes) {
        const a = clamp(mf.life / mf.maxLife, 0, 1);
        const mx = mf.x * S;
        const my = mf.y * S;
        const mr = mf.r * S * (0.7 + a * 0.5);
        const g = ctx.createRadialGradient(mx, my, 1, mx, my, mr);
        g.addColorStop(0, `rgba(255,255,255,${a})`);
        g.addColorStop(0.45, mf.color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = a;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(mx, my, mr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 10) Hyperrealistic Molten Enemy Projectiles (high contrast rim + glowing additive core)
    for (const b of this.enemyBullets) {
      const x = b.x * S;
      const y = b.y * S;
      const r = (b.r + 2.4) * S;
      // Dark contrast rim so bullets read crisply over bright concrete or sand
      ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.beginPath();
      ctx.arc(x, y, r * 0.75, 0, Math.PI * 2);
      ctx.fill();
      // Glowing molten radial orb
      const g = ctx.createRadialGradient(x, y, 1, x, y, r);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.35, b.color);
      g.addColorStop(0.75, b.color);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 11) Mega Bomb Volumetric Shockwave Ring
    if (this.bombWave) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const bx = this.bombWave.x * S;
      const by = this.bombWave.y * S;
      const br = this.bombWave.r * S;
      ctx.strokeStyle = 'rgba(255, 160, 50, 0.55)';
      ctx.lineWidth = 24;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 245, 210, 0.95)';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 12) Volumetric Smoke, Sparks & Roaring Fireball Explosions
    this._renderSmokeParticles(ctx, S);
    this._renderVolumetricExplosions(ctx, S);
    this._renderSparkParticles(ctx, S);

    // 13) Crisp Cash & Repair Popups
    ctx.font = 'bold 15px Consolas, monospace';
    ctx.textAlign = 'center';
    for (const pp of this.popups) {
      ctx.globalAlpha = clamp(pp.life / pp.maxLife, 0, 1);
      ctx.fillStyle = '#000000';
      ctx.fillText(pp.text, Math.round(pp.x * S) + 2, Math.round(pp.y * S) + 2);
      ctx.fillStyle = pp.color || '#ffd86b';
      ctx.fillText(pp.text, Math.round(pp.x * S), Math.round(pp.y * S));
    }
    ctx.globalAlpha = 1;

    // Screen flash (Mega Bomb / Boss kill)
    if (this.flashAlpha > 0.01) {
      ctx.fillStyle = `rgba(255, 245, 215, ${this.flashAlpha})`;
      ctx.fillRect(0, 0, W, H);
    }

    ctx.restore();
  }

  _renderPlayerBullets(ctx, S) {
    for (const b of this.playerBullets) {
      const x = b.x * S;
      const y = b.y * S;
      const ang = Math.atan2(b.vy, b.vx) + Math.PI / 2;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);

      if (b.kind === 'mg' || b.kind === 'minigun') {
        // High-velocity incandescent tracer streak with additive bloom
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createLinearGradient(0, -14, 0, 16);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.28, '#ffd25a');
        g.addColorStop(0.65, 'rgba(255, 110, 20, 0.85)');
        g.addColorStop(1, 'rgba(255, 60, 0, 0)');
        ctx.fillStyle = g;
        ctx.fillRect(-3.5, -14, 7, 30);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(-1.2, -13, 2.4, 14);
      } else if (b.kind === 'plasma') {
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(0, -4, 1, 0, 0, 15);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.32, '#5ef2ff');
        g.addColorStop(0.68, 'rgba(20, 130, 255, 0.65)');
        g.addColorStop(1, 'rgba(0, 80, 255, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(0, 2, 11, 18, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(0, -3, 2.5, 8, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.kind === 'pulse') {
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 18);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.35, '#5eff9c');
        g.addColorStop(0.75, 'rgba(24, 210, 96, 0.55)');
        g.addColorStop(1, 'rgba(0, 150, 60, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(0, 0, 12, 19, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#e8fff0';
        ctx.beginPath();
        ctx.ellipse(0, -2, 4, 10, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (b.kind === 'emp') {
        ctx.globalCompositeOperation = 'lighter';
        const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 18);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.4, '#3ee6ff');
        g.addColorStop(1, 'rgba(20, 120, 255, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, 18, 0, Math.PI * 2);
        ctx.fill();
        // Crackling lightning ring
        ctx.strokeStyle = '#ccfaff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, 10, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        // Hyperrealistic Shaded Metallic Missiles & Rockets rotating cleanly with velocity!
        const isA2G = b.kind === 'a2g';
        const isDumb = b.kind === 'dumbfire';
        const bodyGrad = ctx.createLinearGradient(-4, 0, 4, 0);
        if (isA2G) {
          bodyGrad.addColorStop(0, '#cbdba8');
          bodyGrad.addColorStop(0.5, '#7a8c5a');
          bodyGrad.addColorStop(1, '#3d472d');
        } else if (isDumb) {
          bodyGrad.addColorStop(0, '#ff8e7a');
          bodyGrad.addColorStop(0.5, '#c93c2e');
          bodyGrad.addColorStop(1, '#631a12');
        } else {
          bodyGrad.addColorStop(0, '#ffffff');
          bodyGrad.addColorStop(0.5, '#b6c6d6');
          bodyGrad.addColorStop(1, '#58697a');
        }
        // Stabilizer fins
        ctx.fillStyle = '#384654';
        ctx.fillRect(-6, 4, 12, 5);
        // Missile body
        ctx.fillStyle = bodyGrad;
        ctx.fillRect(-3.2, -8, 6.4, 17);
        // Pointed warhead nose cone
        ctx.fillStyle = isA2G ? '#ffb636' : isDumb ? '#fff099' : '#e83f35';
        ctx.beginPath();
        ctx.moveTo(0, -14);
        ctx.lineTo(3.4, -7);
        ctx.lineTo(-3.4, -7);
        ctx.closePath();
        ctx.fill();
        // Blazing rocket motor exhaust plume
        ctx.globalCompositeOperation = 'lighter';
        const flameLen = 10 + Math.random() * 8;
        const fg = ctx.createLinearGradient(0, 9, 0, 9 + flameLen);
        fg.addColorStop(0, '#ffffff');
        fg.addColorStop(0.35, '#ffbe3b');
        fg.addColorStop(0.75, 'rgba(255, 72, 16, 0.85)');
        fg.addColorStop(1, 'rgba(255, 40, 0, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(-3.2, 9);
        ctx.lineTo(3.2, 9);
        ctx.lineTo(0, 9 + flameLen);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    }
  }

  _renderSmokeParticles(ctx, S) {
    for (const pt of this.particles) {
      if (!pt.smoke) continue;
      const t = clamp(pt.life / pt.maxLife, 0, 1);
      const r = pt.size * S * (1.55 - t * 0.55);
      const px0 = pt.x * S;
      const py0 = pt.y * S;
      const g = ctx.createRadialGradient(px0, py0, 0, px0, py0, r);
      g.addColorStop(0, pt.color === '#1b1d21' ? `rgba(28,30,35,${t * 0.52})` : `rgba(215,222,230,${t * 0.42})`);
      g.addColorStop(1, 'rgba(20,22,26,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px0, py0, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _renderSparkParticles(ctx, S) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const pt of this.particles) {
      if (pt.smoke) continue;
      const t = clamp(pt.life / pt.maxLife, 0, 1);
      const x = pt.x * S;
      const y = pt.y * S;
      ctx.globalAlpha = t;
      ctx.strokeStyle = pt.color;
      ctx.lineWidth = Math.max(1.5, pt.size * S * 0.55);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - pt.vx * 0.032 * S, y - pt.vy * 0.032 * S);
      ctx.stroke();
    }
    ctx.restore();
  }

  _renderVolumetricExplosions(ctx, S) {
    if (!this.explosions.length) return;
    ctx.save();
    for (const ex of this.explosions) {
      const p = clamp(ex.age / ex.dur, 0, 1);
      const cx = ex.x * S;
      const cy = ex.y * S;

      // 1) Expanding shockwave light ring in early blast
      if (p < 0.45) {
        const ringT = p / 0.45;
        const rr = (14 + ringT * 52) * ex.scale * S * 0.55;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `rgba(255, 210, 120, ${(1 - ringT) * 0.65})`;
        ctx.lineWidth = Math.max(2, (1 - ringT) * 7);
        ctx.beginPath();
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      // 2) Billowing volumetric fireballs (additive hot core fading to ember smoke)
      for (const pf of ex.puffs) {
        const localT = clamp((ex.age - pf.delay) / Math.max(0.05, ex.dur - pf.delay), 0, 1);
        if (localT <= 0) continue;
        const px0 = cx + (pf.ox + pf.vx * localT * 0.4) * S;
        const py0 = cy + (pf.oy + pf.vy * localT * 0.4) * S;
        const pr = pf.r * S * (0.45 + Math.sin(localT * Math.PI * 0.75) * 0.85);

        if (localT < 0.65) {
          ctx.globalCompositeOperation = 'lighter';
          const heat = 1 - localT / 0.65;
          const g = ctx.createRadialGradient(px0, py0, 0, px0, py0, pr);
          g.addColorStop(0, `rgba(255, 255, 235, ${heat * 0.95})`);
          g.addColorStop(0.32, `rgba(255, 185, 55, ${heat * 0.9})`);
          g.addColorStop(0.68, `rgba(225, 68, 18, ${heat * 0.72})`);
          g.addColorStop(1, 'rgba(80, 15, 5, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px0, py0, pr, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.globalCompositeOperation = 'source-over';
          const fade = 1 - (localT - 0.65) / 0.35;
          const g = ctx.createRadialGradient(px0, py0, 0, px0, py0, pr * 1.1);
          g.addColorStop(0, `rgba(70, 38, 28, ${fade * 0.55})`);
          g.addColorStop(0.6, `rgba(32, 30, 34, ${fade * 0.45})`);
          g.addColorStop(1, 'rgba(20, 20, 24, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px0, py0, pr * 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  _drawEnemy(ctx, e, S) {
    const spr = e.flash > 0 ? this.sprites.enemyFlashes[e.id] : this.sprites.enemies[e.id];
    const ex = Math.round(e.x * S);
    const ey = Math.round(e.y * S);
    if (spr) {
      // Ground units cast a crisp subtle ambient contact shadow onto the photoreal terrain
      if (e.layer === 'ground' && this.sprites.enemyShadows[e.id]) {
        const sh = this.sprites.enemyShadows[e.id];
        ctx.drawImage(sh, Math.round(ex - sh.width / 2 + 5), Math.round(ey - sh.height / 2 + 7));
      }
      ctx.drawImage(spr, Math.round(ex - spr.width / 2), Math.round(ey - spr.height / 2));
    }
    // Crackling electric EMP stun arcs
    if (e.stunTimer > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = '#6ef5ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      const hw = (e.w * S) * 0.48;
      const hh = (e.h * S) * 0.48;
      ctx.moveTo(ex - hw, ey + rand(-hh, hh));
      ctx.lineTo(ex + rand(-hw * 0.4, hw * 0.4), ey + rand(-hh * 0.5, hh * 0.5));
      ctx.lineTo(ex + hw, ey + rand(-hh, hh));
      ctx.stroke();
      ctx.restore();
    }
    // HD Boss turrets
    if (e.isBoss && e.turrets) {
      for (const t of e.turrets) {
        const tspr = t.dead ? this.sprites.bossTurretDead : this.sprites.bossTurret;
        const tx = Math.round((e.x + t.ox) * S);
        const ty = Math.round((e.y + t.oy) * S);
        ctx.drawImage(tspr, Math.round(tx - tspr.width / 2), Math.round(ty - tspr.height / 2));
        if (!t.dead && t.flash > 0) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = 'rgba(255,255,255,0.75)';
          ctx.beginPath();
          ctx.arc(tx, ty, 15, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }
  }

  _drawPlayer(ctx, p, S) {
    const spr = this.sprites.player[p.bank];
    const px0 = Math.round(p.x * S);
    const py0 = Math.round(p.y * S);
    const x = Math.round(px0 - spr.width / 2);
    const y = Math.round(py0 - spr.height / 2);

    // Hyperrealistic supersonic Mach-diamond twin afterburner cones!
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const flameLen = 22 + (Math.floor(p.thrusterAnim) % 3) * 6 + rand(-2, 3);
    const nozzleY = py0 + Math.round(spr.height * 0.43);
    for (const ox of [-6, 6]) {
      const nx = px0 + ox;
      const g = ctx.createLinearGradient(nx, nozzleY, nx, nozzleY + flameLen);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.25, '#7ef5ff');
      g.addColorStop(0.6, 'rgba(255, 130, 35, 0.85)');
      g.addColorStop(1, 'rgba(255, 50, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(nx - 4.5, nozzleY);
      ctx.lineTo(nx + 4.5, nozzleY);
      ctx.lineTo(nx, nozzleY + flameLen);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    if (p.invuln > 0 && Math.floor(p.invuln * 20) % 2 === 0 && p.shieldHitFlash <= 0) {
      ctx.globalAlpha = 0.65;
    }
    ctx.drawImage(spr, x, y);
    ctx.globalAlpha = 1;

    if (p.hitFlash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const hg = ctx.createRadialGradient(px0, py0, 4, px0, py0, 36);
      hg.addColorStop(0, 'rgba(255, 120, 60, 0.75)');
      hg.addColorStop(1, 'rgba(255, 40, 10, 0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(px0, py0, 36, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Holographic glowing Phase Shield energy bubble
    if (p.shields > 0 || p.shieldHitFlash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const sg = ctx.createRadialGradient(px0, py0, 26, px0, py0, 48);
      sg.addColorStop(0, 'rgba(62, 230, 255, 0)');
      sg.addColorStop(0.75, p.shieldHitFlash > 0 ? 'rgba(255,255,255,0.55)' : 'rgba(62, 230, 255, 0.28)');
      sg.addColorStop(0.92, p.shieldHitFlash > 0 ? 'rgba(255,255,255,0.9)' : 'rgba(140, 245, 255, 0.55)');
      sg.addColorStop(1, 'rgba(62, 230, 255, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.ellipse(px0, py0, 44, 48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}
