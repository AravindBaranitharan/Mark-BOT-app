import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import bcrypt from "bcryptjs";

export async function POST(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.email) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    const body = await request.json();
    const { oldPassword, currentPassword, newPassword } = body;

    // Accept both oldPassword and currentPassword for backward compatibility
    const providedOldPassword = oldPassword || currentPassword;

    if (!newPassword || newPassword.length < 8) {
      return NextResponse.json(
        {
          success: false,
          error: "Password must be at least 8 characters long",
        },
        { status: 400 }
      );
    }

    // Find the user
    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
    });

    if (!user) {
      return NextResponse.json(
        { success: false, error: "User not found" },
        { status: 404 }
      );
    }

    if (!user.password) {
      return NextResponse.json(
        { success: false, error: "User has no password set" },
        { status: 400 }
      );
    }

    // Check if password change is required (forced change)
    // If requirePasswordChange is true, old password is not required
    const isForcedChange = user.requirePasswordChange === true;

    // If not a forced change, old password is required
    if (!isForcedChange) {
      if (!providedOldPassword) {
        return NextResponse.json(
          {
            success: false,
            error: "Old password is required",
          },
          { status: 400 }
        );
      }

      // Validate old password
      const isOldPasswordValid = await bcrypt.compare(
        providedOldPassword,
        user.password
      );

      if (!isOldPasswordValid) {
        return NextResponse.json(
          { success: false, error: "Old password is incorrect" },
          { status: 400 }
        );
      }
    }

    // Hash the new password
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    // Update the password and clear the requirePasswordChange flag
    await prisma.user.update({
      where: { email: session.user.email },
      data: {
        password: hashedPassword,
        requirePasswordChange: false,
        lastPasswordChange: new Date(),
      },
    });

    return NextResponse.json({
      success: true,
      message: "Password changed successfully",
    });
  } catch (error) {
    logger.error("Password change error:", error);
    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
