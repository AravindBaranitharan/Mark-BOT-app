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
import { checkCanAssignRole, parseUserRole } from "@/lib/rbac/role-assignment";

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
    // BACK-03: this endpoint had no take/skip at all — add bounded pagination.
    const limit = Math.min(
      parseInt(searchParams.get("limit") || "500", 10) || 500,
      1000,
    );
    const offset = Math.max(
      parseInt(searchParams.get("offset") || "0", 10) || 0,
      0,
    );
    const cacheable = offset === 0;

    if (cacheable) {
      const cached = await getCachedStaffList(teamId, position, limit);
      if (cached != null) {
        return NextResponse.json({
          success: true,
          data: cached.data,
          pagination: {
            total: cached.total,
            limit,
            offset,
            hasMore: offset + limit < cached.total,
          },
        });
      }
    }

    const { data: staff, total } = await staffService.findAll(
      { teamId, position },
      { take: limit, skip: offset },
    );

    if (cacheable) {
      await setCachedStaffList({ data: staff, total }, teamId, position, limit);
    }

    return NextResponse.json({
      success: true,
      data: staff,
      pagination: { total, limit, offset, hasMore: offset + limit < total },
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

    // Nobody can create an account above their own level: a Team Manager may
    // only add Team Members (Directors may assign any staff role, never
    // SUPER_ADMIN or CLIENT).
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
