import NextAuth from "next-auth";
import { devLog, logger } from "@/lib/logger";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { userService } from "@/lib/db/services";
import { prismaUnscoped } from "@/lib/db";
import { syncClientUser } from "@/lib/auth/client-user";
import { checkLoginRateLimit, getClientIp } from "@/lib/rate-limit/login-rate-limit";

/** Connection/timeout error codes (Prisma) or message hints that are retryable for login */
function isRetryableLoginError(error: unknown): boolean {
  const code =
    error instanceof Error && "code" in error
      ? (error as { code?: string }).code
      : undefined;
  const message = error instanceof Error ? error.message : String(error);
  const msg = message.toLowerCase();
  return (
    code === "P1001" ||
    code === "P1002" ||
    code === "P1017" ||
    msg.includes("connection") ||
    msg.includes("timeout") ||
    msg.includes("econnrefused") ||
    msg.includes("network")
  );
}

/**
 * Run a login-related DB call with timeout and retries (for idle DB / cold start).
 * Retries only on connection/timeout errors; other errors throw immediately.
 */
async function withLoginRetryAndTimeout<T>(
  fn: () => Promise<T>,
  options?: { retries?: number; timeoutMs?: number; delayMs?: number }
): Promise<T> {
  const retries = options?.retries ?? 3;
  const timeoutMs = options?.timeoutMs ?? 25000;
  const delayMs = options?.delayMs ?? 1500;
  let lastError: unknown;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const result = await new Promise<T>((resolve, reject) => {
        const t = setTimeout(
          () => reject(new Error("Login request timed out. The database may be waking up—please try again.")),
          timeoutMs
        );
        fn()
          .then((r) => {
            clearTimeout(t);
            resolve(r);
          })
          .catch((err) => {
            clearTimeout(t);
            reject(err);
          });
      });
      return result;
    } catch (error) {
      lastError = error;
      const retryable = isRetryableLoginError(error);
      if (attempt < retries && retryable) {
        const wait = delayMs * Math.pow(1.5, attempt - 1);
        devLog.log(
          `[Auth] Login DB attempt ${attempt}/${retries} failed, retrying in ${Math.round(wait)}ms...`,
          error instanceof Error ? error.message : error
        );
        await new Promise((r) => setTimeout(r, wait));
      } else {
        throw lastError;
      }
    }
  }
  throw lastError;
}

// Validate required environment variables in production
if (process.env.NODE_ENV === "production") {
  // Check for NEXTAUTH_SECRET (primary) or AUTH_SECRET (fallback)
  const hasSecret = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET;
  const hasDatabase = !!process.env.DATABASE_URL;

  if (!hasSecret) {
    logger.error(
      "[Auth] WARNING: NEXTAUTH_SECRET or AUTH_SECRET is not set. Using fallback secret. This is insecure in production!",
    );
  }

  if (!hasDatabase) {
    logger.error(
      "[Auth] WARNING: DATABASE_URL is not set. Database operations will fail!",
    );
  }
}

// Mock users for testing without database
const mockUsers = [
  {
    id: "1",
    email: "admin@goaterp.com",
    name: "Admin User",
    password: "$2b$12$LhQYMR/INvNZ1TjqcQdrluG7YjbQK3JyW8h4B6sc6kC4QSYh1Rk.W", // password123
    role: "DIRECTOR",
    avatar: null,
    isActive: true,
  },
  {
    id: "2",
    email: "manager@goaterp.com",
    name: "Project Manager",
    password: "$2b$12$LhQYMR/INvNZ1TjqcQdrluG7YjbQK3JyW8h4B6sc6kC4QSYh1Rk.W", // password123
    role: "PROJECT_MANAGER",
    avatar: null,
    isActive: true,
  },
  {
    id: "3",
    email: "member@goaterp.com",
    name: "Team Member",
    password: "$2b$12$LhQYMR/INvNZ1TjqcQdrluG7YjbQK3JyW8h4B6sc6kC4QSYh1Rk.W", // password123
    role: "TEAM_MEMBER",
    avatar: null,
    isActive: true,
  },
];

// Get the base URL for authentication
// Prioritizes NEXTAUTH_URL (legacy) over AUTH_URL (new), with fallbacks
const getBaseUrl = () => {
  // In production, prioritize NEXTAUTH_URL, then AUTH_URL, then VERCEL_URL
  if (process.env.NODE_ENV === "production") {
    return (
      process.env.NEXTAUTH_URL ||
      process.env.AUTH_URL ||
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined)
    );
  }
  // In development, use localhost
  return (
    process.env.NEXTAUTH_URL || process.env.AUTH_URL || "http://localhost:3000"
  );
};

export const { handlers, auth, signIn, signOut } = NextAuth({
  // Prioritize NEXTAUTH_SECRET (legacy) over AUTH_SECRET (new)
  secret:
    process.env.NEXTAUTH_SECRET ??
    process.env.AUTH_SECRET ??
    "change-me-in-env",
  trustHost:
    process.env.AUTH_TRUST_HOST === "true" ||
    process.env.NEXTAUTH_TRUST_HOST === "true" ||
    true, // Default to true for Vercel deployments
  providers: [
    Credentials({
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials, request) {
        try {
          const email =
            typeof credentials?.email === "string"
              ? credentials.email
              : String(credentials?.email ?? "");
          const password =
            typeof credentials?.password === "string"
              ? credentials.password
              : String(credentials?.password ?? "");

          if (!email || !password) {
            logger.error("[Auth] Missing email or password");
            return null;
          }

          const ip = getClientIp(request.headers);
          const rateLimit = await checkLoginRateLimit(ip, email);
          if (!rateLimit.success) {
            logger.error(`[Auth] Login blocked: rate limit exceeded for ${email} (${ip})`);
            throw new Error("RATE_LIMITED");
          }

          // Try database first, fallback to mock users only in development
          let user;
          const isDevelopment = process.env.NODE_ENV === "development";
          const allowMockUsers =
            isDevelopment || process.env.ALLOW_MOCK_USERS === "true";

          try {
            // Query database with timeout and retries (handles idle DB / cold start)
            user = await withLoginRetryAndTimeout(
              () => userService.findByEmail(email),
              { retries: 3, timeoutMs: 25000, delayMs: 1500 }
            );

            if (user) {
              console.log(`[Auth] User found in database: ${email}`);
            } else {
              console.log(`[Auth] User not found in database: ${email}`);
              // User doesn't exist in database
              // In development, try mock users as fallback
              if (allowMockUsers) {
                user = mockUsers.find((u) => u.email === email);
                if (user) {
                  console.log(
                    `[Auth] Using mock user (development fallback): ${email}`,
                  );
                }
              }
            }
          } catch (dbError) {
            const errorMessage =
              dbError instanceof Error ? dbError.message : "Unknown error";
            const errorName =
              dbError instanceof Error ? dbError.name : "Unknown";
            const errorCode =
              dbError instanceof Error && "code" in dbError
                ? (dbError as any).code
                : undefined;

            // Check for specific Prisma error codes
            const isConnectionError =
              errorCode === "P1001" || // Can't reach database server
              errorCode === "P1002" || // Database server doesn't accept connections
              errorCode === "P1003" || // Database does not exist
              errorCode === "P1017" || // Server has closed the connection
              errorMessage.toLowerCase().includes("connection") ||
              errorMessage.toLowerCase().includes("timeout") ||
              errorMessage.toLowerCase().includes("network");

            // Log error with context
            logger.error("[Auth] Database error during user lookup:", {
              email,
              error: errorMessage,
              errorName,
              errorCode,
              isConnectionError,
              // Only log full stack in development
              ...(isDevelopment && {
                stack: dbError instanceof Error ? dbError.stack : undefined,
              }),
            });

            // In production, database connection errors should prevent authentication
            // In development, fallback to mock users for testing
            if (allowMockUsers && isConnectionError) {
              console.warn(
                "[Auth] Database connection error, falling back to mock users (development only)",
              );
              user = mockUsers.find((u) => u.email === email);
              if (user) {
                console.log(`[Auth] Using mock user (fallback): ${email}`);
              }
            } else if (!allowMockUsers) {
              // In production, if database fails, log detailed error and return null
              logger.error(
                "[Auth] Database error in production - authentication failed",
                {
                  email,
                  error: errorMessage,
                  errorCode,
                  isConnectionError,
                  suggestion: isConnectionError
                    ? "Check DATABASE_URL and database connectivity. Ensure database is accessible from Vercel."
                    : "Check database query and user existence.",
                },
              );
              // Return null to indicate authentication failure
              // This will trigger CredentialsSignin error in NextAuth
              return null;
            } else {
              // Other database errors (non-connection) - user might not exist
              // Don't use mock users for non-connection errors
              logger.error(
                `[Auth] Database query failed (non-connection error): ${errorMessage}`,
              );
              return null;
            }
          }

          // Client accounts created before a User was provisioned for them:
          // create the linked CLIENT user on first login attempt.
          if (!user) {
            const legacyAccount = await prismaUnscoped.clientAccount.findUnique({
              where: { email },
              select: { id: true },
            });
            if (legacyAccount) {
              user = (await syncClientUser(legacyAccount.id)) ?? undefined;
            }
          }

          if (!user) {
            logger.error(`[Auth] User not found: ${email}`);
            return null;
          }

          if (!user.isActive) {
            logger.error(`[Auth] User is inactive: ${email}`);
            return null;
          }

          if (!user.password) {
            logger.error(`[Auth] User has no password: ${email}`);
            return null;
          }

          // Check password
          let isPasswordValid = false;
          try {
            isPasswordValid = await bcrypt.compare(password, user.password);
          } catch (bcryptError) {
            logger.error("[Auth] Bcrypt error:", bcryptError);
            return null;
          }

          if (!isPasswordValid) {
            logger.error(`[Auth] Invalid password for user: ${email}`);
            return null;
          }

          // Block login if the user's organization is suspended, cancelled, or its
          // access window has expired (TRIAL or ACTIVE past trialEndsAt — every org
          // always has one, there is no "unlimited access" state; see
          // prisma/schema.prisma).
          // SUPER_ADMIN has no organizationId so this check is skipped for them.
          const userOrgId = (user as { organizationId?: string | null }).organizationId;
          if (userOrgId) {
            try {
              const org = await prismaUnscoped.organization.findUnique({
                where: { id: userOrgId },
                select: { status: true, name: true, trialEndsAt: true },
              });
              if (!org) {
                logger.error(`[Auth] User ${email} belongs to missing org ${userOrgId}`);
                return null;
              }
              if (org.status === "SUSPENDED") {
                logger.error(`[Auth] Login blocked: org ${org.name} is suspended`);
                throw new Error("WORKSPACE_SUSPENDED");
              }
              if (org.status === "CANCELLED") {
                logger.error(`[Auth] Login blocked: org ${org.name} is cancelled`);
                throw new Error("WORKSPACE_CANCELLED");
              }
              const expired = new Date(org.trialEndsAt).getTime() < Date.now();
              if (expired && org.status === "TRIAL") {
                logger.error(`[Auth] Login blocked: trial expired for org ${org.name}`);
                throw new Error("TRIAL_EXPIRED");
              }
              if (expired && org.status === "ACTIVE") {
                logger.error(`[Auth] Login blocked: subscription expired for org ${org.name}`);
                throw new Error("SUBSCRIPTION_EXPIRED");
              }
            } catch (err) {
              if (
                err instanceof Error &&
                (err.message === "WORKSPACE_SUSPENDED" ||
                  err.message === "WORKSPACE_CANCELLED" ||
                  err.message === "TRIAL_EXPIRED" ||
                  err.message === "SUBSCRIPTION_EXPIRED")
              ) {
                throw err;
              }
              logger.error("[Auth] Failed to check organization status", err);
              return null;
            }
          }

          console.log(`[Auth] Successfully authenticated user: ${email}`);

          return {
            id: user.id,
            email: user.email,
            name: user.name,
            role: user.role,
            avatar: user.avatar,
            organizationId: (user as any).organizationId ?? null,
            isSuperAdmin: user.role === "SUPER_ADMIN",
            requirePasswordChange: (user as any).requirePasswordChange || false,
          };
        } catch (error) {
          if (error instanceof Error && error.message === "RATE_LIMITED") {
            throw error;
          }
          logger.error("[Auth] Unexpected error in authorize:", error);
          logger.error("[Auth] Error details:", {
            message: error instanceof Error ? error.message : "Unknown error",
            stack: error instanceof Error ? error.stack : undefined,
            name: error instanceof Error ? error.name : undefined,
          });
          return null;
        }
      },
    }),
  ],
  session: {
    strategy: "jwt",
  },
  callbacks: {
    async jwt({ token, user, trigger, session: updatedSession }) {
      // When user first signs in, populate token with user data
      if (user) {
        token.id = user.id;
        token.role = (user as any).role;
        token.organizationId = (user as any).organizationId ?? null;
        token.isSuperAdmin = (user as any).role === "SUPER_ADMIN";
        token.requirePasswordChange =
          (user as any).requirePasswordChange || false;
        token.email = user.email;
        token.name = user.name;
        // Ensure sub is set for session callback fallback
        if (!token.sub) {
          token.sub = user.id;
        }
      }

      // Handle session update (e.g., after password change)
      if (trigger === "update" && updatedSession) {
        // Refresh the requirePasswordChange flag and tenant info from database
        try {
          const dbUser = await userService.findByEmail(token.email as string);
          if (dbUser) {
            token.requirePasswordChange = dbUser.requirePasswordChange || false;
            token.organizationId = (dbUser as any).organizationId ?? null;
            token.isSuperAdmin = dbUser.role === "SUPER_ADMIN";
            token.role = dbUser.role;
          }
        } catch (error) {
          logger.error("Error refreshing session:", error);
        }
      }

      return token;
    },
    async session({ session, token }) {
      // Re-verify role/deactivation/org status against the DB on every
      // session read, instead of trusting whatever was cached in the JWT at
      // sign-in (which otherwise rides unchanged for up to the token's full
      // lifetime — 30 days for mobile). This closes the gap where a
      // demotion or deactivation performed by an admin had no effect until
      // the token expired naturally or the client called update() itself
      // (ARCH-11). Applies to SUPER_ADMIN too, since only isActive matters
      // for them (they have no organization to check).
      const userId = (token?.id as string) || (token?.sub as string) || null;
      if (userId) {
        try {
          const dbUser = await prismaUnscoped.user.findUnique({
            where: { id: userId },
            select: {
              role: true,
              isActive: true,
              organizationId: true,
              organization: { select: { status: true, trialEndsAt: true } },
            },
          });

          if (!dbUser || !dbUser.isActive) {
            // Returning a session without a user effectively logs them out on next protected request.
            return { ...session, user: undefined as unknown as typeof session.user };
          }

          const isSuperAdmin = dbUser.role === "SUPER_ADMIN";
          if (!isSuperAdmin && dbUser.organizationId) {
            const org = dbUser.organization;
            const expired =
              !!org &&
              new Date(org.trialEndsAt).getTime() < Date.now() &&
              (org.status === "TRIAL" || org.status === "ACTIVE");
            if (
              !org ||
              org.status === "SUSPENDED" ||
              org.status === "CANCELLED" ||
              expired
            ) {
              return { ...session, user: undefined as unknown as typeof session.user };
            }
          }

          // Reflect the freshly-verified values for this session read.
          token.role = dbUser.role;
          token.organizationId = dbUser.organizationId ?? null;
          token.isSuperAdmin = isSuperAdmin;
        } catch (err) {
          // Fail open on a DB blip rather than locking everyone out — same
          // trade-off the previous org-only check made.
          logger.error("[Auth] session-callback user check failed", err);
        }
      }

      // Ensure session.user exists and has required properties
      if (session.user && token) {
        // Use token.id or fallback to token.sub (which should be set in JWT callback)
        session.user.id = (token.id as string) || (token.sub as string) || "";
        session.user.role = (token.role as any) || null;
        (session.user as any).organizationId =
          (token.organizationId as string | null) ?? null;
        (session.user as any).isSuperAdmin =
          Boolean(token.isSuperAdmin);
        // Type assertion for custom property
        (session.user as any).requirePasswordChange =
          (token.requirePasswordChange as boolean) || false;

        // Ensure email and name are set
        if (token.email) {
          session.user.email = token.email as string;
        }
        if (token.name) {
          session.user.name = token.name as string;
        }
      }

      return session;
    },
    async redirect({ url, baseUrl }) {
      // Prevent redirect loops - if URL is the same as baseUrl, don't redirect
      // This happens when NextAuth calls redirect during normal requests
      if (url === baseUrl || url === `${baseUrl}/`) {
        // Return the URL as-is to prevent redirect loops
        // NextAuth will handle this gracefully
        return url;
      }

      // Handle relative URLs (starting with /)
      if (url.startsWith("/")) {
        // For logout, redirect to login page
        if (url === "/" || url === "/auth/login") {
          return `${baseUrl}/auth/login`;
        }
        // For other relative URLs, append to baseUrl
        return `${baseUrl}${url}`;
      }

      // Handle absolute URLs
      try {
        const urlObj = new URL(url);
        const baseUrlObj = new URL(baseUrl);

        // If URL is from the same origin
        if (urlObj.origin === baseUrlObj.origin) {
          // If the pathname is just "/", return as-is to prevent loops
          if (urlObj.pathname === "/" || urlObj.pathname === "") {
            return url;
          }
          // Otherwise return the full URL
          return url;
        }
      } catch (error) {
        // Invalid URL - return baseUrl to prevent loops
        if (process.env.NODE_ENV === "development") {
          logger.error("[Auth] Invalid URL in redirect:", url, error);
        }
        return baseUrl;
      }

      // Default to baseUrl to prevent redirect loops
      return baseUrl;
    },
  },
  // Custom logger: avoids Auth.js DEBUG_ENABLED warning and keeps logging production-safe (no-op in prod).
  logger: {
    error: (code, ...message) => logger.error("[Auth]", code, ...message),
    warn: (code, ...message) => devLog.warn("[Auth]", code, ...message),
    debug: (code, ...message) => devLog.log("[Auth]", code, ...message),
  },
  pages: {
    signIn: "/auth/login",
  },
});

export const { GET, POST } = handlers;
