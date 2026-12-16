import { MongoClient, type Collection, type Db } from "mongodb";
import { DatabaseNotConfiguredError } from "./connection";
import { readSanitizedEnv } from "./env";
import type {
  ILeaderboardRepository,
  LeaderboardEntry,
  LeaderboardSnapshot,
  PlayerProfile
} from "./LeaderboardRepository";
import type { ValidatedScorePayload, ValidatedUsername } from "./validation";

interface PlayerDocument {
  username: string;
  usernameKey: string;
  bestScore: number;
  bestWave: number;
  totalServed: number;
  gamesPlayed: number;
  createdAt: Date;
  updatedAt: Date;
}

declare global {
  var __chaiTapriMongoClientPromise: Promise<MongoClient> | undefined;
  var __chaiTapriMongoIndexPromise: Promise<void> | undefined;
}

function getMongoUri(): string | null {
  return readSanitizedEnv("MONGODB_URI", "MONGO_URL");
}

function getMongoDbName(): string {
  return readSanitizedEnv("MONGODB_DB") || "chai_tapri_rush";
}

export async function getMongoDb(): Promise<Db> {
  const uri = getMongoUri();
  if (!uri) {
    throw new DatabaseNotConfiguredError();
  }

  if (!globalThis.__chaiTapriMongoClientPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 5,
      family: 4,
      connectTimeoutMS: 8000,
      serverSelectionTimeoutMS: 8000
    });
    globalThis.__chaiTapriMongoClientPromise = client.connect().catch((err) => {
      globalThis.__chaiTapriMongoClientPromise = undefined;
      throw err;
    });
  }

  const client = await globalThis.__chaiTapriMongoClientPromise;
  return client.db(getMongoDbName());
}

async function getMongoCollection(): Promise<Collection<PlayerDocument>> {
  const db = await getMongoDb();
  const collection = db.collection<PlayerDocument>("tapri_players");

  if (!globalThis.__chaiTapriMongoIndexPromise) {
    globalThis.__chaiTapriMongoIndexPromise = (async () => {
      await collection.createIndex({ usernameKey: 1 }, { unique: true });
      await collection.createIndex({ bestScore: -1, updatedAt: 1 });
    })().catch((err) => {
      globalThis.__chaiTapriMongoIndexPromise = undefined;
      throw err;
    });
  }

  await globalThis.__chaiTapriMongoIndexPromise;
  return collection;
}

function mapDoc(doc: PlayerDocument): PlayerProfile {
  return {
    username: doc.username,
    bestScore: Number(doc.bestScore ?? 0),
    bestWave: Number(doc.bestWave ?? 1),
    totalServed: Number(doc.totalServed ?? 0),
    gamesPlayed: Number(doc.gamesPlayed ?? 0)
  };
}

/**
 * MongoDB Atlas implementation of ILeaderboardRepository (SRP / DIP).
 */
export class MongoLeaderboardRepository implements ILeaderboardRepository {
  private readonly getCollection: () => Promise<Collection<PlayerDocument>>;

  constructor(
    getCollection: () => Promise<Collection<PlayerDocument>> = getMongoCollection
  ) {
    this.getCollection = getCollection;
  }

  async registerPlayer(input: ValidatedUsername): Promise<PlayerProfile> {
    const col = await this.getCollection();
    const now = new Date();
    const result = await col.findOneAndUpdate(
      { usernameKey: input.usernameKey },
      {
        $set: {
          username: input.username,
          updatedAt: now
        },
        $setOnInsert: {
          usernameKey: input.usernameKey,
          bestScore: 0,
          bestWave: 1,
          totalServed: 0,
          gamesPlayed: 0,
          createdAt: now
        }
      },
      { upsert: true, returnDocument: "after" }
    );

    if (!result) {
      throw new Error("Failed to register player in MongoDB.");
    }
    return mapDoc(result);
  }

  async recordGameResult(input: ValidatedScorePayload): Promise<PlayerProfile> {
    const col = await this.getCollection();
    const now = new Date();
    const result = await col.findOneAndUpdate(
      { usernameKey: input.usernameKey },
      {
        $set: {
          username: input.username,
          updatedAt: now
        },
        $max: {
          bestScore: input.score,
          bestWave: input.wave
        },
        $inc: {
          totalServed: input.servedCount,
          gamesPlayed: 1
        },
        $setOnInsert: {
          usernameKey: input.usernameKey,
          createdAt: now
        }
      },
      { upsert: true, returnDocument: "after" }
    );

    if (!result) {
      throw new Error("Failed to record game result in MongoDB.");
    }
    return mapDoc(result);
  }

  async getLeaderboard(
    limit: number,
    currentUsernameKey?: string | null
  ): Promise<LeaderboardSnapshot> {
    const col = await this.getCollection();
    const safeLimit = Math.min(Math.max(limit, 1), 25);

    const topDocs = await col
      .find({})
      .sort({ bestScore: -1, updatedAt: 1 })
      .limit(safeLimit)
      .toArray();

    const entries: LeaderboardEntry[] = topDocs.map((doc, idx) => ({
      rank: idx + 1,
      ...mapDoc(doc)
    }));

    let playerRank: LeaderboardEntry | null = null;
    if (currentUsernameKey) {
      const me = await col.findOne({ usernameKey: currentUsernameKey });
      if (me) {
        const higherCount = await col.countDocuments({
          $or: [
            { bestScore: { $gt: me.bestScore } },
            { bestScore: me.bestScore, updatedAt: { $lt: me.updatedAt } }
          ]
        });
        playerRank = {
          rank: higherCount + 1,
          ...mapDoc(me)
        };
      }
    }

    return { entries, playerRank };
  }
}
