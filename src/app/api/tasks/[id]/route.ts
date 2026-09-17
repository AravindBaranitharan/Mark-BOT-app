import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { taskService } from "@/lib/db/services";
import { TaskStatus } from "@prisma/client";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { invalidatePipelineCache } from "@/lib/cache/pipeline";
import { invalidateTasksListCache } from "@/lib/cache/tasks-list";
import { requirePermission, requirePermissionOrOwner } from "@/lib/rbac/guard";
import { isOwnedByCallerOrg } from "@/lib/db/assert-owned";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id: taskId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const task = await taskService.findById(taskId);

    if (!task) {
      return NextResponse.json(
        { success: false, error: "Task not found" },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
      data: task,
    });
  } catch (error) {
    logger.error("Task fetch error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    const { id: taskId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const body = await request.json();

    // Get existing task to capture old values
    const existingTask = await taskService.findById(taskId);
    if (!existingTask) {
      return NextResponse.json(
        { success: false, error: "Task not found" },
        { status: 404 },
      );
    }

    // RBAC: the assignee may always update their own task (e.g. marking it
    // done); everyone else needs UPDATE_TASK (see src/lib/rbac/config.ts).
    // No check existed here before this fix — any authenticated user could
    // edit any task.
    const permError = requirePermissionOrOwner(
      session.user.role,
      "UPDATE_TASK",
      existingTask.assigneeId,
      session.user.id,
    );
    if (permError) return permError;

    const isStatusOnly =
      body.status &&
      body.title === undefined &&
      body.description === undefined &&
      body.assigneeId === undefined &&
      body.dueDate === undefined;

    if (isStatusOnly) {
      const task = await taskService.updateStatus(
        taskId,
        body.status as TaskStatus,
      );

      // Log the activity
      await createActivityLog({
        userId: session.user.id,
        action: "status_changed",
        entityType: "task",
        entityId: taskId,
        description: `Changed task "${existingTask.title}" status from ${existingTask.status} to ${task.status}`,
        metadata: {
          taskId,
          title: existingTask.title,
        },
        oldValues: {
          status: existingTask.status,
        },
        newValues: {
          status: task.status,
        },
      });

      // Publish to Redis for SSE
      try {
        await publish("tasks:status-changed", {
          task,
          oldStatus: existingTask.status,
          newStatus: task.status,
          userId: session.user.id,
        });
        if (task.assigneeId) {
          await publish(`tasks:user:${task.assigneeId}`, {
            type: "status-changed",
            task,
            userId: session.user.id,
          });
        }
      } catch (error) {
        logger.error("Failed to publish task status changed event:", error);
      }

      return NextResponse.json({
        success: true,
        data: { ...task, dueDate: task.dueDate?.toISOString() ?? null },
        message: "Task status updated successfully",
      });
    }

    // BACK-02: assigneeId arrives from the request body with no guarantee it
    // belongs to the caller's own org — verify before it's trusted as a
    // foreign key on the Task.
    if (
      body.assigneeId !== undefined &&
      body.assigneeId !== null &&
      !(await isOwnedByCallerOrg("user", body.assigneeId))
    ) {
      return NextResponse.json(
        { success: false, error: "Invalid assignee" },
        { status: 400 },
      );
    }

    // For combined updates (title/description/assignee/dueDate/status together)
    const updateData: any = {};
    if (body.status !== undefined) updateData.status = body.status;
    if (body.title !== undefined) updateData.title = body.title;
    if (body.description !== undefined)
      updateData.description = body.description;
    if (body.assigneeId !== undefined) updateData.assigneeId = body.assigneeId;
    if (body.dueDate !== undefined)
      updateData.dueDate = body.dueDate ? new Date(body.dueDate) : null;

    // Check if assignee was changed before updating
    const assigneeChanged =
      body.assigneeId !== undefined &&
      body.assigneeId !== existingTask.assigneeId &&
      body.assigneeId !== session.user.id;

    let updatedTask;
    if (Object.keys(updateData).length > 0) {
      updatedTask = await prisma.task.update({
        where: { id: taskId },
        data: updateData,
        include: {
          assignee: true,
          creator: true,
          project: true,
        },
      });

      // Create notification if assignee was changed
      if (assigneeChanged) {
        try {
          // Get assigner's name for the notification
          const assigner = await prisma.user.findUnique({
            where: { id: session.user.id },
            select: { name: true, email: true },
          });
          const assignerName =
            assigner?.name || assigner?.email?.split("@")[0] || "Someone";

          const notification = await prisma.notification.create({
            data: {
              userId: body.assigneeId!,
              type: "TASK_ASSIGNED",
              title: "Task Assigned",
              message: `${assignerName} assigned you a task: "${
                updatedTask.title
              }"${
                updatedTask.dueDate
                  ? ` (Due: ${new Date(
                      updatedTask.dueDate,
                    ).toLocaleDateString()})`
                  : ""
              }`,
            },
          });

          console.log(
            `[Task API] Created notification for user ${body.assigneeId!}:`,
            notification.id,
          );

          // Publish notification event for real-time updates
          const publishData = {
            notification: {
              ...notification,
              createdAt: notification.createdAt.toISOString(),
            },
            task: updatedTask,
          };
          await publish(`notifications:user:${body.assigneeId!}`, publishData);
          console.log(
            `[Task API] Published notification event to notifications:user:${body.assigneeId!}`,
          );

          // Also publish to tasks channel as backup
          await publish(`tasks:user:${body.assigneeId!}`, {
            task: updatedTask,
            type: "assigned",
          });
          console.log(
            `[Task API] Published task event to tasks:user:${body.assigneeId!}`,
          );
        } catch (error) {
          logger.error("Failed to create notification:", error);
        }
      }
    } else {
      updatedTask = await taskService.findById(taskId);
    }

    if (updatedTask) {
      await invalidatePipelineCache();
      await invalidateTasksListCache();
      // Publish task update to Redis for real-time updates
      try {
        await publish("tasks:updated", {
          task: updatedTask,
          userId: session.user.id,
        });
        if (updatedTask.assigneeId) {
          await publish(`tasks:user:${updatedTask.assigneeId}`, {
            task: updatedTask,
            userId: session.user.id,
          });
        }
        // Also publish to general tasks channel for pipeline updates
        await publish("tasks:status-changed", {
          task: updatedTask,
          userId: session.user.id,
        });
      } catch (error) {
        logger.error("Failed to publish task update:", error);
      }

      await createActivityLog({
        userId: session.user.id,
        action: "updated",
        entityType: "task",
        entityId: taskId,
        description: `Updated task "${existingTask.title}"`,
        metadata: {
          taskId,
          title: existingTask.title,
        },
        oldValues: {
          title: existingTask.title,
          description: existingTask.description,
          assigneeId: existingTask.assigneeId,
          status: existingTask.status,
        },
        newValues: {
          title: updatedTask.title,
          description: updatedTask.description,
          assigneeId: updatedTask.assigneeId,
          status: updatedTask.status,
        },
      });
    }

    return NextResponse.json({
      success: true,
      data: updatedTask
        ? { ...updatedTask, dueDate: updatedTask.dueDate?.toISOString() ?? null }
        : null,
      message: "Task updated successfully",
    });
  } catch (error) {
    logger.error("Task update error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { id: taskId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    // Get existing task before deletion for logging
    const existingTask = await taskService.findById(taskId);
    if (!existingTask) {
      return NextResponse.json(
        { success: false, error: "Task not found" },
        { status: 404 },
      );
    }

    // RBAC: no check existed here before this fix — any authenticated user
    // could delete any task.
    const permError = requirePermission(session.user.role, "DELETE_TASK");
    if (permError) return permError;

    // Create notification if task was assigned to someone (different from deleter)
    if (
      existingTask.assigneeId &&
      existingTask.assigneeId !== session.user.id
    ) {
      try {
        const notification = await prisma.notification.create({
          data: {
            userId: existingTask.assigneeId,
            type: "TASK_ASSIGNED", // Using TASK_ASSIGNED type for task-related notifications
            title: "Task Deleted",
            message: `A task assigned to you has been deleted: "${
              existingTask.title
            }"${
              existingTask.dueDate
                ? ` (Was due: ${new Date(
                    existingTask.dueDate,
                  ).toLocaleDateString()})`
                : ""
            }`,
          },
        });

        console.log(
          `[Task API] Created deletion notification for user ${existingTask.assigneeId}:`,
          {
            notificationId: notification.id,
            userId: notification.userId,
            title: notification.title,
            type: notification.type,
          },
        );

        // Publish notification event for real-time updates
        const publishData = {
          notification: {
            id: notification.id,
            userId: notification.userId,
            title: notification.title,
            message: notification.message,
            type: notification.type,
            isRead: notification.isRead,
            createdAt: notification.createdAt.toISOString(),
          },
          task: existingTask,
        };

        console.log(
          `[Task API] Publishing deletion notification to notifications:user:${existingTask.assigneeId}`,
          publishData,
        );
        await publish(
          `notifications:user:${existingTask.assigneeId}`,
          publishData,
        );
        console.log(
          `[Task API] Successfully published deletion notification event to notifications:user:${existingTask.assigneeId}`,
        );

        // Also publish to tasks channel as backup
        await publish(`tasks:user:${existingTask.assigneeId}`, {
          task: existingTask,
          type: "deleted",
          action: "deleted",
        });
        console.log(
          `[Task API] Published task deletion event to tasks:user:${existingTask.assigneeId}`,
        );
      } catch (error) {
        logger.error(
          "[Task API] Failed to create deletion notification:",
          error,
        );
      }
    } else {
      console.log(`[Task API] Skipping notification creation:`, {
        hasAssignee: !!existingTask.assigneeId,
        assigneeId: existingTask.assigneeId,
        deleterId: session.user.id,
        isSameUser: existingTask.assigneeId === session.user.id,
      });
    }

    // Actually delete the task from the database
    await prisma.task.delete({
      where: { id: taskId },
    });
    console.log(`[Task API] Task ${taskId} deleted from database`);

    await invalidatePipelineCache();
    await invalidateTasksListCache();
    // Publish to Redis for SSE (for task card updates)
    try {
      await publish("tasks:deleted", {
        taskId,
        task: existingTask,
        userId: session.user.id,
      });
      console.log(`[Task API] Published task deletion to tasks:deleted`);

      if (existingTask.assigneeId) {
        await publish(`tasks:user:${existingTask.assigneeId}`, {
          taskId,
          task: existingTask,
          action: "deleted",
          userId: session.user.id,
        });
        console.log(
          `[Task API] Published task deletion to tasks:user:${existingTask.assigneeId}`,
        );
      }
    } catch (error) {
      logger.error("Failed to publish task deletion:", error);
    }

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "deleted",
      entityType: "task",
      entityId: taskId,
      description: `Deleted task "${existingTask.title}"`,
      metadata: {
        taskId,
        title: existingTask.title,
        projectId: existingTask.projectId,
      },
      oldValues: {
        title: existingTask.title,
        description: existingTask.description,
        status: existingTask.status,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Task deleted successfully",
    });
  } catch (error) {
    logger.error("Task deletion error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
