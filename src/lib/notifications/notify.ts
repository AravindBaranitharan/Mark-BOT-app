import type { NotificationType } from "@prisma/client";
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

/** Notify everyone on the client's team. */
export async function notifyClientTeam(clientId: string, input: NotifyInput) {
  const client = await prisma.client.findUnique({
    where: { id: clientId },
    select: { teamId: true },
  });
  if (!client?.teamId) return;
  const members = await prisma.teamMembership.findMany({
    where: { teamId: client.teamId },
    select: { userId: true },
  });
  await notifyUsers(
    members.map((m) => m.userId),
    input,
  );
}
