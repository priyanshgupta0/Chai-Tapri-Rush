import { GameConfig } from "./config";
import type { ChaiId, KettleSnapshot, KettleStatus } from "./types";

interface KettleInternal {
  readonly chaiId: ChaiId;
  readonly label: string;
  cups: number;
  status: KettleStatus;
  brewRemainingMs: number;
}

/**
 * Manages the 3 live chai kettles sitting on the roadside gas stove (SRP).
 */
export class KettleStation {
  private readonly capacity: number;
  private readonly brewDurationMs: number;
  private readonly kettles: Map<ChaiId, KettleInternal>;

  constructor(
    capacity: number = GameConfig.KETTLE_CAPACITY,
    brewDurationMs: number = GameConfig.BREW_DURATION_MS
  ) {
    this.capacity = capacity;
    this.brewDurationMs = brewDurationMs;
    this.kettles = new Map();
    this.reset();
  }

  reset(): void {
    this.kettles.clear();
    for (const chai of GameConfig.CHAI_TYPES) {
      this.kettles.set(chai.id, {
        chaiId: chai.id,
        label: chai.label,
        cups: this.capacity,
        status: "ready",
        brewRemainingMs: 0
      });
    }
  }

  getKettle(chaiId: ChaiId): KettleInternal | undefined {
    return this.kettles.get(chaiId);
  }

  canPour(chaiId: ChaiId): boolean {
    const k = this.kettles.get(chaiId);
    return Boolean(k && k.status === "ready" && k.cups > 0);
  }

  consumeCup(chaiId: ChaiId): boolean {
    const k = this.kettles.get(chaiId);
    if (!k || k.status !== "ready" || k.cups <= 0) {
      return false;
    }
    k.cups -= 1;
    return true;
  }

  startBrew(chaiId: ChaiId): boolean {
    const k = this.kettles.get(chaiId);
    if (!k || k.status === "brewing" || k.cups >= this.capacity) {
      return false;
    }
    k.cups = 0;
    k.status = "brewing";
    k.brewRemainingMs = this.brewDurationMs;
    return true;
  }

  update(dtMs: number): ChaiId[] {
    const completed: ChaiId[] = [];
    for (const k of this.kettles.values()) {
      if (k.status !== "brewing") continue;
      k.brewRemainingMs = Math.max(0, k.brewRemainingMs - dtMs);
      if (k.brewRemainingMs === 0) {
        k.status = "ready";
        k.cups = this.capacity;
        completed.push(k.chaiId);
      }
    }
    return completed;
  }

  toSnapshots(): readonly KettleSnapshot[] {
    return GameConfig.CHAI_TYPES.map((chai) => {
      const k = this.kettles.get(chai.id)!;
      const progress =
        k.status === "brewing"
          ? Math.max(0, Math.min(1, 1 - k.brewRemainingMs / this.brewDurationMs))
          : 1;
      return {
        chaiId: k.chaiId,
        label: k.label,
        cups: k.cups,
        maxCups: this.capacity,
        status: k.status,
        brewProgress: progress,
        brewRemainingSec: Math.ceil(k.brewRemainingMs / 100) / 10
      };
    });
  }
}
