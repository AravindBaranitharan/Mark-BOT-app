import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import bcrypt from "bcryptjs";
import { registerSchema } from "@/lib/validations";
import { userService } from "@/lib/db/services";
import { auth } from "@/lib/auth/config";
import { UserRole } from "@prisma/client";
import { hasPermission } from "@/lib/rbac/guard";

export async function POST(request: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );
    }

    if (!hasPermission(session.user.role, "CREATE_USER")) {
      return NextResponse.json(
        { success: false, error: "Forbidden" },
        { status: 403 }
      );
    }

    const body = await request.json();
    const validatedData = registerSchema.parse(body);

    // SUPER_ADMIN is the platform owner and bypasses tenant scoping; a tenant
    // Director must never be able to mint one.
    if (validatedData.role === UserRole.SUPER_ADMIN) {
      return NextResponse.json(
        { success: false, error: "That role can't be assigned here" },
        { status: 403 }
      );
    }

    // Check if user already exists
    const existingUser = await userService.findByEmail(validatedData.email);

    if (existingUser) {
      return NextResponse.json(
        { success: false, error: "User with this email already exists" },
        { status: 400 }
      );
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(validatedData.password, 12);

    // Create user in database
    const user = await userService.create({
      name: validatedData.name,
      email: validatedData.email,
      password: hashedPassword,
      role: validatedData.role,
    });

    return NextResponse.json({
      success: true,
      data: user,
      message: "User created successfully",
    });
  } catch (error) {
    logger.error("Registration error:", error);

    if (error instanceof Error && error.name === "ZodError") {
      return NextResponse.json(
        { success: false, error: "Invalid input data" },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { success: false, error: "Internal server error" },
      { status: 500 }
    );
  }
}
