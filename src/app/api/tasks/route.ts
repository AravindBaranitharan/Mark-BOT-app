import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { taskService } from "@/lib/db/services";
import { createTaskSchema } from "@/lib/validations";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { invalidatePipelineCache } from "@/lib/cache/pipeline";
import {
  getCachedTasksList,
  setCachedTasksList,
  invalidateTasksListCache,
} from "@/lib/cache/tasks-list";
import { requirePermission } from "@/lib/rbac/guard";
import { isOwnedByCallerOrg } from "@/lib/db/assert-owned";

export async function GET(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const { searchParams } = new URL(request.url);
    const assigneeId = searchParams.get("assigneeId") || undefined;
    const projectId = searchParams.get("projectId") || undefined;
    // BACK-04: taskService.findAll used a hard take with no skip/count, so
    // rows beyond the cap silently never appeared. Real skip/take pagination
    // plus a total count now let callers tell they're truncated.
    const limit = Math.min(
      parseInt(searchParams.get("limit") || "500", 10) || 500,
      1000,
    );
    const offset = Math.max(
      parseInt(searchParams.get("offset") || "0", 10) || 0,
      0,
    );
    const cacheable = offset === 0;

    if (cacheable) {
      const cached = await getCachedTasksList(assigneeId, projectId, limit);
      if (cached != null) {
        return NextResponse.json({
          success: true,
          data: cached.data,
          pagination: {
            total: cached.total,
            limit,
            offset,
            hasMore: offset + limit < cached.total,
          },
        });
      }
    }

    const [tasks, total] = await Promise.all([
      taskService.findAll(assigneeId, projectId, { take: limit, skip: offset }),
      taskService.count(assigneeId, projectId),
    ]);

    const mapped = tasks.map((task) => ({
      id: task.id,
      title: task.title,
      description: task.description,
      status: task.status,
      assigneeId: task.assigneeId,
      projectId: task.projectId,
      dueDate: task.dueDate?.toISOString() ?? null,
      assignee: task.assignee,
      creator: task.creator,
      project: task.project,
    }));

    if (cacheable) {
      await setCachedTasksList({ data: mapped, total }, assigneeId, projectId, limit);
    }

    return NextResponse.json({
      success: true,
      data: mapped,
      pagination: { total, limit, offset, hasMore: offset + limit < total },
    });
  } catch (error) {
    logger.error("Tasks fetch error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    // RBAC: no check existed here before this fix — any authenticated user
    // could create a task (see docs/security/ARCHITECTURE-SECURITY-FINDINGS.md #4).
    const permError = requirePermission(session.user.role, "CREATE_TASK");
    if (permError) return permError;

    const body = await request.json();
    const validatedData = createTaskSchema.parse(body);

    // BACK-02: projectId/assigneeId arrive from the request body with no
    // guarantee they belong to the caller's own org — verify both before
    // they're trusted as foreign keys on the new Task.
    if (!(await isOwnedByCallerOrg("project", validatedData.projectId))) {
      return NextResponse.json(
        { success: false, error: "Invalid project" },
        { status: 400 },
      );
    }
    if (
      validatedData.assigneeId &&
      !(await isOwnedByCallerOrg("user", validatedData.assigneeId))
    ) {
      return NextResponse.json(
        { success: false, error: "Invalid assignee" },
        { status: 400 },
      );
    }

    const task = await taskService.create({
      ...validatedData,
      creatorId: session.user.id,
    });

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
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
    if (task.assigneeId && task.assigneeId !== session.user.id) {
      try {
        // Get creator's name for the notification
        const creator = await prisma.user.findUnique({
          where: { id: session.user.id },
          select: { name: true, email: true },
        });
        const creatorName =
          creator?.name || creator?.email?.split("@")[0] || "Someone";

        const notification = await prisma.notification.create({
          data: {
            userId: task.assigneeId,
            type: "TASK_ASSIGNED",
            title: "New Task Assigned",
            message: `${creatorName} assigned you a new task: "${task.title}"${task.dueDate ? ` (Due: ${new Date(task.dueDate).toLocaleDateString()})` : ""}`,
          },
        });

        console.log(
          `[Task API] Created notification for user ${task.assigneeId}:`,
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
          `[Task API] Published notification event to notifications:user:${task.assigneeId}`,
        );

        // Also publish to tasks channel as backup
        await publish(`tasks:user:${task.assigneeId}`, {
          task,
          type: "assigned",
        });
        console.log(
          `[Task API] Published task event to tasks:user:${task.assigneeId}`,
        );
      } catch (error) {
        logger.error("Failed to create notification:", error);
      }
    }

    await invalidatePipelineCache();
    await invalidateTasksListCache();
    // Publish to Redis for SSE (for task card updates)
    // NOTE: We don't publish to tasks:user: here because notification is already published above
    // This prevents duplicate notifications/toasts
    try {
      await publish("tasks:created", {
        task,
        userId: session.user.id,
      });
      console.log(`[Task API] Published task creation to tasks:created`);
      // Removed duplicate publish to tasks:user: to prevent duplicate notifications
    } catch (error) {
      logger.error("Failed to publish task creation:", error);
    }

    return NextResponse.json({
      success: true,
      data: task,
      message: "Task created successfully",
    });
  } catch (error) {
    logger.error("Task creation error:", error);

    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { success: false, error: "Invalid input data" },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
