import { NextResponse } from "next/server";

/** @deprecated Use GET /api/attendance + Ably channels (attendance:all, attendance:date:*, attendance:user:*) instead */
export async function GET() {
  return NextResponse.json(
    { error: "Stream deprecated. Use GET /api/attendance and Ably for real-time updates." },
    { status: 410 },
  );
}
