import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { teamService } from "@/lib/db/services";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { prisma } from "@/lib/db";
import { publish } from "@/lib/pubsub";
import { hasPermission } from "@/lib/rbac/guard";

type RouteContext = {
  params: Promise<{
    id: string;
    memberId: string;
  }>;
};

export async function PUT(request: NextRequest, context: RouteContext) {
  try {
    const { id: teamId, memberId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userRole = session.user.role;

    // Only Directors and Project Managers can update member roles
    if (!hasPermission(userRole, "MANAGE_TEAM_MEMBERS")) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 },
      );
    }

    const body = await request.json();
    const { role } = body;

    if (!role || !["manager", "member"].includes(role)) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid role. Must be 'manager' or 'member'",
        },
        { status: 400 },
      );
    }

    // Get the current membership to capture old role
    const currentMembership = await prisma.teamMembership.findFirst({
      where: { teamId, userId: memberId },
      include: { user: true },
    });

    if (!currentMembership) {
      return NextResponse.json(
        { success: false, error: "Team member not found" },
        { status: 404 },
      );
    }

    const oldRole = currentMembership.role;

    const updatedMembership = await teamService.updateMemberRole(
      teamId,
      memberId,
      role,
    );

    if (!updatedMembership) {
      return NextResponse.json(
        { success: false, error: "Failed to update member role" },
        { status: 500 },
      );
    }

    await createActivityLog({
      userId: session.user.id,
      action: "member_role_updated",
      entityType: "team",
      entityId: teamId,
      description: `Updated "${updatedMembership.user.name}" role from ${oldRole} to ${role}`,
      metadata: {
        teamId,
        memberId,
        memberName: updatedMembership.user.name,
        memberEmail: updatedMembership.user.email,
        newRole: role,
      },
      oldValues: {
        role: oldRole,
      },
      newValues: {
        role,
      },
    });

    return NextResponse.json({
      success: true,
      data: updatedMembership,
      message: "Member role updated successfully",
    });
  } catch (error) {
    logger.error("Update member role error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  try {
    const { id: teamId, memberId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const userRole = session.user.role;

    // Only Directors and Project Managers can remove members
    if (!hasPermission(userRole, "MANAGE_TEAM_MEMBERS")) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 },
      );
    }

    const removedMembership = await teamService.removeMember(teamId, memberId);

    if (!removedMembership) {
      return NextResponse.json(
        { success: false, error: "Team member not found" },
        { status: 404 },
      );
    }

    await createActivityLog({
      userId: session.user.id,
      action: "member_removed",
      entityType: "team",
      entityId: teamId,
      description: `Removed "${removedMembership.user.name}" (${removedMembership.user.email}) from the team`,
      metadata: {
        teamId,
        memberId,
        memberName: removedMembership.user.name,
        memberEmail: removedMembership.user.email,
      },
    });

    // Notify team page (Weekly Team Tasks) to refetch members
    try {
      await publish(`teams:${teamId}`, { type: "members_updated" });
    } catch (e) {
      // non-fatal
    }

    return NextResponse.json({
      success: true,
      message: "Member removed successfully",
    });
  } catch (error) {
    logger.error("Remove team member error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
