import { NextResponse } from "next/server";

/** @deprecated Use GET /api/teams/[id] + Ably channel teams:{teamId} instead */
export async function GET() {
  return NextResponse.json(
    { error: "Stream deprecated. Use GET /api/teams/[id] and Ably channel teams:{teamId}." },
    { status: 410 },
  );
}
