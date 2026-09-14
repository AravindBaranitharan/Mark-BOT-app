import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { getAblyRest } from "@/lib/realtime";
import { logger } from "@/lib/logger";

/**
 * Mints a short-lived, per-user, channel-scoped Ably token request from the
 * caller's NextAuth session. The browser (AblyProvider) points its Realtime
 * client's `authUrl` here instead of embedding the raw ABLY_API_KEY, so the
 * full API key never reaches the client bundle or an unauthenticated visitor.
 *
 * Only the web app uses Ably today (see src/app/layout.tsx), so this checks
 * the NextAuth cookie session only — not the mobile Bearer JWT.
 *
 * Capability design: most channels in this app broadcast org-wide events
 * (a shoot/task/client changed) with no per-tenant or per-user namespacing
 * yet (tracked separately — see docs/security/ARCHITECTURE-SECURITY-FINDINGS.md
 * #3's note on channel naming). Those get a broad subscribe-only grant so
 * existing realtime features keep working. The channels that ARE scoped to
 * an individual (notifications, "assigned to me" tasks/todos, personal
 * attendance/leave-request/sidebar updates) are restricted to that caller's
 * own id — nobody can mint a token that reads another user's channel.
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

  const capability: Record<string, string[]> = {
    // Broadcast / entity channels — not identity-scoped, safe to grant broadly.
    "activity-logs:new": ["subscribe"],
    "activity-logs:team:*": ["subscribe"],
    "attendance:all": ["subscribe"],
    "attendance:date:*": ["subscribe"],
    "calendar:events": ["subscribe"],
    "clients:*": ["subscribe"],
    "deadlines:*": ["subscribe"],
    "leave-requests:updated": ["subscribe"],
    "posting-records:created": ["subscribe"],
    "posting-records:status-changed": ["subscribe"],
    "posting-records:updated": ["subscribe"],
    "posting-records:client:*": ["subscribe"],
    "reels:*": ["subscribe"],
    "shoots:*": ["subscribe"],
    "staff:list": ["subscribe"],
    "tasks:created": ["subscribe"],
    "tasks:deleted": ["subscribe"],
    "tasks:status-changed": ["subscribe"],
    "tasks:updated": ["subscribe"],
    "teams:*": ["subscribe"],
    "todos:created": ["subscribe"],
    "todos:deleted": ["subscribe"],
    "todos:updated": ["subscribe"],
    "todos:team:*": ["subscribe"],
    "topics:*": ["subscribe"],

    // Identity-scoped channels — this caller's own id only.
    [`notifications:user:${userId}`]: ["subscribe"],
    [`tasks:user:${userId}`]: ["subscribe"],
    [`todos:user:${userId}`]: ["subscribe"],
    [`attendance:user:${userId}`]: ["subscribe"],
    [`attendance:hourly:user:${userId}`]: ["subscribe"],
    [`leave-requests:user:${userId}`]: ["subscribe"],
    [`posting-records:manager:${userId}`]: ["subscribe"],
    [`user:${userId}:sidebar`]: ["subscribe"],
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
