import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { InvoiceStatus } from "@prisma/client";
import { hasPermission } from "@/lib/rbac/guard";
import { dispatchInvoiceAlerts } from "@/lib/invoices/dispatch";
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

    // A cancelled invoice no longer bills its reels: free them so they can go on another
    // invoice. The lines stay for the record. (Runs after the scoped update above, which
    // fails for an invoice outside the caller's organization.)
    if (status?.toUpperCase() === "CANCELLED") {
      await prisma.invoiceItem.updateMany({ where: { invoiceId: id }, data: { reelId: null } });
    }

    // Alert / email the client when the invoice is sent (or turns overdue)
    const newStatus = status?.toUpperCase();
    if (newStatus === "SENT" || newStatus === "OVERDUE") {
      await dispatchInvoiceAlerts(invoice, newStatus);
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
