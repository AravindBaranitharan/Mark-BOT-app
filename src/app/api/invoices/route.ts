import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { InvoiceStatus } from "@prisma/client";
import { hasPermission } from "@/lib/rbac/guard";
import { dispatchInvoiceAlerts } from "@/lib/invoices/dispatch";
import { getInvoiceRecipientOptions, resolveRecipientEmails } from "@/lib/invoices/recipients";
import { breakdownSchema, buildInvoiceItems, summarizeItems, type DraftInvoiceItem } from "@/lib/invoices/breakdown";
import { resolveBillableReels } from "@/lib/invoices/billable-reels";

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

    let body: any;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }
    const { clientId, amount, dueDate } = body;

    // With a cost breakdown the total is computed here from the lines; a bare amount is the
    // older single-line invoice.
    const hasBreakdown = body.breakdown !== undefined && body.breakdown !== null;
    if (!clientId || !dueDate || (!hasBreakdown && !amount)) {
      return NextResponse.json({ error: "clientId, amount, and dueDate are required" }, { status: 400 });
    }
    if (Number.isNaN(new Date(dueDate).getTime())) {
      return NextResponse.json({ error: "dueDate is not a valid date" }, { status: 400 });
    }

    let items: DraftInvoiceItem[] | null = null;
    if (hasBreakdown) {
      const parsed = breakdownSchema.safeParse(body.breakdown);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message ?? "Invalid cost breakdown" },
          { status: 400 },
        );
      }
      const client = await prisma.client.findUnique({ where: { id: clientId }, select: { id: true } });
      if (!client) return NextResponse.json({ error: "Client not found" }, { status: 404 });

      const resolved = await resolveBillableReels(
        clientId,
        parsed.data.reels.map((r) => r.reelId),
      );
      if (resolved.ok === false) {
        return NextResponse.json(
          { error: "Some reels are not available to invoice (not this client's, not uploaded, or already invoiced)", reelIds: resolved.invalid },
          { status: 409 },
        );
      }
      items = buildInvoiceItems(parsed.data, resolved.reels);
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

    const total = items ? summarizeItems(items).total : parseFloat(amount);
    if (!Number.isFinite(total) || total <= 0) {
      return NextResponse.json({ error: "The invoice total must be more than zero" }, { status: 400 });
    }

    let invoice;
    try {
      invoice = await prisma.invoice.create({
        data: {
          number,
          clientId,
          amount: total,
          dueDate: new Date(dueDate),
          // Invoices go out immediately; there is no draft step on creation
          status: InvoiceStatus.SENT,
          creatorId: session.user.id,
          recipientEmail,
          ...(items
            ? {
                items: {
                  create: items.map((i) => ({
                    description: i.description,
                    amount: i.amount,
                    kind: i.kind,
                    reelId: i.reelId ?? null,
                  })),
                },
              }
            : {}),
        },
        include: { client: { select: { id: true, name: true, email: true } } },
      });
    } catch (error: any) {
      // The unique reelId on invoice_items: someone invoiced the same reel a moment ago
      if (error?.code === "P2002" && String(error?.meta?.target ?? "").includes("reelId")) {
        return NextResponse.json({ error: "One of these reels was just added to another invoice" }, { status: 409 });
      }
      throw error;
    }

    await dispatchInvoiceAlerts(invoice, "SENT");

    return NextResponse.json({ invoice }, { status: 201 });
  } catch (error) {
    console.error("[invoices POST]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
