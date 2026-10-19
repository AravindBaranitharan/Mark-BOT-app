import { NextRequest, NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "crypto";
import { OrganizationStatus, type NotificationType } from "@prisma/client";
// Cron runs with no user session, so the tenant-scoped client cannot be used. This route
// authenticates itself with CRON_SECRET and reads/writes across organizations on purpose,
// one organization at a time with its id stamped explicitly.
import { prismaUnscoped } from "@/lib/db";
import { getRedisClient } from "@/lib/pubsub";
import { publishToAbly } from "@/lib/realtime";
import { scopeChannel } from "@/lib/realtime/channel-scope";
import { isCacheAvailable } from "@/lib/cache";
import { logger } from "@/lib/logger";
import { DAY_MS, MAX_NOTIFICATIONS_PER_ORG, REMIND_AGAIN_AFTER_DAYS } from "@/lib/pipeline/constants";
import { dropAlreadySent, planNotifications, sentKey } from "@/lib/pipeline/delays";
import { getPipelineDelays } from "@/lib/pipeline/server";
import type { NotificationLevel } from "@/lib/pipeline/types";

export const dynamic = "force-dynamic";

function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = req.headers.get("authorization") ?? "";
  // Hash both sides so the constant-time compare works on equal-length buffers
  const provided = createHash("sha256").update(header).digest();
  const expected = createHash("sha256").update(`Bearer ${secret}`).digest();
  return timingSafeEqual(provided, expected);
}

/**
 * Create a notification with an explicit organizationId (no session available here),
 * then push it to the user's org-scoped realtime channel and drop their cached list.
 * Never throws.
 */
async function createNotification(
  userId: string,
  organizationId: string,
  input: { type: NotificationType; title: string; message: string; link: string },
) {
  try {
    const notification = await prismaUnscoped.notification.create({
      data: { userId, organizationId, ...input },
    });

    if (isCacheAvailable()) {
      try {
        await getRedisClient().del(`t:${organizationId}:notifications:user:${userId}`);
      } catch (error) {
        logger.error("[cron/pipeline] cache invalidation failed", error);
      }
    }

    const channel = scopeChannel(organizationId, `notifications:user:${userId}`);
    const payload = {
      notification: { ...notification, createdAt: notification.createdAt.toISOString() },
    };
    try {
      await getRedisClient().publish(channel, JSON.stringify(payload));
    } catch (error) {
      logger.error("[cron/pipeline] redis publish failed", error);
    }
    await publishToAbly(channel, payload).catch(() => undefined);
    return true;
  } catch (error) {
    logger.error("[cron/pipeline] notification failed for user", userId, error);
    return false;
  }
}

async function run() {
  const now = new Date();
  const counts = {
    organizations: 0,
    itemsWaiting: 0,
    itemsLate: 0,
    planned: 0,
    skippedAlreadySent: 0,
    sent: { due_soon: 0, reminder: 0, escalation: 0 } as Record<NotificationLevel, number>,
    capped: 0,
    errors: 0,
  };

  // Organizations whose access is live (the same states a login would accept)
  const organizations = await prismaUnscoped.organization.findMany({
    where: {
      status: { in: [OrganizationStatus.ACTIVE, OrganizationStatus.TRIAL] },
      trialEndsAt: { gte: now },
    },
    select: { id: true },
  });

  for (const org of organizations) {
    try {
      counts.organizations++;
      const { items } = await getPipelineDelays({
        organizationId: org.id,
        unscoped: true,
        now,
      });
      counts.itemsWaiting += items.length;
      counts.itemsLate += items.filter((i) => i.severity === "overdue" || i.severity === "escalate").length;

      const planned = planNotifications(items, now);
      if (planned.length === 0) continue;
      counts.planned += planned.length;

      // Dedupe: a person who already got this item's notice (same link, which carries the
      // item and level) within the repeat window is not told again
      const since = new Date(now.getTime() - REMIND_AGAIN_AFTER_DAYS * DAY_MS);
      const earlier = await prismaUnscoped.notification.findMany({
        where: {
          organizationId: org.id,
          userId: { in: [...new Set(planned.map((p) => p.userId))] },
          link: { in: [...new Set(planned.map((p) => p.link))] },
          createdAt: { gte: since },
        },
        select: { userId: true, link: true },
      });
      const sent = new Set(earlier.map((n) => sentKey(n.userId, n.link as string)));
      const fresh = dropAlreadySent(planned, sent);
      counts.skippedAlreadySent += planned.length - fresh.length;

      // Escalations first, so a capped first run on a big backlog still reaches the heads
      const order: Record<NotificationLevel, number> = { escalation: 0, reminder: 1, due_soon: 2 };
      const queue = [...fresh].sort((a, b) => order[a.level] - order[b.level]);
      counts.capped += Math.max(0, queue.length - MAX_NOTIFICATIONS_PER_ORG);

      for (const n of queue.slice(0, MAX_NOTIFICATIONS_PER_ORG)) {
        const ok = await createNotification(n.userId, org.id, {
          type: n.type,
          title: n.title,
          message: n.message,
          link: n.link,
        });
        if (ok) counts.sent[n.level]++;
        else counts.errors++;
      }
    } catch (error) {
      counts.errors++;
      logger.error("[cron/pipeline] organization failed", org.id, error);
    }
  }

  return counts;
}

async function handle(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const counts = await run();
    return NextResponse.json({ success: true, ...counts });
  } catch (error) {
    console.error("[cron/pipeline]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
