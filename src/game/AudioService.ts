export interface IAudioService {
  unlock(): void;
  toggleMute(): boolean;
  isMuted(): boolean;
  playSelect(): void;
  playPour(): void;
  playBrewStart(): void;
  playBrewReady(): void;
  playSuccess(): void;
  playWrong(): void;
  playLifeLost(): void;
  playWaveUp(): void;
}

/**
 * Synthesizes lightweight Web Audio API sound effects (no external audio assets).
 */
export class WebAudioService implements IAudioService {
  private ctx: AudioContext | null = null;
  private muted = false;

  unlock(): void {
    if (this.muted || typeof window === "undefined") return;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          this.ctx = new AudioCtx();
        }
      }
      if (this.ctx && this.ctx.state === "suspended") {
        void this.ctx.resume();
      }
    } catch {
      // Ignore browser autoplay restrictions
    }
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = "sine",
    gainVal = 0.08,
    delaySec = 0
  ): void {
    if (this.muted || !this.ctx) return;
    try {
      const now = this.ctx.currentTime + delaySec;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec);
    } catch {
      // Ignore playback errors
    }
  }

  playSelect(): void {
    this.playTone(520, 0.06, "triangle", 0.06);
  }

  playPour(): void {
    this.playTone(390, 0.07, "sine", 0.05, 0);
    this.playTone(510, 0.09, "sine", 0.05, 0.05);
  }

  playBrewStart(): void {
    this.playTone(280, 0.08, "triangle", 0.07, 0);
    this.playTone(420, 0.1, "triangle", 0.06, 0.06);
  }

  playBrewReady(): void {
    this.playTone(660, 0.08, "sine", 0.07, 0);
    this.playTone(880, 0.12, "sine", 0.08, 0.07);
  }

  playSuccess(): void {
    this.playTone(587.33, 0.08, "triangle", 0.08, 0);
    this.playTone(880, 0.14, "triangle", 0.09, 0.07);
  }

  playWrong(): void {
    this.playTone(210, 0.12, "sawtooth", 0.06, 0);
    this.playTone(155, 0.16, "sawtooth", 0.06, 0.1);
  }

  playLifeLost(): void {
    this.playTone(260, 0.15, "sine", 0.09, 0);
    this.playTone(140, 0.24, "sine", 0.09, 0.12);
  }

  playWaveUp(): void {
    this.playTone(440, 0.09, "triangle", 0.07, 0);
    this.playTone(554.37, 0.09, "triangle", 0.07, 0.08);
    this.playTone(659.25, 0.14, "triangle", 0.08, 0.16);
  }
}
