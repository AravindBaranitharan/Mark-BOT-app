import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import { hasPermission } from "@/lib/rbac/guard";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import {
  getCachedDeadlines,
  cacheDeadlines,
  invalidateDeadlineCache,
} from "@/lib/cache/deadlines";
import { SOCIAL_MEDIA_TEAM_ID } from "@/lib/constants/social-media";

// GET /api/deadlines - Fetch all deadlines for a team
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
    const additionalTeamIds = searchParams.get("additionalTeamIds");
    const clientId = searchParams.get("clientId");
    const shootIds = searchParams.get("shootIds");

    const where: any = {};

    const teamIds: string[] = [];
    if (teamId) teamIds.push(teamId);
    if (additionalTeamIds) {
      teamIds.push(...additionalTeamIds.split(",").filter(Boolean));
    }
    if (teamIds.length === 1) {
      where.teamId = teamIds[0];
    } else if (teamIds.length > 1) {
      where.teamId = { in: teamIds };
    }

    if (clientId) {
      where.clientId = clientId;
    }

    if (shootIds) {
      const shootIdArray = shootIds.split(",").filter(Boolean);
      if (shootIdArray.length > 0) {
        where.shootId = { in: shootIdArray };
      }
    }

    if (teamIds.length === 0 && !clientId && !shootIds) {
      return NextResponse.json(
        {
          success: false,
          error: "Team ID, Client ID, or Shoot IDs are required",
        },
        { status: 400 },
      );
    }

    const cacheKeyTeamId =
      teamIds.length === 1 ? teamIds[0] : undefined;
    const cached = await getCachedDeadlines(
      cacheKeyTeamId,
      clientId,
      shootIds,
    );
    if (cached) {
      return NextResponse.json({
        success: true,
        data: cached,
        cached: true,
      });
    }

    const deadlines = await prisma.deadline.findMany({
      where,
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
      orderBy: {
        dueDate: "asc",
      },
      // BACK-03: this list had no ceiling — bound it even though it's
      // already scoped to a team/client/shoot set.
      take: 2000,
    });

    await cacheDeadlines(deadlines, cacheKeyTeamId, clientId, shootIds);

    return NextResponse.json({
      success: true,
      data: deadlines,
    });
  } catch (error) {
    logger.error("Fetch deadlines error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

// POST /api/deadlines - Create a new deadline
export async function POST(request: NextRequest) {
  let requestBody: unknown;
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const body = await request.json();
    requestBody = body;
    const {
      title,
      description,
      dueDate,
      type,
      shootId,
      teamId,
      clientId,
      assignedToId,
    } = body;

    // Validate required fields
    if (!title || !dueDate || !type || !teamId) {
      return NextResponse.json(
        {
          success: false,
          error: "Title, due date, type, and team ID are required",
        },
        { status: 400 },
      );
    }

    const userRole = session.user.role as UserRole;

    // TEAM_MANAGER, DIRECTOR, PROJECT_MANAGER can create; or any member of the deadline's team; or SMM team members (can create designer deadlines for other teams)
    const isAllowedRole = hasPermission(userRole, "CREATE_DEADLINE");
    let isTeamMember = false;
    let isSmmMember = false;
    if (!isAllowedRole && teamId) {
      const membership = await prisma.teamMembership.findFirst({
        where: {
          teamId,
          userId: session.user.id,
        },
      });
      isTeamMember = !!membership;
    }
    if (!isAllowedRole && !isTeamMember && SOCIAL_MEDIA_TEAM_ID) {
      const smmMembership = await prisma.teamMembership.findFirst({
        where: {
          teamId: SOCIAL_MEDIA_TEAM_ID,
          userId: session.user.id,
        },
      });
      isSmmMember = !!smmMembership;
    }
    if (!isAllowedRole && !isTeamMember && !isSmmMember) {
      return NextResponse.json(
        {
          success: false,
          error: "You do not have permission to create deadlines",
        },
        { status: 403 },
      );
    }

    // Verify the user exists in the database before creating deadline
    let createdById: string | null = session.user.id;

    try {
      const user = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: { id: true },
      });

      if (!user) {
        // Fallback: Try to find a team manager or director for this team
        const fallbackUser = await prisma.user.findFirst({
          where: {
            role: {
              in: [
                UserRole.TEAM_MANAGER,
                UserRole.DIRECTOR,
                UserRole.PROJECT_MANAGER,
              ],
            },
          },
          select: { id: true },
          take: 1,
        });

        if (fallbackUser) {
          createdById = fallbackUser.id;
          console.warn(
            `User ${session.user.id} not found, using fallback user ${createdById} for deadline creation`,
          );
        } else {
          logger.error(
            `User ${session.user.id} not found and no fallback user available for deadline creation`,
          );
          return NextResponse.json(
            {
              success: false,
              error: "User validation failed. Please contact support.",
            },
            { status: 500 },
          );
        }
      }
    } catch (error) {
      logger.error("Error validating user for deadline creation:", error);
      return NextResponse.json(
        {
          success: false,
          error: "User validation failed. Please contact support.",
        },
        { status: 500 },
      );
    }

    // Create the deadline
    const deadline = await prisma.deadline.create({
      data: {
        title,
        description,
        dueDate: new Date(dueDate),
        type,
        shootId,
        teamId,
        clientId,
        assignedToId,
        createdById: createdById!,
      },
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
    });

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "created",
      entityType: "deadline",
      entityId: deadline.id,
      description: `Created deadline "${deadline.title}" for ${deadline.team.name}${deadline.shoot ? ` (Shoot: ${deadline.shoot.title})` : ""}`,
      metadata: {
        deadlineId: deadline.id,
        title: deadline.title,
        type: deadline.type,
        dueDate: deadline.dueDate,
        teamId: deadline.teamId,
        shootId: deadline.shootId,
        clientId: deadline.clientId,
      },
      newValues: {
        title: deadline.title,
        description: deadline.description,
        type: deadline.type,
        dueDate: deadline.dueDate,
        teamId: deadline.teamId,
        shootId: deadline.shootId,
        clientId: deadline.clientId,
        assignedToId: deadline.assignedToId,
      },
      teamId: deadline.teamId,
    });

    // Publish deadline creation event
    await publish("deadlines:created", {
      action: "created",
      deadline: deadline,
    });

    // Also publish to team-specific channel
    await publish(`deadlines:team:${deadline.teamId}`, {
      action: "created",
      deadline: deadline,
    });

    await invalidateDeadlineCache(deadline.teamId);

    return NextResponse.json({
      success: true,
      data: deadline,
      message: "Deadline created successfully",
    });
  } catch (error) {
    logger.error("Create deadline error:", error);
    logger.error("Error details:", {
      message: error instanceof Error ? error.message : "Unknown error",
      stack: error instanceof Error ? error.stack : undefined,
      body: requestBody,
    });
    return NextResponse.json(
      {
        success: false,
        error: "Internal server error",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 },
    );
  }
}
