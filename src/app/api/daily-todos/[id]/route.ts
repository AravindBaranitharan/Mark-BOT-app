import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { format } from "date-fns";
import { publish } from "@/lib/pubsub";
import { hasPermission, requirePermissionOrOwner } from "@/lib/rbac/guard";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

// PATCH /api/daily-todos/[id] - Update a daily todo
export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const body = await request.json();
    const { title, description, status, assignedToId, date } = body;
    const userRole = session.user.role as UserRole;
    const userId = session.user.id;

    // Get existing todo for logging and permission checks
    const existingTodo = await prisma.dailyTodo.findUnique({
      where: { id },
      include: {
        team: true,
        assignedTo: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!existingTodo) {
      return NextResponse.json(
        { success: false, error: "Todo not found" },
        { status: 404 },
      );
    }

    // RBAC base gate: DIRECTOR/PROJECT_MANAGER/TEAM_MANAGER can edit any
    // todo; everyone else may only edit their own (see canEditOwnResource's
    // UPDATE_TODO carve-out in src/lib/rbac/config.ts). Previously only
    // TEAM_MEMBER was checked here at all, so e.g. ACCOUNTANT/CLIENT could
    // edit any todo's fields — closed as part of this fix.
    const basePermError = requirePermissionOrOwner(
      userRole,
      "UPDATE_TODO",
      existingTodo.assignedToId,
      userId,
    );
    if (basePermError) return basePermError;

    // TEAM_MEMBER (editing their own todo) cannot change assignment or date —
    // those remain manager-only actions, enforced separately below.
    if (userRole === UserRole.TEAM_MEMBER) {
      // TEAM_MEMBER cannot change assignment
      if (
        assignedToId !== undefined &&
        assignedToId !== existingTodo.assignedToId
      ) {
        return NextResponse.json(
          { success: false, error: "You cannot change todo assignment" },
          { status: 403 },
        );
      }

      // TEAM_MEMBER cannot change date
      if (date !== undefined && date !== existingTodo.date.toISOString()) {
        return NextResponse.json(
          { success: false, error: "You cannot change todo date" },
          { status: 403 },
        );
      }
    }

    // Not-completed tasks: no reassignment (use "Assign to someone else" to create a new task) and no status change
    if (existingTodo.status === "not_completed") {
      if (
        assignedToId !== undefined &&
        assignedToId !== existingTodo.assignedToId
      ) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Cannot reassign a not-completed task. Use 'Assign to someone else' to create a new task for another person.",
          },
          { status: 400 },
        );
      }
      if (status !== undefined && status !== "not_completed") {
        return NextResponse.json(
          {
            success: false,
            error:
              "Once a task is marked Not Completed, the status cannot be changed.",
          },
          { status: 400 },
        );
      }
    }

    // Only TEAM_MANAGER, DIRECTOR, and PROJECT_MANAGER can assign todos (for non-not_completed tasks)
    if (
      assignedToId !== undefined &&
      assignedToId !== existingTodo.assignedToId
    ) {
      if (!hasPermission(userRole, "ASSIGN_TODO")) {
        return NextResponse.json(
          {
            success: false,
            error: "You do not have permission to assign todos",
          },
          { status: 403 },
        );
      }
    }

    const updateData: any = {};

    if (title !== undefined) updateData.title = title;
    if (description !== undefined) updateData.description = description;
    if (status !== undefined) updateData.status = status;
    if (assignedToId !== undefined) updateData.assignedToId = assignedToId;
    if (date !== undefined) updateData.date = new Date(date);

    const dailyTodo = await prisma.dailyTodo.update({
      where: { id },
      data: updateData,
      include: {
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
        shootStage: {
          include: {
            shoot: {
              include: {
                client: true,
              },
            },
          },
        },
      },
    });

    // Create notification if todo was updated and assigned to someone (different from updater)
    // Only notify if significant changes were made (not just status updates by the assignee themselves)
    const shouldNotify =
      dailyTodo.assignedToId &&
      dailyTodo.assignedToId !== session.user.id &&
      (title !== undefined ||
        description !== undefined ||
        assignedToId !== undefined ||
        date !== undefined ||
        (status !== undefined &&
          status !== existingTodo.status &&
          session.user.id !== dailyTodo.assignedToId));

    if (shouldNotify) {
      try {
        // Get updater's name for the notification
        const updater = await prisma.user.findUnique({
          where: { id: session.user.id },
          select: { name: true, email: true },
        });
        const updaterName =
          updater?.name || updater?.email?.split("@")[0] || "Someone";
        const taskDate = format(new Date(dailyTodo.date), "MMM dd, yyyy");

        const oldAssigneeName =
          existingTodo.assignedTo?.name ||
          existingTodo.assignedTo?.email?.split("@")[0] ||
          "previous assignee";

        let notificationMessage = "";
        const notificationTitle = "Task Updated";
        if (
          assignedToId !== undefined &&
          assignedToId !== existingTodo.assignedToId
        ) {
          // Task was reassigned (not_completed tasks cannot be reassigned via PATCH)
          notificationMessage = `${updaterName} reassigned you a task: "${dailyTodo.title}"${taskDate ? ` (Due: ${taskDate})` : ""}`;
        } else if (
          title !== undefined ||
          description !== undefined ||
          date !== undefined
        ) {
          // Task details were updated
          notificationMessage = `${updaterName} updated a task assigned to you: "${dailyTodo.title}"${taskDate ? ` (Due: ${taskDate})` : ""}`;
        } else if (status !== undefined && status !== existingTodo.status) {
          // Status was changed (by someone other than the assignee)
          notificationMessage = `${updaterName} changed the status of your task: "${dailyTodo.title}" to ${status}${taskDate ? ` (Due: ${taskDate})` : ""}`;
        }

        if (notificationMessage) {
          const notification = await prisma.notification.create({
            data: {
              userId: dailyTodo.assignedToId,
              type: "TASK_ASSIGNED",
              title: notificationTitle,
              message: notificationMessage,
            },
          });

          console.log(
            `[Daily Todos API] Created update notification for user ${dailyTodo.assignedToId}:`,
            notification.id,
          );

          // Publish notification event for real-time updates
          const publishData = {
            notification: {
              ...notification,
              createdAt: notification.createdAt.toISOString(),
            },
            todo: dailyTodo,
          };
          await publish(
            `notifications:user:${dailyTodo.assignedToId}`,
            publishData,
          );
          console.log(
            `[Daily Todos API] Published update notification event to notifications:user:${dailyTodo.assignedToId}`,
          );
        }
      } catch (error) {
        logger.error(
          "[Daily Todos API] Failed to create update notification:",
          error,
        );
      }
    }

    // Log the activity with contextual description
    if (existingTodo) {
      // Get assigned user info for better description
      const oldAssignedTo = existingTodo.assignedTo
        ? existingTodo.assignedTo.name ||
          existingTodo.assignedTo.email.split("@")[0]
        : "Unassigned";
      const newAssignedTo = dailyTodo.assignedTo
        ? dailyTodo.assignedTo.name || dailyTodo.assignedTo.email.split("@")[0]
        : "Unassigned";
      const taskDate = format(new Date(dailyTodo.date), "MMM dd, yyyy");

      let description = "";
      if (status !== undefined && status !== existingTodo.status) {
        description = `Task "${dailyTodo.title}" status changed from ${existingTodo.status} to ${status} for ${taskDate}`;
      } else if (dailyTodo.assignedToId !== existingTodo.assignedToId) {
        description = `Task "${dailyTodo.title}" reassigned from ${oldAssignedTo} to ${newAssignedTo} for ${taskDate}`;
      } else {
        description = `Task "${dailyTodo.title}" updated for ${taskDate}`;
      }

      await createActivityLog({
        userId: session.user.id,
        action:
          status !== undefined && status !== existingTodo.status
            ? "status_changed"
            : "updated",
        entityType: "todo",
        entityId: id,
        description,
        metadata: {
          todoId: id,
          title: dailyTodo.title,
          teamId: dailyTodo.teamId,
          date: dailyTodo.date,
        },
        oldValues: {
          title: existingTodo.title,
          description: existingTodo.description,
          status: existingTodo.status,
          assignedToId: existingTodo.assignedToId,
          date: existingTodo.date,
        },
        newValues: {
          title: dailyTodo.title,
          description: dailyTodo.description,
          status: dailyTodo.status,
          assignedToId: dailyTodo.assignedToId,
          date: dailyTodo.date,
        },
        teamId: dailyTodo.teamId,
      });
    }

    // Publish to Redis for SSE (for real-time updates)
    try {
      await publish("todos:updated", {
        todo: dailyTodo,
        userId: session.user.id,
      });
      await publish(`todos:team:${dailyTodo.teamId}`, {
        todo: dailyTodo,
        userId: session.user.id,
      });
      if (dailyTodo.assignedToId) {
        await publish(`todos:user:${dailyTodo.assignedToId}`, {
          todo: dailyTodo,
          userId: session.user.id,
        });
      }
      console.log(`[Daily Todos API] Published todo update to SSE channels`);
    } catch (error) {
      logger.error("Failed to publish todo update:", error);
    }

    return NextResponse.json({
      success: true,
      data: dailyTodo,
      message: "Daily todo updated successfully",
    });
  } catch (error) {
    logger.error("Update daily todo error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

// DELETE /api/daily-todos/[id] - Delete a daily todo
export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userRole = session.user.role as UserRole;

    // Only TEAM_MANAGER, DIRECTOR, and PROJECT_MANAGER can delete todos
    if (!hasPermission(userRole, "DELETE_TODO")) {
      return NextResponse.json(
        { success: false, error: "You do not have permission to delete todos" },
        { status: 403 },
      );
    }

    // Get todo info before deletion for logging and notification
    const todo = await prisma.dailyTodo.findUnique({
      where: { id },
      include: {
        team: true,
        assignedTo: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    // If deadlineType is "editing" and topic is in description, clear reel's videoEditor
    if (todo?.deadlineType === "editing" && todo.shootId && todo.description) {
      // Extract topic from description (format: "Topic: [topic name]")
      const topicMatch = todo.description.match(/Topic:\s*(.+?)(?:\n|$)/i);
      if (topicMatch && topicMatch[1]) {
        const topic = topicMatch[1].trim();

        // Find the reel with matching topic in this shoot
        const reel = await prisma.reel.findFirst({
          where: {
            shootId: todo.shootId,
            topics: topic,
          },
        });

        if (reel && reel.videoEditor) {
          // Clear the videoEditor field
          await prisma.reel.update({
            where: { id: reel.id },
            data: { videoEditor: null, videoEditorId: null },
          });
        }
      }
    }

    // Create notification if todo was assigned to someone (different from deleter)
    if (todo?.assignedToId && todo.assignedToId !== session.user.id) {
      try {
        // Get deleter's name for the notification
        const deleter = await prisma.user.findUnique({
          where: { id: session.user.id },
          select: { name: true, email: true },
        });
        const deleterName =
          deleter?.name || deleter?.email?.split("@")[0] || "Someone";
        const taskDate = todo.date
          ? format(new Date(todo.date), "MMM dd, yyyy")
          : "";

        const notification = await prisma.notification.create({
          data: {
            userId: todo.assignedToId,
            type: "TASK_ASSIGNED", // Using TASK_ASSIGNED type for task-related notifications
            title: "Task Deleted",
            message: `${deleterName} deleted a task assigned to you: "${todo.title}"${taskDate ? ` (Was due: ${taskDate})` : ""}`,
          },
        });

        console.log(
          `[Daily Todos API] Created deletion notification for user ${todo.assignedToId}:`,
          notification.id,
        );

        // Publish notification event for real-time updates
        const publishData = {
          notification: {
            ...notification,
            createdAt: notification.createdAt.toISOString(),
          },
          todo,
        };
        await publish(`notifications:user:${todo.assignedToId}`, publishData);
        console.log(
          `[Daily Todos API] Published deletion notification event to notifications:user:${todo.assignedToId}`,
        );

        // Also publish to todos channel as backup
        await publish(`todos:user:${todo.assignedToId}`, {
          todo,
          type: "deleted",
          action: "deleted",
        });
        console.log(
          `[Daily Todos API] Published todo deletion event to todos:user:${todo.assignedToId}`,
        );
      } catch (error) {
        logger.error(
          "[Daily Todos API] Failed to create deletion notification:",
          error,
        );
      }
    }

    await prisma.dailyTodo.delete({
      where: { id },
    });

    // Log the activity
    if (todo) {
      await createActivityLog({
        userId: session.user.id,
        action: "deleted",
        entityType: "todo",
        entityId: id,
        description: `Deleted task "${todo.title}"`,
        metadata: {
          todoId: id,
          title: todo.title,
          teamId: todo.teamId,
        },
        oldValues: {
          title: todo.title,
          description: todo.description,
          status: todo.status,
          assignedToId: todo.assignedToId,
          date: todo.date,
        },
        teamId: todo.teamId,
      });

      // Publish to Redis for SSE (for real-time updates)
      try {
        await publish("todos:deleted", {
          todoId: id,
          todo,
          userId: session.user.id,
        });
        await publish(`todos:team:${todo.teamId}`, {
          todoId: id,
          todo,
          action: "deleted",
          userId: session.user.id,
        });
        if (todo.assignedToId) {
          await publish(`todos:user:${todo.assignedToId}`, {
            todoId: id,
            todo,
            action: "deleted",
            userId: session.user.id,
          });
        }
        console.log(
          `[Daily Todos API] Published todo deletion to SSE channels`,
        );
      } catch (error) {
        logger.error("Failed to publish todo deletion:", error);
      }
    }

    return NextResponse.json({
      success: true,
      message: "Daily todo deleted successfully",
    });
  } catch (error) {
    logger.error("Delete daily todo error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
