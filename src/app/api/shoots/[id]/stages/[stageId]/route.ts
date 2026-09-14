import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { invalidateShootCache } from "@/lib/cache/shoots";

type StageStatus = "not_started" | "in_progress" | "completed" | "blocked";

const STAGE_STATUS_VALUES: readonly StageStatus[] = [
  "not_started",
  "in_progress",
  "completed",
  "blocked",
] as const;

const STATUS_LABELS: Record<StageStatus, string> = {
  not_started: "Not Started",
  in_progress: "In Progress",
  completed: "Completed",
  blocked: "Blocked",
};

const STAGE_LABELS: Record<
  string,
  {
    label: string;
  }
> = {
  topics_planning: { label: "Topics Planning" },
  client_approval_topics: { label: "Topics Approval" },
  script_writing: { label: "Script Writing" },
  client_approval_script: { label: "Script Approval" },
  shooting: { label: "Shoot" },
  editing: { label: "Editing" },
  delivery: { label: "Delivery" },
};

const toTitleCase = (value: string) =>
  value
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

const resolveStageLabel = (stageKey: string) =>
  STAGE_LABELS[stageKey]?.label || toTitleCase(stageKey);

const isAllowedStatus = (value: unknown): value is StageStatus =>
  typeof value === "string" &&
  STAGE_STATUS_VALUES.includes(value as StageStatus);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string; stageId: string }> }
) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const userRole = session.user.role;
    if (!hasPermission(userRole, "UPDATE_SHOOT")) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 }
      );
    }

    const { id: shootId, stageId } = await context.params;
    const body = await request.json();
    const { status } = body as { status?: string };

    if (!isAllowedStatus(status)) {
      return NextResponse.json(
        { success: false, error: "Invalid stage status" },
        { status: 400 }
      );
    }

    const existingStage = await prisma.shootStage.findUnique({
      where: { id: stageId },
      include: {
        assignedTo: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        shoot: {
          select: {
            id: true,
            title: true,
            teamId: true,
            clientId: true,
            client: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
    });

    if (!existingStage || existingStage.shootId !== shootId) {
      return NextResponse.json(
        { success: false, error: "Stage not found for this shoot" },
        { status: 404 }
      );
    }

    if (userRole === "TEAM_MANAGER" && existingStage.shoot?.teamId) {
      // For TEAM_MANAGER, check if they are a member of the team
      // (regardless of the TeamMembership.role, since their user role is already TEAM_MANAGER)
      const membership = await prisma.teamMembership.findFirst({
        where: {
          userId: session.user.id,
          teamId: existingStage.shoot.teamId,
        },
      });

      if (!membership) {
        return NextResponse.json(
          {
            success: false,
            error: "You can only update stages for your teams",
          },
          { status: 403 }
        );
      }
    }

    // Ensure only one stage is marked as in-progress
    if (status === "in_progress") {
      await prisma.shootStage.updateMany({
        where: {
          shootId,
          id: {
            not: stageId,
          },
          status: "in_progress",
        },
        data: {
          status: "not_started",
          completedAt: null,
        },
      });
    }

    const updateData: {
      status: StageStatus;
      completedAt: Date | null;
    } = {
      status,
      completedAt: status === "completed" ? new Date() : null,
    };

    const updatedStage = await prisma.shootStage.update({
      where: { id: stageId },
      data: updateData,
      include: {
        assignedTo: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    const stages = await prisma.shootStage.findMany({
      where: { shootId },
      include: {
        assignedTo: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: {
        dueDate: "asc",
      },
    });

    const stageLabel = resolveStageLabel(updatedStage.stage);
    const shootTitle = existingStage.shoot?.title || "Shoot";
    const actorName = session.user.name || "A team member";

    await createActivityLog({
      userId: session.user.id,
      action: "updated",
      entityType: "shoot_stage",
      entityId: stageId,
      description: `${actorName} marked ${stageLabel} as ${STATUS_LABELS[
        status
      ].toLowerCase()} for shoot "${shootTitle}"`,
      metadata: {
        shootId,
        stageId,
        stage: updatedStage.stage,
        status: updatedStage.status,
        teamId: existingStage.shoot?.teamId,
        clientId: existingStage.shoot?.clientId,
      },
      oldValues: {
        status: existingStage.status,
        completedAt: existingStage.completedAt,
      },
      newValues: {
        status: updatedStage.status,
        completedAt: updatedStage.completedAt,
      },
      teamId: existingStage.shoot?.teamId || undefined,
    });

    await invalidateShootCache(undefined, shootId);
    try {
      await publish(`shoots:${shootId}`, {
        type: "stages_updated",
        shootId,
        stage: updatedStage,
        stages,
      });
    } catch (e) {
      // Non-fatal
    }

    return NextResponse.json({
      success: true,
      data: {
        stage: updatedStage,
        stages,
      },
      message: "Stage status updated successfully",
    });
  } catch (error) {
    logger.error("Stage update error:", error);
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Failed to update stage status",
      },
      { status: 500 }
    );
  }
}
