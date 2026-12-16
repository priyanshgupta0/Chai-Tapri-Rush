import { NextResponse } from "next/server";
import { DatabaseNotConfiguredError } from "./connection";
import { ValidationError } from "./validation";

export function handleApiError(error: unknown): NextResponse {
  if (error instanceof ValidationError) {
    return NextResponse.json(
      { ok: false, error: error.message },
      { status: 400 }
    );
  }

  if (error instanceof DatabaseNotConfiguredError) {
    return NextResponse.json(
      {
        ok: false,
        dbConfigured: false,
        error: "DB abhi connect nahi hai (.env.local ya Vercel mein MONGODB_URI ya POSTGRES_URL daalo)."
      },
      { status: 503 }
    );
  }

  console.error("[ChaiTapriAPI] Unexpected error:", error);
  return NextResponse.json(
    { ok: false, error: "Server par kuch dikkat aayi, thodi der baad try karo." },
    { status: 500 }
  );
}
