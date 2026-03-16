import { NextResponse } from "next/server";

/** @deprecated Use GET /api/tasks + Ably channel tasks:user:{userId} instead */
export async function GET() {
  return NextResponse.json(
    { error: "Stream deprecated. Use GET /api/tasks and Ably channel tasks:user:{userId}." },
    { status: 410 },
  );
}
