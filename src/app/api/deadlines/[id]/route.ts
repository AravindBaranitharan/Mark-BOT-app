import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { invalidateDeadlineCache } from "@/lib/cache/deadlines";
import { SOCIAL_MEDIA_TEAM_ID } from "@/lib/constants/social-media";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

// PATCH /api/deadlines/[id] - Update a deadline
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userRole = session.user.role as UserRole;
    const { id } = await context.params;
    const body = await request.json();

    // Check if this is just an assignment update (assignedToId only)
    const isAssignmentOnly =
      Object.keys(body).length === 1 && body.hasOwnProperty("assignedToId");

    // Status-only update: assignee may update their own deadline (e.g. In progress / Completed on designing team)
    const isStatusOnlyUpdate =
      Object.keys(body).length === 1 && body.hasOwnProperty("status");

    const existingForAuth = await prisma.deadline.findUnique({
      where: { id },
      select: { assignedToId: true },
    });

    const isAssignee =
      existingForAuth?.assignedToId != null &&
      existingForAuth.assignedToId === session.user.id;

    // If it's just an assignment, allow any authenticated user (team members can assign deadlines)
    // If it's status-only and user is the assignee, allow (designing team members mark their own deadlines)
    // Otherwise, TEAM_MANAGER, DIRECTOR, PROJECT_MANAGER, or SMM team members can update deadlines
    if (!isAssignmentOnly && !(isStatusOnlyUpdate && isAssignee)) {
      const allowedRoles: UserRole[] = [
        UserRole.TEAM_MANAGER,
        UserRole.DIRECTOR,
        UserRole.PROJECT_MANAGER,
      ];
      const isAllowedRole = allowedRoles.includes(userRole);
      let isSmmMember = false;
      if (!isAllowedRole && SOCIAL_MEDIA_TEAM_ID) {
        const smmMembership = await prisma.teamMembership.findFirst({
          where: {
            teamId: SOCIAL_MEDIA_TEAM_ID,
            userId: session.user.id,
          },
        });
        isSmmMember = !!smmMembership;
      }
      if (!isAllowedRole && !isSmmMember) {
        return NextResponse.json(
          {
            success: false,
            error: "You do not have permission to update deadlines",
          },
          { status: 403 },
        );
      }
    }

    // Build update data: only allow known fields so Prisma never receives invalid/extra keys
    let updateData: Record<string, unknown>;
    if (isAssignmentOnly) {
      updateData = { assignedToId: body.assignedToId ?? null };
    } else {
      updateData = {};
      if (body.title !== undefined) {
        updateData.title =
          typeof body.title === "string" ? body.title.trim() : body.title;
      }
      if (body.description !== undefined) {
        updateData.description =
          body.description === "" || body.description === null
            ? null
            : body.description;
      }
      if (body.dueDate !== undefined) {
        const raw = body.dueDate;
        if (typeof raw === "string") {
          // Ensure full ISO format for Prisma/Postgres (date-only "YYYY-MM-DD" → midnight UTC)
          const normalized = raw.includes("T") ? raw : `${raw}T00:00:00.000Z`;
          updateData.dueDate = new Date(normalized);
        } else {
          updateData.dueDate = raw instanceof Date ? raw : new Date(raw);
        }
      }
      if (body.status !== undefined && typeof body.status === "string") {
        updateData.status = body.status.trim();
      }
    }

    // Get existing deadline for logging and notification purposes
    const existingDeadline = await prisma.deadline.findUnique({
      where: { id },
      include: {
        team: true,
        shoot: true,
        assignedTo: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        createdBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    const deadline = (await prisma.deadline.update({
      where: { id },
      data: updateData as Parameters<typeof prisma.deadline.update>[0]["data"],
      include: {
        shoot: {
          include: {
            client: true,
            team: true,
          },
        },
        client: true,
        team: true,
        assignedTo: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        createdBy: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    })) as any;

    // Log the activity
    if (existingDeadline) {
      await createActivityLog({
        userId: session.user.id,
        action: "updated",
        entityType: "deadline",
        entityId: id,
        description: `Updated deadline "${deadline.title}"`,
        metadata: {
          deadlineId: id,
          teamId: deadline.teamId,
        },
        oldValues: {
          title: existingDeadline.title,
          description: existingDeadline.description,
          type: existingDeadline.type,
          dueDate: existingDeadline.dueDate,
          status: existingDeadline.status,
          assignedToId: existingDeadline.assignedToId,
        },
        newValues: {
          title: deadline.title,
          description: deadline.description,
          type: deadline.type,
          dueDate: deadline.dueDate,
          status: deadline.status,
          assignedToId: deadline.assignedToId,
        },
        teamId: deadline.teamId,
      });
    }

    // Check if status changed
    const statusChanged =
      existingDeadline && existingDeadline.status !== deadline.status;

    // Check if assignee changed (reassignment)
    const assigneeChanged =
      existingDeadline &&
      existingDeadline.assignedToId !== deadline.assignedToId &&
      body.assignedToId !== undefined;

    // Create notifications if deadline was reassigned
    if (assigneeChanged && existingDeadline) {
      try {
        // Get the person doing the reassignment
        const reassigner = await prisma.user.findUnique({
          where: { id: session.user.id },
          select: { name: true, email: true },
        });
        const reassignerName =
          reassigner?.name || reassigner?.email?.split("@")[0] || "Someone";

        // Get new assignee name
        const newAssigneeName =
          deadline.assignedTo?.name ||
          deadline.assignedTo?.email?.split("@")[0] ||
          "a designer";

        // Notification for the new assignee (if different from reassigner)
        if (
          deadline.assignedToId &&
          deadline.assignedToId !== session.user.id
        ) {
          const notification = await prisma.notification.create({
            data: {
              userId: deadline.assignedToId,
              type: "TASK_ASSIGNED",
              title: "Deadline Assigned",
              message: `${reassignerName} assigned you a deadline: "${deadline.title}"${deadline.client ? ` for ${deadline.client.name}` : ""}${deadline.dueDate ? ` (Due: ${new Date(deadline.dueDate).toLocaleDateString()})` : ""}`,
            },
          });

          // Publish notification event for real-time updates
          const publishData = {
            notification: {
              ...notification,
              createdAt: notification.createdAt.toISOString(),
            },
            deadline: deadline,
          };
          await publish(
            `notifications:user:${deadline.assignedToId}`,
            publishData,
          );
        }

        // Notification for the creator (if they're different from reassigner and new assignee)
        if (
          deadline.createdById &&
          deadline.createdById !== session.user.id &&
          deadline.createdById !== deadline.assignedToId
        ) {
          const notification = await prisma.notification.create({
            data: {
              userId: deadline.createdById,
              type: "TASK_ASSIGNED",
              title: "Deadline Reassigned",
              message: `${reassignerName} reassigned your deadline "${deadline.title}" to ${newAssigneeName}${deadline.client ? ` for ${deadline.client.name}` : ""}`,
            },
          });

          // Publish notification event for real-time updates
          const publishData = {
            notification: {
              ...notification,
              createdAt: notification.createdAt.toISOString(),
            },
            deadline: deadline,
          };
          await publish(
            `notifications:user:${deadline.createdById}`,
            publishData,
          );
        }

        // Notification for the previous assignee (if they exist and are different from reassigner and new assignee)
        if (
          existingDeadline.assignedToId &&
          existingDeadline.assignedToId !== session.user.id &&
          existingDeadline.assignedToId !== deadline.assignedToId
        ) {
          const previousAssigneeName =
            existingDeadline.assignedTo?.name ||
            existingDeadline.assignedTo?.email?.split("@")[0] ||
            "a designer";

          const notification = await prisma.notification.create({
            data: {
              userId: existingDeadline.assignedToId,
              type: "TASK_ASSIGNED",
              title: "Deadline Reassigned",
              message: `${reassignerName} reassigned the deadline "${deadline.title}" from you to ${newAssigneeName}${deadline.client ? ` for ${deadline.client.name}` : ""}`,
            },
          });

          // Publish notification event for real-time updates
          const publishData = {
            notification: {
              ...notification,
              createdAt: notification.createdAt.toISOString(),
            },
            deadline: deadline,
          };
          await publish(
            `notifications:user:${existingDeadline.assignedToId}`,
            publishData,
          );
        }
      } catch (error) {
        logger.error(
          "Failed to create notifications for deadline reassignment:",
          error,
        );
        // Don't fail the request if notification creation fails
      }
    }

    // Serialize deadline to ensure all nested objects (like assignedTo) are included
    // Convert Prisma object to plain object for proper JSON serialization
    // This ensures the assignedTo object is properly included in SSE updates
    const serializedDeadline = {
      id: deadline.id,
      title: deadline.title,
      description: deadline.description || null,
      dueDate:
        deadline.dueDate instanceof Date
          ? deadline.dueDate.toISOString()
          : deadline.dueDate,
      type: deadline.type,
      status: deadline.status,
      createdAt:
        deadline.createdAt instanceof Date
          ? deadline.createdAt.toISOString()
          : deadline.createdAt,
      updatedAt:
        deadline.updatedAt instanceof Date
          ? deadline.updatedAt.toISOString()
          : deadline.updatedAt,
      shootId: deadline.shootId || null,
      teamId: deadline.teamId,
      clientId: deadline.clientId || null,
      assignedToId: deadline.assignedToId || null,
      createdById: deadline.createdById,
      // Ensure assignedTo is properly serialized - this is critical for calendar updates
      assignedTo:
        deadline.assignedTo && deadline.assignedTo.id
          ? {
              id: deadline.assignedTo.id,
              name:
                deadline.assignedTo.name ||
                deadline.assignedTo.email?.split("@")[0] ||
                "Unknown",
              email: deadline.assignedTo.email || "",
            }
          : null,
      createdBy: deadline.createdBy
        ? {
            id: deadline.createdBy.id,
            name:
              deadline.createdBy.name ||
              deadline.createdBy.email?.split("@")[0] ||
              "Unknown",
            email: deadline.createdBy.email || "",
          }
        : null,
      client: deadline.client
        ? {
            id: deadline.client.id,
            name: deadline.client.name,
          }
        : null,
      team: deadline.team
        ? {
            id: deadline.team.id,
            name: deadline.team.name,
          }
        : null,
      shoot: deadline.shoot
        ? {
            id: deadline.shoot.id,
            title: deadline.shoot.title,
          }
        : null,
    };

    // Publish deadline update event
    await publish("deadlines:updated", {
      action: "updated",
      deadline: serializedDeadline,
    });

    // Also publish status change event if status changed
    if (statusChanged) {
      await publish("deadlines:status-changed", {
        action: "status-changed",
        deadline: serializedDeadline,
      });
    }

    // Also publish to team-specific channel
    await publish(`deadlines:team:${deadline.teamId}`, {
      action: statusChanged ? "status-changed" : "updated",
      deadline: serializedDeadline,
    });

    await invalidateDeadlineCache(deadline.teamId);

    return NextResponse.json({
      success: true,
      data: deadline,
      message: "Deadline updated successfully",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    const cause = error instanceof Error ? error.cause : undefined;
    logger.error("Update deadline error:", message, cause ?? error);
    return NextResponse.json(
      {
        success: false,
        error: "Internal server error",
        ...(process.env.NODE_ENV === "development" && { detail: message }),
      },
      { status: 500 },
    );
  }
}

// DELETE /api/deadlines/[id] - Delete a deadline
export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userRole = session.user.role as UserRole;

    // TEAM_MANAGER, DIRECTOR, PROJECT_MANAGER, or SMM team members can delete deadlines
    const allowedRoles: UserRole[] = [
      UserRole.TEAM_MANAGER,
      UserRole.DIRECTOR,
      UserRole.PROJECT_MANAGER,
    ];
    const isAllowedRole = allowedRoles.includes(userRole);
    let isSmmMember = false;
    if (!isAllowedRole && SOCIAL_MEDIA_TEAM_ID) {
      const smmMembership = await prisma.teamMembership.findFirst({
        where: {
          teamId: SOCIAL_MEDIA_TEAM_ID,
          userId: session.user.id,
        },
      });
      isSmmMember = !!smmMembership;
    }
    if (!isAllowedRole && !isSmmMember) {
      return NextResponse.json(
        {
          success: false,
          error: "You do not have permission to delete deadlines",
        },
        { status: 403 },
      );
    }

    const { id } = await context.params;

    // Get deadline info before deletion for logging
    const deadline = await prisma.deadline.findUnique({
      where: { id },
      include: { team: true, shoot: true },
    });

    await prisma.deadline.delete({
      where: { id },
    });

    // Log the activity
    if (deadline) {
      await createActivityLog({
        userId: session.user.id,
        action: "deleted",
        entityType: "deadline",
        entityId: id,
        description: `Deleted deadline "${deadline.title}"`,
        metadata: {
          deadlineId: id,
          title: deadline.title,
          teamId: deadline.teamId,
        },
        oldValues: {
          title: deadline.title,
          description: deadline.description,
          type: deadline.type,
          dueDate: deadline.dueDate,
          status: deadline.status,
        },
        teamId: deadline.teamId,
      });
    }

    // Publish deadline deletion event
    await publish("deadlines:deleted", {
      action: "deleted",
      deadlineId: id,
      teamId: deadline?.teamId,
    });

    // Also publish to team-specific channel
    if (deadline?.teamId) {
      await publish(`deadlines:team:${deadline.teamId}`, {
        action: "deleted",
        deadlineId: id,
        teamId: deadline.teamId,
      });
    }

    await invalidateDeadlineCache(deadline?.teamId ?? undefined);

    return NextResponse.json({
      success: true,
      message: "Deadline deleted successfully",
    });
  } catch (error) {
    logger.error("Delete deadline error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
