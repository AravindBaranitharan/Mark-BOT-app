import { prisma } from "@/lib/db";
import { sendInvoiceSentEmail } from "@/lib/email/service";
import { generateInvoicePDF } from "@/lib/pdf/invoice";
import { notifyUsers } from "@/lib/notifications/notify";
import {
  getInvoiceRecipientOptions,
  invoiceTargetsPortalUser,
  resolveRecipientEmails,
} from "@/lib/invoices/recipients";

interface DispatchableInvoice {
  id: string;
  number: string;
  clientId: string;
  amount: unknown;
  dueDate: Date;
  recipientEmail: string | null;
  client: { name: string };
}

/**
 * Tell the client about an invoice that just became SENT (or OVERDUE): an in-app alert for the
 * portal login (unless the invoice was addressed to a different contact) and, for SENT, the
 * invoice email + PDF to the chosen recipient or every client contact. Never throws.
 */
export async function dispatchInvoiceAlerts(
  invoice: DispatchableInvoice,
  status: "SENT" | "OVERDUE",
) {
  try {
    const account = await prisma.clientAccount.findFirst({
      where: { clientId: invoice.clientId },
      select: { userId: true, email: true },
    });
    if (account?.userId && invoiceTargetsPortalUser(invoice.recipientEmail, account.email)) {
      await notifyUsers([account.userId], {
        type: status === "SENT" ? "INVOICE_RAISED" : "INVOICE_DUE",
        title: status === "SENT" ? "New invoice" : "Invoice overdue",
        message: `Invoice ${invoice.number} for ${Number(invoice.amount).toLocaleString("en-IN")} ${status === "SENT" ? "is due on" : "was due on"} ${new Date(invoice.dueDate).toLocaleDateString("en-GB")}`,
        link: "/client-portal/invoices",
      });
    }
  } catch (notifyError) {
    console.error("[invoice notify]", notifyError);
  }

  if (status !== "SENT") return;

  try {
    const options = (await getInvoiceRecipientOptions(invoice.clientId)) ?? [];
    const recipients = resolveRecipientEmails(options, invoice.recipientEmail);
    if (recipients.length === 0) {
      console.warn("[invoice email] no deliverable recipient for", invoice.number);
      return;
    }

    const fullInvoice = await prisma.invoice.findUnique({
      where: { id: invoice.id },
      include: {
        client: { select: { name: true, email: true, phone: true, company: true } },
        creator: { select: { name: true } },
      },
    });
    let pdfBytes: Uint8Array | undefined;
    if (fullInvoice) {
      pdfBytes = await generateInvoicePDF({
        number: fullInvoice.number,
        amount: Number(fullInvoice.amount),
        status: fullInvoice.status,
        dueDate: fullInvoice.dueDate,
        paidDate: fullInvoice.paidDate,
        createdAt: fullInvoice.createdAt,
        client: fullInvoice.client,
        creator: fullInvoice.creator,
      });
    }

    // One failing address must not stop the others
    const results = await Promise.allSettled(
      recipients.map((to) =>
        sendInvoiceSentEmail({
          to,
          clientName: invoice.client.name,
          invoiceNumber: invoice.number,
          amount: Number(invoice.amount).toLocaleString("en-IN"),
          dueDate: new Date(invoice.dueDate).toLocaleDateString("en-IN", {
            day: "numeric",
            month: "long",
            year: "numeric",
          }),
          pdfBytes,
        }),
      ),
    );
    results.forEach((r, i) => {
      if (r.status === "rejected") console.error("[invoice email]", recipients[i], r.reason);
    });
  } catch (emailErr) {
    console.error("[invoice email]", emailErr);
  }
}
