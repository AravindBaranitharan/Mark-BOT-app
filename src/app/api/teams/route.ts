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
import { prisma } from "@/lib/db";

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

    // Validate the lead before creating anything. prisma.user is tenant-scoped,
    // so a user from another organization simply won't be found.
    let lead: { id: string; name: string | null; email: string } | null = null;
    if (validatedData.leadId) {
      const candidate = await prisma.user.findUnique({
        where: { id: validatedData.leadId },
        select: { id: true, name: true, email: true, role: true, isActive: true },
      });
      if (
        !candidate ||
        !candidate.isActive ||
        !["PROJECT_MANAGER", "TEAM_MANAGER"].includes(candidate.role)
      ) {
        return NextResponse.json(
          {
            success: false,
            error: "Team lead must be an active Project Manager or Team Manager",
          },
          { status: 400 }
        );
      }
      lead = candidate;
    }

    const team = await teamService.create({
      name: validatedData.name,
      description: validatedData.description,
      teamTypeId: validatedData.teamTypeId,
      showInSidebar: validatedData.showInSidebar,
    });

    // The lead is stored as the team's "manager" membership; everyone else
    // added later joins as "member" and reports to them.
    if (lead) {
      await teamService.addMember(team.id, lead.id, "manager");
      await createActivityLog({
        userId: session.user.id,
        action: "member_added",
        entityType: "team",
        entityId: team.id,
        description: `Assigned "${lead.name || lead.email}" (${lead.email}) as team lead of "${team.name}"`,
        metadata: {
          teamId: team.id,
          memberId: lead.id,
          memberName: lead.name,
          memberEmail: lead.email,
          role: "manager",
        },
        newValues: { memberId: lead.id, role: "manager" },
        teamId: team.id,
      });
    }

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
