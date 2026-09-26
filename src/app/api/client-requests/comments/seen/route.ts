import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/db";
import { clientIdFilter, resolveRequestScope } from "../../_scope";

const seenSchema = z.object({
  reelIds: z.array(z.string().min(1)).min(1).max(100),
});

// Mark all client comments on the given reels as seen by staff.
export async function POST(request: NextRequest) {
  try {
    const resolved = await resolveRequestScope();
    if (resolved.response) return resolved.response;
    const scope = resolved.scope!;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON body" },
        { status: 400 },
      );
    }
    const parsed = seenSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Invalid request data" },
        { status: 400 },
      );
    }

    // Only reels of clients the caller can see are touched
    const result = await prisma.contentComment.updateMany({
      where: {
        reelId: { in: parsed.data.reelIds },
        isClientComment: true,
        staffSeenAt: null,
        reel: clientIdFilter(scope),
      },
      data: { staffSeenAt: new Date() },
    });

    return NextResponse.json({ success: true, data: { updated: result.count } });
  } catch (error) {
    logger.error("Mark client comments seen error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
