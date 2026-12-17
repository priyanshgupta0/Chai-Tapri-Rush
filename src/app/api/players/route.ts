import { NextResponse } from "next/server";
import { enforceRateLimit, getClientIp } from "@/lib/db/gameGuard";
import { handleApiError } from "@/lib/db/httpError";
import { getLeaderboardRepository } from "@/lib/db/repositoryFactory";
import { validateUsername } from "@/lib/db/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<NextResponse> {
  try {
    const repository = getLeaderboardRepository();
    await enforceRateLimit("players", getClientIp(request), 10);
    const body = (await request.json()) as { username?: unknown };
    const validated = validateUsername(body?.username);
    const profile = await repository.registerPlayer(validated);
    return NextResponse.json({ ok: true, profile }, { status: 200 });
  } catch (error) {
    return handleApiError(error);
  }
}
