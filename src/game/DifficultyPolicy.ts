import { GameConfig } from "./config";

export interface IDifficultyPolicy {
  getWaveNumber(elapsedMs: number): number;
  getTimeToNextWaveSec(elapsedMs: number): number;
  getPatienceMs(elapsedMs: number): number;
  getSpawnIntervalMs(elapsedMs: number, seatCount?: number): number;
}

/**
 * Escalates customer arrival speed and reduces patience every 30 seconds (OCP).
 */
export class WaveDifficultyPolicy implements IDifficultyPolicy {
  private readonly cfg: typeof GameConfig;

  constructor(cfg: typeof GameConfig = GameConfig) {
    this.cfg = cfg;
  }

  getWaveNumber(elapsedMs: number): number {
    return Math.floor(elapsedMs / this.cfg.WAVE_DURATION_MS) + 1;
  }

  getTimeToNextWaveSec(elapsedMs: number): number {
    const remainder = elapsedMs % this.cfg.WAVE_DURATION_MS;
    return Math.ceil((this.cfg.WAVE_DURATION_MS - remainder) / 1000);
  }

  getPatienceMs(elapsedMs: number): number {
    const tier = Math.floor(elapsedMs / this.cfg.WAVE_DURATION_MS);
    return Math.max(
      this.cfg.MIN_PATIENCE_MS,
      this.cfg.BASE_PATIENCE_MS - tier * this.cfg.PATIENCE_STEP_MS
    );
  }

  getSpawnIntervalMs(elapsedMs: number, seatCount: number = this.cfg.SEAT_COUNT): number {
    const tier = Math.floor(elapsedMs / this.cfg.WAVE_DURATION_MS);
    const base = Math.max(
      this.cfg.MIN_SPAWN_MS,
      this.cfg.BASE_SPAWN_MS - tier * this.cfg.SPAWN_STEP_MS
    );
    // Keep larger counters bustling when 5 seats are active on desktop
    const seatScale = seatCount > 3 ? 0.78 : 1;
    return Math.max(650, Math.round(base * seatScale));
  }
}
