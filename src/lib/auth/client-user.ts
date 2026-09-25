import { prismaUnscoped } from "@/lib/db";

/**
 * Client portal logins go through NextAuth, which authenticates against the
 * User table. A ClientAccount row alone can't sign in, so this makes sure a
 * CLIENT-role User exists for the account, is linked to it, and carries the
 * account's current password hash. The password is a temporary one handed out by
 * staff, so the client is asked to change it on first login.
 */
export async function syncClientUser(accountId: string) {
  const account = await prismaUnscoped.clientAccount.findUnique({
    where: { id: accountId },
    include: { client: { select: { name: true, organizationId: true } } },
  });
  if (!account) return null;

  const organizationId =
    account.organizationId ?? account.client.organizationId ?? null;

  const existing = await prismaUnscoped.user.findUnique({
    where: { email: account.email },
  });

  const user = existing
    ? await prismaUnscoped.user.update({
        where: { id: existing.id },
        data: {
          password: account.password,
          isActive: true,
          requirePasswordChange: true,
        },
      })
    : await prismaUnscoped.user.create({
        data: {
          email: account.email,
          name: account.client.name,
          password: account.password,
          role: "CLIENT",
          requirePasswordChange: true,
          isActive: true,
          organizationId,
        },
      });

  if (account.userId !== user.id) {
    await prismaUnscoped.clientAccount.update({
      where: { id: account.id },
      data: { userId: user.id },
    });
  }
  return user;
}
