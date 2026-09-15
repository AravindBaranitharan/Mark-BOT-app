import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/db";
import { SignJWT } from "jose";
import bcrypt from "bcryptjs";
import { checkLoginRateLimit, getClientIp } from "@/lib/rate-limit/login-rate-limit";

// Mobile-specific login endpoint that returns JWT token
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email, password } = body;

    if (!email || !password) {
      return NextResponse.json(
        { success: false, error: "Email and password are required" },
        { status: 400 }
      );
    }

    const ip = getClientIp(request.headers);
    const rateLimit = await checkLoginRateLimit(ip, email);
    if (!rateLimit.success) {
      return NextResponse.json(
        { success: false, error: "Too many login attempts. Please try again later." },
        {
          status: 429,
          headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
        }
      );
    }

    // Find user in database
    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      return NextResponse.json(
        { success: false, error: "Invalid email or password" },
        { status: 401 }
      );
    }

    if (!user.isActive) {
      return NextResponse.json(
        { success: false, error: "User account is inactive" },
        { status: 401 }
      );
    }

    if (!user.password) {
      return NextResponse.json(
        { success: false, error: "User has no password set" },
        { status: 401 }
      );
    }

    // Verify password
    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
      return NextResponse.json(
        { success: false, error: "Invalid email or password" },
        { status: 401 }
      );
    }

    // Get secret and validate it
    const secretString =
      process.env.NEXTAUTH_SECRET ||
      process.env.AUTH_SECRET ||
      "change-me-in-env";

    if (!secretString || secretString === "change-me-in-env") {
      logger.error(
        "[Mobile Login] AUTH_SECRET or NEXTAUTH_SECRET must be set in environment variables"
      );
      return NextResponse.json(
        { success: false, error: "Server configuration error" },
        { status: 500 }
      );
    }

    // Convert secret to Uint8Array for jose library
    const secret = new TextEncoder().encode(secretString);
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 30); // 30 days expiration

    // Generate JWT token using jose library (same library NextAuth uses)
    // organizationId/isSuperAdmin are embedded so the Prisma tenant-scoping
    // extension (resolveScope() in tenant-extension.ts) can enforce org
    // isolation for mobile requests, which never establish a NextAuth cookie
    // session. Keep these claims in sync with the web session's jwt() callback
    // in auth/config.ts.
    const token = await new SignJWT({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      organizationId: (user as any).organizationId ?? null,
      isSuperAdmin: user.role === "SUPER_ADMIN",
      sub: user.id,
    })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("30d")
      .sign(secret);

    return NextResponse.json({
      success: true,
      data: {
        token,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          avatar: user.avatar,
        },
        expiresAt: expiresAt.toISOString(),
      },
    });
  } catch (error) {
    logger.error("[Mobile Login] Error:", error);
    const errorMessage =
      error instanceof Error ? error.message : "Internal server error";
    return NextResponse.json(
      {
        success: false,
        error: process.env.NODE_ENV === "development" ? errorMessage : "Internal server error",
      },
      { status: 500 }
    );
  }
}

