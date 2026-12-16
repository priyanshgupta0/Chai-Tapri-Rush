import { Pool } from "pg";

declare global {
  var __chaiTapriPgPool: Pool | undefined;
  var __chaiTapriSchemaPromise: Promise<void> | undefined;
}

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super("Postgres connection string (POSTGRES_URL or DATABASE_URL) is not configured.");
    this.name = "DatabaseNotConfiguredError";
  }
}

function getConnectionString(): string | null {
  return (
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_PRISMA_URL ||
    process.env.DATABASE_URL ||
    null
  );
}

function shouldUseSsl(connectionString: string): boolean {
  const lower = connectionString.toLowerCase();
  if (lower.includes("sslmode=disable")) return false;
  if (lower.includes("localhost") || lower.includes("127.0.0.1")) return false;
  return true;
}

/**
 * Returns a memoized pg Pool tuned for Vercel Serverless Functions.
 */
export function getPgPool(): Pool {
  const connectionString = getConnectionString();
  if (!connectionString) {
    throw new DatabaseNotConfiguredError();
  }

  if (!globalThis.__chaiTapriPgPool) {
    globalThis.__chaiTapriPgPool = new Pool({
      connectionString,
      max: 3,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 5_000,
      ssl: shouldUseSsl(connectionString) ? { rejectUnauthorized: false } : undefined
    });
  }

  return globalThis.__chaiTapriPgPool;
}

/**
 * Ensures tapri_players table and leaderboard index exist once per cold start.
 */
export async function ensureSchema(): Promise<void> {
  const pool = getPgPool();
  if (!globalThis.__chaiTapriSchemaPromise) {
    globalThis.__chaiTapriSchemaPromise = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS tapri_players (
          id SERIAL PRIMARY KEY,
          username VARCHAR(24) NOT NULL,
          username_key VARCHAR(24) NOT NULL UNIQUE,
          best_score INTEGER NOT NULL DEFAULT 0,
          best_wave INTEGER NOT NULL DEFAULT 1,
          total_served INTEGER NOT NULL DEFAULT 0,
          games_played INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_tapri_players_leaderboard
        ON tapri_players (best_score DESC, updated_at ASC);
      `);
    })().catch((err) => {
      globalThis.__chaiTapriSchemaPromise = undefined;
      throw err;
    });
  }
  return globalThis.__chaiTapriSchemaPromise;
}
