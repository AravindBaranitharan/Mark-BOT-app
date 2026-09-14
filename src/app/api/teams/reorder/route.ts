import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { teamService } from "@/lib/db/services";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { z } from "zod";
import { hasPermission } from "@/lib/rbac/guard";

const reorderTeamsSchema = z.object({
  teamIds: z.array(z.string()).min(1, "At least one team ID is required"),
});

export async function PATCH(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const userRole = session.user.role;

    // Only Directors and Project Managers can reorder teams
    if (!hasPermission(userRole, "UPDATE_TEAM")) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 }
      );
    }

    const body = await request.json();
    const validatedData = reorderTeamsSchema.parse(body);

    // Verify all team IDs exist
    const allTeams = await teamService.findAll();
    const existingTeamIds = new Set(allTeams.map((team) => team.id));
    const invalidTeamIds = validatedData.teamIds.filter(
      (id) => !existingTeamIds.has(id)
    );

    if (invalidTeamIds.length > 0) {
      return NextResponse.json(
        {
          success: false,
          error: `Invalid team IDs: ${invalidTeamIds.join(", ")}`,
        },
        { status: 400 }
      );
    }

    // Reorder teams
    await teamService.reorder(validatedData.teamIds);

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "reordered",
      entityType: "team",
      description: `Reordered ${validatedData.teamIds.length} teams`,
      metadata: {
        teamIds: validatedData.teamIds,
      },
    });

    try {
      await publish("teams:list", { type: "teams_reordered", teamIds: validatedData.teamIds });
    } catch (e) {
      // Non-fatal
    }

    return NextResponse.json({
      success: true,
      message: "Teams reordered successfully",
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, error: "Invalid request data", issues: error.issues },
        { status: 400 }
      );
    }

    logger.error("Team reorder error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

