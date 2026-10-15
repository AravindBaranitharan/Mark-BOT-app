import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { teamService, userService } from "@/lib/db/services";
import { addTeamMemberByEmailSchema } from "@/lib/validations";
import { invalidateTeamCache } from "@/lib/cache/teams";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { hasPermission } from "@/lib/rbac/guard";
import {
  checkCanAddTeamMember,
  checkStaffIsUnassigned,
} from "@/lib/teams/member-access";
import { isPrivilegedTitle, PRIVILEGED_TITLE_MESSAGE } from "@/lib/work-roles/resolve";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id: teamId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    const team = await teamService.findById(teamId);

    if (!team) {
      return NextResponse.json(
        { success: false, error: "Team not found" },
        { status: 404 },
      );
    }

    return NextResponse.json({
      success: true,
      data: team.members,
    });
  } catch (error) {
    logger.error("Team members fetch error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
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

    // Directors and Project Managers can add to any team; Team Managers only
    // to teams they manage themselves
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

    const body = await request.json();
    const validatedData = addTeamMemberByEmailSchema.parse(body);

    // Check if user exists
    const user = await userService.findByEmail(validatedData.email);
    if (!user) {
      return NextResponse.json(
        { success: false, error: "User not found" },
        { status: 404 },
      );
    }

    // Sales / head titles carry authority beyond the team, so only full access hands them out
    if (!hasPermission(userRole, "MANAGE_TEAM_MEMBERS") && isPrivilegedTitle(validatedData.title)) {
      return NextResponse.json(
        { success: false, error: PRIVILEGED_TITLE_MESSAGE },
        { status: 403 },
      );
    }

    // A Team Manager adds plain members who are not on another team yet;
    // promoting to manager or moving people between teams stays with
    // Directors and Project Managers
    if (!hasPermission(userRole, "MANAGE_TEAM_MEMBERS")) {
      if (validatedData.role !== "member") {
        return NextResponse.json(
          {
            success: false,
            error: "Team Managers can add members, but not other managers",
          },
          { status: 403 },
        );
      }
      const taken = await checkStaffIsUnassigned(user.id, teamId);
      if (taken) {
        return NextResponse.json(
          { success: false, error: taken },
          { status: 403 },
        );
      }
    }

    // Add member to team
    const membership = await teamService.addMember(
      teamId,
      user.id,
      validatedData.role,
      validatedData.title,
    );
    await invalidateTeamCache(teamId);

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "member_added",
      entityType: "team",
      entityId: teamId,
      description: `Added "${user.name}" (${user.email}) to team as ${validatedData.role}${validatedData.title ? ` (${validatedData.title})` : ""}`,
      metadata: {
        teamId,
        memberId: user.id,
        memberName: user.name,
        memberEmail: user.email,
        role: validatedData.role,
        title: validatedData.title || null,
      },
      newValues: {
        memberId: user.id,
        role: validatedData.role,
        title: validatedData.title || null,
      },
      teamId: teamId,
    });

    // Notify team page (Weekly Team Tasks) to refetch members
    try {
      await publish(`teams:${teamId}`, { type: "members_updated" });
    } catch (e) {
      // non-fatal
    }

    return NextResponse.json({
      success: true,
      data: membership,
      message: "Member added to team successfully",
    });
  } catch (error) {
    logger.error("Add member error:", error);

    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { success: false, error: "Invalid input data" },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 },
    );
  }
}
