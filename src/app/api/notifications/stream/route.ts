import { NextResponse } from "next/server";

/** @deprecated Use GET /api/notifications + Ably channel notifications:user:{userId} instead */
export async function GET() {
  return NextResponse.json(
    { error: "Stream deprecated. Use GET /api/notifications and Ably for real-time updates." },
    { status: 410 },
  );
}
