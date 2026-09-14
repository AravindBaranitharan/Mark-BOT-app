import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { staffService } from "@/lib/db/services";
import { addMemberSchema } from "@/lib/validations";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import {
  getCachedStaffList,
  setCachedStaffList,
  invalidateStaffCache,
} from "@/lib/cache/staff";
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

    const { searchParams } = new URL(request.url);
    const teamId = searchParams.get("teamId") || undefined;
    const position = searchParams.get("position") || undefined;

    const cached = await getCachedStaffList(teamId, position);
    if (cached != null) {
      return NextResponse.json({ success: true, data: cached });
    }

    const staff = await staffService.findAll({
      teamId,
      position,
    });

    await setCachedStaffList(staff, teamId, position);

    return NextResponse.json({
      success: true,
      data: staff,
    });
  } catch (error) {
    logger.error("Staff fetch error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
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

    // Only Directors and Team Managers can add staff
    if (!hasPermission(userRole, "CREATE_STAFF")) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 }
      );
    }

    const body = await request.json();

    // Convert hireDate string to Date object if provided
    if (body.hireDate && typeof body.hireDate === "string") {
      body.hireDate = new Date(body.hireDate);
    }

    if (body.position === "") {
      body.position = undefined;
    }

    // Validate the data
    const validatedData = addMemberSchema.parse(body);

    // Create the staff member
    const staffMember = await staffService.create(validatedData);

    if (!staffMember) {
      return NextResponse.json(
        { success: false, error: "Failed to create staff member" },
        { status: 500 }
      );
    }

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "created",
      entityType: "staff",
      entityId: staffMember.id,
      description: `Added staff member "${staffMember.name}" (${staffMember.email})`,
      metadata: {
        staffId: staffMember.id,
        name: staffMember.name,
        email: staffMember.email,
        role: staffMember.role,
        position: staffMember.position,
      },
      newValues: {
        name: staffMember.name,
        email: staffMember.email,
        role: staffMember.role,
        phone: staffMember.phone,
        hireDate: staffMember.hireDate,
        position: staffMember.position,
      },
    });

    await invalidateStaffCache();
    try {
      await publish("staff:list", { type: "staff_created", staff: staffMember });
    } catch (e) {
      // Non-fatal
    }

    return NextResponse.json({
      success: true,
      data: staffMember,
      message: "Staff member added successfully",
    });
  } catch (error) {
    logger.error("Staff creation error:", error);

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
