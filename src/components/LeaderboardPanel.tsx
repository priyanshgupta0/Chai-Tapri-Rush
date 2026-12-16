"use client";

import type { LeaderboardSnapshot } from "@/lib/db/LeaderboardRepository";

interface LeaderboardPanelProps {
  snapshot: LeaderboardSnapshot | null;
  loading: boolean;
  errorMessage: string | null;
  currentUsername: string;
  onRefresh: () => void;
}

function formatRankBadge(rank: number): string {
  if (rank === 1) return "🥇";
  if (rank === 2) return "🥈";
  if (rank === 3) return "🥉";
  return `#${rank}`;
}

export function LeaderboardPanel({
  snapshot,
  loading,
  errorMessage,
  currentUsername,
  onRefresh
}: LeaderboardPanelProps) {
  const currentKey = currentUsername.trim().toLowerCase();

  return (
    <div className="leaderboard-box">
      <div className="leaderboard-header">
        <span className="leaderboard-title">🏆 Tapri Toppers (Live)</span>
        <button type="button" className="link-btn" onClick={onRefresh}>
          {loading ? "Load ho raha..." : "Refresh"}
        </button>
      </div>

      {loading && !snapshot ? (
        <div className="leaderboard-status">Leaderboard load ho raha hai...</div>
      ) : errorMessage ? (
        <div className="leaderboard-status">{errorMessage}</div>
      ) : !snapshot || snapshot.entries.length === 0 ? (
        <div className="leaderboard-status">Abhi koi score nahi hai — pehle topper bano!</div>
      ) : (
        <>
          <div className="leaderboard-list">
            {snapshot.entries.map((entry) => {
              const isMe = currentKey !== "" && entry.username.toLowerCase() === currentKey;
              return (
                <div key={entry.username} className={`lb-row ${isMe ? "me" : ""}`}>
                  <span className="lb-rank">{formatRankBadge(entry.rank)}</span>
                  <span className="lb-name">{entry.username}</span>
                  <span className="lb-score">{entry.bestScore}</span>
                </div>
              );
            })}
          </div>
          {snapshot.playerRank && (
            <div className="lb-your-rank">
              Aapki Rank: #{snapshot.playerRank.rank} ({snapshot.playerRank.bestScore} pts)
            </div>
          )}
        </>
      )}
    </div>
  );
}
