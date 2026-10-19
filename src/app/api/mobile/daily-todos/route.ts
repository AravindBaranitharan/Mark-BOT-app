import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { getAuthenticatedUser } from "@/lib/auth/mobile-auth";
import { prisma } from "@/lib/db";
import { isOwnedByCallerOrg } from "@/lib/db/assert-owned";
import { UserRole } from "@prisma/client";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { format } from "date-fns";
import { publish } from "@/lib/pubsub";
import { hasPermission } from "@/lib/rbac/guard";
import {
  extractRequestMetadata,
  logRequest,
  createErrorResponse,
  createSuccessResponse,
} from "@/lib/utils/request-tracking";

// Mobile-specific daily todos endpoint
// Uses JWT token authentication from mobile app
export async function GET(request: NextRequest) {
  const requestId = request.headers.get("X-Request-ID") || undefined;
  const metadata = extractRequestMetadata(request);

  try {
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
    const date = searchParams.get("date");
    const teamId = searchParams.get("teamId");

    // Pagination parameters
    const page = parseInt(searchParams.get("page") || "1");
    const limit = Math.min(parseInt(searchParams.get("limit") || "20"), 100);
    const skip = (page - 1) * limit;

    const userRole = user.role as UserRole;

    // Build where clause
    const whereClause: any = {};

    // For TEAM_MEMBER, only show their own todos
    if (userRole === UserRole.TEAM_MEMBER) {
      whereClause.assignedToId = user.id;
    } else if (assigneeId) {
      // For managers, can filter by assignee
      whereClause.assignedToId = assigneeId;
    }

    // Filter by team if provided
    if (teamId) {
      whereClause.teamId = teamId;
    } else if (userRole === UserRole.TEAM_MEMBER) {
      // For team members, get their team
      const membership = await prisma.teamMembership.findFirst({
        where: { userId: user.id },
        select: { teamId: true },
      });
      if (membership) {
        whereClause.teamId = membership.teamId;
      }
    }

    // Filter by date if provided
    if (date) {
      const targetDate = new Date(date);
      const startOfDay = new Date(targetDate);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(targetDate);
      endOfDay.setHours(23, 59, 59, 999);

      whereClause.date = {
        gte: startOfDay,
        lte: endOfDay,
      };
    }

    // Get todos with pagination
    const [todos, total] = await Promise.all([
      prisma.dailyTodo.findMany({
        where: whereClause,
        skip,
        take: limit,
        include: {
          assignedTo: {
            select: {
              id: true,
              name: true,
              email: true,
              isActive: true,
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
        orderBy: { date: "desc" },
      }),
      prisma.dailyTodo.count({ where: whereClause }),
    ]);

    return NextResponse.json(
      createSuccessResponse(todos, requestId, {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      }),
    );
  } catch (error) {
    logger.error("[Mobile API] Daily todos fetch error:", error);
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

    // Only TEAM_MANAGER, DIRECTOR, and PROJECT_MANAGER can create todos
    if (!hasPermission(userRole, "CREATE_TODO")) {
      return NextResponse.json(
        createErrorResponse(
          "You do not have permission to create todos",
          403,
          "FORBIDDEN",
          requestId,
        ),
        { status: 403 },
      );
    }

    const body = await request.json();
    const {
      title,
      description,
      date,
      assignedToId,
      teamId,
      shootId,
      shootStageId,
      deadlineType,
      topic,
    } = body;

    // Validate required fields
    if (!title || !date || !assignedToId || !teamId) {
      return NextResponse.json(
        createErrorResponse(
          "Title, date, assigned user, and team ID are required",
          400,
          "VALIDATION_ERROR",
          requestId,
        ),
        { status: 400 },
      );
    }

    if (!(await isOwnedByCallerOrg("user", assignedToId))) {
      return NextResponse.json(
        createErrorResponse("Invalid assignee", 400, "VALIDATION_ERROR", requestId),
        { status: 400 },
      );
    }

    // Create the daily todo
    // If topic is provided, append it to description
    const finalDescription = topic
      ? description
        ? `${description}\nTopic: ${topic}`
        : `Topic: ${topic}`
      : description;

    const dailyTodo = await prisma.dailyTodo.create({
      data: {
        title,
        description: finalDescription,
        date: new Date(date),
        assignedToId,
        teamId,
        createdById: user.id,
        shootId: shootId || null,
        shootStageId: shootStageId || null,
        deadlineType: deadlineType || null,
      },
      include: {
        assignedTo: {
          select: {
            id: true,
            name: true,
            email: true,
            isActive: true,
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

    // If deadlineType is "editing" and topic is provided, update reel's videoEditor
    if (deadlineType === "editing" && shootId && topic) {
      const reel = await prisma.reel.findFirst({
        where: {
          shootId: shootId,
          topics: topic,
        },
      });

      if (reel) {
        // Check if videoEditor is already set
        if (reel.videoEditor && reel.videoEditor.trim() !== "") {
          // Video editor already assigned - return error
          await prisma.dailyTodo.delete({ where: { id: dailyTodo.id } });

          return NextResponse.json(
            createErrorResponse(
              `This topic already has an editor assigned: ${reel.videoEditor}. Please choose a different topic or reassign the existing editor first.`,
              400,
              "CONFLICT",
              requestId,
            ),
            { status: 400 },
          );
        }

        // Update the reel's videoEditor with assigned user's name
        const assignedUser = await prisma.user.findUnique({
          where: { id: assignedToId },
          select: { name: true },
        });
        const editorName = assignedUser?.name || "Unknown";

        // The lookup is org-scoped: an id from another org finds nothing, and must not
        // be stored as the reel's editor
        if (assignedUser) {
          await prisma.reel.update({
            where: { id: reel.id },
            data: { videoEditor: editorName, videoEditorId: assignedToId },
          });
        }
      }
    }

    // Log the activity
    const assignedToName =
      dailyTodo.assignedTo.name || dailyTodo.assignedTo.email.split("@")[0];
    const taskDate = format(new Date(dailyTodo.date), "MMM dd, yyyy");
    const logDescription = `Task "${dailyTodo.title}" assigned to ${assignedToName} for ${taskDate}`;

    await createActivityLog({
      userId: user.id,
      action: "assigned",
      entityType: "todo",
      entityId: dailyTodo.id,
      description: logDescription,
      metadata: {
        todoId: dailyTodo.id,
        title: dailyTodo.title,
        teamId: dailyTodo.teamId,
        assignedToId: dailyTodo.assignedToId,
        assignedToName,
        date: dailyTodo.date,
        shootId: dailyTodo.shootId,
      },
      teamId: dailyTodo.teamId,
    });

    // Create notification if todo is assigned to someone (different from creator)
    if (dailyTodo.assignedToId && dailyTodo.assignedToId !== user.id) {
      try {
        const creatorName =
          dailyTodo.createdBy?.name ||
          dailyTodo.createdBy?.email?.split("@")[0] ||
          "Someone";

        const notification = await prisma.notification.create({
          data: {
            userId: dailyTodo.assignedToId,
            type: "TASK_ASSIGNED",
            title: "New Task Assigned",
            message: `${creatorName} assigned you a new task: "${dailyTodo.title}"${
              taskDate ? ` (Due: ${taskDate})` : ""
            }`,
          },
        });

        console.log(
          `[Mobile Daily Todos API] Created notification for user ${dailyTodo.assignedToId}:`,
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
          `[Mobile Daily Todos API] Published notification event to notifications:user:${dailyTodo.assignedToId}`,
        );

        // Also publish to todos channel as backup
        await publish(`todos:user:${dailyTodo.assignedToId}`, {
          todo: dailyTodo,
          type: "assigned",
        });
        console.log(
          `[Mobile Daily Todos API] Published todo event to todos:user:${dailyTodo.assignedToId}`,
        );
      } catch (error) {
        logger.error(
          "[Mobile Daily Todos API] Failed to create notification:",
          error,
        );
      }
    }

    // Publish to Redis for SSE (for real-time updates)
    try {
      await publish("todos:created", {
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
        `[Mobile Daily Todos API] Published todo creation to SSE channels`,
      );
    } catch (error) {
      logger.error(
        "[Mobile Daily Todos API] Failed to publish todo creation:",
        error,
      );
    }

    return NextResponse.json(createSuccessResponse(dailyTodo, requestId), {
      status: 201,
    });
  } catch (error) {
    logger.error("[Mobile API] Daily todo creation error:", error);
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
