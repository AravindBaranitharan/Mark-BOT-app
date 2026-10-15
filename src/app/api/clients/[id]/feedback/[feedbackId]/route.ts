import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { recordResponseSchema } from "@/lib/client-feedback/constants";
import { requireFeedbackAccess } from "@/lib/client-feedback/access";

type RouteContext = { params: Promise<{ id: string; feedbackId: string }> };

// PATCH - record how the client responded to something that was shared with them
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId, feedbackId } = await context.params;
    const access = await requireFeedbackAccess(clientId);
    if ("error" in access) return access.error;
    const { ctx } = access;

    const parsed = recordResponseSchema.safeParse(await request.json().catch(() => undefined));
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Invalid input data", details: parsed.error.issues },
        { status: 400 },
      );
    }
    const data = parsed.data;

    const existing = await prisma.clientFeedback.findFirst({
      where: { id: feedbackId, clientId },
    });
    if (!existing) {
      return NextResponse.json({ success: false, error: "Feedback record not found" }, { status: 404 });
    }

    // Setting it back to pending clears the answer; otherwise the answer is stamped with a date
    const respondedAt = data.response === "pending" ? null : (data.respondedAt ?? new Date());
    if (respondedAt && existing.sharedAt && respondedAt < existing.sharedAt) {
      return NextResponse.json(
        { success: false, error: "The response can't be dated before it was shared" },
        { status: 400 },
      );
    }

    const updated = await prisma.clientFeedback.update({
      where: { id: feedbackId },
      data: {
        response: data.response,
        respondedAt,
        ...(data.notes !== undefined && { notes: data.notes?.trim() || null }),
        recordedById: ctx.userId,
      },
    });

    await createActivityLog({
      userId: ctx.userId,
      action: "updated",
      entityType: "client_feedback",
      entityId: updated.id,
      description: `Recorded client response: ${updated.response.replace(/_/g, " ")}`,
      metadata: { clientId, subjectType: updated.subjectType, subjectId: updated.subjectId },
      oldValues: { response: existing.response },
      newValues: { response: updated.response },
    });

    const ids = [updated.sharedById, updated.recordedById].filter((v): v is string => !!v);
    const users = ids.length
      ? await prisma.user.findMany({
          where: { id: { in: ids } },
          select: { id: true, name: true, email: true },
        })
      : [];
    const byId = new Map(users.map((u) => [u.id, u]));
    const { sharedById, recordedById, ...row } = updated;

    return NextResponse.json({
      success: true,
      data: {
        ...row,
        sharedBy: sharedById ? (byId.get(sharedById) ?? null) : null,
        recordedBy: recordedById ? (byId.get(recordedById) ?? null) : null,
      },
    });
  } catch (error) {
    logger.error("Record client feedback response error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
