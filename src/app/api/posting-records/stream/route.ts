import { NextResponse } from "next/server";

/** @deprecated Use GET /api/clients/[id]/posting-records or manager/designer endpoints + Ably (posting-records:client:* etc.) instead */
export async function GET() {
  return NextResponse.json(
    { error: "Stream deprecated. Use GET posting-records APIs and Ably for real-time updates." },
    { status: 410 },
  );
}
