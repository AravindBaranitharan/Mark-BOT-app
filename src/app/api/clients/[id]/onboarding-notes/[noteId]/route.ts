import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { canAccessClientData } from "@/lib/case-sheet/access";
import { updateOnboardingNoteSchema, ymdToDate } from "@/lib/onboarding-notes/constants";
import { serializeOnboardingNotes } from "@/lib/onboarding-notes/serialize";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string; noteId: string }> };

/** Shared gate for PATCH and DELETE: UPDATE_CLIENT plus access to the client. */
async function authorize(clientId: string) {
  const session = await auth();
  if (!session?.user?.id) {
    return {
      error: NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 }),
    };
  }
  if (!hasPermission(session.user.role, "UPDATE_CLIENT")) {
    return {
      error: NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 },
      ),
    };
  }
  const client = await canAccessClientData(session.user.id, session.user.role, clientId);
  if (!client) {
    return {
      error: NextResponse.json({ success: false, error: "Client not found" }, { status: 404 }),
    };
  }
  return { userId: session.user.id, client };
}

// PATCH: edit the meeting date and/or notes of one entry
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId, noteId } = await context.params;
    const access = await authorize(clientId);
    if ("error" in access) return access.error;

    const parsed = updateOnboardingNoteSchema.safeParse(
      await request.json().catch(() => undefined),
    );
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Validation failed",
          details: parsed.error.issues.map((issue) => ({
            field: issue.path.join("."),
            message: issue.message,
          })),
        },
        { status: 400 },
      );
    }

    // The clientId in the filter stops a note id from another client being edited here
    const existing = await prisma.clientOnboardingNote.findFirst({
      where: { id: noteId, clientId },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Onboarding note not found" },
        { status: 404 },
      );
    }

    const updated = await prisma.clientOnboardingNote.update({
      where: { id: noteId },
      data: {
        ...(parsed.data.meetingDate !== undefined && {
          meetingDate: ymdToDate(parsed.data.meetingDate),
        }),
        ...(parsed.data.notes !== undefined && { notes: parsed.data.notes }),
        updatedById: access.userId,
      },
    });

    await createActivityLog({
      userId: access.userId,
      action: "updated",
      entityType: "client",
      entityId: clientId,
      description: `Updated onboarding meeting notes for "${access.client.name}"`,
      metadata: { clientId, onboardingNoteId: noteId },
    });

    const [dto] = await serializeOnboardingNotes([updated]);
    return NextResponse.json({ success: true, data: dto });
  } catch (error) {
    logger.error("Update onboarding note error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to update onboarding note" },
      { status: 500 },
    );
  }
}

// DELETE: remove one entry
export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId, noteId } = await context.params;
    const access = await authorize(clientId);
    if ("error" in access) return access.error;

    const existing = await prisma.clientOnboardingNote.findFirst({
      where: { id: noteId, clientId },
      select: { id: true },
    });
    if (!existing) {
      return NextResponse.json(
        { success: false, error: "Onboarding note not found" },
        { status: 404 },
      );
    }

    await prisma.clientOnboardingNote.delete({ where: { id: noteId } });

    await createActivityLog({
      userId: access.userId,
      action: "deleted",
      entityType: "client",
      entityId: clientId,
      description: `Deleted onboarding meeting notes for "${access.client.name}"`,
      metadata: { clientId, onboardingNoteId: noteId },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error("Delete onboarding note error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to delete onboarding note" },
      { status: 500 },
    );
  }
}
