import { NextResponse } from "next/server";
import { DatabaseNotConfiguredError, getPgPool } from "@/lib/db/connection";
import { handleApiError } from "@/lib/db/httpError";
import { getMongoDb } from "@/lib/db/MongoLeaderboardRepository";
import { detectDatabaseBackend } from "@/lib/db/repositoryFactory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<NextResponse> {
  const startedAt = Date.now();
  try {
    const backend = detectDatabaseBackend();
    if (!backend) {
      throw new DatabaseNotConfiguredError();
    }

    if (backend === "mongodb") {
      const db = await getMongoDb();
      await db.command({ ping: 1 });
    } else {
      const pool = getPgPool();
      await pool.query("SELECT 1;");
    }

    return NextResponse.json(
      {
        ok: true,
        backend,
        latencyMs: Date.now() - startedAt
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
