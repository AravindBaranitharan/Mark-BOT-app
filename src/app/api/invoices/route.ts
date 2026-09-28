import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { InvoiceStatus } from "@prisma/client";
import { hasPermission } from "@/lib/rbac/guard";
import { dispatchInvoiceAlerts } from "@/lib/invoices/dispatch";
import { getInvoiceRecipientOptions, resolveRecipientEmails } from "@/lib/invoices/recipients";

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!hasPermission((session.user as any).role, "VIEW_INVOICES")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");
    const search = searchParams.get("search");
    // BACK-03: this endpoint had no take/skip at all — add bounded pagination.
    const limit = Math.min(
      parseInt(searchParams.get("limit") || "200", 10) || 200,
      500,
    );
    const offset = Math.max(
      parseInt(searchParams.get("offset") || "0", 10) || 0,
      0,
    );

    const where = {
      ...(status && status !== "all" ? { status: status.toUpperCase() as InvoiceStatus } : {}),
      ...(search
        ? {
            OR: [
              { number: { contains: search, mode: "insensitive" as const } },
              { client: { name: { contains: search, mode: "insensitive" as const } } },
            ],
          }
        : {}),
    };

    const [invoices, total] = await Promise.all([
      prisma.invoice.findMany({
        where,
        include: { client: { select: { id: true, name: true, email: true, niche: true } }, creator: { select: { name: true } } },
        orderBy: { createdAt: "desc" },
        take: limit,
        skip: offset,
      }),
      prisma.invoice.count({ where }),
    ]);

    return NextResponse.json({
      invoices,
      pagination: { total, limit, offset, hasMore: offset + limit < total },
    });
  } catch (error) {
    console.error("[invoices GET]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const role = (session.user as any).role;
    if (!hasPermission(role, "CREATE_INVOICE")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const body = await req.json();
    const { clientId, amount, dueDate } = body;

    if (!clientId || !amount || !dueDate) {
      return NextResponse.json({ error: "clientId, amount, and dueDate are required" }, { status: 400 });
    }

    // Empty / missing recipient means "all contacts". A specific address must belong to this client.
    let recipientEmail: string | null = null;
    if (typeof body.recipientEmail === "string" && body.recipientEmail.trim()) {
      const options = await getInvoiceRecipientOptions(clientId);
      if (!options) return NextResponse.json({ error: "Client not found" }, { status: 404 });
      const [match] = resolveRecipientEmails(options, body.recipientEmail);
      if (!match) {
        return NextResponse.json(
          { error: "That email is not one of this client's contacts" },
          { status: 400 },
        );
      }
      recipientEmail = match;
    }

    // Generate invoice number: INV-YYYY-NNNN
    const count = await prisma.invoice.count();
    const year = new Date().getFullYear();
    const number = `INV-${year}-${String(count + 1).padStart(4, "0")}`;

    const invoice = await prisma.invoice.create({
      data: {
        number,
        clientId,
        amount: parseFloat(amount),
        dueDate: new Date(dueDate),
        // Invoices go out immediately; there is no draft step on creation
        status: InvoiceStatus.SENT,
        creatorId: session.user.id,
        recipientEmail,
      },
      include: { client: { select: { id: true, name: true, email: true } } },
    });

    await dispatchInvoiceAlerts(invoice, "SENT");

    return NextResponse.json({ invoice }, { status: 201 });
  } catch (error) {
    console.error("[invoices POST]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
