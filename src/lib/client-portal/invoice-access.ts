import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";
import { CLIENT_VISIBLE_INVOICE_STATUSES } from "./account";

/**
 * Staff with VIEW_INVOICES can see any invoice. A portal client can see only
 * their own, and only once it has been sent (no drafts or cancelled ones).
 */
export async function canViewInvoice(
  user: { id?: string; role?: unknown },
  invoice: { clientId: string; status: string },
): Promise<boolean> {
  if (hasPermission(user.role as never, "VIEW_INVOICES")) return true;
  if (user.role !== "CLIENT" || !user.id) return false;

  const account = await prisma.clientAccount.findFirst({
    where: { userId: user.id },
    select: { clientId: true },
  });
  return (
    !!account &&
    account.clientId === invoice.clientId &&
    (CLIENT_VISIBLE_INVOICE_STATUSES as readonly string[]).includes(invoice.status)
  );
}
