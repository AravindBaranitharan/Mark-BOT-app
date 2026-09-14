import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import bcrypt from "bcryptjs";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { publish } from "@/lib/pubsub";
import { invalidateStaffCache } from "@/lib/cache/staff";
import { sendAccountCreatedEmail } from "@/lib/email/service";
import { hasPermission } from "@/lib/rbac/guard";

// Generate a random temporary password
function generateTempPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%";
  let password = "";
  for (let i = 0; i < 12; i++) {
    password += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return password;
}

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

    // Only Directors can create accounts
    if (!hasPermission(userRole, "MANAGE_STAFF_ACCOUNTS")) {
      return NextResponse.json(
        { success: false, error: "Only directors can create user accounts" },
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

    // Check if user already has a password (account already created)
    if (user.password) {
      return NextResponse.json(
        { success: false, error: "User already has an account" },
        { status: 400 }
      );
    }

    // Generate temporary password
    const tempPassword = generateTempPassword();
    const hashedPassword = await bcrypt.hash(tempPassword, 10);

    // Update user with password and set requirePasswordChange flag
    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: {
        password: hashedPassword,
        requirePasswordChange: true,
      },
    });

    // Log the activity
    await createActivityLog({
      userId: session.user.id,
      action: "account_created",
      entityType: "staff",
      entityId: userId,
      description: `Created account for "${user.name}" (${user.email})`,
      metadata: {
        staffId: userId,
        name: user.name,
        email: user.email,
      },
      oldValues: {
        hasPassword: !!user.password,
        requirePasswordChange: user.requirePasswordChange,
      },
      newValues: {
        hasPassword: !!updatedUser.password,
        requirePasswordChange: updatedUser.requirePasswordChange,
      },
    });

    await invalidateStaffCache();
    try {
      await publish("staff:list", { type: "staff_updated", staffId: userId });
    } catch (e) {
      // Non-fatal
    }

    // Email the new account credentials
    if (user.email) {
      try {
        await sendAccountCreatedEmail({
          to: user.email,
          name: user.name || user.email,
          email: user.email,
          tempPassword,
        });
      } catch (emailErr) {
        logger.error("Failed to send account creation email:", emailErr);
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        email: user.email,
        tempPassword: tempPassword,
      },
      message: "Account created successfully",
    });
  } catch (error) {
    logger.error("Account creation error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
