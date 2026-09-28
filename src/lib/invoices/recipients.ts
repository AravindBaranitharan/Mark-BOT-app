import { prisma } from "@/lib/db";

export interface InvoiceRecipientOption {
  email: string;
  label: string;
}

interface ClientContactSource {
  email: string | null;
  name: string;
  pointsOfContact: unknown;
}

const normalize = (email: string) => email.trim().toLowerCase();

/**
 * Every address an invoice for this client can be sent to: the client's own email,
 * the portal login, and each point of contact that has an email. Deduplicated
 * case-insensitively; the first label wins.
 */
export function buildRecipientOptions(
  client: ClientContactSource,
  portalEmail: string | null,
): InvoiceRecipientOption[] {
  const seen = new Set<string>();
  const options: InvoiceRecipientOption[] = [];
  const add = (email: string | null | undefined, label: string) => {
    const trimmed = email?.trim();
    if (!trimmed) return;
    const key = normalize(trimmed);
    if (seen.has(key)) return;
    seen.add(key);
    options.push({ email: trimmed, label });
  };

  add(client.email, `${client.name} (primary)`);
  add(portalEmail, "Portal login");

  const contacts = Array.isArray(client.pointsOfContact) ? client.pointsOfContact : [];
  for (const contact of contacts as Array<Record<string, unknown>>) {
    const name = typeof contact?.name === "string" ? contact.name : "Contact";
    const designation =
      typeof contact?.designation === "string" && contact.designation
        ? ` – ${contact.designation}`
        : "";
    add(typeof contact?.email === "string" ? contact.email : null, `${name}${designation}`);
  }
  return options;
}

export async function getInvoiceRecipientOptions(clientId: string) {
  const [client, account] = await Promise.all([
    prisma.client.findUnique({
      where: { id: clientId },
      select: { name: true, email: true, pointsOfContact: true },
    }),
    prisma.clientAccount.findFirst({ where: { clientId }, select: { email: true } }),
  ]);
  if (!client) return null;
  return buildRecipientOptions(client, account?.email ?? null);
}

/** Addresses to email: the chosen one, or every option when the invoice goes to "all". */
export function resolveRecipientEmails(
  options: InvoiceRecipientOption[],
  recipientEmail: string | null | undefined,
): string[] {
  if (!recipientEmail) return options.map((o) => o.email);
  const match = options.find((o) => normalize(o.email) === normalize(recipientEmail));
  return match ? [match.email] : [];
}

/**
 * Whether the portal login should get the in-app alert: always for "all", otherwise
 * only when the invoice was addressed to the portal login's own email.
 */
export function invoiceTargetsPortalUser(
  recipientEmail: string | null | undefined,
  portalEmail: string | null | undefined,
): boolean {
  if (!recipientEmail) return true;
  return !!portalEmail && normalize(recipientEmail) === normalize(portalEmail);
}
