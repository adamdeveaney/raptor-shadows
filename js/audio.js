// Synthesized 16-bit DOS FM/Arcade Sound Effects & Music Engine (Web Audio API)

export class RetroAudio {
  constructor() {
    this.ctx = null;
    this.mode = 'on'; // 'on' | 'sfx' | 'off'
    this.lastShotAt = {};
    this.musicTimer = null;
    this.musicStep = 0;
    this.currentTrack = null;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMode(mode) {
    this.mode = mode;
    if (mode !== 'on') {
      this.stopMusic();
    } else if (this.currentTrack !== null) {
      this.startMusic(this.currentTrack.key, this.currentTrack.boss);
    }
  }

  _canSfx() {
    return this.mode !== 'off' && this.ctx && this.ctx.state === 'running';
  }

  _tone(freq, endFreq, dur, type = 'square', vol = 0.08, delay = 0) {
    if (!this._canSfx()) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), t0 + dur);
    }
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.01);
  }

  _noise(dur, vol = 0.1, highpass = 180) {
    if (!this._canSfx()) return;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(highpass, this.ctx.currentTime);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, this.ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start();
  }

  playShot(kind) {
    if (!this._canSfx()) return;
    const now = performance.now();
    const minGap = kind === 'beam' ? 110 : kind === 'mg' ? 90 : 75;
    if (now - (this.lastShotAt[kind] || 0) < minGap) return;
    this.lastShotAt[kind] = now;

    if (kind === 'mg') {
      this._tone(420, 150, 0.045, 'square', 0.032);
    } else if (kind === 'plasma') {
      this._tone(780, 260, 0.07, 'sawtooth', 0.04);
    } else if (kind === 'missile') {
      this._noise(0.09, 0.045, 1100);
      this._tone(260, 110, 0.08, 'triangle', 0.035);
    } else if (kind === 'emp') {
      this._tone(640, 1180, 0.09, 'sine', 0.05);
    } else if (kind === 'laser') {
      this._tone(1120, 480, 0.06, 'sawtooth', 0.038);
    } else if (kind === 'beam') {
      this._tone(210, 250, 0.09, 'sawtooth', 0.035);
    }
  }

  playExplosion(large = false) {
    if (!this._canSfx()) return;
    this._noise(large ? 0.38 : 0.18, large ? 0.14 : 0.08, large ? 480 : 820);
    this._tone(large ? 115 : 170, 32, large ? 0.34 : 0.16, 'sawtooth', large ? 0.09 : 0.05);
  }

  playMegaBomb() {
    if (!this._canSfx()) return;
    this._noise(0.75, 0.22, 340);
    this._tone(140, 28, 0.72, 'sawtooth', 0.14);
    this._tone(440, 60, 0.45, 'triangle', 0.08, 0.05);
  }

  playShieldHit() {
    this._tone(960, 380, 0.14, 'sine', 0.08);
    this._tone(520, 880, 0.1, 'triangle', 0.05, 0.03);
  }

  playPlayerHit() {
    this._noise(0.14, 0.12, 600);
    this._tone(180, 55, 0.16, 'square', 0.09);
  }

  playPickup() {
    this._tone(587, 587, 0.07, 'square', 0.055, 0);
    this._tone(880, 880, 0.1, 'square', 0.06, 0.06);
  }

  playBuy() {
    this._tone(440, 440, 0.06, 'square', 0.06, 0);
    this._tone(660, 660, 0.09, 'square', 0.06, 0.055);
  }

  playUiClick() {
    this._tone(520, 420, 0.035, 'triangle', 0.04);
  }

  playBossWarning() {
    for (let i = 0; i < 3; i++) {
      this._tone(310, 460, 0.18, 'sawtooth', 0.08, i * 0.26);
    }
  }

  playVictory() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, idx) => this._tone(n, n, 0.14, 'square', 0.06, idx * 0.11));
  }

  // Driving 16-bit DOS synth loops per sector + boss track
  startMusic(sectorKey = 0, boss = false) {
    this.currentTrack = { key: sectorKey, boss };
    this.stopMusic(false);
    if (this.mode !== 'on') return;

    const bassLines = [
      // Bravo: heroic driving rock-synth in D minor
      [146.8, 146.8, 174.6, 146.8, 196.0, 174.6, 130.8, 146.8],
      // Tango: gritty industrial rhythm in E minor
      [164.8, 164.8, 196.0, 164.8, 220.0, 196.0, 146.8, 155.6],
      // Outer: tense sci-fi minor in C#
      [138.6, 138.6, 164.8, 207.7, 138.6, 185.0, 155.6, 123.5],
    ];

    const bossBass = [110, 110, 130.8, 110, 146.8, 138.6, 110, 98];
    const seq = boss ? bossBass : bassLines[sectorKey % bassLines.length];
    const tempoMs = boss ? 135 : 165;

    this.musicStep = 0;
    this.musicTimer = setInterval(() => {
      if (this.mode !== 'on' || !this.ctx || this.ctx.state !== 'running') return;
      const step = this.musicStep++;
      const root = seq[step % seq.length];
      this._tone(root, root * 0.99, 0.11, 'sawtooth', 0.032);
      if (step % 2 === 0) {
        this._tone(root * 2, root * 2, 0.06, 'square', 0.018);
      }
      if (step % 4 === 2) {
        this._noise(0.035, 0.02, 2400); // crisp hi-hat/snare tick
      }
    }, tempoMs);
  }

  stopMusic(clearTrack = true) {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (clearTrack) this.currentTrack = null;
  }
}
