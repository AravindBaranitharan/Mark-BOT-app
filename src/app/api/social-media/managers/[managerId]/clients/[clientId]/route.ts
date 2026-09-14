import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { hasPermission } from "@/lib/rbac/guard";
import { invalidateManagerClientsCache } from "@/lib/cache/manager-designer-clients";

type RouteContext = {
  params: Promise<{
    managerId: string;
    clientId: string;
  }>;
};

// DELETE: Remove client assignment from manager
export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { managerId, clientId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const assignment = await prisma.socialMediaManagerAssignment.findUnique({
      where: { clientId },
      include: {
        client: true,
        manager: true,
      },
    });

    if (!assignment) {
      return NextResponse.json(
        { success: false, error: "Assignment not found" },
        { status: 404 },
      );
    }

    if (assignment.managerId !== managerId) {
      return NextResponse.json(
        { success: false, error: "Assignment does not belong to this manager" },
        { status: 403 },
      );
    }

    // Only the assigned manager or Directors/PMs can remove the assignment
    const isDirectorOrPM = hasPermission(
      session.user.role,
      "ASSIGN_CLIENT_TO_SM_MANAGER",
    );
    if (!isDirectorOrPM && session.user.id !== managerId) {
      return NextResponse.json(
        {
          success: false,
          error: "You can only remove clients from your own list",
        },
        { status: 403 },
      );
    }

    await prisma.socialMediaManagerAssignment.delete({
      where: { clientId },
    });

    await invalidateManagerClientsCache(managerId);

    await createActivityLog({
      userId: session.user.id,
      action: "client_unassigned",
      entityType: "social_media_assignment",
      entityId: assignment.id,
      description: `Removed client "${assignment.client.name}" from ${assignment.manager.name || assignment.manager.email}`,
      metadata: {
        assignmentId: assignment.id,
        clientId,
        managerId,
      },
    });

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
