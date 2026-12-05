// Pure Web Audio API Procedural Japanese Garden Soundscape (庭院环境音)
// Zero external audio files — synthesizes creek stream, spring breeze, distant wind-chimes,
// bamboo shishi-odoshi knock, interactive water-drop ripples, and gentle night crickets.

export class GardenAmbientAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.windGain = null;
    this.rainGain = null;
    this.cricketGain = null;
    this.enabled = false;
    this.chimeTimer = null;
    this.mode = 'morning';
    this.windStrength = 1.0;
    this.rainStrength = 0.0;
  }

  _initContext() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    this.ctx = new AudioCtx();

    this.master = this.ctx.createGain();
    this.master.gain.value = 0.0001;
    this.master.connect(this.ctx.destination);

    // Create 4-second looping pink-ish noise buffer
    const sr = this.ctx.sampleRate;
    const len = sr * 4;
    const noiseBuf = this.ctx.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const out = noiseBuf.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05;
        b6 = white * 0.115926;
      }
    }

    // 1. Babbling Creek Layer A (warm gentle flow 420-850Hz)
    const creekSrc1 = this.ctx.createBufferSource();
    creekSrc1.buffer = noiseBuf;
    creekSrc1.loop = true;
    const creekFilter1 = this.ctx.createBiquadFilter();
    creekFilter1.type = 'bandpass';
    creekFilter1.frequency.value = 540;
    creekFilter1.Q.value = 0.85;
    const creekLfo1 = this.ctx.createOscillator();
    creekLfo1.frequency.value = 0.22;
    const creekLfoGain1 = this.ctx.createGain();
    creekLfoGain1.gain.value = 135;
    creekLfo1.connect(creekLfoGain1).connect(creekFilter1.frequency);
    creekLfo1.start();

    const creekGain1 = this.ctx.createGain();
    creekGain1.gain.value = 0.36;
    creekSrc1.connect(creekFilter1).connect(creekGain1).connect(this.master);
    creekSrc1.start();

    // 2. Babbling Creek Layer B (delicate crystalline surface sparkle 1600-2600Hz)
    const creekSrc2 = this.ctx.createBufferSource();
    creekSrc2.buffer = noiseBuf;
    creekSrc2.loop = true;
    const creekFilter2 = this.ctx.createBiquadFilter();
    creekFilter2.type = 'bandpass';
    creekFilter2.frequency.value = 1950;
    creekFilter2.Q.value = 2.4;
    const creekLfo2 = this.ctx.createOscillator();
    creekLfo2.frequency.value = 0.37;
    const creekLfoGain2 = this.ctx.createGain();
    creekLfoGain2.gain.value = 460;
    creekLfo2.connect(creekLfoGain2).connect(creekFilter2.frequency);
    creekLfo2.start();

    const creekGain2 = this.ctx.createGain();
    creekGain2.gain.value = 0.12;
    creekSrc2.connect(creekFilter2).connect(creekGain2).connect(this.master);
    creekSrc2.start();

    // 3. Spring Breeze Rustling Leaves
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = noiseBuf;
    windSrc.loop = true;
    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 340;
    windFilter.Q.value = 1.6;
    const windLfo = this.ctx.createOscillator();
    windLfo.frequency.value = 0.13;
    const windLfoGain = this.ctx.createGain();
    windLfoGain.gain.value = 150;
    windLfo.connect(windLfoGain).connect(windFilter.frequency);
    windLfo.start();

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0.16;
    windSrc.connect(windFilter).connect(this.windGain).connect(this.master);
    windSrc.start();

    // 3b. Gentle Rain Patter Layer (雨声淅沥 — high-shelf + warm bandpass rain curtain)
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = noiseBuf;
    rainSrc.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 1150;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0.0;
    rainSrc.connect(rainFilter).connect(this.rainGain).connect(this.master);
    rainSrc.start();

    // 4. Subtle Nighttime Crickets (faded in smoothly only in night mode)
    const cricketOsc = this.ctx.createOscillator();
    cricketOsc.type = 'sine';
    cricketOsc.frequency.value = 4280;
    const pulseOsc = this.ctx.createOscillator();
    pulseOsc.frequency.value = 14;
    const pulseGain = this.ctx.createGain();
    pulseGain.gain.value = 0.5;
    const cricketMod = this.ctx.createGain();
    cricketMod.gain.value = 0.5;
    pulseOsc.connect(pulseGain).connect(cricketMod.gain);
    this.cricketGain = this.ctx.createGain();
    this.cricketGain.gain.value = 0.0;
    cricketOsc.connect(cricketMod).connect(this.cricketGain).connect(this.master);
    cricketOsc.start();
    pulseOsc.start();

    return true;
  }

  _scheduleChime() {
    if (!this.enabled || !this.ctx) return;
    // Soft Japanese Hirajoshi pentatonic frequencies (D5, E5, F5, A5, Bb5, D6)
    const notes = [587.33, 659.25, 698.46, 880.0, 932.33, 1174.66];
    const freq = notes[Math.floor(Math.random() * notes.length)];
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const overtone = this.ctx.createOscillator();
    osc.type = 'sine';
    overtone.type = 'sine';
    osc.frequency.value = freq;
    overtone.frequency.value = freq * 2.756; // subtle glass/bronze wind-chime overtone

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.032, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.4);

    const otGain = this.ctx.createGain();
    otGain.gain.setValueAtTime(0.0001, now);
    otGain.gain.exponentialRampToValueAtTime(0.009, now + 0.02);
    otGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.2);

    osc.connect(gain).connect(this.master);
    overtone.connect(otGain).connect(this.master);
    osc.start(now);
    overtone.start(now);
    osc.stop(now + 3.6);
    overtone.stop(now + 1.4);

    const delayMs = 6500 + Math.random() * 8500;
    this.chimeTimer = setTimeout(() => this._scheduleChime(), delayMs);
  }

  async toggle() {
    if (!this.ctx) {
      if (!this._initContext()) return false;
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }

    this.enabled = !this.enabled;
    const now = this.ctx.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(this.enabled ? 0.48 : 0.0001, now, 0.35);

    if (this.enabled) {
      this._updateAtmosphereAudio();
      clearTimeout(this.chimeTimer);
      this.chimeTimer = setTimeout(() => this._scheduleChime(), 2800);
    } else {
      clearTimeout(this.chimeTimer);
    }
    return this.enabled;
  }

  setMode(mode) {
    this.mode = mode;
    this._updateAtmosphereAudio();
  }

  setWind(strength) {
    this.windStrength = strength;
    this._updateAtmosphereAudio();
  }

  setRain(strength) {
    this.rainStrength = strength;
    this._updateAtmosphereAudio();
  }

  _updateAtmosphereAudio() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.windGain) {
      this.windGain.gain.setTargetAtTime(0.06 + this.windStrength * 0.14, now, 0.4);
    }
    if (this.rainGain) {
      this.rainGain.gain.setTargetAtTime(this.rainStrength * 0.34, now, 0.55);
    }
    if (this.cricketGain) {
      const nightActive = this.mode === 'night' && this.rainStrength < 0.35;
      this.cricketGain.gain.setTargetAtTime(nightActive ? 0.012 : 0.0, now, 0.9);
    }
  }

  // Delicate water droplet plink when user clicks on the creek
  playRipplePlink() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const base = 520 + Math.random() * 240;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.75, now + 0.14);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.065, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    osc.connect(g).connect(this.master);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  // Hollow resonant bamboo knock for the Shishi-odoshi (鹿威し)
  playBambooKnock() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(310, now);
    osc.frequency.exponentialRampToValueAtTime(225, now + 0.09);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 480;
    filter.Q.value = 3.5;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.11, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    osc.connect(filter).connect(g).connect(this.master);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  // Soft melodic garden songbird chirp (White-eye / Sparrow / Kingfisher)
  playBirdChirp(species = 'mejiro') {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (this._lastBirdAt && now - this._lastBirdAt < 3.4) return;
    this._lastBirdAt = now;

    const notes =
      species === 'kingfisher'
        ? [3650, 3920]
        : species === 'sparrow'
          ? [2950, 3250, 2850]
          : [2620, 3180, 3540];

    notes.forEach((freq, idx) => {
      const t0 = now + idx * 0.11;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 0.94, t0);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.08, t0 + 0.055);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.96, t0 + 0.10);

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.022, t0 + 0.018);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);

      osc.connect(g).connect(this.master);
      osc.start(t0);
      osc.stop(t0 + 0.125);
    });
  }

  // Gentle resonant Japanese pond frog croak (雨蛙 / 池蛙)
  playFrogCroak() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (this._lastFrogAt && now - this._lastFrogAt < 4.5) return;
    this._lastFrogAt = now;

    for (let pulse = 0; pulse < 2; pulse++) {
      const t0 = now + pulse * 0.22;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(165, t0);
      osc.frequency.exponentialRampToValueAtTime(225, t0 + 0.09);
      osc.frequency.exponentialRampToValueAtTime(155, t0 + 0.16);

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(520, t0);
      bp.Q.value = 4.2;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.028, t0 + 0.035);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.17);

      osc.connect(bp).connect(g).connect(this.master);
      osc.start(t0);
      osc.stop(t0 + 0.19);
    }
  }

  // Cute playful puppy yip or kitten meow chime when user clicks to pet them!
  playPetCall(petId = 'dog') {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    if (petId === 'cat') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(640, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.12);
      osc.frequency.exponentialRampToValueAtTime(580, now + 0.34);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.065, now + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
      osc.connect(g).connect(this.master);
      osc.start(now);
      osc.stop(now + 0.38);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(560, now + 0.06);
      osc.frequency.exponentialRampToValueAtTime(280, now + 0.16);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.08, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
      osc.connect(g).connect(this.master);
      osc.start(now);
      osc.stop(now + 0.20);
    }
  }
}
