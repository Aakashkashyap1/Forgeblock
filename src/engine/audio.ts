import type { EngineConfig } from './types';

/**
 * Procedural Web Audio synthesizer generating authentic cylinder firing notes,
 * starter cranking, turbo spool whistle, assembly wrench clanks, shifts, and blowout bangs.
 */
export class EngineAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private oscPrimary: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private oscHarmonic: OscillatorNode | null = null;
  private exhaustFilter: BiquadFilterNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;
  private muted = false;
  private running = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.35;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.35, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public startEngineLoop() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.running) return;

    this.exhaustFilter = ctx.createBiquadFilter();
    this.exhaustFilter.type = 'lowpass';
    this.exhaustFilter.frequency.value = 320;
    this.exhaustFilter.Q.value = 3.2;

    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.001;

    this.oscPrimary = ctx.createOscillator();
    this.oscPrimary.type = 'sawtooth';
    this.oscPrimary.frequency.value = 40;

    this.oscSub = ctx.createOscillator();
    this.oscSub.type = 'triangle';
    this.oscSub.frequency.value = 20;

    this.oscHarmonic = ctx.createOscillator();
    this.oscHarmonic.type = 'square';
    this.oscHarmonic.frequency.value = 80;

    const subGain = ctx.createGain();
    subGain.gain.value = 0.55;
    const harmGain = ctx.createGain();
    harmGain.gain.value = 0.14;

    this.turboOsc = ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboOsc.frequency.value = 1400;
    this.turboGain = ctx.createGain();
    this.turboGain.gain.value = 0;

    this.oscPrimary.connect(this.exhaustFilter);
    this.oscSub.connect(subGain);
    subGain.connect(this.exhaustFilter);
    this.oscHarmonic.connect(harmGain);
    harmGain.connect(this.exhaustFilter);

    this.exhaustFilter.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);

    this.turboOsc.connect(this.turboGain);
    this.turboGain.connect(this.masterGain);

    this.oscPrimary.start();
    this.oscSub.start();
    this.oscHarmonic.start();
    this.turboOsc.start();

    this.running = true;
  }

  public stopEngineLoop() {
    if (!this.running) return;
    try {
      this.oscPrimary?.stop();
      this.oscSub?.stop();
      this.oscHarmonic?.stop();
      this.turboOsc?.stop();
    } catch {
      // Ignore already stopped oscillators
    }
    this.oscPrimary?.disconnect();
    this.oscSub?.disconnect();
    this.oscHarmonic?.disconnect();
    this.turboOsc?.disconnect();
    this.engineGain?.disconnect();
    this.exhaustFilter?.disconnect();
    this.turboGain?.disconnect();
    this.oscPrimary = null;
    this.oscSub = null;
    this.oscHarmonic = null;
    this.turboOsc = null;
    this.engineGain = null;
    this.exhaustFilter = null;
    this.turboGain = null;
    this.running = false;
  }

  public updateEngineSound(config: EngineConfig, rpm: number, throttle: number, boostPsi: number) {
    if (!this.running || !this.ctx || !this.oscPrimary || !this.oscSub || !this.oscHarmonic || !this.exhaustFilter || !this.engineGain) {
      return;
    }

    const now = this.ctx.currentTime;
    // Firing frequency = (RPM / 60) * (cylinders / 2) for 4-stroke engine (capped softly for 16-24 cyl harmony)
    const rawFreq = (rpm / 60) * (Math.min(config.cylinders, 16) / 2);
    const firingFreq = Math.max(18, rawFreq);
    // Rumble modulation character for Flat/Boxer, VR, W, Radial, crossplane V8 & diesel clatter
    const isDiesel = config.fuelType === 'diesel';
    const rumbleOffset = isDiesel
      ? 0.78
      : config.layout === 'boxer'
      ? 0.5
      : config.layout === 'radial'
      ? 0.62
      : config.layout === 'vr'
      ? 0.88
      : config.layout === 'w'
      ? 0.96
      : config.crankPlane === 'crossplane' && config.cylinders === 8
      ? 0.92
      : 1.0;

    this.oscPrimary.frequency.setTargetAtTime(firingFreq * rumbleOffset, now, 0.03);
    this.oscSub.frequency.setTargetAtTime(firingFreq * (isDiesel ? 0.38 : 0.5), now, 0.03);
    this.oscHarmonic.frequency.setTargetAtTime(
      firingFreq * (isDiesel ? 3.2 : config.exhaust === 'straight_pipe' ? 2.5 : 2.0),
      now,
      0.03
    );

    const openCutoff = isDiesel
      ? 920
      : config.exhaust === 'straight_pipe'
      ? 2400
      : config.exhaust === 'equal_length'
      ? 1850
      : 1200;
    const cutoff = 160 + throttle * openCutoff * 0.65 + (rpm / config.redlineRpm) * openCutoff * 0.45;
    this.exhaustFilter.frequency.setTargetAtTime(Math.min(cutoff, 4200), now, 0.04);

    const targetGain = 0.08 + throttle * 0.14 + (rpm / config.redlineRpm) * 0.09;
    this.engineGain.gain.setTargetAtTime(targetGain, now, 0.04);

    if (this.turboOsc && this.turboGain) {
      const turboActive = config.aspiration !== 'na' && boostPsi > 0.5;
      if (turboActive) {
        const whineFreq =
          config.aspiration === 'supercharger' ? 700 + (rpm / config.redlineRpm) * 1900 : 1800 + boostPsi * 85;
        this.turboOsc.frequency.setTargetAtTime(whineFreq, now, 0.05);
        this.turboGain.gain.setTargetAtTime(Math.min(0.05, (boostPsi / 24) * 0.045 * (0.3 + throttle * 0.7)), now, 0.05);
      } else {
        this.turboGain.gain.setTargetAtTime(0, now, 0.08);
      }
    }
  }

  public playStarter() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.18);
    osc.frequency.exponentialRampToValueAtTime(125, now + 0.36);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.55);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.6);
  }

  public playAssemblySnap() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.11);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playShift() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.08);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playBlowout() {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    const now = ctx.currentTime;
    const bufferSize = ctx.sampleRate * 0.5;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.12));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 600;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.55, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    noise.start(now);
  }

  public dispose() {
    this.stopEngineLoop();
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
