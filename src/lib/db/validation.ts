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
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

const USERNAME_PATTERN = /^[a-zA-Z0-9 _-]+$/;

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

  const score = Number(record.score);
  const servedCount = Number(record.servedCount);
  const wave = Number(record.wave);

  if (!Number.isInteger(score) || score < 0 || score > 100000) {
    throw new ValidationError("Score sahi format mein nahi hai.");
  }
  if (!Number.isInteger(servedCount) || servedCount < 0 || servedCount > 10000) {
    throw new ValidationError("Served count sahi format mein nahi hai.");
  }
  if (!Number.isInteger(wave) || wave < 1 || wave > 500) {
    throw new ValidationError("Wave level sahi format mein nahi hai.");
  }

  // Each right chai awards +10 points, so score cannot exceed servedCount * 10
  if (score > servedCount * 10) {
    throw new ValidationError("Score verification failed.");
  }

  return {
    username,
    usernameKey,
    score,
    servedCount,
    wave
  };
}
