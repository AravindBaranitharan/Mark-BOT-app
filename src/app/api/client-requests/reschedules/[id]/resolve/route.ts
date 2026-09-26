import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/db";
import { notifyClient } from "@/lib/notifications/notify";
import { canAccessClient, resolveRequestScope } from "../../../_scope";

const resolveSchema = z.object({
  decision: z.enum(["accepted", "declined"]),
  note: z.string().trim().max(1000).optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const resolved = await resolveRequestScope();
    if (resolved.response) return resolved.response;
    const scope = resolved.scope!;

    const { id } = await context.params;

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON body" },
        { status: 400 },
      );
    }
    const parsed = resolveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Invalid request data" },
        { status: 400 },
      );
    }
    const { decision, note } = parsed.data;

    const existing = await prisma.shootRescheduleRequest.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        clientId: true,
        originalDate: true,
        requestedDate: true,
        shoot: { select: { title: true } },
      },
    });
    // Same response for "missing" and "out of scope" so ids can't be probed
    if (!existing || !canAccessClient(scope, existing.clientId)) {
      return NextResponse.json(
        { success: false, error: "Request not found" },
        { status: 404 },
      );
    }
    if (existing.status !== "pending") {
      return NextResponse.json(
        { success: false, error: "This request has already been handled" },
        { status: 409 },
      );
    }

    // Guard against two staff members resolving at the same time
    const updated = await prisma.shootRescheduleRequest.updateMany({
      where: { id, status: "pending" },
      data: {
        status: decision,
        responseNote: note || null,
        resolvedAt: new Date(),
        resolvedById: scope.userId,
      },
    });
    if (updated.count === 0) {
      return NextResponse.json(
        { success: false, error: "This request has already been handled" },
        { status: 409 },
      );
    }

    // Accepting goes through the postpone route, which already notifies the
    // client's team; only a decline needs a client-facing notification here.
    if (decision === "declined") {
      try {
        const fmt = (d: Date) =>
          d.toLocaleDateString("en-GB", {
            day: "numeric",
            month: "short",
            year: "numeric",
            timeZone: "UTC",
          });
        await notifyClient(existing.clientId, {
          type: "CALENDAR_CHANGE",
          title: "Reschedule request declined",
          message: `Your request to move "${existing.shoot.title}" to ${fmt(existing.requestedDate)} was declined${note ? `: ${note}` : "."}`,
          link: "/client-portal/calendar",
        });
      } catch (err) {
        logger.error("Failed to notify client of declined reschedule:", err);
      }
    }

    return NextResponse.json({ success: true, data: { id, status: decision } });
  } catch (error) {
    logger.error("Resolve reschedule request error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
