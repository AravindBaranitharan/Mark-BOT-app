import { NextResponse } from "next/server";

/** @deprecated Use GET /api/clients + Ably channels (clients:created, clients:updated, etc.) instead */
export async function GET() {
  return NextResponse.json(
    { error: "Stream deprecated. Use GET /api/clients and Ably for real-time updates." },
    { status: 410 },
  );
}
