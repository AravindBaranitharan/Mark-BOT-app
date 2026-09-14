import { NextRequest } from "next/server";
import { logger } from "@/lib/logger";
import { jwtVerify } from "jose";
import { prisma } from "@/lib/db";
import { auth } from "@/lib/auth/config";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: string;
  avatar?: string | null;
  organizationId?: string | null;
  isSuperAdmin?: boolean;
}

/**
 * Verifies JWT token from Authorization header and returns user data
 * Used for mobile app authentication
 */
export async function verifyMobileToken(
  request: NextRequest
): Promise<AuthenticatedUser | null> {
  try {
    // Get Authorization header
    const authHeader = request.headers.get("authorization");

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return null;
    }

    // Extract token
    const token = authHeader.substring(7); // Remove "Bearer " prefix

    if (!token) {
      return null;
    }

    // Get secret
    const secretString =
      process.env.NEXTAUTH_SECRET ||
      process.env.AUTH_SECRET ||
      "change-me-in-env";

    if (!secretString || secretString === "change-me-in-env") {
      logger.error("[Mobile Auth] AUTH_SECRET or NEXTAUTH_SECRET must be set");
      return null;
    }

    // Convert secret to Uint8Array for jose library
    const secret = new TextEncoder().encode(secretString);

    // Verify token
    const { payload } = await jwtVerify(token, secret);

    // Extract user data from payload
    const userId = payload.id || payload.sub;
    const email = payload.email as string;
    const name = payload.name as string;
    const role = payload.role as string;

    if (!userId || !email || !name || !role) {
      logger.error(
        "[Mobile Auth] Invalid token payload - missing required fields"
      );
      return null;
    }

    // Optionally verify user still exists and is active
    const user = await prisma.user.findUnique({
      where: { id: userId as string },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        avatar: true,
        isActive: true,
        organizationId: true,
      },
    });

    if (!user || !user.isActive) {
      logger.error("[Mobile Auth] User not found or inactive");
      return null;
    }

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      avatar: user.avatar,
      // Read fresh from the DB rather than trusting the (up to 30-day-old)
      // JWT claim, so an org reassignment takes effect without a re-login.
      organizationId: user.organizationId,
      isSuperAdmin: user.role === "SUPER_ADMIN",
    };
  } catch (error) {
    logger.error("[Mobile Auth] Token verification failed:", error);
    return null;
  }
}

/**
 * Gets authenticated user from either session (web) or JWT token (mobile)
 * This is the main function to use in API routes to support both authentication methods
 */
export async function getAuthenticatedUser(
  request: NextRequest
): Promise<AuthenticatedUser | null> {
  // First try to get user from JWT token (mobile app)
  const mobileUser = await verifyMobileToken(request);
  if (mobileUser) {
    return mobileUser;
  }

  // Fall back to NextAuth session (web app)
  try {
    const session = await auth();
    if (session?.user) {
      return {
        id: session.user.id,
        email: session.user.email,
        name: session.user.name,
        role: session.user.role,
        avatar: (session.user as any).avatar,
      };
    }
  } catch (error) {
    // If session check fails, that's okay - we'll return null
    logger.error("[Auth] Session check failed:", error);
  }

  return null;
}
