import { randomBytes } from "node:crypto";
import type { Collection } from "mongodb";
import { getMongoDb } from "./MongoLeaderboardRepository";
import { RateLimitError } from "./validation";

interface GameSessionDocument {
  _id: string;
  usernameKey: string;
  createdAt: Date;
  expiresAt: Date;
}

interface RateLimitDocument {
  _id: string;
  count: number;
  expiresAt: Date;
}

declare global {
  var __chaiTapriGuardIndexPromise: Promise<void> | undefined;
}

// Long enough for any real game, including a tab left in the background.
const SESSION_TTL_MS = 6 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 60 * 1000;

async function getGuardCollections(): Promise<{
  sessions: Collection<GameSessionDocument>;
  rateLimits: Collection<RateLimitDocument>;
}> {
  const db = await getMongoDb();
  const sessions = db.collection<GameSessionDocument>("tapri_game_sessions");
  const rateLimits = db.collection<RateLimitDocument>("tapri_rate_limits");

  if (!globalThis.__chaiTapriGuardIndexPromise) {
    globalThis.__chaiTapriGuardIndexPromise = (async () => {
      await sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
      await rateLimits.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
    })().catch((err) => {
      globalThis.__chaiTapriGuardIndexPromise = undefined;
      throw err;
    });
  }

  await globalThis.__chaiTapriGuardIndexPromise;
  return { sessions, rateLimits };
}

/**
 * Client IP as reported by the Vercel edge (which overwrites these headers).
 */
export function getClientIp(request: Request): string {
  const realIp = request.headers.get("x-real-ip");
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0];
  const ip = (realIp || forwarded || "unknown").trim();
  return ip.slice(0, 64) || "unknown";
}

/**
 * Fixed-window per-IP rate limit stored in MongoDB (serverless memory does not persist).
 * Throws RateLimitError once `limit` requests in the current minute are exceeded.
 */
export async function enforceRateLimit(
  bucket: string,
  ip: string,
  limit: number
): Promise<void> {
  const { rateLimits } = await getGuardCollections();
  const windowIndex = Math.floor(Date.now() / RATE_WINDOW_MS);
  const id = `${bucket}:${ip}:${windowIndex}`;
  const update = {
    $inc: { count: 1 },
    $setOnInsert: { expiresAt: new Date((windowIndex + 2) * RATE_WINDOW_MS) }
  };

  let doc: RateLimitDocument | null;
  try {
    doc = await rateLimits.findOneAndUpdate({ _id: id }, update, {
      upsert: true,
      returnDocument: "after"
    });
  } catch (err) {
    // Two parallel first requests can race on the upsert; the retry hits the existing doc.
    if ((err as { code?: number }).code !== 11000) throw err;
    doc = await rateLimits.findOneAndUpdate({ _id: id }, update, {
      returnDocument: "after"
    });
  }

  if (doc && doc.count > limit) {
    throw new RateLimitError();
  }
}

/**
 * Opens a single-use game session for this player; the server clock starts now.
 */
export async function createGameSession(usernameKey: string): Promise<string> {
  const { sessions } = await getGuardCollections();
  const now = new Date();
  const sessionId = randomBytes(16).toString("hex");
  await sessions.insertOne({
    _id: sessionId,
    usernameKey,
    createdAt: now,
    expiresAt: new Date(now.getTime() + SESSION_TTL_MS)
  });
  return sessionId;
}

/**
 * Deletes the session so it can be used only once. Returns its start time,
 * or null if it does not exist, belongs to another player, or has expired.
 */
export async function consumeGameSession(
  sessionId: string,
  usernameKey: string
): Promise<Date | null> {
  const { sessions } = await getGuardCollections();
  const doc = await sessions.findOneAndDelete({
    _id: sessionId,
    usernameKey,
    expiresAt: { $gt: new Date() }
  });
  return doc ? doc.createdAt : null;
}
