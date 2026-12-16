import { DatabaseNotConfiguredError } from "./connection";
import type { ILeaderboardRepository } from "./LeaderboardRepository";
import { PostgresLeaderboardRepository } from "./LeaderboardRepository";
import { MongoLeaderboardRepository } from "./MongoLeaderboardRepository";

/**
 * Selects the active hosted database adapter based on configured environment variables (DIP).
 * Priority: MongoDB Atlas (MONGODB_URI) -> Postgres (POSTGRES_URL / DATABASE_URL).
 */
export function getLeaderboardRepository(): ILeaderboardRepository {
  if (process.env.MONGODB_URI || process.env.MONGO_URL) {
    return new MongoLeaderboardRepository();
  }

  if (
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.DATABASE_URL
  ) {
    return new PostgresLeaderboardRepository();
  }

  throw new DatabaseNotConfiguredError();
}
