import type { Pool } from "pg";
import { ensureSchema, getPgPool } from "./connection";
import type { ValidatedScorePayload, ValidatedUsername } from "./validation";

export interface LeaderboardEntry {
  rank: number;
  username: string;
  bestScore: number;
  bestWave: number;
  totalServed: number;
  gamesPlayed: number;
}

export interface PlayerProfile {
  username: string;
  bestScore: number;
  bestWave: number;
  totalServed: number;
  gamesPlayed: number;
}

export interface LeaderboardSnapshot {
  entries: LeaderboardEntry[];
  playerRank: LeaderboardEntry | null;
}

export interface ILeaderboardRepository {
  registerPlayer(input: ValidatedUsername): Promise<PlayerProfile>;
  recordGameResult(input: ValidatedScorePayload): Promise<PlayerProfile>;
  getLeaderboard(limit: number, currentUsernameKey?: string | null): Promise<LeaderboardSnapshot>;
}

interface PlayerRow {
  username: string;
  best_score: number;
  best_wave: number;
  total_served: number;
  games_played: number;
  rank?: string | number;
}

function mapPlayerRow(row: PlayerRow): PlayerProfile {
  return {
    username: row.username,
    bestScore: Number(row.best_score),
    bestWave: Number(row.best_wave),
    totalServed: Number(row.total_served),
    gamesPlayed: Number(row.games_played)
  };
}

/**
 * Postgres implementation of ILeaderboardRepository (SRP / DIP).
 */
export class PostgresLeaderboardRepository implements ILeaderboardRepository {
  private readonly getPool: () => Pool;
  private readonly initSchema: () => Promise<void>;

  constructor(
    getPool: () => Pool = getPgPool,
    initSchema: () => Promise<void> = ensureSchema
  ) {
    this.getPool = getPool;
    this.initSchema = initSchema;
  }

  async registerPlayer(input: ValidatedUsername): Promise<PlayerProfile> {
    await this.initSchema();
    const pool = this.getPool();
    const result = await pool.query<PlayerRow>(
      `
      INSERT INTO tapri_players (username, username_key)
      VALUES ($1, $2)
      ON CONFLICT (username_key)
      DO UPDATE SET
        username = EXCLUDED.username,
        updated_at = NOW()
      RETURNING username, best_score, best_wave, total_served, games_played;
      `,
      [input.username, input.usernameKey]
    );
    return mapPlayerRow(result.rows[0]);
  }

  async recordGameResult(input: ValidatedScorePayload): Promise<PlayerProfile> {
    await this.initSchema();
    const pool = this.getPool();
    const result = await pool.query<PlayerRow>(
      `
      INSERT INTO tapri_players (username, username_key, best_score, best_wave, total_served, games_played)
      VALUES ($1, $2, $3, $4, $5, 1)
      ON CONFLICT (username_key)
      DO UPDATE SET
        username = EXCLUDED.username,
        best_score = GREATEST(tapri_players.best_score, EXCLUDED.best_score),
        best_wave = CASE
          WHEN EXCLUDED.best_score >= tapri_players.best_score
          THEN GREATEST(tapri_players.best_wave, EXCLUDED.best_wave)
          ELSE tapri_players.best_wave
        END,
        total_served = tapri_players.total_served + EXCLUDED.total_served,
        games_played = tapri_players.games_played + 1,
        updated_at = NOW()
      RETURNING username, best_score, best_wave, total_served, games_played;
      `,
      [input.username, input.usernameKey, input.score, input.wave, input.servedCount]
    );
    return mapPlayerRow(result.rows[0]);
  }

  async getLeaderboard(
    limit: number,
    currentUsernameKey?: string | null
  ): Promise<LeaderboardSnapshot> {
    await this.initSchema();
    const pool = this.getPool();
    const safeLimit = Math.min(Math.max(limit, 1), 25);

    const topResult = await pool.query<PlayerRow>(
      `
      SELECT
        ROW_NUMBER() OVER (ORDER BY best_score DESC, updated_at ASC) AS rank,
        username,
        best_score,
        best_wave,
        total_served,
        games_played
      FROM tapri_players
      ORDER BY best_score DESC, updated_at ASC
      LIMIT $1;
      `,
      [safeLimit]
    );

    const entries: LeaderboardEntry[] = topResult.rows.map((row) => ({
      rank: Number(row.rank),
      ...mapPlayerRow(row)
    }));

    let playerRank: LeaderboardEntry | null = null;
    if (currentUsernameKey) {
      const rankResult = await pool.query<PlayerRow>(
        `
        WITH ranked AS (
          SELECT
            ROW_NUMBER() OVER (ORDER BY best_score DESC, updated_at ASC) AS rank,
            username,
            username_key,
            best_score,
            best_wave,
            total_served,
            games_played
          FROM tapri_players
        )
        SELECT rank, username, best_score, best_wave, total_served, games_played
        FROM ranked
        WHERE username_key = $1
        LIMIT 1;
        `,
        [currentUsernameKey]
      );

      if (rankResult.rows[0]) {
        playerRank = {
          rank: Number(rankResult.rows[0].rank),
          ...mapPlayerRow(rankResult.rows[0])
        };
      }
    }

    return { entries, playerRank };
  }
}
