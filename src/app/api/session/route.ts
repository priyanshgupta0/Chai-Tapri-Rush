import { NextResponse } from "next/server";
import { createGameSession, enforceRateLimit, getClientIp } from "@/lib/db/gameGuard";
import { handleApiError } from "@/lib/db/httpError";
import { validateUsername } from "@/lib/db/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Starts a single-use game session; the score submit must reference it.
 */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    await enforceRateLimit("session", getClientIp(request), 15);
    const body = (await request.json()) as { username?: unknown };
    const { usernameKey } = validateUsername(body?.username);
    const sessionId = await createGameSession(usernameKey);
    return NextResponse.json(
      { ok: true, sessionId },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
