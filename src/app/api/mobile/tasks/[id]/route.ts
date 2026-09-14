import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { getAuthenticatedUser } from "@/lib/auth/mobile-auth";
import { prisma } from "@/lib/db";
import { taskService } from "@/lib/db/services";
import { TaskStatus, UserRole } from "@prisma/client";
import { hasPermission } from "@/lib/rbac/guard";
import { canEditOwnResource } from "@/lib/rbac/config";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { invalidatePipelineCache } from "@/lib/cache/pipeline";
import { invalidateTasksListCache } from "@/lib/cache/tasks-list";
import {
  extractRequestMetadata,
  logRequest,
  createErrorResponse,
  createSuccessResponse,
} from "@/lib/utils/request-tracking";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

// Mobile-specific task detail endpoint
// Uses JWT token authentication from mobile app
export async function GET(request: NextRequest, context: RouteContext) {
  const requestId = request.headers.get("X-Request-ID") || undefined;
  const metadata = extractRequestMetadata(request);

  try {
    const { id: taskId } = await context.params;
    const user = await getAuthenticatedUser(request);

    if (!user?.id) {
      logRequest(request, metadata);
      return NextResponse.json(
        createErrorResponse("Unauthorized", 401, "UNAUTHORIZED", requestId),
        { status: 401 },
      );
    }

    logRequest(request, metadata, user.id);

    const task = await taskService.findById(taskId);

    if (!task) {
      return NextResponse.json(
        createErrorResponse("Task not found", 404, "NOT_FOUND", requestId),
        { status: 404 },
      );
    }

    return NextResponse.json(createSuccessResponse(task, requestId));
  } catch (error) {
    logger.error("[Mobile API] Task fetch error:", error);
    return NextResponse.json(
      createErrorResponse(
        "Internal server error",
        500,
        "INTERNAL_ERROR",
        requestId,
      ),
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const requestId = request.headers.get("X-Request-ID") || undefined;
  const metadata = extractRequestMetadata(request);

  try {
    const { id: taskId } = await context.params;
    const user = await getAuthenticatedUser(request);

    if (!user?.id) {
      logRequest(request, metadata);
      return NextResponse.json(
        createErrorResponse("Unauthorized", 401, "UNAUTHORIZED", requestId),
        { status: 401 },
      );
    }

    logRequest(request, metadata, user.id);

    const body = await request.json();

    // Get existing task to capture old values
    const existingTask = await taskService.findById(taskId);
    if (!existingTask) {
      return NextResponse.json(
        createErrorResponse("Task not found", 404, "NOT_FOUND", requestId),
        { status: 404 },
      );
    }

    // RBAC: the assignee may always update their own task (e.g. marking it
    // done); everyone else needs UPDATE_TASK. No check existed here before
    // this fix — any authenticated mobile user could edit any task.
    if (
      !canEditOwnResource(
        user.role as UserRole,
        "UPDATE_TASK",
        existingTask.assigneeId ?? "",
        user.id,
      )
    ) {
      return NextResponse.json(
        createErrorResponse(
          "Insufficient permissions",
          403,
          "FORBIDDEN",
          requestId,
        ),
        { status: 403 },
      );
    }

    if (body.status) {
      const task = await taskService.updateStatus(
        taskId,
        body.status as TaskStatus,
      );

      // Log the activity
      await createActivityLog({
        userId: user.id,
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
          userId: user.id,
        });
        if (task.assigneeId) {
          await publish(`tasks:user:${task.assigneeId}`, {
            type: "status-changed",
            task,
            userId: user.id,
          });
        }
      } catch (error) {
        logger.error(
          "[Mobile Task API] Failed to publish task status changed event:",
          error,
        );
      }

      return NextResponse.json(createSuccessResponse(task, requestId));
    }

    // For other updates, update the task first
    const updateData: any = {};
    if (body.title !== undefined) updateData.title = body.title;
    if (body.description !== undefined)
      updateData.description = body.description;
    if (body.assigneeId !== undefined) updateData.assigneeId = body.assigneeId;
    if (body.dueDate !== undefined) updateData.dueDate = new Date(body.dueDate);

    // Check if assignee was changed before updating
    const assigneeChanged =
      body.assigneeId !== undefined &&
      body.assigneeId !== existingTask.assigneeId &&
      body.assigneeId !== user.id;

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
            where: { id: user.id },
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
            `[Mobile Task API] Created notification for user ${body.assigneeId!}:`,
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
            `[Mobile Task API] Published notification event to notifications:user:${body.assigneeId!}`,
          );

          // Also publish to tasks channel as backup
          await publish(`tasks:user:${body.assigneeId!}`, {
            task: updatedTask,
            type: "assigned",
          });
          console.log(
            `[Mobile Task API] Published task event to tasks:user:${body.assigneeId!}`,
          );
        } catch (error) {
          logger.error(
            "[Mobile Task API] Failed to create notification:",
            error,
          );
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
          userId: user.id,
        });
        if (updatedTask.assigneeId) {
          await publish(`tasks:user:${updatedTask.assigneeId}`, {
            task: updatedTask,
            userId: user.id,
          });
        }
        // Also publish to general tasks channel for pipeline updates
        await publish("tasks:status-changed", {
          task: updatedTask,
          userId: user.id,
        });
      } catch (error) {
        logger.error(
          "[Mobile Task API] Failed to publish task update:",
          error,
        );
      }

      await createActivityLog({
        userId: user.id,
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

    return NextResponse.json(
      createSuccessResponse(updatedTask || existingTask, requestId),
    );
  } catch (error) {
    logger.error("[Mobile API] Task update error:", error);
    return NextResponse.json(
      createErrorResponse(
        "Internal server error",
        500,
        "INTERNAL_ERROR",
        requestId,
      ),
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const requestId = request.headers.get("X-Request-ID") || undefined;
  const metadata = extractRequestMetadata(request);

  try {
    const { id: taskId } = await context.params;
    const user = await getAuthenticatedUser(request);

    if (!user?.id) {
      logRequest(request, metadata);
      return NextResponse.json(
        createErrorResponse("Unauthorized", 401, "UNAUTHORIZED", requestId),
        { status: 401 },
      );
    }

    logRequest(request, metadata, user.id);

    // Get existing task before deletion for logging
    const existingTask = await taskService.findById(taskId);
    if (!existingTask) {
      return NextResponse.json(
        createErrorResponse("Task not found", 404, "NOT_FOUND", requestId),
        { status: 404 },
      );
    }

    // RBAC: no check existed here before this fix — any authenticated mobile
    // user could delete any task.
    if (!hasPermission(user.role, "DELETE_TASK")) {
      return NextResponse.json(
        createErrorResponse(
          "Insufficient permissions",
          403,
          "FORBIDDEN",
          requestId,
        ),
        { status: 403 },
      );
    }

    // Create notification if task was assigned to someone (different from deleter)
    if (existingTask.assigneeId && existingTask.assigneeId !== user.id) {
      try {
        const notification = await prisma.notification.create({
          data: {
            userId: existingTask.assigneeId,
            type: "TASK_ASSIGNED",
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
          `[Mobile Task API] Created deletion notification for user ${existingTask.assigneeId}:`,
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
          `[Mobile Task API] Publishing deletion notification to notifications:user:${existingTask.assigneeId}`,
          publishData,
        );
        await publish(
          `notifications:user:${existingTask.assigneeId}`,
          publishData,
        );
        console.log(
          `[Mobile Task API] Successfully published deletion notification event to notifications:user:${existingTask.assigneeId}`,
        );

        // Also publish to tasks channel as backup
        await publish(`tasks:user:${existingTask.assigneeId}`, {
          task: existingTask,
          type: "deleted",
          action: "deleted",
        });
        console.log(
          `[Mobile Task API] Published task deletion event to tasks:user:${existingTask.assigneeId}`,
        );
      } catch (error) {
        logger.error(
          "[Mobile Task API] Failed to create deletion notification:",
          error,
        );
      }
    } else {
      console.log(`[Mobile Task API] Skipping notification creation:`, {
        hasAssignee: !!existingTask.assigneeId,
        assigneeId: existingTask.assigneeId,
        deleterId: user.id,
        isSameUser: existingTask.assigneeId === user.id,
      });
    }

    // Actually delete the task from the database
    await prisma.task.delete({
      where: { id: taskId },
    });
    console.log(`[Mobile Task API] Task ${taskId} deleted from database`);

    await invalidatePipelineCache();
    await invalidateTasksListCache();
    // Publish to Redis for SSE (for task card updates)
    try {
      await publish("tasks:deleted", {
        taskId,
        task: existingTask,
        userId: user.id,
      });
      console.log(`[Mobile Task API] Published task deletion to tasks:deleted`);

      if (existingTask.assigneeId) {
        await publish(`tasks:user:${existingTask.assigneeId}`, {
          taskId,
          task: existingTask,
          action: "deleted",
          userId: user.id,
        });
        console.log(
          `[Mobile Task API] Published task deletion to tasks:user:${existingTask.assigneeId}`,
        );
      }
    } catch (error) {
      logger.error(
        "[Mobile Task API] Failed to publish task deletion:",
        error,
      );
    }

    // Log the activity
    await createActivityLog({
      userId: user.id,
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

    return NextResponse.json(
      createSuccessResponse(
        { message: "Task deleted successfully" },
        requestId,
      ),
    );
  } catch (error) {
    logger.error("[Mobile API] Task deletion error:", error);
    return NextResponse.json(
      createErrorResponse(
        "Internal server error",
        500,
        "INTERNAL_ERROR",
        requestId,
      ),
      { status: 500 },
    );
  }
}
