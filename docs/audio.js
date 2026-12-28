import { LAYOUT } from "./generated_layout.js";

/**
 * Zero-dependency Procedural Web Audio Foley & Spatial Hearing Engine.
 * Synthesizes surface-specific footsteps, stereo-panned wall-muffled distant entity steps,
 * combat foley, water/campfire/crafting sounds, and subtle wilderness ambience.
 */
export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.compressor = null;
    this.noiseBuf = null;
    this.muted = false;
    this.volume = 0.72;
    this._lastDistantMs = 0;
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.compressor = this.ctx.createDynamicsCompressor();
    this.compressor.threshold.value = -14;
    this.compressor.knee.value = 18;
    this.compressor.ratio.value = 5;
    this.compressor.attack.value = 0.004;
    this.compressor.release.value = 0.14;

    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volume;
    this.compressor.connect(this.master);
    this.master.connect(this.ctx.destination);

    this._buildNoiseBuffers();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
    return this.muted;
  }

  _buildNoiseBuffers() {
    const sr = this.ctx.sampleRate;
    const len = sr * 2;
    this.noiseBuf = this.ctx.createBuffer(1, len, sr);
    const w = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      w[i] = Math.random() * 2 - 1;
    }
  }

  updateAmbience() {
    // Background ambient noise intentionally silent; crisp foley & footsteps only!
  }

  _makeBus(pan = 0, gainVal = 1.0, muffled = false) {
    const g = this.ctx.createGain();
    g.gain.value = gainVal;
    const panner = this.ctx.createStereoPanner();
    panner.pan.value = Math.max(-0.92, Math.min(0.92, pan));

    if (muffled) {
      const lpf = this.ctx.createBiquadFilter();
      lpf.type = "lowpass";
      lpf.frequency.value = 540;
      lpf.Q.value = 0.7;
      g.connect(lpf);
      lpf.connect(panner);
    } else {
      g.connect(panner);
    }
    panner.connect(this.compressor);
    return g;
  }

  _noiseBurst(bus, startTime, dur, filterType, freqStart, freqEnd, q, peakGain) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== freqStart) {
      f.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startTime + dur);
    }
    f.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.012, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
    src.connect(f); f.connect(g); g.connect(bus);
    src.start(startTime, Math.random() * 1.4, dur + 0.02);
  }

  _tone(bus, startTime, dur, type, freqStart, freqEnd, peakGain) {
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + dur);
    }
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.01, dur * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
    osc.connect(g); g.connect(bus);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  /**
   * Surface-accurate footsteps for Player, visible NPCs, and muffled distant unseen entities!
   */
  playFootstep(terrainId, opts = {}) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const pan = opts.pan ?? 0;
    const vol = opts.volume ?? 0.55;
    const muffled = !!opts.muffled;
    const heavy = !!opts.heavy;
    const light = !!opts.light;
    const jitter = 0.88 + Math.random() * 0.24;

    const bus = this._makeBus(pan, vol, muffled);

    if (terrainId === LAYOUT.TERRAIN_MUD) {
      // Wet heavy mud squelch + low suction pop!
      this._noiseBurst(bus, now, 0.145, "bandpass", 390 * jitter, 1080 * jitter, 4.2, 0.42);
      this._noiseBurst(bus, now + 0.045, 0.11, "bandpass", 920 * jitter, 420 * jitter, 3.6, 0.26);
      this._tone(bus, now, 0.09, "sine", 118 * jitter, 54, heavy ? 0.42 : 0.24);
    } else if (terrainId === LAYOUT.TERRAIN_STONE_FLOOR) {
      // Crisp hard boot clack on stone!
      this._noiseBurst(bus, now, 0.045, "bandpass", 1750 * jitter, 980 * jitter, 2.2, 0.34);
      this._tone(bus, now, 0.055, "triangle", 320 * jitter, 115, 0.22);
      this._tone(bus, now, 0.03, "sine", 1320 * jitter, 680, 0.11);
    } else if (terrainId === LAYOUT.TERRAIN_DIRT_ROAD) {
      // Dry crunchy packed-earth & gravel step
      this._noiseBurst(bus, now, 0.065, "bandpass", 2450 * jitter, 1650 * jitter, 1.5, 0.26);
      this._noiseBurst(bus, now + 0.022, 0.055, "highpass", 2900 * jitter, 2200 * jitter, 1.0, 0.14);
      this._tone(bus, now, 0.065, "sine", 105 * jitter, 48, 0.20);
    } else {
      // Soft organic grass swish & earth thud
      this._noiseBurst(bus, now, 0.095, "bandpass", 1650 * jitter, 1150 * jitter, 1.2, light ? 0.14 : 0.22);
      this._tone(bus, now, 0.07, "sine", 88 * jitter, 44, light ? 0.09 : 0.18);
    }

    if (heavy) {
      // Deep ground thump for Bears, Wild Bison, and Heavy Brutes!
      this._tone(bus, now, 0.13, "sine", 66 * jitter, 30, 0.46);
    }
  }

  /**
   * Stereo-panned, distance-attenuated distant entity footstep (behind walls/trees!).
   */
  playDistantEntityStep(dx, dy, dist, terrainId, kind, hasLos) {
    if (!this.ctx || this.muted) return;
    const nowMs = performance.now();
    if (nowMs - this._lastDistantMs < 65) return; // Prevent audio flood when many animals move at once
    this._lastDistantMs = nowMs;

    const isoScreenDx = dx - dy; // Isometric horizontal direction (-left, +right)
    const pan = Math.max(-0.92, Math.min(0.92, isoScreenDx * 0.15));
    const heavy = kind === LAYOUT.KIND_BEAR || kind === LAYOUT.KIND_BISON || kind === LAYOUT.KIND_BRUTE;
    const light = kind === LAYOUT.KIND_HARE || kind === LAYOUT.KIND_DEER;
    const maxDist = heavy ? 11 : light ? 6.5 : 9;
    const falloff = Math.max(0.08, 1 - dist / maxDist);
    const vol = falloff * (hasLos ? 0.36 : 0.28) * (heavy ? 1.25 : 0.92);

    this.playFootstep(terrainId, { pan, volume: vol, muffled: !hasLos, heavy, light });
  }

  playMelee(hit, isPlayer = true) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const bus = this._makeBus(0, isPlayer ? 0.68 : 0.55, false);
    // Crisp weapon slash whoosh
    this._noiseBurst(bus, now, 0.11, "bandpass", 720, 2600, 1.8, 0.32);
    if (hit) {
      // Meaty impact thud + steel bite
      this._tone(bus, now + 0.032, 0.11, "triangle", 165, 48, 0.52);
      this._noiseBurst(bus, now + 0.03, 0.085, "bandpass", 1100, 420, 1.3, 0.44);
    }
  }

  playRanged(weaponType = "crossbow", pan = 0) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const bus = this._makeBus(pan, 0.72, false);
    if (weaponType === "rifle" || weaponType === true) {
      // Punchy rifle crack + low barrel boom + subtle echo tail
      this._noiseBurst(bus, now, 0.18, "bandpass", 2200, 420, 0.8, 0.62);
      this._tone(bus, now, 0.14, "sawtooth", 155, 36, 0.45);
      this._noiseBurst(bus, now + 0.09, 0.24, "lowpass", 650, 220, 0.7, 0.16);
    } else if (weaponType === "slingshot") {
      // Snappy elastic band twip + whistling pebble zip!
      this._tone(bus, now, 0.09, "sine", 420, 175, 0.34);
      this._noiseBurst(bus, now + 0.01, 0.075, "bandpass", 2900, 1500, 2.6, 0.24);
    } else {
      // Taut crossbow twang + whistling bolt zip
      this._tone(bus, now, 0.14, "triangle", 260, 86, 0.36);
      this._noiseBurst(bus, now + 0.015, 0.11, "bandpass", 3400, 1300, 2.2, 0.28);
    }
  }

  playPlayerHurt() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const bus = this._makeBus(0, 0.75, false);
    this._tone(bus, now, 0.18, "sine", 112, 38, 0.58);
    this._noiseBurst(bus, now, 0.10, "lowpass", 680, 220, 1.0, 0.35);
  }

  playDeath(pan = 0) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const bus = this._makeBus(pan, 0.62, false);
    this._tone(bus, now, 0.22, "sine", 95, 30, 0.48);
    this._noiseBurst(bus, now + 0.03, 0.18, "lowpass", 520, 180, 0.8, 0.28);
  }

  playTreeChop() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const bus = this._makeBus(0, 0.72, false);
    // Crisp woody axe knock + timber crack + pine foliage tumble
    this._tone(bus, now, 0.085, "triangle", 195, 76, 0.48);
    this._noiseBurst(bus, now, 0.075, "bandpass", 920, 440, 2.0, 0.38);
    this._noiseBurst(bus, now + 0.11, 0.18, "bandpass", 1500, 620, 1.4, 0.26);
    this._noiseBurst(bus, now + 0.18, 0.28, "bandpass", 2200, 950, 0.9, 0.20);
  }

  playWaterScoop() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const bus = this._makeBus(0, 0.68, false);
    // Cool bubbling scoop + liquid splash
    this._noiseBurst(bus, now, 0.24, "bandpass", 900, 2200, 1.4, 0.24);
    this._tone(bus, now + 0.04, 0.09, "sine", 320, 680, 0.24);
    this._tone(bus, now + 0.12, 0.10, "sine", 460, 880, 0.20);
  }

  playDrink(isDirty = false) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const bus = this._makeBus(0, 0.65, false);
    // Rhythmic gulps + crisp hollow bottle clink (signals empty bottle kept!)
    this._tone(bus, now, 0.085, "sine", 240, 460, 0.26);
    this._tone(bus, now + 0.11, 0.085, "sine", 270, 510, 0.24);
    this._tone(bus, now + 0.23, 0.12, "sine", 1480, 1420, 0.12);
    if (isDirty) {
      this._tone(bus, now + 0.26, 0.22, "sawtooth", 115, 72, 0.16);
    }
  }

  playEat() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const bus = this._makeBus(0, 0.62, false);
    this._noiseBurst(bus, now, 0.07, "bandpass", 1950, 1100, 1.8, 0.34);
    this._noiseBurst(bus, now + 0.10, 0.08, "bandpass", 2300, 1250, 1.8, 0.32);
  }

  playHeal() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const bus = this._makeBus(0, 0.58, false);
    this._noiseBurst(bus, now, 0.15, "bandpass", 1400, 900, 1.2, 0.18);
    this._tone(bus, now + 0.05, 0.24, "sine", 523.25, 523.25, 0.14);
    this._tone(bus, now + 0.12, 0.28, "sine", 783.99, 783.99, 0.14);
  }

  playCampfireLit() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const bus = this._makeBus(0, 0.72, false);
    // Flint strike + catching fire whoosh
    this._noiseBurst(bus, now, 0.03, "highpass", 4200, 3200, 2.0, 0.42);
    this._noiseBurst(bus, now + 0.05, 0.36, "bandpass", 320, 1150, 1.1, 0.42);
    this._tone(bus, now + 0.05, 0.25, "sine", 120, 62, 0.22);
  }

  playCraft() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const bus = this._makeBus(0, 0.62, false);
    this._tone(bus, now, 0.06, "triangle", 640, 480, 0.26);
    this._tone(bus, now + 0.075, 0.14, "sine", 980, 1180, 0.18);
    this._noiseBurst(bus, now, 0.05, "bandpass", 2400, 1400, 2.2, 0.20);
  }

  playPickup() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const bus = this._makeBus(0, 0.56, false);
    this._noiseBurst(bus, now, 0.065, "bandpass", 1250, 1950, 1.5, 0.24);
    this._tone(bus, now + 0.015, 0.08, "sine", 420, 620, 0.18);
  }

  playEquip(isWeapon = false) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const bus = this._makeBus(0, 0.58, false);
    if (isWeapon) {
      this._noiseBurst(bus, now, 0.11, "bandpass", 1600, 3600, 3.2, 0.26);
      this._tone(bus, now + 0.02, 0.12, "triangle", 760, 1120, 0.14);
    } else {
      this._noiseBurst(bus, now, 0.09, "bandpass", 820, 520, 1.3, 0.26);
      this._tone(bus, now, 0.08, "sine", 210, 140, 0.20);
    }
  }

  playDrop() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const bus = this._makeBus(0, 0.52, false);
    this._tone(bus, now, 0.07, "sine", 190, 82, 0.26);
    this._noiseBurst(bus, now, 0.05, "lowpass", 900, 400, 1.0, 0.18);
  }

  playLevelUp() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const bus = this._makeBus(0, 0.58, false);
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this._tone(bus, now + i * 0.075, 0.34, "triangle", f, f, 0.18);
    });
  }

  playDangerSpot() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const bus = this._makeBus(0, 0.55, false);
    this._tone(bus, now, 0.24, "triangle", 146.8, 138.6, 0.26);
    this._tone(bus, now + 0.05, 0.22, "sine", 220, 207.6, 0.18);
  }

  playSectorTravel() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const bus = this._makeBus(0, 0.52, false);
    this._noiseBurst(bus, now, 0.40, "bandpass", 420, 1250, 0.9, 0.20);
    this._tone(bus, now + 0.06, 0.36, "sine", 330, 495, 0.14);
  }

  playTurnEnd() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const bus = this._makeBus(0, 0.32, false);
    this._tone(bus, now, 0.09, "sine", 440, 520, 0.14);
  }

  playBlocked() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const bus = this._makeBus(0, 0.40, false);
    this._tone(bus, now, 0.11, "triangle", 160, 110, 0.22);
  }

  playUiClick() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const bus = this._makeBus(0, 0.24, false);
    this._tone(bus, now, 0.025, "sine", 860, 620, 0.14);
  }
}
