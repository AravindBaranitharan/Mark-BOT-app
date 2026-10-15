import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { teamService } from "@/lib/db/services";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { prisma } from "@/lib/db";
import { publish } from "@/lib/pubsub";
import { hasPermission } from "@/lib/rbac/guard";
import { teamRoleTitleSchema } from "@/lib/validations";
import { checkCanAddTeamMember } from "@/lib/teams/member-access";
import { invalidateTeamCache } from "@/lib/cache/teams";
import { isPrivilegedTitle, PRIVILEGED_TITLE_MESSAGE } from "@/lib/work-roles/resolve";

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

    // Directors and Project Managers can update anyone's access role and team
    // role. Team Managers may only set the team role (title) of members on a
    // team they manage.
    const fullAccess = hasPermission(userRole, "MANAGE_TEAM_MEMBERS");
    if (!fullAccess && !hasPermission(userRole, "ADD_TEAM_MEMBER")) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 },
      );
    }

    const body = await request.json();
    const { role, title } = body;
    const hasRole = role !== undefined;
    const hasTitle = title !== undefined;

    if (!fullAccess) {
      if (hasRole) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Only Directors and Project Managers can change a member's role",
          },
          { status: 403 },
        );
      }
      const denied = await checkCanAddTeamMember(
        session.user.id,
        userRole,
        teamId,
      );
      if (denied) {
        return NextResponse.json(
          { success: false, error: denied },
          { status: 403 },
        );
      }
    }

    if (!hasRole && !hasTitle) {
      return NextResponse.json(
        { success: false, error: "Provide a role and/or a team role title" },
        { status: 400 },
      );
    }

    if (hasRole && !["manager", "member"].includes(role)) {
      return NextResponse.json(
        {
          success: false,
          error: "Invalid role. Must be 'manager' or 'member'",
        },
        { status: 400 },
      );
    }

    // null or empty clears the title
    let newTitle: string | null = null;
    if (hasTitle && title !== null) {
      const parsedTitle = teamRoleTitleSchema.safeParse(title);
      if (!parsedTitle.success) {
        return NextResponse.json(
          { success: false, error: parsedTitle.error.issues[0].message },
          { status: 400 },
        );
      }
      newTitle = parsedTitle.data || null;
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
    const oldTitle = currentMembership.title ?? null;

    // Sales / head titles carry authority beyond the team, so only full access sets or removes them
    if (!fullAccess && hasTitle && (isPrivilegedTitle(newTitle) || isPrivilegedTitle(oldTitle))) {
      return NextResponse.json(
        { success: false, error: PRIVILEGED_TITLE_MESSAGE },
        { status: 403 },
      );
    }

    const updatedMembership = await prisma.teamMembership.update({
      where: { id: currentMembership.id },
      data: {
        ...(hasRole && { role }),
        ...(hasTitle && { title: newTitle }),
      },
      include: { user: true, team: true },
    });

    const changes: string[] = [];
    if (hasRole && role !== oldRole) {
      changes.push(`role from ${oldRole} to ${role}`);
    }
    if (hasTitle && newTitle !== oldTitle) {
      changes.push(
        `team role from ${oldTitle ?? "none"} to ${newTitle ?? "none"}`,
      );
    }

    if (changes.length > 0) {
      await createActivityLog({
        userId: session.user.id,
        action: "member_role_updated",
        entityType: "team",
        entityId: teamId,
        description: `Updated "${updatedMembership.user.name}" ${changes.join(" and ")}`,
        metadata: {
          teamId,
          memberId,
          memberName: updatedMembership.user.name,
          memberEmail: updatedMembership.user.email,
          newRole: updatedMembership.role,
          newTitle: updatedMembership.title,
        },
        oldValues: {
          role: oldRole,
          title: oldTitle,
        },
        newValues: {
          role: updatedMembership.role,
          title: updatedMembership.title,
        },
      });
    }
    await invalidateTeamCache(teamId);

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
