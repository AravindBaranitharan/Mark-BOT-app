import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { invalidateStaffCache } from "@/lib/cache/staff";
import { hasPermission } from "@/lib/rbac/guard";

export async function PATCH(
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

    // Only Directors and Project Managers can close staff
    if (!hasPermission(userRole, "CLOSE_STAFF")) {
      return NextResponse.json(
        { success: false, error: "Only directors and project managers can close staff members" },
        { status: 403 }
      );
    }

    const { id: staffId } = await context.params;
    const body = await request.json();
    const { terminationType, lastDate } = body;

    if (!terminationType || !lastDate) {
      return NextResponse.json(
        { success: false, error: "Termination type and last date are required" },
        { status: 400 }
      );
    }

    if (terminationType !== "FIRED" && terminationType !== "RESIGNED") {
      return NextResponse.json(
        { success: false, error: "Invalid termination type" },
        { status: 400 }
      );
    }

    // Check if staff member exists
    const existingStaff = await prisma.user.findUnique({
      where: { id: staffId },
    });

    if (!existingStaff) {
      return NextResponse.json(
        { success: false, error: "Staff member not found" },
        { status: 404 }
      );
    }

    // Update the staff member
    const updatedStaff = await prisma.user.update({
      where: { id: staffId },
      data: {
        isActive: false,
        lastDate: new Date(lastDate),
        terminationType: terminationType,
      },
    });

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "closed",
      entityType: "staff",
      entityId: staffId,
      description: `Closed staff member "${existingStaff.name}" (${existingStaff.email}) - ${terminationType === "FIRED" ? "Terminated" : "Resigned"} on ${new Date(lastDate).toLocaleDateString()}`,
      metadata: {
        staffId,
        name: existingStaff.name,
        email: existingStaff.email,
        role: existingStaff.role,
        terminationType,
        lastDate,
      },
      oldValues: {
        name: existingStaff.name,
        email: existingStaff.email,
        role: existingStaff.role,
        isActive: existingStaff.isActive,
      },
      newValues: {
        name: existingStaff.name,
        email: existingStaff.email,
        role: existingStaff.role,
        isActive: false,
        terminationType,
        lastDate,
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
      data: {
        ...updatedStaff,
        terminationType,
        lastDate,
      },
      message: "Staff member closed successfully",
    });
  } catch (error) {
    logger.error("Staff close error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}

