import type { NotificationType, UserRole } from "@prisma/client";
import { canPerformAction } from "@/lib/rbac/config";
import { prisma } from "@/lib/db";
import { publish } from "@/lib/pubsub";
import { invalidateNotificationsCache } from "@/lib/cache/notifications";
import { logger } from "@/lib/logger";

interface NotifyInput {
  type: NotificationType;
  title: string;
  message: string;
  /** In-app path opened when the notification is clicked, e.g. /client-portal/approvals */
  link?: string;
}

/** In-app notification (bell + realtime push) for each of the given users. Never throws. */
export async function notifyUsers(userIds: string[], input: NotifyInput) {
  const unique = [...new Set(userIds)].filter(Boolean);
  await Promise.all(
    unique.map(async (userId) => {
      try {
        const notification = await prisma.notification.create({
          data: { userId, ...input },
        });
        await invalidateNotificationsCache(userId);
        await publish(`notifications:user:${userId}`, {
          notification: {
            ...notification,
            createdAt: notification.createdAt.toISOString(),
          },
        });
      } catch (error) {
        logger.error("[notify] failed for user", userId, error);
      }
    }),
  );
}

/** Notify the portal login (User) linked to a client, if one exists. */
export async function notifyClient(clientId: string, input: NotifyInput) {
  const account = await prisma.clientAccount.findFirst({
    where: { clientId },
    select: { userId: true },
  });
  if (account?.userId) await notifyUsers([account.userId], input);
}

/**
 * Notify the staff who handle a client: everyone on the client's team plus the
 * organization's Directors and Project Managers (who oversee every client and
 * would otherwise only see the sidebar badge). Only roles that can open the
 * Client Requests inbox get its link, so nobody is sent to a page that redirects them.
 */
export async function notifyClientTeam(clientId: string, input: NotifyInput) {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { teamId: true },
  });

  const [members, overseers] = await Promise.all([
    client?.teamId
      ? prisma.teamMembership.findMany({
          where: { teamId: client.teamId, user: { isActive: true } },
          select: { user: { select: { id: true, role: true } } },
        })
      : Promise.resolve([]),
    prisma.user.findMany({
      where: { role: { in: ["DIRECTOR", "PROJECT_MANAGER"] }, isActive: true },
      select: { id: true, role: true },
    }),
  ]);

  const recipients = new Map<string, string>();
  for (const u of [...members.map((m) => m.user), ...overseers]) {
    recipients.set(u.id, u.role);
  }

  const withLink: string[] = [];
  const withoutLink: string[] = [];
  for (const [id, role] of recipients) {
    const canOpenInbox = canPerformAction(role as UserRole, "VIEW_CLIENT_REQUESTS");
    (canOpenInbox || !input.link?.startsWith("/client-requests") ? withLink : withoutLink).push(id);
  }

  await Promise.all([
    notifyUsers(withLink, input),
    notifyUsers(withoutLink, { ...input, link: undefined }),
  ]);
}
