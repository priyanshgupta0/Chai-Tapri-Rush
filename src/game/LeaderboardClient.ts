import type { LeaderboardSnapshot, PlayerProfile } from "@/lib/db/LeaderboardRepository";

export interface ApiRegisterResult {
  ok: boolean;
  status?: number;
  profile?: PlayerProfile;
  error?: string;
  dbConfigured?: boolean;
}

export interface ApiLeaderboardResult {
  ok: boolean;
  leaderboard?: LeaderboardSnapshot;
  profile?: PlayerProfile;
  error?: string;
  dbConfigured?: boolean;
}

export interface ILeaderboardClient {
  registerPlayer(username: string): Promise<ApiRegisterResult>;
  fetchLeaderboard(username?: string): Promise<ApiLeaderboardResult>;
  startSession(username: string): Promise<string | null>;
  submitScore(payload: {
    username: string;
    score: number;
    servedCount: number;
    wave: number;
    sessionId: string;
  }): Promise<ApiLeaderboardResult>;
}

/**
 * Lightweight HTTP client for Vercel Postgres API routes (DIP / SRP).
 */
export class HttpLeaderboardClient implements ILeaderboardClient {
  async registerPlayer(username: string): Promise<ApiRegisterResult> {
    try {
      const res = await fetch("/api/players", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username })
      });
      const data = (await res.json()) as {
        ok?: boolean;
        profile?: PlayerProfile;
        error?: string;
        dbConfigured?: boolean;
      };
      return {
        ok: Boolean(res.ok && data.ok),
        status: res.status,
        profile: data.profile,
        error: data.error,
        dbConfigured: data.dbConfigured
      };
    } catch {
      return {
        ok: false,
        error: "Network error — score locally save hoga."
      };
    }
  }

  async fetchLeaderboard(username?: string): Promise<ApiLeaderboardResult> {
    try {
      const params = new URLSearchParams({ limit: "10" });
      if (username) {
        params.set("username", username);
      }
      const res = await fetch(`/api/leaderboard?${params.toString()}`, {
        cache: "no-store"
      });
      const data = (await res.json()) as {
        ok?: boolean;
        entries?: LeaderboardSnapshot["entries"];
        playerRank?: LeaderboardSnapshot["playerRank"];
        error?: string;
        dbConfigured?: boolean;
      };
      if (!res.ok || !data.ok) {
        return {
          ok: false,
          error: data.error,
          dbConfigured: data.dbConfigured
        };
      }
      return {
        ok: true,
        leaderboard: {
          entries: data.entries ?? [],
          playerRank: data.playerRank ?? null
        }
      };
    } catch {
      return {
        ok: false,
        error: "Leaderboard load nahi ho paaya."
      };
    }
  }

  async startSession(username: string): Promise<string | null> {
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username })
      });
      const data = (await res.json()) as { ok?: boolean; sessionId?: string };
      return res.ok && data.ok && data.sessionId ? data.sessionId : null;
    } catch {
      return null;
    }
  }

  async submitScore(payload: {
    username: string;
    score: number;
    servedCount: number;
    wave: number;
    sessionId: string;
  }): Promise<ApiLeaderboardResult> {
    try {
      const res = await fetch("/api/leaderboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = (await res.json()) as {
        ok?: boolean;
        profile?: PlayerProfile;
        leaderboard?: LeaderboardSnapshot;
        error?: string;
        dbConfigured?: boolean;
      };
      return {
        ok: Boolean(res.ok && data.ok),
        profile: data.profile,
        leaderboard: data.leaderboard,
        error: data.error,
        dbConfigured: data.dbConfigured
      };
    } catch {
      return {
        ok: false,
        error: "Score sync nahi ho paaya."
      };
    }
  }
}
