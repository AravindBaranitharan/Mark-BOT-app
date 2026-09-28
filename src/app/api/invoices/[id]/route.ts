import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { InvoiceStatus } from "@prisma/client";
import { sendInvoiceSentEmail } from "@/lib/email/service";
import { generateInvoicePDF } from "@/lib/pdf/invoice";
import { hasPermission } from "@/lib/rbac/guard";
import { notifyUsers } from "@/lib/notifications/notify";
import {
  getInvoiceRecipientOptions,
  invoiceTargetsPortalUser,
  resolveRecipientEmails,
} from "@/lib/invoices/recipients";
import { canViewInvoice } from "@/lib/client-portal/invoice-access";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    const invoice = await prisma.invoice.findUnique({
      where: { id },
      include: {
        client: { select: { id: true, name: true, email: true, phone: true, company: true } },
        creator: { select: { id: true, name: true } },
      },
    });

    if (!invoice || !(await canViewInvoice(session.user, invoice))) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }
    return NextResponse.json({ invoice });
  } catch (error) {
    console.error("[invoice GET]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const role = (session.user as any).role;
    if (!hasPermission(role, "UPDATE_INVOICE")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;
    const body = await req.json();
    const { status, paidDate, amount, dueDate } = body;

    const data: Record<string, unknown> = {};
    if (status) data.status = status.toUpperCase() as InvoiceStatus;
    if (paidDate) data.paidDate = new Date(paidDate);
    if (amount) data.amount = parseFloat(amount);
    if (dueDate) data.dueDate = new Date(dueDate);

    // When marking as paid, set paidDate to now if not provided
    if (status?.toUpperCase() === "PAID" && !paidDate) {
      data.paidDate = new Date();
    }

    // A (re)sent invoice starts a fresh reminder cycle
    if (status?.toUpperCase() === "SENT") {
      data.reminderSentAt = null;
      data.overdueNotifiedAt = null;
    }

    const invoice = await prisma.invoice.update({
      where: { id },
      data,
      include: { client: { select: { id: true, name: true, email: true } } },
    });

    // Alert the portal login in-app when the invoice is sent (or turns overdue),
    // unless the invoice was addressed to a different contact.
    const newStatus = status?.toUpperCase();
    if (newStatus === "SENT" || newStatus === "OVERDUE") {
      try {
        const account = await prisma.clientAccount.findFirst({
          where: { clientId: invoice.clientId },
          select: { userId: true, email: true },
        });
        if (account?.userId && invoiceTargetsPortalUser(invoice.recipientEmail, account.email)) {
          await notifyUsers([account.userId], {
            type: newStatus === "SENT" ? "INVOICE_RAISED" : "INVOICE_DUE",
            title: newStatus === "SENT" ? "New invoice" : "Invoice overdue",
            message: `Invoice ${invoice.number} for ${Number(invoice.amount).toLocaleString("en-IN")} ${newStatus === "SENT" ? "is due on" : "was due on"} ${new Date(invoice.dueDate).toLocaleDateString("en-GB")}`,
            link: "/client-portal/invoices",
          });
        }
      } catch (notifyError) {
        console.error("[invoice notify]", notifyError);
      }
    }

    // Email the chosen recipient (or every client contact) when the invoice is marked as SENT
    if (status?.toUpperCase() === "SENT") {
      try {
        const options = (await getInvoiceRecipientOptions(invoice.clientId)) ?? [];
        const recipients = resolveRecipientEmails(options, invoice.recipientEmail);
        if (recipients.length === 0) {
          console.warn("[invoice email] no deliverable recipient for", invoice.number);
        } else {
          const fullInvoice = await prisma.invoice.findUnique({
            where: { id },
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
                dueDate: new Date(invoice.dueDate).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }),
                pdfBytes,
              }),
            ),
          );
          results.forEach((r, i) => {
            if (r.status === "rejected") console.error("[invoice email]", recipients[i], r.reason);
          });
        }
      } catch (emailErr) {
        console.error("[invoice email]", emailErr);
      }
    }

    return NextResponse.json({ invoice });
  } catch (error) {
    console.error("[invoice PATCH]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const role = (session.user as any).role;
    if (!hasPermission(role, "DELETE_INVOICE")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;
    await prisma.invoice.delete({ where: { id } });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[invoice DELETE]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
