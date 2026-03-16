import { NextResponse } from "next/server";

/** @deprecated Use GET /api/deadlines + Ably channels (deadlines:*, deadlines:team:*) instead */
export async function GET() {
  return NextResponse.json(
    { error: "Stream deprecated. Use GET /api/deadlines and Ably for real-time updates." },
    { status: 410 },
  );
}
