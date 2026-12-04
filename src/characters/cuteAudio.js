/**
 * Lightweight zero-dependency Web Audio cute plush/kalimba sound synthesizer.
 * Produces gentle, warm marimba-like chimes when petting Yier or Bubu or switching moods.
 */
export class CuteAudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = false;
  }

  _ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setEnabled(flag) {
    this.enabled = flag;
    if (flag) {
      this._ensureContext();
      this.playSoftChime([523.25, 659.25, 783.99], 0.08);
    }
  }

  playPetSound(charId) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Bright sweet pitch for Yier, warm cozy lower pitch for Bubu
    const baseFreq = charId === 'yier' ? 698.46 : 466.16;
    const topFreq = charId === 'yier' ? 987.77 : 622.25;

    // 1. Soft squishy upward pitch-glissando boop
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq * 0.85, now);
    osc.frequency.exponentialRampToValueAtTime(topFreq, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.12, now + 0.22);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.26);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.28);

    // 2. Tiny sparkle harmonic overtone
    const sparkle = ctx.createOscillator();
    const sGain = ctx.createGain();
    sparkle.type = 'triangle';
    sparkle.frequency.setValueAtTime(topFreq * 1.5, now + 0.05);
    sGain.gain.setValueAtTime(0.001, now + 0.05);
    sGain.gain.linearRampToValueAtTime(0.045, now + 0.075);
    sGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.32);

    sparkle.connect(sGain);
    sGain.connect(ctx.destination);
    sparkle.start(now + 0.05);
    sparkle.stop(now + 0.34);
  }

  playSoftChime(notes = [587.33, 739.99], volume = 0.065) {
    if (!this.enabled) return;
    const ctx = this._ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    notes.forEach((freq, idx) => {
      const t0 = now + idx * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);

      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(volume, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.35);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.38);
    });
  }
}
