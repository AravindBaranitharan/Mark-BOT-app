import { NextResponse } from "next/server";

/** @deprecated Use GET /api/daily-todos + Ably channel todos:team:{teamId} instead */
export async function GET() {
  return NextResponse.json(
    { error: "Stream deprecated. Use GET /api/daily-todos and Ably channel todos:team:{teamId}." },
    { status: 410 },
  );
}
