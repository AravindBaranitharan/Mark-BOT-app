import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { getAuthenticatedUser } from "@/lib/auth/mobile-auth";
import { prisma } from "@/lib/db";
import { isOwnedByCallerOrg } from "@/lib/db/assert-owned";
import { taskService } from "@/lib/db/services";
import { createTaskSchema } from "@/lib/validations";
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
import { TaskStatus } from "@prisma/client";
import { hasPermission } from "@/lib/rbac/guard";

// Mobile-specific tasks endpoint
// Uses JWT token authentication from mobile app
export async function GET(request: NextRequest) {
  const requestId = request.headers.get("X-Request-ID") || undefined;
  const metadata = extractRequestMetadata(request);

  try {
    // Mobile-specific auth (JWT token only)
    const user = await getAuthenticatedUser(request);

    if (!user?.id) {
      logRequest(request, metadata);
      return NextResponse.json(
        createErrorResponse("Unauthorized", 401, "UNAUTHORIZED", requestId),
        { status: 401 },
      );
    }

    logRequest(request, metadata, user.id);

    const { searchParams } = new URL(request.url);
    const assigneeId = searchParams.get("assigneeId");
    const projectId = searchParams.get("projectId");
    const status = searchParams.get("status") as TaskStatus | null;

    // Pagination parameters
    const page = parseInt(searchParams.get("page") || "1");
    const limit = Math.min(parseInt(searchParams.get("limit") || "20"), 100);
    const skip = (page - 1) * limit;

    // Build where clause
    const whereClause: any = {};
    if (assigneeId) whereClause.assigneeId = assigneeId;
    if (projectId) whereClause.projectId = projectId;
    if (status) whereClause.status = status;

    // Get tasks with pagination
    const [tasks, total] = await Promise.all([
      prisma.task.findMany({
        where: whereClause,
        skip,
        take: limit,
        include: {
          assignee: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          creator: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
          project: {
            select: {
              id: true,
              name: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.task.count({ where: whereClause }),
    ]);

    return NextResponse.json(
      createSuccessResponse(
        tasks.map((task) => ({
          id: task.id,
          title: task.title,
          description: task.description,
          status: task.status,
          assigneeId: task.assigneeId,
          projectId: task.projectId,
          dueDate: task.dueDate,
          assignee: task.assignee,
          creator: task.creator,
          project: task.project,
          createdAt: task.createdAt,
          updatedAt: task.updatedAt,
        })),
        requestId,
        {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      ),
    );
  } catch (error) {
    logger.error("[Mobile API] Tasks fetch error:", error);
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

export async function POST(request: NextRequest) {
  const requestId = request.headers.get("X-Request-ID") || undefined;
  const metadata = extractRequestMetadata(request);

  try {
    // Mobile-specific auth (JWT token only)
    const user = await getAuthenticatedUser(request);

    if (!user?.id) {
      logRequest(request, metadata);
      return NextResponse.json(
        createErrorResponse("Unauthorized", 401, "UNAUTHORIZED", requestId),
        { status: 401 },
      );
    }

    logRequest(request, metadata, user.id);

    // RBAC: no check existed here before this fix — any authenticated mobile
    // user could create a task.
    if (!hasPermission(user.role, "CREATE_TASK")) {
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

    const body = await request.json();
    const validatedData = createTaskSchema.parse(body);

    // projectId/assigneeId come from the body: they must belong to the caller's own org
    if (!(await isOwnedByCallerOrg("project", validatedData.projectId))) {
      return NextResponse.json(
        createErrorResponse("Invalid project", 400, "VALIDATION_ERROR", requestId),
        { status: 400 },
      );
    }
    if (
      validatedData.assigneeId &&
      !(await isOwnedByCallerOrg("user", validatedData.assigneeId))
    ) {
      return NextResponse.json(
        createErrorResponse("Invalid assignee", 400, "VALIDATION_ERROR", requestId),
        { status: 400 },
      );
    }

    const task = await taskService.create({
      ...validatedData,
      creatorId: user.id,
    });

    await invalidatePipelineCache();
    await invalidateTasksListCache();
    // Log the activity
    await createActivityLog({
      userId: user.id,
      action: "created",
      entityType: "task",
      entityId: task.id,
      description: `Created task "${task.title}"${
        task.projectId ? ` for project ${task.projectId}` : ""
      }`,
      metadata: {
        taskId: task.id,
        title: task.title,
        projectId: task.projectId,
        assigneeId: task.assigneeId,
        status: task.status,
      },
      newValues: {
        title: task.title,
        description: task.description,
        status: task.status,
        assigneeId: task.assigneeId,
        projectId: task.projectId,
      },
    });

    // Create notification if task is assigned to someone
    if (task.assigneeId && task.assigneeId !== user.id) {
      try {
        // Get creator's name for the notification
        const creator = await prisma.user.findUnique({
          where: { id: user.id },
          select: { name: true, email: true },
        });
        const creatorName =
          creator?.name || creator?.email?.split("@")[0] || "Someone";

        const notification = await prisma.notification.create({
          data: {
            userId: task.assigneeId,
            type: "TASK_ASSIGNED",
            title: "New Task Assigned",
            message: `${creatorName} assigned you a new task: "${task.title}"${
              task.dueDate
                ? ` (Due: ${new Date(task.dueDate).toLocaleDateString()})`
                : ""
            }`,
          },
        });

        console.log(
          `[Mobile Task API] Created notification for user ${task.assigneeId}:`,
          notification.id,
        );

        // Publish notification event for real-time updates
        const publishData = {
          notification: {
            ...notification,
            createdAt: notification.createdAt.toISOString(),
          },
          task,
        };
        await publish(`notifications:user:${task.assigneeId}`, publishData);
        console.log(
          `[Mobile Task API] Published notification event to notifications:user:${task.assigneeId}`,
        );

        // Also publish to tasks channel as backup
        await publish(`tasks:user:${task.assigneeId}`, {
          task,
          type: "assigned",
        });
        console.log(
          `[Mobile Task API] Published task event to tasks:user:${task.assigneeId}`,
        );
      } catch (error) {
        logger.error(
          "[Mobile Task API] Failed to create notification:",
          error,
        );
      }
    }

    // Publish to Redis for SSE (for task card updates)
    try {
      await publish("tasks:created", {
        task,
        userId: user.id,
      });
      console.log(`[Mobile Task API] Published task creation to tasks:created`);
    } catch (error) {
      logger.error(
        "[Mobile Task API] Failed to publish task creation:",
        error,
      );
    }

    return NextResponse.json(createSuccessResponse(task, requestId), {
      status: 201,
    });
  } catch (error) {
    logger.error("[Mobile API] Task creation error:", error);

    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        createErrorResponse(
          "Invalid input data",
          400,
          "VALIDATION_ERROR",
          requestId,
          (error as any).errors,
        ),
        { status: 400 },
      );
    }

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
