import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { getAblyRest } from "@/lib/realtime";
import { logger } from "@/lib/logger";
import { resolveChannelOrgPrefix, scopeChannel } from "@/lib/realtime/channel-scope";

/**
 * Mints a short-lived, per-user, channel-scoped Ably token request from the
 * caller's NextAuth session. The browser (AblyProvider) points its Realtime
 * client's `authUrl` here instead of embedding the raw ABLY_API_KEY, so the
 * full API key never reaches the client bundle or an unauthenticated visitor.
 *
 * Only the web app uses Ably today (see src/app/layout.tsx), so this checks
 * the NextAuth cookie session only — not the mobile Bearer JWT.
 *
 * Capability design: broadcast/entity channels (a shoot/task/client changed)
 * get a subscribe-only grant scoped to the caller's own organization only —
 * every channel name is namespaced "org:{organizationId}:..." (BACK-01), so
 * a token minted for one tenant can never subscribe to another tenant's
 * traffic even though the underlying event names are shared. The channels
 * that are ALSO scoped to an individual (notifications, "assigned to me"
 * tasks/todos, personal attendance/leave-request/sidebar updates) are
 * additionally restricted to that caller's own id within their org.
 */
export async function GET() {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401 },
    );
  }

  const rest = getAblyRest();
  if (!rest) {
    // ABLY_API_KEY not configured — realtime is a graceful-degradation
    // feature (see docs/CREDENTIALS.md), so fail without alarming logs.
    return NextResponse.json(
      { error: "Realtime is not configured" },
      { status: 503 },
    );
  }

  const orgPrefix = resolveChannelOrgPrefix(
    session!.user.organizationId,
    session!.user.isSuperAdmin,
  );
  const ns = (channel: string) => scopeChannel(orgPrefix, channel);

  const capability: Record<string, string[]> = {
    // Broadcast / entity channels — not identity-scoped, safe to grant
    // broadly within the caller's own org namespace.
    [ns("activity-logs:new")]: ["subscribe"],
    [ns("activity-logs:team:*")]: ["subscribe"],
    [ns("attendance:all")]: ["subscribe"],
    [ns("attendance:date:*")]: ["subscribe"],
    [ns("calendar:events")]: ["subscribe"],
    [ns("clients:*")]: ["subscribe"],
    [ns("deadlines:*")]: ["subscribe"],
    [ns("leave-requests:updated")]: ["subscribe"],
    [ns("posting-records:created")]: ["subscribe"],
    [ns("posting-records:status-changed")]: ["subscribe"],
    [ns("posting-records:updated")]: ["subscribe"],
    [ns("posting-records:client:*")]: ["subscribe"],
    [ns("reels:*")]: ["subscribe"],
    [ns("shoots:*")]: ["subscribe"],
    [ns("staff:list")]: ["subscribe"],
    [ns("tasks:created")]: ["subscribe"],
    [ns("tasks:deleted")]: ["subscribe"],
    [ns("tasks:status-changed")]: ["subscribe"],
    [ns("tasks:updated")]: ["subscribe"],
    [ns("teams:*")]: ["subscribe"],
    [ns("todos:created")]: ["subscribe"],
    [ns("todos:deleted")]: ["subscribe"],
    [ns("todos:updated")]: ["subscribe"],
    [ns("todos:team:*")]: ["subscribe"],
    [ns("topics:*")]: ["subscribe"],

    // Identity-scoped channels — this caller's own id, within their org, only.
    [ns(`notifications:user:${userId}`)]: ["subscribe"],
    [ns(`tasks:user:${userId}`)]: ["subscribe"],
    [ns(`todos:user:${userId}`)]: ["subscribe"],
    [ns(`attendance:user:${userId}`)]: ["subscribe"],
    [ns(`attendance:hourly:user:${userId}`)]: ["subscribe"],
    [ns(`leave-requests:user:${userId}`)]: ["subscribe"],
    [ns(`posting-records:manager:${userId}`)]: ["subscribe"],
    [ns(`user:${userId}:sidebar`)]: ["subscribe"],
  };

  try {
    const tokenRequest = await rest.auth.createTokenRequest({
      clientId: userId,
      capability: JSON.stringify(capability),
      ttl: 60 * 60 * 1000, // 1 hour — short-lived; ably-js auto-renews via authUrl
    });
    return NextResponse.json(tokenRequest);
  } catch (error) {
    logger.error("[Ably] Failed to mint token request", error);
    return NextResponse.json(
      { error: "Failed to create realtime token" },
      { status: 500 },
    );
  }
}
