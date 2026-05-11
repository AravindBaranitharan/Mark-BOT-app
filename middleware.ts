import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { canAccessRoute } from "@/lib/rbac/config";
import { UserRole } from "@prisma/client";

// Prioritize NEXTAUTH_SECRET (legacy) over AUTH_SECRET (new)
const authSecret =
  process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET ?? "change-me-in-env";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Explicitly allow Auth API routes to pass without any middleware logic
  // Auth callbacks need to complete without middleware interference
  const authRoutes = ["/api/auth"];
  if (authRoutes.some((route) => pathname.startsWith(route))) {
    return NextResponse.next();
  }

  // 2. Handle root path "/" explicitly
  // If user is logged in, redirect to their default route (dashboard or teams)
  // If user is not logged in, redirect to login (without callbackUrl)
  if (pathname === "/") {
    const token = await getToken({ req: request, secret: authSecret });
    if (token) {
      // User is logged in, redirect to their default route
      const userRole = token.role as UserRole;
      if (userRole === UserRole.SUPER_ADMIN) {
        return NextResponse.redirect(new URL("/super-admin", request.url));
      }
      // Team managers and members should go to teams, others to dashboard
      if (userRole === UserRole.TEAM_MANAGER || userRole === UserRole.TEAM_MEMBER) {
        return NextResponse.redirect(new URL("/teams", request.url));
      }
      return NextResponse.redirect(new URL("/dashboard", request.url));
    } else {
      // User is not logged in, redirect to login without callbackUrl
      return NextResponse.redirect(new URL("/auth/login", request.url));
    }
  }

  // 3. Define public routes that don't require authentication
  const publicRoutes = ["/auth/login", "/auth/register", "/auth/error"];

  // 4. Get token to check authentication status
  const token = await getToken({ req: request, secret: authSecret });
  const isLoggedIn = !!token;

  // 5. If user IS logged in and tries to access public routes (like login page),
  // redirect them to their default route to prevent going backwards
  if (isLoggedIn && publicRoutes.includes(pathname)) {
    const userRole = token?.role as UserRole;
    if (userRole === UserRole.SUPER_ADMIN) {
      return NextResponse.redirect(new URL("/super-admin", request.url));
    }
    // Team managers and members should go to teams, others to dashboard
    if (userRole === UserRole.TEAM_MANAGER || userRole === UserRole.TEAM_MEMBER) {
      return NextResponse.redirect(new URL("/teams", request.url));
    }
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  // 6. If user is NOT logged in and route is public, allow access
  if (!isLoggedIn && publicRoutes.includes(pathname)) {
    return NextResponse.next();
  }

  // 7. For API routes (except auth), let them through
  // Permissions will be checked in the API route handlers
  // Also track mobile requests for analytics
  if (pathname.startsWith("/api/")) {
    // Track mobile requests
    const isMobile = pathname.startsWith("/api/mobile/") || 
                     request.headers.get("X-Platform") === "mobile";
    
    if (isMobile && process.env.NODE_ENV === "development") {
      const metadata = {
        path: pathname,
        method: request.method,
        appVersion: request.headers.get("X-App-Version"),
        deviceType: request.headers.get("X-Device-Type"),
        deviceId: request.headers.get("X-Device-ID"),
        requestId: request.headers.get("X-Request-ID"),
        timestamp: new Date().toISOString(),
      };
      console.log("[Mobile Request]", metadata);
    }
    
    return NextResponse.next();
  }

  // 8. If user is NOT logged in and trying to access protected route, redirect to login
  if (!isLoggedIn && !publicRoutes.includes(pathname)) {
    const loginUrl = new URL("/auth/login", request.url);
    // Add callback URL to return user to their intended destination after login
    if (pathname !== "/auth/login") {
      loginUrl.searchParams.set("callbackUrl", pathname);
    }
    return NextResponse.redirect(loginUrl);
  }

  // 9. User is authenticated - proceed with role-based access control
  // At this point, we know: user is logged in AND route is NOT public AND route is NOT API
  if (!token) {
    // Safety check - should not reach here if logic is correct
    return NextResponse.redirect(new URL("/auth/login", request.url));
  }

  const userRole = token.role as UserRole;

  // SUPER_ADMIN: only allow /super-admin and shared utility routes.
  // SUPER_ADMIN should never access tenant-scoped pages directly.
  if (userRole === UserRole.SUPER_ADMIN) {
    if (pathname.startsWith("/super-admin")) {
      return NextResponse.next();
    }
    return NextResponse.redirect(new URL("/super-admin", request.url));
  }

  // Non-SUPER_ADMIN users are blocked from /super-admin routes
  if (pathname.startsWith("/super-admin")) {
    if (userRole === UserRole.TEAM_MANAGER || userRole === UserRole.TEAM_MEMBER) {
      return NextResponse.redirect(new URL("/teams", request.url));
    }
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  // Check if user has access to the current route
  const hasAccess = canAccessRoute(userRole, pathname);

  if (!hasAccess) {
    // For CLIENT role, show coming soon overlay instead of redirecting
    if (userRole === UserRole.CLIENT) {
      // Allow access but the page component will show coming soon overlay
      return NextResponse.next();
    }

    // For all other roles without access, redirect to their default route
    // Team managers can access /calendar and /logs, so they only get redirected if accessing other restricted routes
    // Team members should always go to teams
    if (userRole === UserRole.TEAM_MANAGER || userRole === UserRole.TEAM_MEMBER) {
      return NextResponse.redirect(new URL("/teams", request.url));
    }
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  // 10. User is authenticated and has access - allow through
  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    "/((?!api|_next/static|_next/image|favicon.ico).*)",
  ],
};
