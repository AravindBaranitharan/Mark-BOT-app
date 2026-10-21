import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { getAuthenticatedUser } from "@/lib/auth/mobile-auth";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { format } from "date-fns";
import { publish } from "@/lib/pubsub";
import {
  extractRequestMetadata,
  logRequest,
  createErrorResponse,
  createSuccessResponse,
} from "@/lib/utils/request-tracking";
import { hasPermission } from "@/lib/rbac/guard";
import { canEditOwnResource } from "@/lib/rbac/config";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

// Mobile-specific daily todo detail endpoint
export async function PATCH(request: NextRequest, context: RouteContext) {
  const requestId = request.headers.get("X-Request-ID") || undefined;
  const metadata = extractRequestMetadata(request);

  try {
    const { id } = await context.params;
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
    const { title, description, status, assignedToId, date } = body;
    const userRole = user.role as UserRole;
    const userId = user.id;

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
        createErrorResponse("Todo not found", 404, "NOT_FOUND", requestId),
        { status: 404 },
      );
    }

    // RBAC base gate: DIRECTOR/PROJECT_MANAGER/TEAM_MANAGER can edit any
    // todo; everyone else may only edit their own (see canEditOwnResource's
    // UPDATE_TODO carve-out in src/lib/rbac/config.ts).
    if (
      !canEditOwnResource(
        userRole,
        "UPDATE_TODO",
        existingTodo.assignedToId,
        userId,
      )
    ) {
      return NextResponse.json(
        createErrorResponse(
          "You can only edit your own todos",
          403,
          "FORBIDDEN",
          requestId,
        ),
        { status: 403 },
      );
    }

    // TEAM_MEMBER (editing their own todo) cannot change assignment or date.
    if (userRole === UserRole.TEAM_MEMBER) {
      // TEAM_MEMBER cannot change assignment
      if (
        assignedToId !== undefined &&
        assignedToId !== existingTodo.assignedToId
      ) {
        return NextResponse.json(
          createErrorResponse(
            "You cannot change todo assignment",
            403,
            "FORBIDDEN",
            requestId,
          ),
          { status: 403 },
        );
      }

      // TEAM_MEMBER cannot change date
      if (date !== undefined && date !== existingTodo.date.toISOString()) {
        return NextResponse.json(
          createErrorResponse(
            "You cannot change todo date",
            403,
            "FORBIDDEN",
            requestId,
          ),
          { status: 403 },
        );
      }
    }

    // Only TEAM_MANAGER, DIRECTOR, and PROJECT_MANAGER can assign todos
    if (
      assignedToId !== undefined &&
      assignedToId !== existingTodo.assignedToId
    ) {
      if (!hasPermission(userRole, "ASSIGN_TODO")) {
        return NextResponse.json(
          createErrorResponse(
            "You do not have permission to assign todos",
            403,
            "FORBIDDEN",
            requestId,
          ),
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
                client: {
                  select: {
                    id: true,
                    name: true,
                  },
                },
              },
            },
          },
        },
      },
    });

    // Create notification if todo was updated and assigned to someone (different from updater)
    const shouldNotify =
      dailyTodo.assignedToId &&
      dailyTodo.assignedToId !== user.id &&
      (title !== undefined ||
        description !== undefined ||
        assignedToId !== undefined ||
        date !== undefined ||
        (status !== undefined &&
          status !== existingTodo.status &&
          user.id !== dailyTodo.assignedToId));

    if (shouldNotify) {
      try {
        const updaterName = user.name || user.email?.split("@")[0] || "Someone";
        const taskDate = format(new Date(dailyTodo.date), "MMM dd, yyyy");

        let notificationMessage = "";
        if (
          assignedToId !== undefined &&
          assignedToId !== existingTodo.assignedToId
        ) {
          notificationMessage = `${updaterName} reassigned you a task: "${dailyTodo.title}"${
            taskDate ? ` (Due: ${taskDate})` : ""
          }`;
        } else if (
          title !== undefined ||
          description !== undefined ||
          date !== undefined
        ) {
          notificationMessage = `${updaterName} updated a task assigned to you: "${dailyTodo.title}"${
            taskDate ? ` (Due: ${taskDate})` : ""
          }`;
        } else if (status !== undefined && status !== existingTodo.status) {
          notificationMessage = `${updaterName} changed the status of your task: "${dailyTodo.title}" to ${status}${
            taskDate ? ` (Due: ${taskDate})` : ""
          }`;
        }

        if (notificationMessage) {
          const notification = await prisma.notification.create({
            data: {
              userId: dailyTodo.assignedToId,
              type: "TASK_ASSIGNED",
              title: "Task Updated",
              message: notificationMessage,
            },
          });

          console.log(
            `[Mobile Daily Todos API] Created update notification for user ${dailyTodo.assignedToId}:`,
            notification.id,
          );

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
            `[Mobile Daily Todos API] Published update notification event to notifications:user:${dailyTodo.assignedToId}`,
          );
        }
      } catch (error) {
        logger.error(
          "[Mobile Daily Todos API] Failed to create update notification:",
          error,
        );
      }
    }

    // Log the activity
    if (existingTodo) {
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
        userId: user.id,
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

    // Publish to Redis for SSE
    try {
      await publish("todos:updated", {
        todo: dailyTodo,
        userId: user.id,
      });
      await publish(`todos:team:${dailyTodo.teamId}`, {
        todo: dailyTodo,
        userId: user.id,
      });
      if (dailyTodo.assignedToId) {
        await publish(`todos:user:${dailyTodo.assignedToId}`, {
          todo: dailyTodo,
          userId: user.id,
        });
      }
      console.log(
        `[Mobile Daily Todos API] Published todo update to SSE channels`,
      );
    } catch (error) {
      logger.error(
        "[Mobile Daily Todos API] Failed to publish todo update:",
        error,
      );
    }

    return NextResponse.json(createSuccessResponse(dailyTodo, requestId));
  } catch (error) {
    logger.error("[Mobile API] Daily todo update error:", error);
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
    const { id } = await context.params;
    const user = await getAuthenticatedUser(request);

    if (!user?.id) {
      logRequest(request, metadata);
      return NextResponse.json(
        createErrorResponse("Unauthorized", 401, "UNAUTHORIZED", requestId),
        { status: 401 },
      );
    }

    logRequest(request, metadata, user.id);

    const userRole = user.role as UserRole;

    // Only TEAM_MANAGER, DIRECTOR, and PROJECT_MANAGER can delete todos
    if (!hasPermission(userRole, "DELETE_TODO")) {
      return NextResponse.json(
        createErrorResponse(
          "You do not have permission to delete todos",
          403,
          "FORBIDDEN",
          requestId,
        ),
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

    if (!todo) {
      return NextResponse.json(
        createErrorResponse("Todo not found", 404, "NOT_FOUND", requestId),
        { status: 404 },
      );
    }

    // If deadlineType is "editing" and topic exists in description, clear reel's videoEditor
    // Note: topic is stored in description (format: "Topic: [topic name]")
    if (todo.deadlineType === "editing" && todo.shootId && todo.description) {
      // Extract topic from description if it exists
      const topicMatch = todo.description.match(/Topic:\s*(.+?)(?:\n|$)/i);
      const topic = topicMatch ? topicMatch[1].trim() : null;

      if (topic) {
        const reel = await prisma.reel.findFirst({
          where: {
            shootId: todo.shootId,
            topics: topic,
          },
        });

        if (reel && reel.videoEditor) {
          await prisma.reel.update({
            where: { id: reel.id },
            data: { videoEditor: null, videoEditorId: null },
          });
        }
      }
    }

    // Create notification if todo was assigned to someone (different from deleter)
    if (todo.assignedToId && todo.assignedToId !== user.id) {
      try {
        const deleterName = user.name || user.email?.split("@")[0] || "Someone";
        const taskDate = todo.date
          ? format(new Date(todo.date), "MMM dd, yyyy")
          : "";

        const notification = await prisma.notification.create({
          data: {
            userId: todo.assignedToId,
            type: "TASK_ASSIGNED",
            title: "Task Deleted",
            message: `${deleterName} deleted a task assigned to you: "${todo.title}"${
              taskDate ? ` (Was due: ${taskDate})` : ""
            }`,
          },
        });

        console.log(
          `[Mobile Daily Todos API] Created deletion notification for user ${todo.assignedToId}:`,
          notification.id,
        );

        const publishData = {
          notification: {
            ...notification,
            createdAt: notification.createdAt.toISOString(),
          },
          todo,
        };
        await publish(`notifications:user:${todo.assignedToId}`, publishData);
        console.log(
          `[Mobile Daily Todos API] Published deletion notification event to notifications:user:${todo.assignedToId}`,
        );

        await publish(`todos:user:${todo.assignedToId}`, {
          todo,
          type: "deleted",
          action: "deleted",
        });
        console.log(
          `[Mobile Daily Todos API] Published todo deletion event to todos:user:${todo.assignedToId}`,
        );
      } catch (error) {
        logger.error(
          "[Mobile Daily Todos API] Failed to create deletion notification:",
          error,
        );
      }
    }

    await prisma.dailyTodo.delete({
      where: { id },
    });

    // Log the activity
    await createActivityLog({
      userId: user.id,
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

    // Publish to Redis for SSE
    try {
      await publish("todos:deleted", {
        todoId: id,
        todo,
        userId: user.id,
      });
      await publish(`todos:team:${todo.teamId}`, {
        todoId: id,
        todo,
        action: "deleted",
        userId: user.id,
      });
      if (todo.assignedToId) {
        await publish(`todos:user:${todo.assignedToId}`, {
          todoId: id,
          todo,
          action: "deleted",
          userId: user.id,
        });
      }
      console.log(
        `[Mobile Daily Todos API] Published todo deletion to SSE channels`,
      );
    } catch (error) {
      logger.error(
        "[Mobile Daily Todos API] Failed to publish todo deletion:",
        error,
      );
    }

    return NextResponse.json(
      createSuccessResponse(
        { message: "Daily todo deleted successfully" },
        requestId,
      ),
    );
  } catch (error) {
    logger.error("[Mobile API] Daily todo deletion error:", error);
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
