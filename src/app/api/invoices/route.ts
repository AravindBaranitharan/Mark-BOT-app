import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { InvoiceStatus } from "@prisma/client";
import { hasPermission } from "@/lib/rbac/guard";
import { notifyClient } from "@/lib/notifications/notify";

export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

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
        status: InvoiceStatus.DRAFT,
        creatorId: session.user.id,
      },
      include: { client: { select: { id: true, name: true, email: true } } },
    });

    // Alert the client (in-app bell) that an invoice was raised for them
    await notifyClient(clientId, {
      type: "INVOICE_RAISED",
      title: "New invoice",
      message: `Invoice ${invoice.number} for ${invoice.amount.toString()} is due on ${invoice.dueDate.toLocaleDateString("en-GB")}`,
    });

    return NextResponse.json({ invoice }, { status: 201 });
  } catch (error) {
    console.error("[invoices POST]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
