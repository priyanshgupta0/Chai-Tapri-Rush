import { GameConfig } from "./config";
import type { ChaiId, ChaiType, CustomerSnapshot, CustomerState, ServeResult } from "./types";

export interface CustomerParams {
  id: number;
  seatIndex: number;
  avatar: string;
  orderType: ChaiType;
  patienceMs: number;
}

/**
 * Represents a single tapri customer seated at the counter (SRP).
 */
export class Customer {
  readonly id: number;
  readonly seatIndex: number;
  readonly avatar: string;
  readonly orderType: ChaiType;
  readonly maxPatienceMs: number;

  private remainingPatienceMs: number;
  private state: CustomerState = "waiting";
  private reactionEmoji = "";
  private reactionTimerMs = 0;
  private exitTimerMs = 0;

  constructor(params: CustomerParams) {
    this.id = params.id;
    this.seatIndex = params.seatIndex;
    this.avatar = params.avatar;
    this.orderType = params.orderType;
    this.maxPatienceMs = params.patienceMs;
    this.remainingPatienceMs = params.patienceMs;
  }

  isInteractive(): boolean {
    return this.state === "waiting";
  }

  getPatienceRatio(): number {
    if (this.maxPatienceMs <= 0) return 0;
    return Math.max(0, Math.min(1, this.remainingPatienceMs / this.maxPatienceMs));
  }

  serve(chaiId: ChaiId): ServeResult {
    if (!this.isInteractive()) {
      return { handled: false };
    }
    if (chaiId === this.orderType.id) {
      this.state = "leaving_happy";
      this.reactionEmoji = "😍";
      this.exitTimerMs = GameConfig.CUSTOMER_EXIT_MS;
      return { handled: true, correct: true };
    }

    this.reactionEmoji = "😠";
    this.reactionTimerMs = GameConfig.CUSTOMER_ANGRY_MS;
    return { handled: true, correct: false };
  }

  update(dtMs: number): "waiting" | "leaving" | "timed_out" | "exited" {
    if (this.reactionTimerMs > 0) {
      this.reactionTimerMs = Math.max(0, this.reactionTimerMs - dtMs);
      if (this.reactionTimerMs === 0 && this.state === "waiting") {
        this.reactionEmoji = "";
      }
    }

    if (this.state === "waiting") {
      this.remainingPatienceMs = Math.max(0, this.remainingPatienceMs - dtMs);
      if (this.remainingPatienceMs === 0) {
        this.state = "leaving_timeout";
        this.reactionEmoji = "😤";
        this.exitTimerMs = GameConfig.CUSTOMER_EXIT_MS;
        return "timed_out";
      }
      return "waiting";
    }

    this.exitTimerMs = Math.max(0, this.exitTimerMs - dtMs);
    return this.exitTimerMs === 0 ? "exited" : "leaving";
  }

  toSnapshot(): CustomerSnapshot {
    return {
      id: this.id,
      seatIndex: this.seatIndex,
      avatar: this.avatar,
      orderType: this.orderType,
      state: this.state,
      patienceRatio: this.getPatienceRatio(),
      reactionEmoji: this.reactionEmoji
    };
  }
}
