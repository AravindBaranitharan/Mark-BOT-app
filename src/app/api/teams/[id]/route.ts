import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { apiError } from "@/lib/api-error";
import { teamService } from "@/lib/db/services";
import { editTeamSchema } from "@/lib/validations";
import { createActivityLog } from "@/lib/utils/activity-logger";
import {
  invalidateTeamCache,
  getCachedTeam,
  cacheTeam,
} from "@/lib/cache/teams";
import { publish } from "@/lib/pubsub";
import { hasPermission } from "@/lib/rbac/guard";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id: identifier } = await context.params; // Can be slug or ID
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    // Cache only when identifier looks like a team ID (UUID or known id format)
    const isLikelyId =
      /^[a-z0-9-]{20,}$/i.test(identifier) || identifier.startsWith("team-");
    if (isLikelyId) {
      const cached = await getCachedTeam(identifier);
      if (cached) {
        return NextResponse.json({
          success: true,
          data: cached,
          cached: true,
        });
      }
    }

    // Try to find team by ID first (backward compatibility)
    let team = await teamService.findById(identifier);

    // If not found by ID, try to find by slug
    if (!team) {
      const allTeams = await teamService.findAllForUser(
        session.user.id,
        session.user.role,
      );

      // Special case for social media marketing route
      if (identifier === "social-media-marketing") {
        const smTeam = allTeams.find(
          (t: any) => t.id === "team-social-media-marketing",
        );
        if (smTeam) {
          team = await teamService.findById(smTeam.id);
        }
      } else {
        // Try to find by slug (generated from team name)
        const bySlug = allTeams.find((t: any) => {
          if (!t.name) return false;
          const slug = t.name
            .toLowerCase()
            .trim()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "");
          return slug === identifier;
        });

        if (bySlug) {
          team = await teamService.findById(bySlug.id);
        }
      }
    }

    if (!team) {
      return NextResponse.json(
        { success: false, error: "Team not found" },
        { status: 404 },
      );
    }

    await cacheTeam(team.id, team);

    return NextResponse.json({
      success: true,
      data: team,
    });
  } catch (error) {
    logger.error("Team fetch error:", error);
    return apiError(500, "Internal server error");
  }
}

export async function PUT(request: NextRequest, context: RouteContext) {
  try {
    const { id: teamId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userRole = session.user.role;

    // Only Directors and Project Managers can update teams
    // TEAM_MANAGER can only view teams, not edit them
    if (!hasPermission(userRole, "UPDATE_TEAM")) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 },
      );
    }

    const body = await request.json();
    const validatedData = editTeamSchema.parse(body);

    // Check if team exists
    const existingTeam = await teamService.findById(teamId);
    if (!existingTeam) {
      return NextResponse.json(
        { success: false, error: "Team not found" },
        { status: 404 },
      );
    }

    // Update the team
    const updatedTeam = await teamService.update(teamId, validatedData);

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "updated",
      entityType: "team",
      entityId: teamId,
      description: `Updated team "${existingTeam.name}"`,
      metadata: {
        teamId,
        name: existingTeam.name,
      },
      oldValues: {
        name: existingTeam.name,
        description: existingTeam.description,
        teamTypeId: existingTeam.teamTypeId,
        showInSidebar: existingTeam.showInSidebar,
      },
      newValues: {
        name: updatedTeam.name,
        description: updatedTeam.description,
        showInSidebar: updatedTeam.showInSidebar,
      },
      teamId: teamId,
    });

    // Invalidate team cache
    await invalidateTeamCache(teamId);

    return NextResponse.json({
      success: true,
      data: updatedTeam,
      message: "Team updated successfully",
    });
  } catch (error) {
    logger.error("Team update error:", error);
    return apiError(500, "Internal server error");
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { id: teamId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userRole = session.user.role;

    // Only Directors can delete teams
    if (!hasPermission(userRole, "DELETE_TEAM")) {
      return NextResponse.json(
        { success: false, error: "Only directors can delete teams" },
        { status: 403 },
      );
    }

    // Check if team exists
    const team = await teamService.findById(teamId);
    if (!team) {
      return NextResponse.json(
        { success: false, error: "Team not found" },
        { status: 404 },
      );
    }

    // Delete the team
    await teamService.delete(teamId);

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "deleted",
      entityType: "team",
      entityId: teamId,
      description: `Deleted team "${team.name}"`,
      metadata: {
        teamId,
        name: team.name,
        teamTypeId: team.teamTypeId,
      },
      oldValues: {
        name: team.name,
        description: team.description,
        teamTypeId: team.teamTypeId,
      },
      teamId: teamId,
    });

    // Invalidate team cache
    await invalidateTeamCache(teamId);

    try {
      await publish(`teams:${teamId}`, { type: "team_deleted", teamId });
      await publish("teams:list", { type: "team_deleted", teamId });
    } catch (e) {
      // Non-fatal
    }

    return NextResponse.json({
      success: true,
      message: "Team deleted successfully",
    });
  } catch (error) {
    logger.error("Team deletion error:", error);

    if (
      error instanceof Error &&
      error.message.includes("Cannot delete team")
    ) {
      return apiError(400, error.message);
    }

    return apiError(500, "Internal server error");
  }
}
