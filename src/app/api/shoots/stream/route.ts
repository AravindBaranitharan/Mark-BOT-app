import { NextResponse } from "next/server";

/** @deprecated Use GET /api/shoots + Ably channels (shoots:created, shoots:updated, etc.) instead */
export async function GET() {
  return NextResponse.json(
    { error: "Stream deprecated. Use GET /api/shoots and Ably for real-time updates." },
    { status: 410 },
  );
}
