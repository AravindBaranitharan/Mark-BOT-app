import { prisma } from "@/lib/db";

/** The client account (and client) linked to a portal login, or null. */
export async function getClientAccountForUser(userId: string) {
  return prisma.clientAccount.findFirst({
    where: { userId },
    include: { client: { select: { id: true, name: true } } },
  });
}

/** Invoice states a client is allowed to see (drafts and cancelled are internal). */
export const CLIENT_VISIBLE_INVOICE_STATUSES = ["SENT", "OVERDUE", "PAID"] as const;
