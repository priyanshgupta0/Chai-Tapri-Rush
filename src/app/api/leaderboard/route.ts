import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/db/httpError";
import { getLeaderboardRepository } from "@/lib/db/repositoryFactory";
import { validateScorePayload, validateUsername } from "@/lib/db/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<NextResponse> {
  try {
    const repository = getLeaderboardRepository();
    const { searchParams } = new URL(request.url);
    const rawLimit = Number.parseInt(searchParams.get("limit") || "10", 10);
    const limit = Number.isFinite(rawLimit) ? rawLimit : 10;

    const rawUsername = searchParams.get("username");
    let usernameKey: string | null = null;
    if (rawUsername && rawUsername.trim().length >= 2) {
      try {
        usernameKey = validateUsername(rawUsername).usernameKey;
      } catch {
        usernameKey = null;
      }
    }

    const leaderboard = await repository.getLeaderboard(limit, usernameKey);
    return NextResponse.json(
      { ok: true, ...leaderboard },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" }
      }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const repository = getLeaderboardRepository();
    const body: unknown = await request.json();
    const validated = validateScorePayload(body);
    const profile = await repository.recordGameResult(validated);
    const leaderboard = await repository.getLeaderboard(10, validated.usernameKey);

    return NextResponse.json(
      { ok: true, profile, leaderboard },
      { status: 200 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
