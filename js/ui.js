// UI Controller: Title Screen, Hangar Store, Sector/Wave Map, In-Game HUD, Debrief, Settings

import {
  SECTORS,
  SECTOR_BY_ID,
  SHOP_ITEMS,
  ITEM_BY_ID,
  DIFFICULTIES,
} from './data.js';

export class GameUI {
  constructor(sprites, audio, actions) {
    this.sprites = sprites;
    this.audio = audio;
    this.actions = actions; // callbacks into main.js

    this.activeTab = 'missions';
    this.selectedSector = 'bravo';
    this.selectedWave = 1;
    this.bannerTimeout = null;

    this._cacheDom();
    this._applyUiTextures();
    this._bindEvents();
    this._renderTitleShip();
  }

  _applyUiTextures() {
    if (this.sprites.ui?.metalPatternUrl) {
      document.documentElement.style.setProperty(
        '--ui-metal-tex',
        `url(${this.sprites.ui.metalPatternUrl})`
      );
    }
  }

  _cacheDom() {
    this.el = {
      hud: document.getElementById('hud'),
      hullFill: document.getElementById('hud-hull-fill'),
      hullVal: document.getElementById('hud-hull-val'),
      shieldPips: document.getElementById('hud-shield-pips'),
      hudCash: document.getElementById('hud-cash'),
      hudWave: document.getElementById('hud-wave'),
      bossHud: document.getElementById('boss-hud'),
      bossName: document.getElementById('boss-name'),
      bossPct: document.getElementById('boss-pct'),
      bossFill: document.getElementById('boss-bar-fill'),
      banner: document.getElementById('center-banner'),
      bannerSub: document.getElementById('banner-sub'),
      bannerMain: document.getElementById('banner-main'),
      bannerHint: document.getElementById('banner-hint'),
      btnCycleWeapon: document.getElementById('btn-cycle-weapon'),
      hudWeaponIcon: document.getElementById('hud-weapon-icon'),
      hudWeaponName: document.getElementById('hud-weapon-name'),
      btnMegaBomb: document.getElementById('btn-mega-bomb'),
      hudBombIcon: document.getElementById('hud-bomb-icon'),
      hudBombCount: document.getElementById('hud-bomb-count'),
      btnMute: document.getElementById('btn-mute'),
      btnPause: document.getElementById('btn-pause'),

      screenTitle: document.getElementById('screen-title'),
      titleShipCanvas: document.getElementById('title-ship-preview'),
      btnContinue: document.getElementById('btn-continue'),
      btnNewGame: document.getElementById('btn-new-game'),
      btnHowTo: document.getElementById('btn-how-to'),

      screenHangar: document.getElementById('screen-hangar'),
      hangarRank: document.getElementById('hangar-rank'),
      hangarCash: document.getElementById('hangar-cash'),
      hangarShipCanvas: document.getElementById('hangar-ship-canvas'),
      hangarHull: document.getElementById('hangar-hull'),
      hangarShields: document.getElementById('hangar-shields'),
      hangarBombs: document.getElementById('hangar-bombs'),
      hangarScanner: document.getElementById('hangar-scanner'),
      tabMissions: document.getElementById('tab-missions'),
      tabShop: document.getElementById('tab-shop'),
      sectorDesc: document.getElementById('sector-desc'),
      waveGrid: document.getElementById('wave-grid'),
      waveDetail: document.getElementById('wave-detail'),
      shopHint: document.getElementById('shop-hint'),
      shopList: document.getElementById('shop-list'),
      btnLaunchWave: document.getElementById('btn-launch-wave'),
      btnHangarSettings: document.getElementById('btn-hangar-settings'),

      screenDebrief: document.getElementById('screen-debrief'),
      debriefKicker: document.getElementById('debrief-kicker'),
      debriefTitle: document.getElementById('debrief-title'),
      debriefStats: document.getElementById('debrief-stats'),
      btnDebriefHangar: document.getElementById('btn-debrief-hangar'),
      btnDebriefNext: document.getElementById('btn-debrief-next'),

      screenPause: document.getElementById('screen-pause'),
      optSensitivity: document.getElementById('opt-sensitivity'),
      btnResume: document.getElementById('btn-resume'),
      btnAbort: document.getElementById('btn-abort'),
      btnResetSave: document.getElementById('btn-reset-save'),

      screenHowTo: document.getElementById('screen-howto'),
      btnCloseHowTo: document.getElementById('btn-close-howto'),
    };
  }

  _bindEvents() {
    // Difficulty selection on Title Screen
    document.querySelectorAll('#difficulty-picker .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.playUiClick();
        this.actions.setDifficulty(btn.dataset.diff);
      });
    });

    this.el.btnContinue.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.actions.openHangar();
    });

    this.el.btnNewGame.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.actions.startNewOrOpenHangar();
    });

    this.el.btnHowTo.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.el.screenHowTo.classList.remove('hidden');
    });

    this.el.btnCloseHowTo.addEventListener('click', () => {
      this.audio.playUiClick();
      this.el.screenHowTo.classList.add('hidden');
    });

    // Hangar tabs
    document.querySelectorAll('.hangar-tabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playUiClick();
        this.activeTab = btn.dataset.tab;
        document.querySelectorAll('.hangar-tabs .tab-btn').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
        this.actions.refreshHangar();
      });
    });

    // Sector buttons
    document.querySelectorAll('#sector-selector .sector-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playUiClick();
        this.selectedSector = btn.dataset.sector;
        this.actions.onSectorSelected(this.selectedSector);
      });
    });

    this.el.btnLaunchWave.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.actions.launchWave(this.selectedSector, this.selectedWave);
    });

    this.el.btnHangarSettings.addEventListener('click', () => {
      this.audio.playUiClick();
      this.actions.openSettings(false);
    });

    // HUD buttons
    this.el.btnCycleWeapon.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.audio.unlock();
      this.actions.cycleSecondaryWeapon();
    });

    this.el.btnMegaBomb.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.audio.unlock();
      this.actions.triggerMegaBomb();
    });

    this.el.btnPause.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.actions.openSettings(true);
    });

    this.el.btnMute.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.audio.unlock();
      this.actions.toggleMuteQuick();
    });

    // Debrief
    this.el.btnDebriefHangar.addEventListener('click', () => {
      this.audio.playUiClick();
      this.actions.openHangar();
    });

    this.el.btnDebriefNext.addEventListener('click', () => {
      this.audio.playUiClick();
      this.actions.launchNextWave();
    });

    // Pause / Settings controls
    document.querySelectorAll('[data-ctrl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playUiClick();
        this.actions.setControlMode(btn.dataset.ctrl);
      });
    });

    document.querySelectorAll('[data-audio]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.unlock();
        this.actions.setAudioMode(btn.dataset.audio);
      });
    });

    document.querySelectorAll('[data-pause-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playUiClick();
        this.actions.setDifficulty(btn.dataset.pauseDiff);
      });
    });

    this.el.optSensitivity.addEventListener('input', () => {
      this.actions.setSensitivity(parseFloat(this.el.optSensitivity.value));
    });

    this.el.btnResume.addEventListener('click', () => {
      this.audio.playUiClick();
      this.actions.closeSettings();
    });

    this.el.btnAbort.addEventListener('click', () => {
      this.audio.playUiClick();
      this.actions.abortToHangar();
    });

    this.el.btnResetSave.addEventListener('click', () => {
      if (confirm('Reset all credits, weapons, and unlocked waves?')) {
        this.actions.resetSave();
      }
    });
  }

  refreshShipPreviews(profile) {
    this._renderTitleShip();
    this._renderHudBombIcon();
    if (!this.el.screenHangar.classList.contains('hidden')) {
      this.renderHangar(profile);
    }
  }

  _renderHudBombIcon() {
    const c = this.el.hudBombIcon;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, c.width, c.height);
    const ic = this.sprites.icons.bomb_emblem || this.sprites.icons.mega_bomb;
    if (ic) ctx.drawImage(ic, 0, 0, c.width, c.height);
  }

  _renderTitleShip() {
    const c = this.el.titleShipCanvas;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, c.width, c.height);

    // Photorealistic overhead Hangar Launch Turntable deck behind Raptor!
    if (this.sprites.ui?.hangarBayCanvas) {
      ctx.drawImage(this.sprites.ui.hangarBayCanvas, 0, 0, c.width, c.height);
    } else {
      ctx.fillStyle = '#09111d';
      ctx.fillRect(0, 0, c.width, c.height);
    }

    // Subtle dark tactical vignette + cyan corner HUD brackets
    ctx.fillStyle = '#3ee6ff';
    ctx.fillRect(5, 5, 14, 2); ctx.fillRect(5, 5, 2, 14);
    ctx.fillRect(c.width - 19, 5, 14, 2); ctx.fillRect(c.width - 7, 5, 2, 14);
    ctx.fillRect(5, c.height - 7, 14, 2); ctx.fillRect(5, c.height - 19, 2, 14);
    ctx.fillRect(c.width - 19, c.height - 7, 14, 2); ctx.fillRect(c.width - 7, c.height - 19, 2, 14);

    // Draw hyperrealistic HD Hero Raptor smoothly centered on the turntable with soft shadow & afterburners
    const ship = this.sprites.heroHiRes || this.sprites.player[0];
    const scale = 122 / ship.height;
    const dw = Math.round(ship.width * scale);
    const dh = Math.round(ship.height * scale);
    const ox = Math.round((c.width - dw) / 2);
    const oy = Math.round((c.height - dh) / 2) - 4;

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const bx of [-7, 7]) {
      const gx = c.width / 2 + bx;
      const gy = oy + Math.round(dh * 0.87);
      const g = ctx.createLinearGradient(gx, gy, gx, gy + 24);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.3, '#6ef2ff');
      g.addColorStop(0.7, 'rgba(255, 110, 30, 0.85)');
      g.addColorStop(1, 'rgba(255, 50, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(gx - 4.5, gy);
      ctx.lineTo(gx + 4.5, gy);
      ctx.lineTo(gx, gy + 24);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetX = 7;
    ctx.shadowOffsetY = 9;
    ctx.drawImage(ship, ox, oy, dw, dh);
    ctx.restore();
  }

  _renderHangarShip(profile) {
    const c = this.el.hangarShipCanvas;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, c.width, c.height);

    // Photorealistic overhead Hangar Launch Turntable bay floor
    if (this.sprites.ui?.hangarBayCanvas) {
      ctx.drawImage(this.sprites.ui.hangarBayCanvas, 0, 0, c.width, c.height);
    }

    const ship = this.sprites.heroHiRes || this.sprites.player[0];
    const scale = 122 / ship.height;
    const dw = Math.round(ship.width * scale);
    const dh = Math.round(ship.height * scale);
    const ox = Math.round((c.width - dw) / 2);
    const oy = Math.round((c.height - dh) / 2);

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetX = 7;
    ctx.shadowOffsetY = 9;
    ctx.drawImage(ship, ox, oy, dw, dh);
    ctx.restore();

    // Visual upgrade indicators mounted on the Raptor bay
    if (profile.shields > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(62,230,255,0.75)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(c.width / 2, c.height / 2, 54, 62, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (profile.ownedPrimary.includes('plasma_cannon')) {
      ctx.fillStyle = '#3ee6ff';
      ctx.fillRect(ox + Math.round(dw * 0.2), oy + Math.round(dh * 0.48), 5, 11);
      ctx.fillRect(ox + Math.round(dw * 0.8) - 5, oy + Math.round(dh * 0.48), 5, 11);
    }
    if (profile.ownedPrimary.includes('micro_missiles')) {
      ctx.fillStyle = '#ff5c42';
      ctx.fillRect(ox + Math.round(dw * 0.08), oy + Math.round(dh * 0.56), 5, 11);
      ctx.fillRect(ox + Math.round(dw * 0.92) - 5, oy + Math.round(dh * 0.56), 5, 11);
    }
  }

  showScreen(name) {
    this.el.screenTitle.classList.toggle('hidden', name !== 'title');
    this.el.screenHangar.classList.toggle('hidden', name !== 'hangar');
    this.el.screenDebrief.classList.toggle('hidden', name !== 'debrief');
    this.el.hud.classList.toggle('hidden', name !== 'hud');
  }

  renderTitle(profile, hasExistingSave) {
    this.showScreen('title');
    this.el.btnContinue.classList.toggle('hidden', !hasExistingSave);
    this.el.btnNewGame.textContent = hasExistingSave ? 'NEW CAMPAIGN' : 'LAUNCH CAMPAIGN';
    document.querySelectorAll('#difficulty-picker .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.diff === profile.difficulty);
    });
  }

  renderHangar(profile) {
    this.showScreen('hangar');
    const diffLabel = DIFFICULTIES[profile.difficulty]?.label || 'VETERAN';
    this.el.hangarRank.textContent = `${diffLabel} • CALLSIGN RAPTOR`;
    this.el.hangarCash.textContent = `$${profile.cash.toLocaleString()}`;
    this.el.hangarHull.textContent = `${profile.hull}%`;
    this.el.hangarShields.textContent = `${profile.shields} / 5`;
    this.el.hangarBombs.textContent = `${profile.bombs} / 5`;
    this.el.hangarScanner.textContent = profile.ionScanner ? 'ONLINE' : 'OFF';
    this._renderHangarShip(profile);

    if (this.activeTab === 'missions') {
      this.el.tabMissions.classList.remove('hidden');
      this.el.tabShop.classList.add('hidden');
      this._renderMissionsTab(profile);
    } else {
      this.el.tabMissions.classList.add('hidden');
      this.el.tabShop.classList.remove('hidden');
      this._renderShopTab(profile, this.activeTab);
    }

    const sec = SECTOR_BY_ID[this.selectedSector];
    this.el.btnLaunchWave.textContent = `FLY ${sec.short} WAVE ${this.selectedWave} ▶`;
  }

  _renderMissionsTab(profile) {
    const sec = SECTOR_BY_ID[this.selectedSector];
    const unlockedMax = profile.unlockedWaves[sec.id] || 1;
    const clearedSet = new Set(profile.clearedWaves[sec.id] || []);
    if (this.selectedWave > unlockedMax) this.selectedWave = unlockedMax;

    document.querySelectorAll('#sector-selector .sector-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.sector === sec.id);
    });

    this.el.sectorDesc.textContent = `${sec.name}: ${sec.desc}`;
    this.el.waveGrid.innerHTML = '';

    for (const wd of sec.waves) {
      const unlocked = wd.wave <= unlockedMax;
      const cleared = clearedSet.has(wd.wave);
      const tile = document.createElement('button');
      tile.className = 'wave-tile';
      if (wd.wave === this.selectedWave) tile.classList.add('selected');
      if (cleared) tile.classList.add('cleared');
      if (!unlocked) tile.classList.add('locked');

      const badge = wd.boss
        ? `<span class="boss-tag">${wd.wave === 9 ? '★BOSS' : 'MINI'}</span>`
        : cleared
          ? '<span class="cleared-tag">✓</span>'
          : '';

      tile.innerHTML = `
        <div class="wave-tile-top"><span>WAVE ${wd.wave}</span>${badge}</div>
        <div class="wave-tile-sub">${wd.title}</div>
      `;

      if (unlocked) {
        tile.addEventListener('click', () => {
          this.audio.playUiClick();
          this.selectedWave = wd.wave;
          this.renderHangar(profile);
        });
      }
      this.el.waveGrid.appendChild(tile);
    }

    const curWave = sec.waves[this.selectedWave - 1];
    this.el.waveDetail.innerHTML = `
      <div><strong>${sec.name} — WAVE ${curWave.wave}: ${curWave.title}</strong></div>
      <div>Completion Bonus: <strong style="color:#ffd86b">$${curWave.bonus.toLocaleString()}</strong></div>
      ${curWave.bossNote ? `<div style="color:#ff808c;margin-top:3px">⚠ ${curWave.bossNote}</div>` : '<div style="color:#8ea1b8;margin-top:2px">Destroy air squadrons, turrets, and buildings for extra cash.</div>'}
    `;
  }

  _renderShopTab(profile, category) {
    const hints = {
      primary: 'Always-equipped weapons fire AUTOMATICALLY alongside your active secondary weapon!',
      secondary: 'Selectable weapons autofire continuously. Tap SEC WEAPON in flight to cycle owned gear.',
      defense: 'Repair hull damage, stack up to 5 Phase Shields & Mega Bombs, or install the Ion Scanner.',
    };
    this.el.shopHint.textContent = hints[category] || '';
    this.el.shopList.innerHTML = '';

    const items = SHOP_ITEMS.filter((it) => it.category === category);
    for (const item of items) {
      const card = document.createElement('div');
      card.className = 'shop-card';

      let owned = false;
      let qty = 0;
      let isEquipped = false;
      let canBuy = profile.cash >= item.price;
      let canSell = false;
      let statusLine = `$${item.price.toLocaleString()}`;

      if (category === 'primary') {
        owned = profile.ownedPrimary.includes(item.id);
        if (owned) {
          card.classList.add('owned');
          canBuy = false;
          canSell = item.sellable;
          statusLine = `INSTALLED • Sell $${Math.floor(item.price * 0.5).toLocaleString()}`;
        }
      } else if (category === 'secondary') {
        owned = profile.ownedSecondary.includes(item.id);
        isEquipped = profile.activeSecondary === item.id;
        if (owned) {
          card.classList.add('owned');
          if (isEquipped) card.classList.add('equipped');
          canBuy = false;
          canSell = item.sellable;
          statusLine = `${isEquipped ? 'ACTIVE' : 'OWNED'} • Sell $${Math.floor(item.price * 0.5).toLocaleString()}`;
        }
      } else {
        // Defense & utilities
        if (item.id === 'energy_module') {
          canBuy = profile.cash >= item.price && profile.hull < 100;
          statusLine = profile.hull >= 100 ? 'HULL AT 100%' : `$${item.price.toLocaleString()} (Hull ${profile.hull}%)`;
        } else if (item.id === 'phase_shield') {
          qty = profile.shields;
          canBuy = profile.cash >= item.price && qty < item.maxQty;
          canSell = qty > 0;
          statusLine = `$${item.price.toLocaleString()} • Stock: ${qty}/${item.maxQty}`;
        } else if (item.id === 'mega_bomb') {
          qty = profile.bombs;
          canBuy = profile.cash >= item.price && qty < item.maxQty;
          canSell = qty > 0;
          statusLine = `$${item.price.toLocaleString()} • Stock: ${qty}/${item.maxQty}`;
        } else if (item.id === 'ion_scanner') {
          owned = profile.ionScanner;
          if (owned) card.classList.add('owned');
          canBuy = profile.cash >= item.price && !owned;
          canSell = owned;
          statusLine = owned ? 'INSTALLED' : `$${item.price.toLocaleString()}`;
        }
      }

      const badgeCls = item.target === 'ground' ? 'ground' : item.target === 'both' ? 'both' : '';

      const iconWrap = document.createElement('div');
      iconWrap.className = 'shop-icon-wrap';
      const iconCanvas = document.createElement('canvas');
      iconCanvas.width = 112;
      iconCanvas.height = 112;
      iconCanvas.className = 'shop-pixel-icon';
      const ictx = iconCanvas.getContext('2d');
      ictx.imageSmoothingEnabled = true;
      ictx.imageSmoothingQuality = 'high';
      if (this.sprites.icons[item.id]) {
        ictx.drawImage(this.sprites.icons[item.id], 0, 0, 112, 112);
      }
      iconWrap.appendChild(iconCanvas);

      const info = document.createElement('div');
      info.className = 'shop-info';
      info.innerHTML = `
        <div class="shop-name-row">
          <span class="shop-name">${item.name}</span>
          <span class="role-badge ${badgeCls}">${item.roleLabel}</span>
        </div>
        <div class="shop-desc">${item.desc}</div>
        <div class="shop-price">${statusLine}</div>
      `;

      const cta = document.createElement('div');
      cta.className = 'shop-cta';

      if (category === 'secondary' && owned) {
        const eqBtn = document.createElement('button');
        eqBtn.className = 'shop-btn equip';
        eqBtn.textContent = isEquipped ? 'ACTIVE' : 'EQUIP';
        eqBtn.disabled = isEquipped;
        eqBtn.addEventListener('click', () => this.actions.equipSecondary(item.id));
        cta.appendChild(eqBtn);
      } else {
        const buyBtn = document.createElement('button');
        buyBtn.className = 'shop-btn buy';
        buyBtn.textContent = item.id === 'energy_module' ? 'REPAIR' : 'BUY';
        buyBtn.disabled = !canBuy;
        buyBtn.addEventListener('click', () => this.actions.buyItem(item.id));
        cta.appendChild(buyBtn);
      }

      if (canSell) {
        const sellBtn = document.createElement('button');
        sellBtn.className = 'shop-btn sell';
        sellBtn.textContent = 'SELL';
        sellBtn.addEventListener('click', () => this.actions.sellItem(item.id));
        cta.appendChild(sellBtn);
      }

      card.appendChild(iconWrap);
      card.appendChild(info);
      card.appendChild(cta);
      this.el.shopList.appendChild(card);
    }
  }

  updateHud(data) {
    const hull = Math.max(0, Math.min(100, data.hull));
    this.el.hullFill.style.width = `${hull}%`;
    this.el.hullVal.textContent = `${hull}`;
    if (hull > 55) {
      this.el.hullFill.style.background = 'linear-gradient(90deg, #28c864, #5aff8f)';
    } else if (hull > 25) {
      this.el.hullFill.style.background = 'linear-gradient(90deg, #d9821f, #ffd86b)';
    } else {
      this.el.hullFill.style.background = 'linear-gradient(90deg, #c92434, #ff6b74)';
    }

    // Shield pips
    if (this.el.shieldPips.children.length !== 5) {
      this.el.shieldPips.innerHTML = '';
      for (let i = 0; i < 5; i++) {
        const pip = document.createElement('div');
        pip.className = 'shield-pip';
        this.el.shieldPips.appendChild(pip);
      }
    }
    Array.from(this.el.shieldPips.children).forEach((pip, idx) => {
      pip.classList.toggle('active', idx < data.shields);
    });

    // Iconic original Raptor 8-digit amber credit display ($00015000)
    this.el.hudCash.textContent = `$${String(data.cash).padStart(8, '0')}`;
    this.el.hudWave.textContent = data.waveLabel;

    // Mega Bomb button + HD nuclear trefoil badge
    this.el.hudBombCount.textContent = `${data.bombs} / 5`;
    this.el.btnMegaBomb.classList.toggle('empty', data.bombs <= 0);
    this._renderHudBombIcon();

    // Secondary weapon button + HD bolted weapon icon
    const secItem = data.activeSecondary ? ITEM_BY_ID[data.activeSecondary] : null;
    this.el.hudWeaponName.textContent = secItem ? secItem.shortName : 'NONE';
    const wctx = this.el.hudWeaponIcon.getContext('2d');
    wctx.imageSmoothingEnabled = true;
    wctx.imageSmoothingQuality = 'high';
    wctx.clearRect(0, 0, 56, 56);
    if (secItem && this.sprites.icons[secItem.id]) {
      wctx.drawImage(this.sprites.icons[secItem.id], 0, 0, 56, 56);
    } else if (this.sprites.icons.machine_gun) {
      wctx.globalAlpha = 0.35;
      wctx.drawImage(this.sprites.icons.machine_gun, 0, 0, 56, 56);
      wctx.globalAlpha = 1;
    }

    // Boss Ion Scanner HUD
    if (data.bossInfo) {
      this.el.bossHud.classList.remove('hidden');
      this.el.bossName.textContent = data.bossInfo.name;
      if (data.bossInfo.hasScanner) {
        this.el.bossPct.textContent = `${data.bossInfo.pct}%`;
        this.el.bossFill.style.width = `${data.bossInfo.pct}%`;
      } else {
        this.el.bossPct.textContent = 'NO SCANNER';
        this.el.bossFill.style.width = '100%';
      }
    } else {
      this.el.bossHud.classList.add('hidden');
    }
  }

  updateMuteIcon(audioMode) {
    this.el.btnMute.textContent = audioMode === 'off' ? '🔇' : audioMode === 'sfx' ? '🔉' : '🔊';
  }

  showBanner(sub, main, hint, seconds = 2.4) {
    this.el.bannerSub.textContent = sub;
    this.el.bannerMain.textContent = main;
    this.el.bannerHint.textContent = hint || '';
    this.el.banner.classList.remove('hidden');
    if (this.bannerTimeout) clearTimeout(this.bannerTimeout);
    this.bannerTimeout = setTimeout(() => {
      this.el.banner.classList.add('hidden');
    }, seconds * 1000);
  }

  showDebrief(result, hasNextWave) {
    this.showScreen('debrief');
    const sec = SECTOR_BY_ID[result.sectorId];
    this.el.debriefKicker.textContent = result.victory ? 'MISSION ACCOMPLISHED' : 'AIRCRAFT LOST — SALVAGE COMPLETE';
    this.el.debriefTitle.textContent = result.victory
      ? `${sec.short} WAVE ${result.wave} CLEARED`
      : `${sec.short} WAVE ${result.wave} FAILED`;

    this.el.debriefStats.innerHTML = `
      <div class="debrief-row"><span>Air Targets Destroyed</span><strong>${result.stats.airKills}</strong></div>
      <div class="debrief-row"><span>Ground &amp; Naval Units</span><strong>${result.stats.groundKills}</strong></div>
      <div class="debrief-row"><span>Structures Demolished</span><strong>${result.stats.buildingsDestroyed}</strong></div>
      <div class="debrief-row"><span>Wave Completion Bonus</span><strong>$${result.bonus.toLocaleString()}</strong></div>
      <div class="debrief-row"><span>Total Credits Earned</span><strong style="color:#43f07d">+$${result.stats.cashEarned.toLocaleString()}</strong></div>
    `;

    this.el.btnDebriefNext.classList.toggle('hidden', !result.victory || !hasNextWave);
    this.el.btnDebriefNext.textContent = result.wave < 9
      ? `FLY WAVE ${result.wave + 1} ▶`
      : 'NEXT SECTOR ▶';
  }

  openPauseModal(profile, inFlight) {
    this.el.screenPause.classList.remove('hidden');
    this.el.btnAbort.classList.toggle('hidden', !inFlight);
    this.el.btnResume.textContent = inFlight ? 'RESUME FLIGHT' : 'CLOSE';
    this.el.optSensitivity.value = String(profile.sensitivity || 1.0);

    document.querySelectorAll('[data-ctrl]').forEach((b) =>
      b.classList.toggle('active', b.dataset.ctrl === profile.controlMode)
    );
    document.querySelectorAll('[data-audio]').forEach((b) =>
      b.classList.toggle('active', b.dataset.audio === profile.audioMode)
    );
    document.querySelectorAll('[data-pause-diff]').forEach((b) =>
      b.classList.toggle('active', b.dataset.pauseDiff === profile.difficulty)
    );
  }

  closePauseModal() {
    this.el.screenPause.classList.add('hidden');
  }
}
