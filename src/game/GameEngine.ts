import type { IAudioService } from "./AudioService";
import { GameConfig } from "./config";
import { Counter } from "./Counter";
import type { IDifficultyPolicy } from "./DifficultyPolicy";
import { KettleStation } from "./KettleStation";
import type { IStorageService } from "./StorageService";
import type {
  ChaiId,
  FeedbackEvent,
  GameOverSummary,
  GamePhase,
  GameSnapshot,
  PourEvent
} from "./types";

export interface EngineCallbacks {
  onSnapshot: (snapshot: GameSnapshot) => void;
  onFeedback: (event: FeedbackEvent) => void;
  onPour: (event: PourEvent) => void;
  onToast: (message: string) => void;
  onGameOver: (summary: GameOverSummary) => void;
}

export interface EngineDependencies {
  counter: Counter;
  kettles?: KettleStation;
  difficulty: IDifficultyPolicy;
  audio: IAudioService;
  storage: IStorageService;
  callbacks: EngineCallbacks;
  rng?: () => number;
}

/**
 * Pure TypeScript game coordinator decoupled from React/DOM (SRP / DIP).
 */
export class ChaiTapriEngine {
  private readonly counter: Counter;
  private readonly kettles: KettleStation;
  private readonly difficulty: IDifficultyPolicy;
  private readonly audio: IAudioService;
  private readonly storage: IStorageService;
  private readonly callbacks: EngineCallbacks;
  private readonly rng: () => number;

  private phase: GamePhase = "START";
  private score = 0;
  private bestScore = 0;
  private lives: number = GameConfig.MAX_LIVES;
  private servedCount = 0;
  private elapsedMs = 0;
  private currentWave = 1;
  private lastRushHourTrigger = 0;
  private rushHourRemainingMs = 0;
  private spawnTimerMs = 0;
  private selectedChaiId: ChaiId | null = null;
  private lifeLostSerial = 0;
  private nextFeedbackId = 1;
  private nextPourId = 1;

  constructor(deps: EngineDependencies) {
    this.counter = deps.counter;
    this.kettles = deps.kettles ?? new KettleStation();
    this.difficulty = deps.difficulty;
    this.audio = deps.audio;
    this.storage = deps.storage;
    this.callbacks = deps.callbacks;
    this.rng = deps.rng ?? Math.random;
    this.bestScore = this.storage.getBestScore();
  }

  getPhase(): GamePhase {
    return this.phase;
  }

  setSeatCount(seatCount: number): void {
    if (this.phase === "PLAYING") return;
    if (this.counter.getSeatCount() === seatCount) return;
    this.counter.resize(seatCount);
    this.emitSnapshot();
  }

  syncBestScore(remoteBestScore: number): void {
    if (remoteBestScore > this.bestScore) {
      this.bestScore = remoteBestScore;
      this.storage.saveBestScore(this.bestScore);
      this.emitSnapshot();
    }
  }

  startGame(seatCount?: number): void {
    this.audio.unlock();
    if (typeof seatCount === "number" && seatCount !== this.counter.getSeatCount()) {
      this.counter.resize(seatCount);
    } else {
      this.counter.reset();
    }
    this.kettles.reset();

    this.phase = "PLAYING";
    this.score = 0;
    this.lives = GameConfig.MAX_LIVES;
    this.servedCount = 0;
    this.elapsedMs = 0;
    this.currentWave = 1;
    this.lastRushHourTrigger = 0;
    this.rushHourRemainingMs = 0;
    this.spawnTimerMs = GameConfig.FIRST_SPAWN_DELAY_MS;
    this.selectedChaiId = null;

    this.emitSnapshot();
  }

  selectChai(chaiId: ChaiId): void {
    if (this.phase !== "PLAYING") return;
    this.audio.unlock();

    const kettle = this.kettles.getKettle(chaiId);
    if (!kettle) return;

    if (kettle.status === "brewing") {
      this.callbacks.onToast(`${kettle.label} stove pe ubal rahi hai! ⏳`);
      return;
    }

    if (kettle.cups <= 0) {
      // Auto-start stove refill if player taps an empty kettle
      this.brewChai(chaiId);
      return;
    }

    this.selectedChaiId = this.selectedChaiId === chaiId ? null : chaiId;
    this.audio.playSelect();
    this.emitSnapshot();
  }

  brewChai(chaiId: ChaiId): void {
    if (this.phase !== "PLAYING") return;
    this.audio.unlock();

    const kettle = this.kettles.getKettle(chaiId);
    if (!kettle) return;

    if (kettle.status === "brewing") {
      this.callbacks.onToast(`${kettle.label} pehle se ban rahi hai! 🔥`);
      return;
    }

    if (kettle.cups >= GameConfig.KETTLE_CAPACITY) {
      this.callbacks.onToast(`${kettle.label} ketli poori bhari hai! ☕`);
      return;
    }

    if (this.kettles.startBrew(chaiId)) {
      if (this.selectedChaiId === chaiId) {
        this.selectedChaiId = null;
      }
      this.audio.playBrewStart();
      this.callbacks.onToast(`${kettle.label} gas pe chadh gayi! 🔥`);
      this.emitSnapshot();
    }
  }

  tapSeat(seatIndex: number): void {
    if (this.phase !== "PLAYING") return;
    this.audio.unlock();

    const customer = this.counter.getCustomer(seatIndex);
    if (!customer || !customer.isInteractive()) {
      return;
    }

    if (!this.selectedChaiId) {
      this.callbacks.onToast("Pehle stove se chai chuno! 👇");
      return;
    }

    const servedChaiId = this.selectedChaiId;
    if (!this.kettles.canPour(servedChaiId)) {
      this.selectedChaiId = null;
      this.callbacks.onToast("Ketli khaali hai! Stove pe chadhao 🔥");
      this.emitSnapshot();
      return;
    }

    const result = this.counter.serveSeat(seatIndex, servedChaiId);
    if (!result.handled) return;

    this.kettles.consumeCup(servedChaiId);
    this.selectedChaiId = null;

    this.audio.playPour();
    this.callbacks.onPour({
      id: this.nextPourId++,
      seatIndex,
      chaiId: servedChaiId
    });

    if (result.correct) {
      const isRush = this.rushHourRemainingMs > 0;
      const pointsEarned = isRush
        ? GameConfig.POINTS_RIGHT * 2
        : GameConfig.POINTS_RIGHT;
      this.score += pointsEarned;
      this.servedCount += 1;
      this.audio.playSuccess();
      const line = this.pickRandom(GameConfig.HAPPY_LINES);
      this.emitFeedback(
        seatIndex,
        isRush ? `+${pointsEarned} 2x! ${line}` : `+${pointsEarned} ${line}`,
        "good"
      );
    } else {
      this.score = Math.max(0, this.score - GameConfig.POINTS_WRONG);
      this.audio.playWrong();
      const line = this.pickRandom(GameConfig.ANGRY_LINES);
      this.emitFeedback(seatIndex, `-${GameConfig.POINTS_WRONG} ${line}`, "bad");
    }

    const remainingKettle = this.kettles.getKettle(servedChaiId);
    if (remainingKettle && remainingKettle.cups === 0) {
      this.callbacks.onToast(`${remainingKettle.label} khatam! Refill karo 🔥`);
    }

    this.emitSnapshot();
  }

  update(rawDtMs: number): void {
    if (this.phase !== "PLAYING") return;

    const dtMs = Math.min(Math.max(rawDtMs, 0), 100);
    this.elapsedMs += dtMs;

    const newWave = this.difficulty.getWaveNumber(this.elapsedMs);
    if (newWave > this.currentWave) {
      this.currentWave = newWave;
      this.audio.playWaveUp();
      this.callbacks.onToast(`Bheed badh gayi! Tezi ${this.currentWave}x 🔥`);
    }

    const readyChais = this.kettles.update(dtMs);
    for (const chaiId of readyChais) {
      const label = GameConfig.CHAI_TYPES.find((c) => c.id === chaiId)?.label ?? "Chai";
      this.audio.playBrewReady();
      this.callbacks.onToast(`${label} taiyaar! 5 cup ready ☕`);
    }

    const seatCount = this.counter.getSeatCount();

    const rushCount = Math.floor(this.elapsedMs / GameConfig.RUSH_HOUR_INTERVAL_MS);
    if (rushCount > this.lastRushHourTrigger) {
      this.lastRushHourTrigger = rushCount;
      this.rushHourRemainingMs = GameConfig.RUSH_HOUR_DURATION_MS;
      const rushInterval = Math.max(
        350,
        Math.round(this.difficulty.getSpawnIntervalMs(this.elapsedMs, seatCount) / 2)
      );
      this.spawnTimerMs = Math.min(this.spawnTimerMs, rushInterval);
      this.audio.playWaveUp();
    } else if (this.rushHourRemainingMs > 0) {
      this.rushHourRemainingMs = Math.max(0, this.rushHourRemainingMs - dtMs);
    }

    const activeSpawnInterval =
      this.rushHourRemainingMs > 0
        ? Math.max(
            350,
            Math.round(this.difficulty.getSpawnIntervalMs(this.elapsedMs, seatCount) / 2)
          )
        : this.difficulty.getSpawnIntervalMs(this.elapsedMs, seatCount);

    if (this.counter.hasEmptySeat()) {
      this.spawnTimerMs -= dtMs;
      if (this.spawnTimerMs <= 0) {
        const patienceMs = this.difficulty.getPatienceMs(this.elapsedMs);
        this.counter.seatRandomCustomer(patienceMs, this.rng);
        this.spawnTimerMs = activeSpawnInterval;
      }
    } else if (this.spawnTimerMs < 350) {
      this.spawnTimerMs = 350;
    }

    const events = this.counter.update(dtMs);
    for (const evt of events) {
      if (evt.type === "timed_out") {
        this.lives = Math.max(0, this.lives - 1);
        this.lifeLostSerial += 1;
        this.audio.playLifeLost();
        this.emitFeedback(evt.seatIndex, "Chale gaye! 💔", "timeout");
      }
    }

    if (this.lives <= 0) {
      this.finishGame();
      return;
    }

    this.emitSnapshot();
  }

  getSnapshot(): GameSnapshot {
    return {
      phase: this.phase,
      score: this.score,
      bestScore: this.bestScore,
      lives: this.lives,
      maxLives: GameConfig.MAX_LIVES,
      wave: this.currentWave,
      nextWaveSec: this.difficulty.getTimeToNextWaveSec(this.elapsedMs),
      rushHourActive: this.rushHourRemainingMs > 0,
      rushHourRemainingSec: Math.ceil(this.rushHourRemainingMs / 1000),
      servedCount: this.servedCount,
      seatCount: this.counter.getSeatCount(),
      selectedChaiId: this.selectedChaiId,
      seats: this.counter.toSnapshots(),
      kettles: this.kettles.toSnapshots(),
      lifeLostSerial: this.lifeLostSerial
    };
  }

  private finishGame(): void {
    this.phase = "GAMEOVER";
    const isNewRecord = this.score > this.bestScore;
    if (isNewRecord) {
      this.bestScore = this.score;
      this.storage.saveBestScore(this.bestScore);
    }

    this.emitSnapshot();
    this.callbacks.onGameOver({
      score: this.score,
      bestScore: this.bestScore,
      isNewRecord,
      servedCount: this.servedCount,
      wave: this.currentWave
    });
  }

  private emitSnapshot(): void {
    this.callbacks.onSnapshot(this.getSnapshot());
  }

  private emitFeedback(seatIndex: number, text: string, tone: FeedbackEvent["tone"]): void {
    this.callbacks.onFeedback({
      id: this.nextFeedbackId++,
      seatIndex,
      text,
      tone
    });
  }

  private pickRandom(list: readonly string[]): string {
    return list[Math.floor(this.rng() * list.length)];
  }
}
