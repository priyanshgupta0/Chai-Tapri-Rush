-- Chai Tapri Rush - Postgres Schema
-- Runs automatically on cold start via PostgresConnectionManager.ensureSchema(),
-- and can also be executed manually in Vercel Postgres / Neon / Supabase SQL Editor.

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

CREATE INDEX IF NOT EXISTS idx_tapri_players_leaderboard
  ON tapri_players (best_score DESC, updated_at ASC);
