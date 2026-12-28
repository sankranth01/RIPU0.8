class SoundEngine {
  private ctx: AudioContext | null = null;
  muted = false;
  masterVolume = 0.75;

  private ensureContext(): AudioContext | null {
    if (this.muted || this.masterVolume <= 0.001) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        try {
          this.ctx = new AC();
        } catch {
          return null;
        }
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private randPitch(base: number, spread = 0.08): number {
    return base * (1 + (Math.random() * 2 - 1) * spread);
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.14,
    delay = 0,
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const scaledPeak = Math.max(0.0002, gainPeak * this.masterVolume);
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(scaledPeak, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noise(duration: number, gainPeak = 0.1, filterFreq = 800) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const scaledPeak = Math.max(0.0002, gainPeak * this.masterVolume);
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / sampleCount);
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(scaledPeak, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start();
  }

  playStep() {
    this.noise(0.045, 0.028, this.randPitch(420, 0.15));
  }

  playJump() {
    this.tone(this.randPitch(190), this.randPitch(380), 0.11, 'sine', 0.08);
  }

  playLand() {
    this.noise(0.06, 0.055, this.randPitch(340, 0.12));
    this.tone(this.randPitch(130), 75, 0.07, 'triangle', 0.05);
  }

  playPlaceBlock() {
    this.tone(this.randPitch(240), this.randPitch(360), 0.08, 'triangle', 0.11);
    this.noise(0.04, 0.06, 950);
  }

  playMineTick() {
    this.tone(this.randPitch(160), this.randPitch(110), 0.055, 'square', 0.05);
  }

  playBreakBlock() {
    this.noise(0.11, 0.12, this.randPitch(1200, 0.12));
    this.tone(this.randPitch(220), 90, 0.09, 'sawtooth', 0.06);
  }

  playSwing() {
    this.noise(0.09, 0.05, this.randPitch(1800, 0.12));
  }

  playHitEnemy(heavy = false) {
    this.tone(this.randPitch(heavy ? 180 : 280), 85, heavy ? 0.14 : 0.09, 'sawtooth', heavy ? 0.14 : 0.1);
    this.noise(0.07, 0.1, heavy ? 1600 : 1100);
  }

  playHurt() {
    this.tone(this.randPitch(170), 65, 0.18, 'sawtooth', 0.16);
    this.noise(0.1, 0.11, 700);
  }

  playPickup(type: 'iron' | 'gold' | 'diamond' | 'emerald') {
    const f = type === 'iron' ? 587 : type === 'gold' ? 784 : type === 'diamond' ? 1046 : 1175;
    this.tone(this.randPitch(f, 0.04), this.randPitch(f * 1.25, 0.04), 0.09, 'sine', 0.09);
  }

  playBuy() {
    this.tone(880, 880, 0.07, 'triangle', 0.11, 0);
    this.tone(1320, 1320, 0.13, 'triangle', 0.11, 0.06);
  }

  playKill() {
    this.tone(523, 784, 0.12, 'triangle', 0.14, 0);
    this.tone(1046, 1046, 0.18, 'sine', 0.12, 0.08);
  }

  playHeal() {
    this.tone(440, 660, 0.12, 'sine', 0.1, 0);
    this.tone(660, 880, 0.18, 'sine', 0.1, 0.08);
  }

  playFireball() {
    this.noise(0.28, 0.16, 650);
    this.tone(240, 55, 0.25, 'sawtooth', 0.12);
  }

  playExplosion() {
    this.noise(0.45, 0.28, 420);
    this.tone(120, 28, 0.38, 'sawtooth', 0.22);
  }

  playPearl() {
    this.tone(720, 1480, 0.14, 'sine', 0.11);
    this.tone(1480, 420, 0.18, 'triangle', 0.08, 0.08);
  }

  playBedDestroyed() {
    this.tone(220, 110, 0.5, 'sawtooth', 0.2, 0);
    this.tone(165, 82, 0.55, 'sawtooth', 0.18, 0.1);
    this.noise(0.4, 0.2, 500);
    this.tone(587, 523, 0.35, 'triangle', 0.14, 0.22);
  }

  playVictory() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, i) => this.tone(n, n, 0.22 + (i === 3 ? 0.25 : 0), 'triangle', 0.14, i * 0.11));
  }

  playDefeat() {
    const notes = [392, 349, 311, 261];
    notes.forEach((n, i) => this.tone(n, n * 0.96, 0.24, 'triangle', 0.12, i * 0.14));
  }
}

export const sfx = new SoundEngine();
