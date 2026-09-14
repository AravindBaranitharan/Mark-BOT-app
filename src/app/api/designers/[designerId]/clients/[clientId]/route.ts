import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { hasPermission } from "@/lib/rbac/guard";
import { invalidateDesignerClientsCache } from "@/lib/cache/manager-designer-clients";

type RouteContext = {
  params: Promise<{
    designerId: string;
    clientId: string;
  }>;
};

// DELETE: Remove client assignment from designer
export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { designerId, clientId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const assignment = await prisma.designerAssignment.findUnique({
      where: { clientId },
      include: {
        client: true,
        designer: true,
      },
    });

    if (!assignment) {
      return NextResponse.json(
        { success: false, error: "Assignment not found" },
        { status: 404 },
      );
    }

    if (assignment.designerId !== designerId) {
      return NextResponse.json(
        {
          success: false,
          error: "Assignment does not belong to this designer",
        },
        { status: 403 },
      );
    }

    // Only the assigned designer or Directors/PMs can remove the assignment
    const isDirectorOrPM = hasPermission(
      session.user.role,
      "ASSIGN_CLIENT_TO_DESIGNER",
    );
    if (!isDirectorOrPM && session.user.id !== designerId) {
      return NextResponse.json(
        {
          success: false,
          error: "You can only remove clients from your own list",
        },
        { status: 403 },
      );
    }

    await prisma.designerAssignment.delete({
      where: { clientId },
    });

    await createActivityLog({
      userId: session.user.id,
      action: "client_unassigned",
      entityType: "designer_assignment",
      entityId: assignment.id,
      description: `Removed client "${assignment.client.name}" from ${assignment.designer.name || assignment.designer.email}`,
      metadata: {
        assignmentId: assignment.id,
        clientId,
        designerId,
      },
    });

    await invalidateDesignerClientsCache(designerId);

    return NextResponse.json({
      success: true,
      message: "Client unassigned successfully",
    });
  } catch (error) {
    logger.error("Unassign client error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
