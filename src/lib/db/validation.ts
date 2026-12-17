export interface ValidatedUsername {
  username: string;
  usernameKey: string;
}

export interface ValidatedScorePayload {
  username: string;
  usernameKey: string;
  score: number;
  servedCount: number;
  wave: number;
  sessionId: string;
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

export class RateLimitError extends Error {
  constructor() {
    super("Bahut zyada requests. Thodi der baad try karo.");
    this.name = "RateLimitError";
  }
}

const USERNAME_PATTERN = /^[a-zA-Z0-9 _-]+$/;
const SESSION_ID_PATTERN = /^[a-f0-9]{32}$/;

// Hard ceilings. A wave lasts 30s and difficulty plateaus, so even a perfect
// 25-minute run cannot get near these.
const MAX_SCORE = 30000;
const MAX_SERVED = 3000;
const MAX_WAVE = 60;

// Fastest possible customer flow is one every 350ms (Rush Hour, 5 seats), at
// 20 points each. Normal play is 650ms+ at 10 points. The limits below are
// deliberately loose so a real player is never rejected.
const MAX_SERVED_PER_SEC = 3;
const MAX_POINTS_PER_SEC = 30;
// Covers the session request being slower than the game start (cold starts).
const ELAPSED_SLACK_MS = 15000;

/**
 * Normalizes and validates a Hinglish/alphanumeric tapri username.
 */
export function validateUsername(raw: unknown): ValidatedUsername {
  if (typeof raw !== "string") {
    throw new ValidationError("Naam text hona chahiye.");
  }

  const collapsed = raw.trim().replace(/\s+/g, " ");
  if (collapsed.length < 2 || collapsed.length > 20) {
    throw new ValidationError("Naam 2 se 20 akshar ke beech hona chahiye.");
  }

  if (!USERNAME_PATTERN.test(collapsed)) {
    throw new ValidationError("Sirf letters, numbers, space, _ ya - use karo.");
  }

  return {
    username: collapsed,
    usernameKey: collapsed.toLowerCase()
  };
}

/**
 * Validates game-over score payload with basic integrity bounds.
 */
export function validateScorePayload(body: unknown): ValidatedScorePayload {
  if (!body || typeof body !== "object") {
    throw new ValidationError("Invalid request body.");
  }

  const record = body as Record<string, unknown>;
  const { username, usernameKey } = validateUsername(record.username);

  const { score, servedCount, wave, sessionId } = record;

  if (!isIntInRange(score, 0, MAX_SCORE)) {
    throw new ValidationError("Score sahi format mein nahi hai.");
  }
  if (!isIntInRange(servedCount, 0, MAX_SERVED)) {
    throw new ValidationError("Served count sahi format mein nahi hai.");
  }
  if (!isIntInRange(wave, 1, MAX_WAVE)) {
    throw new ValidationError("Wave level sahi format mein nahi hai.");
  }
  if (typeof sessionId !== "string" || !SESSION_ID_PATTERN.test(sessionId)) {
    throw new ValidationError("Game session missing hai.");
  }

  // Right chai awards +10 points normally and +20 during Rush Hour
  if (score > servedCount * 20) {
    throw new ValidationError("Score verification failed.");
  }

  return {
    username,
    usernameKey,
    score,
    servedCount,
    wave,
    sessionId
  };
}

function isIntInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

/**
 * Rejects results that could not have been reached in the time the game
 * session was open (server clock, from session start to submit).
 */
export function checkScorePlausibility(
  payload: Pick<ValidatedScorePayload, "score" | "servedCount" | "wave">,
  elapsedMs: number
): void {
  const sec = (Math.max(0, elapsedMs) + ELAPSED_SLACK_MS) / 1000;
  const maxWave = Math.floor(sec / 30) + 1;

  if (
    payload.servedCount > sec * MAX_SERVED_PER_SEC ||
    payload.score > sec * MAX_POINTS_PER_SEC ||
    payload.wave > maxWave
  ) {
    throw new ValidationError("Score verification failed.");
  }
}
