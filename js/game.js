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
        this.audio.playShot('mg');
        break;

      case 'plasma_cannon':
        this.playerBullets.push(
          { x: p.x - 10, y: p.y - 6, vx: -6, vy: -390, dmg: def.damage, target: 'air', kind: 'plasma', r: 3.5 },
          { x: p.x + 10, y: p.y - 6, vx: 6, vy: -390, dmg: def.damage, target: 'air', kind: 'plasma', r: 3.5 }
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
        // Pixel smoke trail
        if (Math.random() < 0.55) {
          this.particles.push({
            x: b.x,
            y: b.y + 3,
            vx: rand(-8, 8),
            vy: rand(12, 28),
            life: 0.25,
            maxLife: 0.25,
            size: 2,
            color: b.kind === 'a2g' ? '#d9b57e' : '#b8c7d9',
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
    // 7-frame 2x animated pixel fireball
    this.explosions.push({
      x,
      y,
      scale,
      age: 0,
      dur: 0.44 + scale * 0.08,
    });
    // Accompanied by hot glowing debris sparks
    const colors = ['#ffffff', '#fff099', '#ffb636', '#ff5522', '#8f3018'];
    const count = Math.round(12 * scale);
    for (let i = 0; i < count; i++) {
      const ang = rand(0, Math.PI * 2);
      const spd = rand(24, 115 * scale);
      const life = rand(0.22, 0.52);
      this.particles.push({
        x: x + rand(-5, 5) * scale,
        y: y + rand(-5, 5) * scale,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life,
        maxLife: life,
        size: Math.max(2, Math.round(rand(2, 4) * scale)),
        color: colors[Math.floor(Math.random() * colors.length)],
      });
    }
  }

  _updateParticles(dt) {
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
    ctx.imageSmoothingEnabled = false;
    ctx.save();
    if (this.screenShake > 0.2) {
      ctx.translate(
        Math.round(rand(-this.screenShake, this.screenShake) * S),
        Math.round(rand(-this.screenShake, this.screenShake) * S)
      );
    }

    // 1) Scrolling 2x Sector Terrain (64x64 tiles)
    this._renderTerrain(ctx, this.sector ? this.sector.theme : 'coastal', this.mapSeed);

    // 2) Smoking 2x craters from destroyed ground buildings/tanks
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
    this._renderParallaxClouds(ctx, this.sector ? this.sector.theme : 'coastal', this.mapSeed);

    // 4) Drop shadows of airborne enemies & player (true Raptor depth!)
    for (const e of this.enemies) {
      if (e.layer !== 'air') continue;
      const sh = this.sprites.enemyShadows[e.id];
      if (sh) ctx.drawImage(sh, Math.round(e.x * S - sh.width / 2 + 16), Math.round(e.y * S - sh.height / 2 + 24));
    }
    if (this.player && this.state !== 'dead_delay') {
      const pSh = this.sprites.playerShadow[this.player.bank];
      if (pSh) ctx.drawImage(pSh, Math.round(this.player.x * S - pSh.width / 2 + 20), Math.round(this.player.y * S - pSh.height / 2 + 28));
    }

    // 5) 2x Pickups
    for (const pk of this.pickups) {
      const spr = this.sprites.pickups[pk.kind];
      if (spr) ctx.drawImage(spr, Math.round(pk.x * S - spr.width / 2), Math.round(pk.y * S - spr.height / 2));
    }

    // 6) 2x Multi-Core Laser / Deathray Beams
    for (const bm of this.beams) {
      const x1 = Math.round(bm.x1 * S);
      const y1 = Math.round(bm.y1 * S);
      const x2 = Math.round(bm.x2 * S);
      const y2 = Math.round(bm.y2 * S);

      // Outer bloom
      ctx.strokeStyle = bm.color;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = bm.width * S + 6;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // Main beam
      ctx.globalAlpha = 1;
      ctx.lineWidth = bm.width * S;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // Hot white inner filament
      ctx.strokeStyle = bm.core;
      ctx.lineWidth = Math.max(2, bm.width * S - 6);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // 7) 2x Detailed Player Projectiles
    for (const b of this.playerBullets) {
      const x = Math.round(b.x * S);
      const y = Math.round(b.y * S);
      if (b.kind === 'mg' || b.kind === 'minigun') {
        ctx.fillStyle = '#c45512';
        ctx.fillRect(x - 2, y - 9, 4, 15);
        ctx.fillStyle = '#ffb636';
        ctx.fillRect(x - 1, y - 9, 2, 13);
        ctx.fillStyle = '#fffce0';
        ctx.fillRect(x - 1, y - 9, 2, 6);
      } else if (b.kind === 'plasma') {
        ctx.fillStyle = '#0f6ec4';
        ctx.fillRect(x - 4, y - 11, 8, 22);
        ctx.fillStyle = '#3ee6ff';
        ctx.fillRect(x - 3, y - 10, 6, 18);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x - 1, y - 8, 2, 12);
      } else if (b.kind === 'pulse') {
        ctx.fillStyle = '#148742';
        ctx.fillRect(x - 6, y - 11, 12, 22);
        ctx.fillStyle = '#43f07d';
        ctx.fillRect(x - 4, y - 9, 8, 18);
        ctx.fillStyle = '#e8fff0';
        ctx.fillRect(x - 2, y - 6, 4, 12);
      } else if (b.kind === 'emp') {
        ctx.fillStyle = '#186bb5';
        ctx.fillRect(x - 8, y - 8, 16, 16);
        ctx.fillStyle = '#3ee6ff';
        ctx.fillRect(x - 6, y - 6, 12, 12);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x - 3, y - 3, 6, 6);
      } else {
        // 2x Shaded Missiles / Rockets with fins & fiery plume
        const body = b.kind === 'a2g' ? '#9cb376' : b.kind === 'dumbfire' ? '#e84b3c' : '#e6f0fa';
        const tip = b.kind === 'a2g' ? '#ffb636' : b.kind === 'dumbfire' ? '#fff099' : '#3ee6ff';
        ctx.fillStyle = '#141921';
        ctx.fillRect(x - 4, y - 9, 8, 18);
        ctx.fillStyle = body;
        ctx.fillRect(x - 3, y - 6, 6, 13);
        ctx.fillStyle = tip;
        ctx.fillRect(x - 2, y - 9, 4, 4);
        // Tail fins
        ctx.fillStyle = '#5c6e82';
        ctx.fillRect(x - 5, y + 3, 10, 4);
        // Exhaust flame
        ctx.fillStyle = '#ff6622';
        ctx.fillRect(x - 2, y + 8, 4, 6);
        ctx.fillStyle = '#fff5b8';
        ctx.fillRect(x - 1, y + 8, 2, 3);
      }
    }

    // 8) Airborne 2x enemies & air bosses
    for (const e of this.enemies) {
      if (e.layer !== 'air') continue;
      this._drawEnemy(ctx, e, S);
    }

    // 9) 2x Raptor Player Ship
    if (this.player && this.state !== 'dead_delay') {
      this._drawPlayer(ctx, this.player, S);
    }

    // 10) 2x Enemy Projectiles (crisp glowing plasma orbs with dark rim for clarity)
    for (const b of this.enemyBullets) {
      const x = Math.round(b.x * S);
      const y = Math.round(b.y * S);
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(x - 6, y - 6, 12, 12);
      ctx.fillStyle = b.color;
      ctx.fillRect(x - 5, y - 5, 10, 10);
      ctx.fillStyle = '#fff5d6';
      ctx.fillRect(x - 2, y - 2, 4, 4);
    }

    // 11) Mega Bomb shockwave ring
    if (this.bombWave) {
      ctx.strokeStyle = 'rgba(255, 224, 120, 0.92)';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(this.bombWave.x * S, this.bombWave.y * S, this.bombWave.r * S, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(this.bombWave.x * S, this.bombWave.y * S, this.bombWave.r * S, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 12) 7-Frame Animated 2x Pixel Fireball Explosions
    const exFrames = this.sprites.explosions;
    for (const ex of this.explosions) {
      const idx = Math.min(exFrames.length - 1, Math.floor((ex.age / ex.dur) * exFrames.length));
      const spr = exFrames[idx];
      const dw = Math.round(spr.width * ex.scale);
      const dh = Math.round(spr.height * ex.scale);
      ctx.drawImage(spr, Math.round(ex.x * S - dw / 2), Math.round(ex.y * S - dh / 2), dw, dh);
    }

    // 13) Debris sparks & smoke particles
    for (const pt of this.particles) {
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.color;
      const sz = Math.round(pt.size * S);
      ctx.fillRect(Math.round(pt.x * S - sz / 2), Math.round(pt.y * S - sz / 2), sz, sz);
    }
    ctx.globalAlpha = 1;

    // 14) 2x Crisp Cash & Repair Popups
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
      ctx.fillStyle = `rgba(255, 245, 210, ${this.flashAlpha})`;
      ctx.fillRect(0, 0, W, H);
    }

    ctx.restore();
  }

  _drawEnemy(ctx, e, S) {
    const spr = e.flash > 0 ? this.sprites.enemyFlashes[e.id] : this.sprites.enemies[e.id];
    const ex = Math.round(e.x * S);
    const ey = Math.round(e.y * S);
    if (spr) {
      ctx.drawImage(spr, Math.round(ex - spr.width / 2), Math.round(ey - spr.height / 2));
    }
    // EMP stun crackle visual
    if (e.stunTimer > 0) {
      ctx.strokeStyle = '#3ee6ff';
      ctx.lineWidth = 2;
      ctx.strokeRect(Math.round(ex - (e.w * S) / 2), Math.round(ey - (e.h * S) / 2), e.w * S, e.h * S);
    }
    // Boss turrets (36x36 native 2x)
    if (e.isBoss && e.turrets) {
      for (const t of e.turrets) {
        const tspr = t.dead ? this.sprites.bossTurretDead : this.sprites.bossTurret;
        const tx = Math.round((e.x + t.ox) * S);
        const ty = Math.round((e.y + t.oy) * S);
        ctx.drawImage(tspr, Math.round(tx - tspr.width / 2), Math.round(ty - tspr.height / 2));
        if (!t.dead && t.flash > 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.82)';
          ctx.fillRect(tx - 12, ty - 12, 24, 24);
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

    // 2x Multi-layered animated twin afterburner flames
    const flameH = 10 + (Math.floor(p.thrusterAnim) % 3) * 5;
    for (const ox of [-5, 1]) {
      ctx.fillStyle = '#ff4a1c';
      ctx.fillRect(px0 + ox, py0 + 27, 4, flameH + 4);
      ctx.fillStyle = '#ffae36';
      ctx.fillRect(px0 + ox + 1, py0 + 27, 2, flameH);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(px0 + ox + 1, py0 + 27, 2, Math.max(4, flameH - 6));
    }

    if (p.invuln > 0 && Math.floor(p.invuln * 20) % 2 === 0 && p.shieldHitFlash <= 0) {
      ctx.globalAlpha = 0.65;
    }
    ctx.drawImage(spr, x, y);
    ctx.globalAlpha = 1;

    if (p.hitFlash > 0) {
      ctx.fillStyle = 'rgba(255, 80, 50, 0.55)';
      ctx.fillRect(x + 8, y + 8, spr.width - 16, spr.height - 16);
    }

    // 2x Shimmering Phase Shield aura
    if (p.shields > 0 || p.shieldHitFlash > 0) {
      ctx.strokeStyle = p.shieldHitFlash > 0 ? '#ffffff' : 'rgba(62, 230, 255, 0.55)';
      ctx.lineWidth = p.shieldHitFlash > 0 ? 4 : 2;
      ctx.beginPath();
      ctx.ellipse(px0, py0, 35, 39, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(180, 252, 255, 0.25)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(px0, py0, 31, 35, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}
