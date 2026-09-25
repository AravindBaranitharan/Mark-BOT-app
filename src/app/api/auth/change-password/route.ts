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

    // The current/temp password must always be verified, including on a
    // forced change (requirePasswordChange === true). Skipping this check
    // during a forced change left the exact window a hijacked session is
    // most valuable — right after a reset, before the real user logs back
    // in — with no "prove you know the current secret" check (ARCH-09).
    if (!providedOldPassword) {
      return NextResponse.json(
        {
          success: false,
          error: "Current password is required",
        },
        { status: 400 }
      );
    }

    const isOldPasswordValid = await bcrypt.compare(
      providedOldPassword,
      user.password
    );

    if (!isOldPasswordValid) {
      return NextResponse.json(
        { success: false, error: "Current password is incorrect" },
        { status: 400 }
      );
    }

    // Reject "changing" the password to the same value it already is —
    // otherwise a forced change (e.g. after a suspected compromise) isn't
    // guaranteed to actually rotate the secret (UX-03).
    const isSameAsCurrent = await bcrypt.compare(newPassword, user.password);
    if (isSameAsCurrent) {
      return NextResponse.json(
        {
          success: false,
          error: "New password must be different from the current password",
        },
        { status: 400 }
      );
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

    // Keep the client portal account's stored hash in step with the login
    if (user.role === "CLIENT") {
      await prisma.clientAccount.updateMany({
        where: { userId: user.id },
        data: { password: hashedPassword },
      });
    }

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
