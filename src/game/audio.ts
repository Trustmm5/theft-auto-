import type { RadioStationId, WeaponId } from './types';

/**
 * Zero-dependency Web Audio synthesizer for Neon Coast:
 * - Weapons, explosions, footsteps, drifts, crashes, sirens, rain ambience
 * - Engine oscillator linked to vehicle RPM
 * - Original procedural 3-station Car Radio
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private radioGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private rainNode: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;

  private masterVolume = 0.7;
  private radioVolume = 0.45;
  private muted = false;
  private radioStation: RadioStationId = 'off';
  private radioTimer = 0;
  private radioStep = 0;
  private sirenPhase = 0;
  private noiseBuffer: AudioBuffer | null = null;

  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
    this.masterGain.connect(ctx.destination);

    this.sfxGain = ctx.createGain();
    this.sfxGain.gain.value = 0.85;
    this.sfxGain.connect(this.masterGain);

    this.radioGain = ctx.createGain();
    this.radioGain.gain.value = this.radioVolume * 0.55;
    this.radioGain.connect(this.masterGain);

    // Pre-build reusable 1.5s white noise buffer
    const len = Math.floor(ctx.sampleRate * 1.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buf;

    // Continuous engine hum (silent until in vehicle)
    const engOsc = ctx.createOscillator();
    const engFilter = ctx.createBiquadFilter();
    const engGain = ctx.createGain();
    engOsc.type = 'sawtooth';
    engOsc.frequency.value = 55;
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 260;
    engGain.gain.value = 0;
    engOsc.connect(engFilter);
    engFilter.connect(engGain);
    engGain.connect(this.sfxGain);
    engOsc.start();
    this.engineOsc = engOsc;
    this.engineGain = engGain;

    // Continuous siren oscillator (silent unless wanted > 0)
    const sirOsc = ctx.createOscillator();
    const sirGain = ctx.createGain();
    sirOsc.type = 'triangle';
    sirOsc.frequency.value = 620;
    sirGain.gain.value = 0;
    sirOsc.connect(sirGain);
    sirGain.connect(this.sfxGain);
    sirOsc.start();
    this.sirenOsc = sirOsc;
    this.sirenGain = sirGain;

    // Rain ambience loop
    const rSrc = ctx.createBufferSource();
    rSrc.buffer = buf;
    rSrc.loop = true;
    const rFilter = ctx.createBiquadFilter();
    rFilter.type = 'bandpass';
    rFilter.frequency.value = 1400;
    rFilter.Q.value = 0.4;
    const rGain = ctx.createGain();
    rGain.gain.value = 0;
    rSrc.connect(rFilter);
    rFilter.connect(rGain);
    rGain.connect(this.sfxGain);
    rSrc.start();
    this.rainNode = rSrc;
    this.rainGain = rGain;
  }

  setVolumes(master: number, radio: number, muted: boolean): void {
    this.masterVolume = master;
    this.radioVolume = radio;
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : master, this.ctx.currentTime, 0.04);
    }
    if (this.radioGain && this.ctx) {
      this.radioGain.gain.setTargetAtTime(radio * 0.55, this.ctx.currentTime, 0.04);
    }
  }

  setRadioStation(station: RadioStationId): void {
    this.radioStation = station;
    this.radioStep = 0;
    this.radioTimer = 0;
  }

  updateLoops(
    dt: number,
    inVehicle: boolean,
    vehicleCategory: 'land' | 'sea' | 'air',
    speedRatio: number,
    nitro: boolean,
    wantedStars: number,
    isRaining: boolean,
    isPaused: boolean
  ): void {
    if (!this.ctx || !this.engineOsc || !this.engineGain || !this.sirenOsc || !this.sirenGain || !this.rainGain) return;
    const t = this.ctx.currentTime;

    if (isPaused) {
      this.engineGain.gain.setTargetAtTime(0, t, 0.05);
      this.sirenGain.gain.setTargetAtTime(0, t, 0.05);
      this.rainGain.gain.setTargetAtTime(0, t, 0.05);
      return;
    }

    // Vehicle engine
    if (inVehicle) {
      const base = vehicleCategory === 'air' ? 38 : vehicleCategory === 'sea' ? 46 : 58;
      const freq = base + speedRatio * (nitro ? 165 : 120) + (vehicleCategory === 'air' ? Math.sin(t * 24) * 6 : 0);
      this.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
      this.engineGain.gain.setTargetAtTime(0.06 + speedRatio * 0.09, t, 0.06);
    } else {
      this.engineGain.gain.setTargetAtTime(0, t, 0.08);
    }

    // Police siren
    if (wantedStars > 0) {
      this.sirenPhase += dt * (2.2 + wantedStars * 0.25);
      const wail = 660 + Math.sin(this.sirenPhase) * 260;
      this.sirenOsc.frequency.setTargetAtTime(wail, t, 0.04);
      this.sirenGain.gain.setTargetAtTime(0.018 + wantedStars * 0.004, t, 0.12);
    } else {
      this.sirenGain.gain.setTargetAtTime(0, t, 0.15);
    }

    // Rain bed
    this.rainGain.gain.setTargetAtTime(isRaining ? 0.075 : 0, t, 0.3);

    // Original procedural Car Radio sequencer
    if (inVehicle && this.radioStation !== 'off') {
      const stepDur = this.radioStation === 'coastline' ? 0.145 : this.radioStation === 'harbor' ? 0.19 : 0.125;
      this.radioTimer += dt;
      if (this.radioTimer >= stepDur) {
        this.radioTimer -= stepDur;
        this.playRadioStep(this.radioStation, this.radioStep++);
      }
    }
  }

  private playRadioStep(station: RadioStationId, step: number): void {
    if (!this.ctx || !this.radioGain) return;
    const t = this.ctx.currentTime;
    const idx = step % 16;

    if (station === 'coastline') {
      // Original Sunset Synthwave arpeggio + pulse kick
      const bass = [55, 55, 55, 55, 43.65, 43.65, 43.65, 43.65, 49, 49, 49, 49, 65.41, 65.41, 61.74, 55];
      const arp = [220, 261.6, 329.6, 392, 174.6, 220, 261.6, 349.2, 196, 246.9, 293.7, 392, 261.6, 329.6, 392, 493.9];
      if (idx % 4 === 0) this.synthKick(t, 0.24, 110);
      this.synthTone(t, bass[idx], 'sawtooth', 0.11, 0.12, 420);
      if (idx % 2 === 1) this.synthTone(t, arp[idx], 'triangle', 0.08, 0.13, 1900);
    } else if (station === 'harbor') {
      // Chill lo-fi groove
      if (idx === 0 || idx === 6 || idx === 10) this.synthKick(t, 0.22, 85);
      if (idx === 4 || idx === 12) this.synthSnare(t, 0.1);
      if (idx % 4 === 0) {
        const chord = idx < 8 ? [196, 246.9, 293.7] : [174.6, 220, 261.6];
        for (const f of chord) this.synthTone(t, f, 'sine', 0.055, 0.5, 900);
      }
    } else if (station === 'midnight') {
      // Electro drive
      if (idx % 4 === 0) this.synthKick(t, 0.26, 130);
      if (idx % 4 === 2) this.synthHihat(t, 0.08);
      const lead = [110, 0, 110, 130.8, 146.8, 0, 130.8, 98, 110, 0, 164.8, 146.8, 130.8, 110, 98, 110];
      if (lead[idx] > 0) this.synthTone(t, lead[idx], 'square', 0.085, 0.1, 1100);
    }
  }

  private synthKick(t: number, vol: number, startFreq: number): void {
    if (!this.ctx || !this.radioGain) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.frequency.setValueAtTime(startFreq, t);
    o.frequency.exponentialRampToValueAtTime(34, t + 0.12);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    o.connect(g);
    g.connect(this.radioGain);
    o.start(t);
    o.stop(t + 0.17);
  }

  private synthSnare(t: number, vol: number): void {
    if (!this.ctx || !this.radioGain || !this.noiseBuffer) return;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 1200;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    s.connect(f);
    f.connect(g);
    g.connect(this.radioGain);
    s.start(t);
    s.stop(t + 0.12);
  }

  private synthHihat(t: number, vol: number): void {
    if (!this.ctx || !this.radioGain || !this.noiseBuffer) return;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 5000;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    s.connect(f);
    f.connect(g);
    g.connect(this.radioGain);
    s.start(t);
    s.stop(t + 0.05);
  }

  private synthTone(
    t: number,
    freq: number,
    type: OscillatorType,
    vol: number,
    dur: number,
    cutoff: number
  ): void {
    if (!this.ctx || !this.radioGain) return;
    const o = this.ctx.createOscillator();
    const f = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(f);
    f.connect(g);
    g.connect(this.radioGain);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  playWeapon(weapon: WeaponId): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const jitter = 0.92 + Math.random() * 0.16;

    if (weapon === 'fists' || weapon === 'knife' || weapon === 'bat') {
      this.noiseBurst(t, 0.08, 420 * jitter, 0.22);
      return;
    }
    if (weapon === 'shotgun') {
      this.noiseBurst(t, 0.26, 650 * jitter, 0.42);
      this.tonePop(t, 125 * jitter, 32, 0.22, 0.35);
      return;
    }
    if (weapon === 'sniper') {
      this.noiseBurst(t, 0.32, 920 * jitter, 0.44);
      this.tonePop(t, 210 * jitter, 42, 0.24, 0.32);
      return;
    }
    if (weapon === 'rocket') {
      this.noiseBurst(t, 0.45, 380 * jitter, 0.4);
      this.tonePop(t, 180, 70, 0.35, 0.28);
      return;
    }
    if (weapon === 'grenade') {
      this.tonePop(t, 780, 420, 0.07, 0.14);
      return;
    }
    const freq = weapon === 'smg' ? 1400 : weapon === 'rifle' ? 980 : 1200;
    const vol = weapon === 'smg' ? 0.18 : 0.28;
    this.noiseBurst(t, weapon === 'smg' ? 0.07 : 0.11, freq * jitter, vol);
    this.tonePop(t, 260 * jitter, 60, 0.08, vol * 0.65);
  }

  playExplosion(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    this.noiseBurst(t, 0.72, 260, 0.55);
    this.tonePop(t, 110, 22, 0.55, 0.52);
  }

  playCrash(intensity = 0.6): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const vol = Math.min(0.45, 0.14 + intensity * 0.32);
    this.noiseBurst(t, 0.22, 420 + Math.random() * 180, vol);
    this.tonePop(t, 120, 35, 0.16, vol * 0.8);
  }

  playFootstep(water = false): void {
    if (!this.ctx || !this.sfxGain) return;
    this.noiseBurst(this.ctx.currentTime, 0.05, water ? 900 : 320 + Math.random() * 140, water ? 0.08 : 0.055);
  }

  playUiClick(): void {
    if (!this.ctx || !this.sfxGain) return;
    this.tonePop(this.ctx.currentTime, 640, 420, 0.05, 0.09);
  }

  playCash(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    this.tonePop(t, 880, 1174, 0.09, 0.16);
    this.tonePop(t + 0.08, 1174, 1568, 0.18, 0.16);
  }

  playMissionComplete(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.tonePop(t + i * 0.11, n, n * 1.02, 0.32, 0.16);
    });
  }

  playAbility(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    this.tonePop(t, 280, 880, 0.35, 0.22);
  }

  playDoor(): void {
    if (!this.ctx || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    this.tonePop(t, 160, 58, 0.12, 0.18);
  }

  private noiseBurst(t: number, dur: number, cutoff: number, vol: number): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(this.sfxGain);
    s.start(t);
    s.stop(t + dur + 0.02);
  }

  private tonePop(t: number, f0: number, f1: number, dur: number, vol: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(this.sfxGain);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  dispose(): void {
    try {
      this.engineOsc?.stop();
      this.sirenOsc?.stop();
      this.rainNode?.stop();
      this.ctx?.close();
    } catch {
      // ignore
    }
    this.ctx = null;
  }
}
