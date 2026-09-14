import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { teamService } from "@/lib/db/services";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { hasPermission } from "@/lib/rbac/guard";

type RouteContext = {
  params: Promise<{
    id: string;
    memberId: string;
  }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id: teamId, memberId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const userRole = session.user.role;

    // Only Directors and Project Managers can reassign members
    if (!hasPermission(userRole, "MANAGE_TEAM_MEMBERS")) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 }
      );
    }

    const body = await request.json();
    const targetTeamId = body?.targetTeamId;

    if (!targetTeamId) {
      return NextResponse.json(
        { success: false, error: "Target team is required" },
        { status: 400 }
      );
    }

    if (targetTeamId === teamId) {
      return NextResponse.json(
        { success: false, error: "Target team cannot be the same as current team" },
        { status: 400 }
      );
    }

    const targetTeam = await prisma.team.findUnique({
      where: { id: targetTeamId },
    });

    if (!targetTeam) {
      return NextResponse.json(
        { success: false, error: "Target team not found" },
        { status: 404 }
      );
    }

    const membership = await teamService.reassignMember(
      teamId,
      memberId,
      targetTeamId
    );

    if (!membership) {
      return NextResponse.json(
        { success: false, error: "Team member not found" },
        { status: 404 }
      );
    }

    await createActivityLog({
      userId: session.user.id,
      action: "member_reassigned",
      entityType: "team",
      entityId: teamId,
      description: `Moved "${membership.user.name}" to ${membership.team.name}`,
      metadata: {
        memberId,
        previousTeamId: teamId,
        newTeamId: targetTeamId,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Member reassigned successfully",
    });
  } catch (error) {
    logger.error("Reassign team member error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

