import { DatabaseNotConfiguredError } from "./connection";
import { readSanitizedEnv } from "./env";
import type { ILeaderboardRepository } from "./LeaderboardRepository";
import { PostgresLeaderboardRepository } from "./LeaderboardRepository";
import { MongoLeaderboardRepository } from "./MongoLeaderboardRepository";

export type DatabaseBackend = "mongodb" | "postgres";

export function detectDatabaseBackend(): DatabaseBackend | null {
  if (readSanitizedEnv("MONGODB_URI", "MONGO_URL")) {
    return "mongodb";
  }
  if (readSanitizedEnv("POSTGRES_URL", "POSTGRES_PRISMA_URL", "DATABASE_URL")) {
    return "postgres";
  }
  return null;
}

/**
 * Selects the active hosted database adapter based on configured environment variables (DIP).
 * Priority: MongoDB Atlas (MONGODB_URI) -> Postgres (POSTGRES_URL / DATABASE_URL).
 */
export function getLeaderboardRepository(): ILeaderboardRepository {
  const backend = detectDatabaseBackend();
  if (backend === "mongodb") {
    return new MongoLeaderboardRepository();
  }
  if (backend === "postgres") {
    return new PostgresLeaderboardRepository();
  }

  throw new DatabaseNotConfiguredError();
}
