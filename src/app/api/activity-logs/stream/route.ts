import { NextResponse } from "next/server";

/** @deprecated Use GET /api/activity-logs + Ably channels (activity-logs:new, activity-logs:team:*) instead */
export async function GET() {
  return NextResponse.json(
    { error: "Stream deprecated. Use GET /api/activity-logs and Ably for real-time updates." },
    { status: 410 },
  );
}
