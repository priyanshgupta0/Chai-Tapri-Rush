import { NextResponse } from "next/server";
import { DatabaseNotConfiguredError } from "./connection";
import { RateLimitError, ValidationError } from "./validation";

function classifyDatabaseError(error: unknown): {
  code: string;
  hint: string;
} {
  const name = error instanceof Error ? error.name : "";
  const msg = error instanceof Error ? error.message.toLowerCase() : "";

  if (
    name.includes("ServerSelection") ||
    name.includes("NetworkTimeout") ||
    msg.includes("timed out") ||
    msg.includes("etimedout") ||
    msg.includes("econnrefused")
  ) {
    return {
      code: "DB_NETWORK_TIMEOUT",
      hint: "MongoDB Atlas Network Access mein 0.0.0.0/0 allow karo (Vercel IPs ke liye)."
    };
  }

  if (
    msg.includes("authentication failed") ||
    msg.includes("bad auth") ||
    msg.includes("auth")
  ) {
    return {
      code: "DB_AUTH_FAILED",
      hint: "MONGODB_URI ka username/password check karo (special characters URL-encode karo)."
    };
  }

  if (name.includes("Parse") || msg.includes("invalid scheme") || msg.includes("uri")) {
    return {
      code: "DB_INVALID_URI",
      hint: "Vercel Env Var MONGODB_URI ka format check karo (quotes mat daalna)."
    };
  }

  return {
    code: "DB_ERROR",
    hint: "Server par DB connect karte waqt dikkat aayi."
  };
}

export function handleApiError(error: unknown): NextResponse {
  if (error instanceof ValidationError) {
    return NextResponse.json(
      { ok: false, code: "VALIDATION_ERROR", error: error.message },
      { status: 400 }
    );
  }

  if (error instanceof RateLimitError) {
    return NextResponse.json(
      { ok: false, code: "RATE_LIMITED", error: error.message },
      { status: 429, headers: { "Retry-After": "60" } }
    );
  }

  if (error instanceof SyntaxError) {
    return NextResponse.json(
      { ok: false, code: "VALIDATION_ERROR", error: "Invalid request body." },
      { status: 400 }
    );
  }

  if (error instanceof DatabaseNotConfiguredError) {
    return NextResponse.json(
      {
        ok: false,
        dbConfigured: false,
        code: "DB_NOT_CONFIGURED",
        error: "DB abhi connect nahi hai (.env.local ya Vercel mein MONGODB_URI ya POSTGRES_URL daalo)."
      },
      { status: 503 }
    );
  }

  const { code, hint } = classifyDatabaseError(error);
  console.error("[ChaiTapriAPI] Unexpected error:", code, error);
  return NextResponse.json(
    {
      ok: false,
      code,
      error: hint
    },
    { status: 500 }
  );
}
