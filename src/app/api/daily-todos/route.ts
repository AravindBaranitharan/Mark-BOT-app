import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { apiError } from "@/lib/api-error";
import { prisma } from "@/lib/db";
import { isOwnedByCallerOrg } from "@/lib/db/assert-owned";
import { UserRole } from "@prisma/client";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { format } from "date-fns";
import { publish } from "@/lib/pubsub";
import { hasPermission } from "@/lib/rbac/guard";

// GET /api/daily-todos - Fetch daily todos for a team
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
    const teamId = searchParams.get("teamId");
    const date = searchParams.get("date"); // Optional date filter
    const userRole = session.user.role as UserRole;
    const userId = session.user.id;

    if (!teamId) {
      return NextResponse.json(
        { success: false, error: "Team ID is required" },
        { status: 400 },
      );
    }

    // For TEAM_MEMBER, verify they are a member of the requested team
    if (userRole === UserRole.TEAM_MEMBER) {
      const teamMembership = await prisma.teamMembership.findFirst({
        where: {
          userId,
          teamId,
        },
      });

      if (!teamMembership) {
        return NextResponse.json(
          {
            success: false,
            error: "You do not have access to this team's todos",
          },
          { status: 403 },
        );
      }
    }

    const whereClause: any = { teamId };

    if (date) {
      const targetDate = new Date(date);
      const startOfDay = new Date(targetDate.setHours(0, 0, 0, 0));
      const endOfDay = new Date(targetDate.setHours(23, 59, 59, 999));

      whereClause.date = {
        gte: startOfDay,
        lte: endOfDay,
      };
    }

    const dailyTodos = await prisma.dailyTodo.findMany({
      where: whereClause,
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
                client: true,
              },
            },
          },
        },
      },
      orderBy: { date: "asc" },
      // BACK-03: with no `date` filter this had no ceiling (whole team
      // history) — bound it.
      take: 2000,
    });

    return NextResponse.json({
      success: true,
      data: dailyTodos,
    });
  } catch (error) {
    logger.error("Fetch daily todos error:", error);
    return apiError(500, "Internal server error");
  }
}

// POST /api/daily-todos - Create a new daily todo
export async function POST(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userRole = session.user.role as UserRole;

    // Only TEAM_MANAGER, DIRECTOR, and PROJECT_MANAGER can create todos
    if (!hasPermission(userRole, "CREATE_TODO")) {
      return NextResponse.json(
        { success: false, error: "You do not have permission to create todos" },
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
    } = body;

    // Validate required fields
    if (!title || !date || !assignedToId || !teamId) {
      return NextResponse.json(
        {
          success: false,
          error: "Title, date, assigned user, and team ID are required",
        },
        { status: 400 },
      );
    }

    if (!(await isOwnedByCallerOrg("user", assignedToId))) {
      return NextResponse.json(
        { success: false, error: "Invalid assignee" },
        { status: 400 },
      );
    }

    // Create the daily todo
    const dailyTodo = await prisma.dailyTodo.create({
      data: {
        title,
        description,
        date: new Date(date),
        assignedToId,
        teamId,
        createdById: session.user.id,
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
                client: true,
              },
            },
          },
        },
      },
    });

    // If deadlineType is "editing" and topic is in description, update reel's videoEditor
    if (deadlineType === "editing" && shootId && description) {
      // Extract topic from description (format: "Topic: [topic name]" or description ending with "Topic: [topic name]")
      const topicMatch = description.match(/Topic:\s*(.+?)(?:\n|$)/i);
      if (topicMatch && topicMatch[1]) {
        const topic = topicMatch[1].trim();

        // Find the reel with matching topic in this shoot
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
            // Delete the todo we just created since we can't proceed
            await prisma.dailyTodo.delete({ where: { id: dailyTodo.id } });

            return NextResponse.json(
              {
                success: false,
                error: `This topic already has an editor assigned: ${reel.videoEditor}. Please choose a different topic or reassign the existing editor first.`,
              },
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
    }

    // Log the activity with contextual description
    const assignedToName =
      dailyTodo.assignedTo.name || dailyTodo.assignedTo.email.split("@")[0];
    const taskDate = format(new Date(dailyTodo.date), "MMM dd, yyyy");
    const logDescription = `Task "${dailyTodo.title}" assigned to ${assignedToName} for ${taskDate}`;

    await createActivityLog({
      userId: session.user.id,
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
    if (dailyTodo.assignedToId && dailyTodo.assignedToId !== session.user.id) {
      try {
        // Get creator's name for the notification (already fetched in dailyTodo.createdBy)
        const creatorName =
          dailyTodo.createdBy?.name ||
          dailyTodo.createdBy?.email?.split("@")[0] ||
          "Someone";

        const notification = await prisma.notification.create({
          data: {
            userId: dailyTodo.assignedToId,
            type: "TASK_ASSIGNED",
            title: "New Task Assigned",
            message: `${creatorName} assigned you a new task: "${dailyTodo.title}"${taskDate ? ` (Due: ${taskDate})` : ""}`,
          },
        });

        console.log(
          `[Daily Todos API] Created notification for user ${dailyTodo.assignedToId}:`,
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
          `[Daily Todos API] Published notification event to notifications:user:${dailyTodo.assignedToId}`,
        );

        // Also publish to todos channel as backup
        await publish(`todos:user:${dailyTodo.assignedToId}`, {
          todo: dailyTodo,
          type: "assigned",
        });
        console.log(
          `[Daily Todos API] Published todo event to todos:user:${dailyTodo.assignedToId}`,
        );
      } catch (error) {
        logger.error("Failed to create notification:", error);
      }
    }

    // Publish to Redis for SSE (for real-time updates)
    try {
      await publish("todos:created", {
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
      console.log(`[Daily Todos API] Published todo creation to SSE channels`);
    } catch (error) {
      logger.error("Failed to publish todo creation:", error);
    }

    return NextResponse.json({
      success: true,
      data: dailyTodo,
      message: "Daily todo created successfully",
    });
  } catch (error) {
    logger.error("Create daily todo error:", error);
    return apiError(500, "Internal server error");
  }
}
