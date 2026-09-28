import { NextRequest, NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "crypto";
import { InvoiceStatus, UserRole, type NotificationType } from "@prisma/client";
// Cron runs with no user session, so the tenant-scoped client cannot be used. This route
// authenticates itself with CRON_SECRET and reads/writes across organizations on purpose.
import { prismaUnscoped } from "@/lib/db";
import { getRedisClient } from "@/lib/pubsub";
import { publishToAbly } from "@/lib/realtime";
import { scopeChannel } from "@/lib/realtime/channel-scope";
import { isCacheAvailable } from "@/lib/cache";
import { logger } from "@/lib/logger";
import { invoiceTargetsPortalUser } from "@/lib/invoices/recipients";

export const dynamic = "force-dynamic";

const DUE_SOON_DAYS = 3;
const BATCH_LIMIT = 500;
const CLIENT_INVOICES_LINK = "/client-portal/invoices";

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
  organizationId: string | null,
  input: { type: NotificationType; title: string; message: string; link?: string },
) {
  try {
    const notification = await prismaUnscoped.notification.create({
      data: { userId, organizationId, ...input },
    });

    const orgScope = organizationId ?? "_global";
    if (isCacheAvailable()) {
      try {
        await getRedisClient().del(`t:${orgScope}:notifications:user:${userId}`);
      } catch (error) {
        logger.error("[cron/invoices] cache invalidation failed", error);
      }
    }

    const channel = scopeChannel(orgScope, `notifications:user:${userId}`);
    const payload = {
      notification: { ...notification, createdAt: notification.createdAt.toISOString() },
    };
    try {
      await getRedisClient().publish(channel, JSON.stringify(payload));
    } catch (error) {
      logger.error("[cron/invoices] redis publish failed", error);
    }
    await publishToAbly(channel, payload).catch(() => undefined);
    return true;
  } catch (error) {
    logger.error("[cron/invoices] notification failed for user", userId, error);
    return false;
  }
}

/** Portal login to alert for this invoice, or null when none exists or it was addressed to another contact. */
async function getClientUserId(
  clientId: string,
  recipientEmail: string | null,
): Promise<string | null> {
  const account = await prismaUnscoped.clientAccount.findFirst({
    where: { clientId },
    select: { userId: true, email: true },
  });
  if (!account?.userId || !invoiceTargetsPortalUser(recipientEmail, account.email)) return null;
  return account.userId;
}

function formatAmount(amount: unknown): string {
  return Number(amount).toLocaleString("en-IN");
}

async function run() {
  const now = new Date();
  const soon = new Date(now.getTime() + DUE_SOON_DAYS * 24 * 60 * 60 * 1000);
  const counts = {
    markedOverdue: 0,
    overdueClientNotified: 0,
    overdueStaffNotified: 0,
    dueSoonReminders: 0,
    errors: 0,
  };

  // (a) SENT invoices past due -> OVERDUE
  const overdue = await prismaUnscoped.invoice.findMany({
    where: { status: InvoiceStatus.SENT, dueDate: { lt: now } },
    include: { client: { select: { id: true, name: true, organizationId: true } } },
    orderBy: { dueDate: "asc" },
    take: BATCH_LIMIT,
  });

  for (const invoice of overdue) {
    try {
      // Claim the invoice atomically so overlapping runs never double-notify
      const claimed = await prismaUnscoped.invoice.updateMany({
        where: { id: invoice.id, status: InvoiceStatus.SENT },
        data: { status: InvoiceStatus.OVERDUE, overdueNotifiedAt: now },
      });
      if (claimed.count === 0) continue;
      counts.markedOverdue++;

      const organizationId = invoice.organizationId ?? invoice.client?.organizationId ?? null;
      const dueLabel = new Date(invoice.dueDate).toLocaleDateString("en-GB");

      const clientUserId = await getClientUserId(invoice.clientId, invoice.recipientEmail);
      if (clientUserId) {
        const ok = await createNotification(clientUserId, organizationId, {
          type: "INVOICE_DUE",
          title: "Invoice overdue",
          message: `Invoice ${invoice.number} for ${formatAmount(invoice.amount)} was due on ${dueLabel}`,
          link: CLIENT_INVOICES_LINK,
        });
        if (ok) counts.overdueClientNotified++;
      }

      // Staff: the invoice creator and the org's directors
      const staffIds = new Set<string>([invoice.creatorId]);
      if (organizationId) {
        const directors = await prismaUnscoped.user.findMany({
          where: { organizationId, role: UserRole.DIRECTOR, isActive: true },
          select: { id: true },
        });
        directors.forEach((d) => staffIds.add(d.id));
      }
      for (const userId of staffIds) {
        const ok = await createNotification(userId, organizationId, {
          type: "INVOICE_DUE",
          title: "Invoice overdue",
          message: `Invoice ${invoice.number} for ${invoice.client?.name ?? "a client"} (${formatAmount(invoice.amount)}) was due on ${dueLabel} and is now overdue`,
          link: "/invoicing",
        });
        if (ok) counts.overdueStaffNotified++;
      }
    } catch (error) {
      counts.errors++;
      logger.error("[cron/invoices] overdue processing failed", invoice.id, error);
    }
  }

  // (b) SENT invoices due within DUE_SOON_DAYS that have not been reminded yet
  const dueSoon = await prismaUnscoped.invoice.findMany({
    where: {
      status: InvoiceStatus.SENT,
      dueDate: { gte: now, lte: soon },
      reminderSentAt: null,
    },
    include: { client: { select: { id: true, organizationId: true } } },
    orderBy: { dueDate: "asc" },
    take: BATCH_LIMIT,
  });

  for (const invoice of dueSoon) {
    try {
      const claimed = await prismaUnscoped.invoice.updateMany({
        where: { id: invoice.id, status: InvoiceStatus.SENT, reminderSentAt: null },
        data: { reminderSentAt: now },
      });
      if (claimed.count === 0) continue;

      const clientUserId = await getClientUserId(invoice.clientId, invoice.recipientEmail);
      if (!clientUserId) continue;
      const organizationId = invoice.organizationId ?? invoice.client?.organizationId ?? null;
      const ok = await createNotification(clientUserId, organizationId, {
        type: "INVOICE_DUE",
        title: "Invoice due soon",
        message: `Invoice ${invoice.number} for ${formatAmount(invoice.amount)} is due on ${new Date(invoice.dueDate).toLocaleDateString("en-GB")}`,
        link: CLIENT_INVOICES_LINK,
      });
      if (ok) counts.dueSoonReminders++;
    } catch (error) {
      counts.errors++;
      logger.error("[cron/invoices] reminder processing failed", invoice.id, error);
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
    console.error("[cron/invoices]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
