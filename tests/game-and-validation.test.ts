import assert from "node:assert/strict";
import test from "node:test";
import type { IAudioService } from "../src/game/AudioService";
import { GameConfig } from "../src/game/config";
import { Counter } from "../src/game/Counter";
import { WaveDifficultyPolicy } from "../src/game/DifficultyPolicy";
import { ChaiTapriEngine } from "../src/game/GameEngine";
import { KettleStation } from "../src/game/KettleStation";
import type { IStorageService } from "../src/game/StorageService";
import { PostgresLeaderboardRepository } from "../src/lib/db/LeaderboardRepository";
import { MongoLeaderboardRepository } from "../src/lib/db/MongoLeaderboardRepository";
import {
  ValidationError,
  checkScorePlausibility,
  validateScorePayload,
  validateUsername
} from "../src/lib/db/validation";

class NoopAudioService implements IAudioService {
  unlock(): void {}
  toggleMute(): boolean {
    return false;
  }
  isMuted(): boolean {
    return false;
  }
  playSelect(): void {}
  playPour(): void {}
  playBrewStart(): void {}
  playBrewReady(): void {}
  playSuccess(): void {}
  playWrong(): void {}
  playLifeLost(): void {}
  playWaveUp(): void {}
}

class MemoryStorageService implements IStorageService {
  private bestScore = 0;
  private username = "";
  getBestScore(): number {
    return this.bestScore;
  }
  saveBestScore(score: number): void {
    this.bestScore = score;
  }
  getUsername(): string {
    return this.username;
  }
  saveUsername(username: string): void {
    this.username = username;
  }
}

test("validateUsername normalizes whitespace and rejects invalid names", () => {
  const ok = validateUsername("  Raju_Chai  ");
  assert.equal(ok.username, "Raju_Chai");
  assert.equal(ok.usernameKey, "raju_chai");

  assert.throws(() => validateUsername("a"), ValidationError);
  assert.throws(() => validateUsername("bad!name@"), ValidationError);
});

const SESSION_ID = "0123456789abcdef0123456789abcdef";

test("validateScorePayload enforces score <= servedCount * 20", () => {
  const valid = validateScorePayload({
    username: "Priyansh",
    score: 60,
    servedCount: 3,
    wave: 2,
    sessionId: SESSION_ID
  });
  assert.equal(valid.score, 60);
  assert.equal(valid.usernameKey, "priyansh");
  assert.equal(valid.sessionId, SESSION_ID);

  assert.throws(
    () =>
      validateScorePayload({
        username: "Priyansh",
        score: 70,
        servedCount: 3,
        wave: 1,
        sessionId: SESSION_ID
      }),
    ValidationError
  );
});

test("validateScorePayload rejects bad types, absurd values, bad names and missing session", () => {
  const base = { username: "Priyansh", score: 60, servedCount: 3, wave: 1, sessionId: SESSION_ID };
  const bad: unknown[] = [
    null,
    "score=60",
    { ...base, score: "60" },
    { ...base, score: 60.5 },
    { ...base, score: -10 },
    { ...base, score: 99999, servedCount: 2999 },
    { ...base, servedCount: 1e9 },
    { ...base, wave: 0 },
    { ...base, wave: 500 },
    { ...base, username: "<script>alert(1)</script>" },
    { ...base, username: "https://spam.example" },
    { ...base, username: "a".repeat(21) },
    { ...base, sessionId: undefined },
    { ...base, sessionId: "not-a-session" },
    { ...base, sessionId: { $ne: null } }
  ];
  for (const body of bad) {
    assert.throws(() => validateScorePayload(body), ValidationError, JSON.stringify(body));
  }
});

test("checkScorePlausibility ties score, serves and wave to session duration", () => {
  // A strong real run: 3 minutes, wave 7, 150 serves, 1700 points
  checkScorePlausibility({ score: 1700, servedCount: 150, wave: 7 }, 180_000);
  // Instant game over is fine
  checkScorePlausibility({ score: 0, servedCount: 0, wave: 1 }, 0);
  // Short game where the session request was slow (cold start)
  checkScorePlausibility({ score: 100, servedCount: 10, wave: 1 }, 2_000);

  assert.throws(
    () => checkScorePlausibility({ score: 5000, servedCount: 300, wave: 1 }, 10_000),
    ValidationError
  );
  assert.throws(
    () => checkScorePlausibility({ score: 100, servedCount: 10, wave: 5 }, 30_000),
    ValidationError
  );
  assert.throws(
    () => checkScorePlausibility({ score: 200, servedCount: 200, wave: 1 }, 20_000),
    ValidationError
  );
});

test("WaveDifficultyPolicy escalates every 30 seconds and scales spawn for 5 seats", () => {
  const policy = new WaveDifficultyPolicy(GameConfig);
  assert.equal(policy.getWaveNumber(0), 1);
  assert.equal(policy.getPatienceMs(0), 8000);
  assert.equal(policy.getSpawnIntervalMs(0, 3), 2300);
  assert.ok(policy.getSpawnIntervalMs(0, 5) < policy.getSpawnIntervalMs(0, 3));

  assert.equal(policy.getWaveNumber(30000), 2);
  assert.ok(policy.getPatienceMs(30000) < 8000);
  assert.ok(policy.getSpawnIntervalMs(30000, 3) < 2300);
});

test("KettleStation tracks 5-cup batches and 3-second stove brewing", () => {
  const station = new KettleStation(5, 3000);
  assert.equal(station.canPour("kadak"), true);
  for (let i = 0; i < 5; i += 1) {
    assert.equal(station.consumeCup("kadak"), true);
  }
  assert.equal(station.canPour("kadak"), false);
  assert.equal(station.startBrew("kadak"), true);
  assert.equal(station.update(1500).length, 0);
  const done = station.update(1500);
  assert.deepEqual(done, ["kadak"]);
  assert.equal(station.canPour("kadak"), true);
  assert.equal(station.getKettle("kadak")?.cups, 5);
});

test("ChaiTapriEngine handles multi-seat desktop mode, kettle stock, pour events, game over, and replay", () => {
  const storage = new MemoryStorageService();
  let lastSnapshot = null as ReturnType<ChaiTapriEngine["getSnapshot"]> | null;
  let gameOverCount = 0;
  let pourCount = 0;

  const engine = new ChaiTapriEngine({
    counter: new Counter(GameConfig.DESKTOP_SEAT_COUNT),
    kettles: new KettleStation(5, 3000),
    difficulty: new WaveDifficultyPolicy(GameConfig),
    audio: new NoopAudioService(),
    storage,
    rng: () => 0,
    callbacks: {
      onSnapshot: (s) => {
        lastSnapshot = s;
      },
      onFeedback: () => {},
      onPour: () => {
        pourCount += 1;
      },
      onToast: () => {},
      onGameOver: () => {
        gameOverCount += 1;
      }
    }
  });

  engine.startGame(5);
  assert.equal(engine.getPhase(), "PLAYING");
  assert.equal(engine.getSnapshot().seatCount, 5);

  for (let i = 0; i < 4; i += 1) {
    engine.update(100);
  }
  assert.ok(lastSnapshot?.seats[0]);
  assert.equal(lastSnapshot.seats[0].orderType.id, "kadak");

  // Wrong chai consumes 1 cup from adrak and clamps score at 0
  engine.selectChai("adrak");
  engine.tapSeat(0);
  assert.equal(engine.getSnapshot().score, 0);
  assert.equal(pourCount, 1);
  assert.equal(engine.getSnapshot().kettles.find((k) => k.chaiId === "adrak")?.cups, 4);

  // Refill adrak on stove -> completes after 3000ms
  engine.brewChai("adrak");
  assert.equal(engine.getSnapshot().kettles.find((k) => k.chaiId === "adrak")?.status, "brewing");

  // Right chai awards +10
  engine.selectChai("kadak");
  engine.tapSeat(0);
  assert.equal(engine.getSnapshot().score, 10);
  assert.equal(engine.getSnapshot().servedCount, 1);
  assert.equal(pourCount, 2);

  // Let 3 customers time out -> GAMEOVER
  for (let i = 0; i < 400 && engine.getPhase() === "PLAYING"; i += 1) {
    engine.update(100);
  }
  assert.equal(engine.getPhase(), "GAMEOVER");
  assert.equal(gameOverCount, 1);
  assert.equal(storage.getBestScore(), 10);

  // Replay resets kettles, score, and lives cleanly
  engine.startGame(3);
  assert.equal(engine.getPhase(), "PLAYING");
  assert.equal(engine.getSnapshot().seatCount, 3);
  assert.equal(engine.getSnapshot().score, 0);
  assert.equal(engine.getSnapshot().lives, 3);
  assert.equal(engine.getSnapshot().kettles.every((k) => k.cups === 5), true);
});

test("ChaiTapriEngine activates 5-second Rush Hour every 45s with double points", () => {
  const storage = new MemoryStorageService();
  const engine = new ChaiTapriEngine({
    counter: new Counter(3),
    kettles: new KettleStation(5, 3000),
    difficulty: new WaveDifficultyPolicy(GameConfig),
    audio: new NoopAudioService(),
    storage,
    rng: () => 0,
    callbacks: {
      onSnapshot: () => {},
      onFeedback: () => {},
      onPour: () => {},
      onToast: () => {},
      onGameOver: () => {}
    }
  });

  engine.startGame(3);
  // Advance to 45s while keeping customers served so lives don't expire
  for (let ms = 0; ms < 45000; ms += 100) {
    engine.update(100);
    const snap = engine.getSnapshot();
    const occupied = snap.seats.findIndex((s) => s && s.state === "waiting");
    if (occupied !== -1 && snap.seats[occupied]) {
      const orderId = snap.seats[occupied]!.orderType.id;
      const kettle = snap.kettles.find((k) => k.chaiId === orderId);
      if (kettle && kettle.cups === 0 && kettle.status === "ready") {
        engine.brewChai(orderId);
      } else if (kettle && kettle.cups > 0) {
        engine.selectChai(orderId);
        engine.tapSeat(occupied);
      }
    }
  }

  assert.equal(engine.getSnapshot().rushHourActive, true);
  const scoreBeforeRushServe = engine.getSnapshot().score;
  // Wait briefly for a customer during Rush Hour
  for (let i = 0; i < 15; i += 1) {
    engine.update(100);
    const snap = engine.getSnapshot();
    const idx = snap.seats.findIndex((s) => s && s.state === "waiting");
    if (idx !== -1 && snap.seats[idx]) {
      const orderId = snap.seats[idx]!.orderType.id;
      if (snap.kettles.find((k) => k.chaiId === orderId)?.cups === 0) {
        engine.brewChai(orderId);
        continue;
      }
      engine.selectChai(orderId);
      engine.tapSeat(idx);
      assert.equal(engine.getSnapshot().score - scoreBeforeRushServe, 20);
      break;
    }
  }

  // Advance 5.5s past Rush Hour -> deactivates cleanly
  for (let i = 0; i < 55; i += 1) {
    engine.update(100);
  }
  assert.equal(engine.getSnapshot().rushHourActive, false);
});

test("PostgresLeaderboardRepository issues parameterized queries cleanly", async () => {
  const calls: { sql: string; params: unknown[] }[] = [];
  const fakePool = {
    query: async (sql: string, params: unknown[] = []) => {
      calls.push({ sql, params });
      return {
        rows: [
          {
            rank: 1,
            username: "Raju",
            best_score: 40,
            best_wave: 2,
            total_served: 4,
            games_played: 1
          }
        ]
      };
    }
  };

  const repo = new PostgresLeaderboardRepository(
    () => fakePool as never,
    async () => {}
  );

  const profile = await repo.registerPlayer({
    username: "Raju",
    usernameKey: "raju"
  });
  assert.equal(profile.username, "Raju");
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].params, ["Raju", "raju"]);

  const lb = await repo.getLeaderboard(10, "raju");
  assert.equal(lb.entries.length, 1);
  assert.equal(lb.playerRank?.rank, 1);
});

test("MongoLeaderboardRepository registers players and computes leaderboard", async () => {
  const docs = new Map<string, Record<string, unknown>>();
  const fakeCollection = {
    findOneAndUpdate: async (
      filter: { usernameKey: string },
      update: {
        $set?: Record<string, unknown>;
        $setOnInsert?: Record<string, unknown>;
        $max?: Record<string, number>;
        $inc?: Record<string, number>;
      }
    ) => {
      const existing = docs.get(filter.usernameKey) ?? {
        ...(update.$setOnInsert ?? {})
      };
      Object.assign(existing, update.$set ?? {});
      if (update.$max) {
        for (const [k, v] of Object.entries(update.$max)) {
          existing[k] = Math.max(Number(existing[k] ?? 0), v);
        }
      }
      if (update.$inc) {
        for (const [k, v] of Object.entries(update.$inc)) {
          existing[k] = Number(existing[k] ?? 0) + v;
        }
      }
      docs.set(filter.usernameKey, existing);
      return existing;
    },
    find: () => ({
      sort: () => ({
        limit: () => ({
          toArray: async () =>
            Array.from(docs.values()).sort(
              (a, b) => Number(b.bestScore ?? 0) - Number(a.bestScore ?? 0)
            )
        })
      })
    }),
    findOne: async (filter: { usernameKey: string }) => docs.get(filter.usernameKey) ?? null,
    countDocuments: async () => 0
  };

  const repo = new MongoLeaderboardRepository(async () => fakeCollection as never);
  const reg = await repo.registerPlayer({ username: "Mohan", usernameKey: "mohan" });
  assert.equal(reg.username, "Mohan");

  const updated = await repo.recordGameResult({
    username: "Mohan",
    usernameKey: "mohan",
    score: 50,
    servedCount: 5,
    wave: 2,
    sessionId: SESSION_ID
  });
  assert.equal(updated.bestScore, 50);

  const lb = await repo.getLeaderboard(10, "mohan");
  assert.equal(lb.entries.length, 1);
  assert.equal(lb.playerRank?.rank, 1);
});
