import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { resolveRequestScope } from "../_scope";
import { getRequestCounts } from "../_counts";

// Lightweight pending count for the sidebar badge.
export async function GET() {
  try {
    const resolved = await resolveRequestScope();
    if (resolved.response) return resolved.response;

    const counts = await getRequestCounts(resolved.scope!);
    return NextResponse.json({
      success: true,
      data: {
        pending: counts.reschedules + counts.approvals + counts.comments,
        counts,
      },
    });
  } catch (error) {
    logger.error("Client requests count error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
