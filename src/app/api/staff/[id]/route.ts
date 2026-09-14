import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { staffService } from "@/lib/db/services";
import { updateMemberSchema } from "@/lib/validations";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { invalidateStaffCache } from "@/lib/cache/staff";
import { hasPermission } from "@/lib/rbac/guard";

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

    // Only Directors and Team Managers can update staff
    if (!hasPermission(userRole, "UPDATE_STAFF")) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 }
      );
    }

    const { id: staffId } = await context.params;
    const body = await request.json();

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
    await staffService.delete(staffId);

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
