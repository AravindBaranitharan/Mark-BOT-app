import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { apiError } from "@/lib/api-error";
import { teamService, userService } from "@/lib/db/services";
import { createTeamSchema } from "@/lib/validations";
import { createActivityLog } from "@/lib/utils/activity-logger";
import {
  getCachedTeams,
  cacheTeams,
  invalidateTeamCache,
} from "@/lib/cache/teams";
import { publish } from "@/lib/pubsub";
import { hasPermission } from "@/lib/rbac/guard";

export async function GET(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const userRole = session.user.role;
    const userId = session.user.id;

    // For Directors and Project Managers, try cache first
    // For other roles, always fetch fresh (user-specific)
    if (["DIRECTOR", "PROJECT_MANAGER"].includes(userRole)) {
      const cachedTeams = await getCachedTeams(true);
      if (cachedTeams) {
        // Filter to active teams
        const activeTeams = cachedTeams.filter((t: any) => t.isActive);
        return NextResponse.json({
          success: true,
          data: activeTeams,
          cached: true,
        });
      }
    }

    // Get teams based on user role
    // - Directors and Project Managers: all teams
    // - Team Managers: only teams they manage
    // - Team Members: only teams they belong to
    // - Other roles: empty array
    const teams = await teamService.findAllForUser(userId, userRole);

    // Cache if director/project manager
    if (["DIRECTOR", "PROJECT_MANAGER"].includes(userRole)) {
      await cacheTeams(teams, true);
    }

    return NextResponse.json({
      success: true,
      data: teams,
    });
  } catch (error) {
    logger.error("Teams fetch error:", error);
    return apiError(500, "Internal server error");
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const userRole = session.user.role;

    // Only Directors can create teams
    if (!hasPermission(userRole, "CREATE_TEAM")) {
      return NextResponse.json(
        { success: false, error: "Only directors can create teams" },
        { status: 403 }
      );
    }

    const body = await request.json();
    const validatedData = createTeamSchema.parse(body);

    const team = await teamService.create({
      name: validatedData.name,
      description: validatedData.description,
      teamTypeId: validatedData.teamTypeId,
      showInSidebar: validatedData.showInSidebar,
    });

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "created",
      entityType: "team",
      entityId: team.id,
      description: `Created team "${team.name}"`,
      metadata: {
        teamId: team.id,
        name: team.name,
      },
      newValues: {
        name: team.name,
        description: team.description,
        showInSidebar: team.showInSidebar,
      },
      teamId: team.id,
    });

    // Invalidate team cache
    await invalidateTeamCache();

    try {
      await publish(`teams:${team.id}`, { type: "team_created", team });
      await publish("teams:list", { type: "team_created", teamId: team.id });
    } catch (e) {
      // Non-fatal
    }

    return NextResponse.json({
      success: true,
      data: team,
      message: "Team created successfully",
    });
  } catch (error) {
    logger.error("Team creation error:", error);

    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { success: false, error: "Invalid input data" },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
