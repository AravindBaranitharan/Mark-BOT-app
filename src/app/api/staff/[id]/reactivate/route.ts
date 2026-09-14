import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { invalidateStaffCache } from "@/lib/cache/staff";
import { hasPermission } from "@/lib/rbac/guard";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id: userId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const userRole = session.user.role;

    // Only Directors can reactivate accounts
    if (!hasPermission(userRole, "MANAGE_STAFF_ACCOUNTS")) {
      return NextResponse.json(
        {
          success: false,
          error: "Only directors can reactivate user accounts",
        },
        { status: 403 }
      );
    }

    // Check if user exists
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      return NextResponse.json(
        { success: false, error: "User not found" },
        { status: 404 }
      );
    }

    // Check if user has an account
    if (!user.password) {
      return NextResponse.json(
        { success: false, error: "User doesn't have an account yet" },
        { status: 400 }
      );
    }

    // Check if user is already active
    if (user.isActive) {
      return NextResponse.json(
        { success: false, error: "User account is already active" },
        { status: 400 }
      );
    }

    // Reactivate the user
    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: {
        isActive: true,
      },
    });

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "reactivated",
      entityType: "staff",
      entityId: userId,
      description: `Reactivated account for "${user.name}" (${user.email})`,
      metadata: {
        staffId: userId,
        name: user.name,
        email: user.email,
      },
      oldValues: {
        isActive: user.isActive,
      },
      newValues: {
        isActive: updatedUser.isActive,
      },
    });

    await invalidateStaffCache();
    try {
      await publish("staff:list", { type: "staff_updated", staffId: userId });
    } catch (e) {
      // Non-fatal
    }

    return NextResponse.json({
      success: true,
      message: "User account reactivated successfully",
    });
  } catch (error) {
    logger.error("Account reactivation error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
