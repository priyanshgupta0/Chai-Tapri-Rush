export type ChaiId = "kadak" | "kam_cheeni" | "adrak";

export type GamePhase = "START" | "PLAYING" | "GAMEOVER";

export type CustomerState = "waiting" | "leaving_happy" | "leaving_timeout";

export type FeedbackTone = "good" | "bad" | "timeout";

export type KettleStatus = "ready" | "brewing";

export interface ChaiType {
  readonly id: ChaiId;
  readonly label: string;
}

export interface KettleSnapshot {
  readonly chaiId: ChaiId;
  readonly label: string;
  readonly cups: number;
  readonly maxCups: number;
  readonly status: KettleStatus;
  readonly brewProgress: number; // 0 to 1 while brewing
  readonly brewRemainingSec: number;
}

export interface CustomerSnapshot {
  readonly id: number;
  readonly seatIndex: number;
  readonly avatar: string;
  readonly orderType: ChaiType;
  readonly state: CustomerState;
  readonly patienceRatio: number;
  readonly reactionEmoji: string;
}

export interface FeedbackEvent {
  readonly id: number;
  readonly seatIndex: number;
  readonly text: string;
  readonly tone: FeedbackTone;
}

export interface PourEvent {
  readonly id: number;
  readonly seatIndex: number;
  readonly chaiId: ChaiId;
}

export interface GameOverSummary {
  readonly score: number;
  readonly bestScore: number;
  readonly isNewRecord: boolean;
  readonly servedCount: number;
  readonly wave: number;
}

export interface GameSnapshot {
  readonly phase: GamePhase;
  readonly score: number;
  readonly bestScore: number;
  readonly lives: number;
  readonly maxLives: number;
  readonly wave: number;
  readonly nextWaveSec: number;
  readonly rushHourActive: boolean;
  readonly rushHourRemainingSec: number;
  readonly servedCount: number;
  readonly seatCount: number;
  readonly selectedChaiId: ChaiId | null;
  readonly seats: readonly (CustomerSnapshot | null)[];
  readonly kettles: readonly KettleSnapshot[];
  readonly lifeLostSerial: number;
}

export type ServeResult =
  | { readonly handled: false }
  | { readonly handled: true; readonly correct: boolean };
