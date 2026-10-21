import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { canAccessClientData } from "@/lib/case-sheet/access";
import {
  createOnboardingNoteSchema,
  dateToYmd,
  ymdToDate,
} from "@/lib/onboarding-notes/constants";
import { serializeOnboardingNotes } from "@/lib/onboarding-notes/serialize";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

// GET: the client's onboarding meeting notes, newest meeting first.
// Same read rule as the sales case sheet: VIEW_CLIENTS and access to the client.
export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId } = await context.params;
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (!hasPermission(session.user.role, "VIEW_CLIENTS")) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 },
      );
    }
    const client = await canAccessClientData(session.user.id, session.user.role, clientId);
    if (!client) {
      return NextResponse.json({ success: false, error: "Client not found" }, { status: 404 });
    }

    const rows = await prisma.clientOnboardingNote.findMany({
      where: { clientId },
      orderBy: [{ meetingDate: "desc" }, { createdAt: "desc" }],
      take: 200,
    });

    return NextResponse.json({ success: true, data: await serializeOnboardingNotes(rows) });
  } catch (error) {
    logger.error("Get onboarding notes error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch onboarding notes" },
      { status: 500 },
    );
  }
}

// POST: add an onboarding meeting note. Same write rule as the case sheet: UPDATE_CLIENT.
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId } = await context.params;
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (!hasPermission(session.user.role, "UPDATE_CLIENT")) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 },
      );
    }
    const client = await canAccessClientData(session.user.id, session.user.role, clientId);
    if (!client) {
      return NextResponse.json({ success: false, error: "Client not found" }, { status: 404 });
    }

    const parsed = createOnboardingNoteSchema.safeParse(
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

    const created = await prisma.clientOnboardingNote.create({
      data: {
        clientId,
        meetingDate: ymdToDate(parsed.data.meetingDate),
        notes: parsed.data.notes,
        createdById: session.user.id,
        updatedById: session.user.id,
        organizationId: client.organizationId,
      },
    });

    // The notes themselves hold client business details, so only the date is logged.
    await createActivityLog({
      userId: session.user.id,
      action: "created",
      entityType: "client",
      entityId: clientId,
      description: `Added onboarding meeting notes for "${client.name}" (${dateToYmd(created.meetingDate)})`,
      metadata: { clientId, onboardingNoteId: created.id },
    });

    const [dto] = await serializeOnboardingNotes([created]);
    return NextResponse.json({ success: true, data: dto }, { status: 201 });
  } catch (error) {
    logger.error("Create onboarding note error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to save onboarding note" },
      { status: 500 },
    );
  }
}
