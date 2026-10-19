import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { staffService, StaffInUseError } from "@/lib/db/services";
import { updateMemberSchema } from "@/lib/validations";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { invalidateStaffCache } from "@/lib/cache/staff";
import { hasPermission } from "@/lib/rbac/guard";
import {
  checkCanAssignRole,
  checkCanModifyUser,
  parseUserRole,
} from "@/lib/rbac/role-assignment";
import type { UserRole } from "@prisma/client";
import {
  checkCanAddTeamMember,
  checkStaffIsUnassigned,
} from "@/lib/teams/member-access";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const { id: staffId } = await context.params;
    const staffMember = await staffService.findById(staffId);

    if (!staffMember) {
      return NextResponse.json(
        { success: false, error: "Staff member not found" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: staffMember,
    });
  } catch (error) {
    logger.error("Staff fetch error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const userRole = session.user.role;

    // Directors and Team Managers can update staff. Project Managers are not
    // allowed to edit profiles, but they manage team membership
    // (MANAGE_TEAM_MEMBERS), so they may use this route to change a person's
    // team and nothing else (checked below once the body is read).
    const canUpdateStaff = hasPermission(userRole, "UPDATE_STAFF");
    const canMoveBetweenTeams = hasPermission(userRole, "MANAGE_TEAM_MEMBERS");
    if (!canUpdateStaff && !canMoveBetweenTeams) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 }
      );
    }

    const { id: staffId } = await context.params;
    const body = await request.json();

    // True when the request touches nothing but the person's team
    const onlyTeamChange =
      Object.keys(body).length > 0 &&
      Object.keys(body).every((key) => key === "teamId");
    if (!canUpdateStaff && !onlyTeamChange) {
      return NextResponse.json(
        {
          success: false,
          error: "You can only change which team a person is on",
        },
        { status: 403 }
      );
    }

    if (body.hireDate && typeof body.hireDate === "string") {
      const parsedDate = body.hireDate ? new Date(body.hireDate) : undefined;
      body.hireDate = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : undefined;
    }

    if (body.position === "") {
      body.position = undefined;
    }

    // Validate the data
    const validatedData = updateMemberSchema.parse(body);

    // Check if staff member exists
    const existingStaff = await staffService.findById(staffId);
    if (!existingStaff) {
      return NextResponse.json(
        { success: false, error: "Staff member not found" },
        { status: 404 }
      );
    }

    // Only a Director may edit a Director / Project Manager account. A pure
    // team change doesn't edit the account, so it is not blocked here.
    const modifyError = onlyTeamChange
      ? null
      : checkCanModifyUser(userRole, existingStaff.role as UserRole);
    if (modifyError) {
      return NextResponse.json(
        { success: false, error: modifyError },
        { status: 403 }
      );
    }

    // Changing someone's system role is a Director-only action, and the new
    // role must be a real, assignable one (never SUPER_ADMIN or CLIENT).
    // Previously any user with UPDATE_STAFF (e.g. a Team Manager) could send
    // role: "DIRECTOR" for anyone, including themselves.
    if (
      validatedData.role !== undefined &&
      validatedData.role !== existingStaff.role
    ) {
      if (!hasPermission(userRole, "CHANGE_USER_ROLE")) {
        return NextResponse.json(
          { success: false, error: "Only Directors can change a user's role" },
          { status: 403 }
        );
      }
      const newRole = parseUserRole(validatedData.role);
      if (!newRole) {
        return NextResponse.json(
          { success: false, error: "Invalid role" },
          { status: 400 }
        );
      }
      const assignError = checkCanAssignRole(userRole, newRole);
      if (assignError) {
        return NextResponse.json(
          { success: false, error: assignError },
          { status: 403 }
        );
      }
    }

    // Changing a team through this route rewrites the person's memberships, so
    // a Team Manager (who has UPDATE_STAFF but not MANAGE_TEAM_MEMBERS) may only
    // bring an unassigned person into a team they manage. Moving or removing
    // people stays with Directors and Project Managers.
    if (
      validatedData.teamId !== undefined &&
      !hasPermission(userRole, "MANAGE_TEAM_MEMBERS")
    ) {
      const teamError = validatedData.teamId
        ? ((await checkCanAddTeamMember(
            session.user.id,
            userRole,
            validatedData.teamId,
          )) ??
          (await checkStaffIsUnassigned(staffId, validatedData.teamId)))
        : "Only Directors and Project Managers can remove someone from a team";
      if (teamError) {
        return NextResponse.json(
          { success: false, error: teamError },
          { status: 403 }
        );
      }
    }

    // Update the staff member
    const updatedStaff = await staffService.update(staffId, validatedData);

    if (!updatedStaff) {
      return NextResponse.json(
        { success: false, error: "Failed to update staff member" },
        { status: 500 }
      );
    }

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "updated",
      entityType: "staff",
      entityId: staffId,
      description: `Updated staff member "${existingStaff.name}"`,
      metadata: {
        staffId,
        name: existingStaff.name,
        email: existingStaff.email,
      },
      oldValues: {
        name: existingStaff.name,
        email: existingStaff.email,
        role: existingStaff.role,
        position: existingStaff.position,
        phone: existingStaff.phone,
        hireDate: existingStaff.hireDate,
        isActive: existingStaff.isActive,
      },
      newValues: {
        name: updatedStaff.name,
        email: updatedStaff.email,
        role: updatedStaff.role,
        position: updatedStaff.position,
        phone: updatedStaff.phone,
        hireDate: updatedStaff.hireDate,
        isActive: updatedStaff.isActive,
      },
    });

    await invalidateStaffCache();
    try {
      await publish("staff:list", { type: "staff_updated", staffId });
    } catch (e) {
      // Non-fatal
    }

    return NextResponse.json({
      success: true,
      data: updatedStaff,
      message: "Staff member updated successfully",
    });
  } catch (error) {
    logger.error("Staff update error:", error);

    if (error instanceof Error && error.message.includes("Unique constraint")) {
      return NextResponse.json(
        { success: false, error: "Email already exists" },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const userRole = session.user.role;

    // Only Directors can delete staff
    if (!hasPermission(userRole, "DELETE_STAFF")) {
      return NextResponse.json(
        { success: false, error: "Only directors can delete staff members" },
        { status: 403 }
      );
    }

    const { id: staffId } = await context.params;

    // Check if staff member exists
    const existingStaff = await staffService.findById(staffId);
    if (!existingStaff) {
      return NextResponse.json(
        { success: false, error: "Staff member not found" },
        { status: 404 }
      );
    }

    // Delete the staff member
    try {
      await staffService.delete(staffId);
    } catch (error) {
      if (error instanceof StaffInUseError) {
        return NextResponse.json(
          {
            success: false,
            error: `${existingStaff.name} can't be deleted because they created ${error.records.join(", ")}. Deactivate them instead to keep that history.`,
          },
          { status: 409 }
        );
      }
      throw error;
    }

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "deleted",
      entityType: "staff",
      entityId: staffId,
      description: `Deleted staff member "${existingStaff.name}" (${existingStaff.email})`,
      metadata: {
        staffId,
        name: existingStaff.name,
        email: existingStaff.email,
        role: existingStaff.role,
      },
      oldValues: {
        name: existingStaff.name,
        email: existingStaff.email,
        role: existingStaff.role,
        phone: existingStaff.phone,
        isActive: existingStaff.isActive,
      },
    });

    await invalidateStaffCache();
    try {
      await publish("staff:list", { type: "staff_deleted", staffId });
    } catch (e) {
      // Non-fatal
    }

    return NextResponse.json({
      success: true,
      message: "Staff member deleted successfully",
    });
  } catch (error) {
    logger.error("Staff deletion error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
