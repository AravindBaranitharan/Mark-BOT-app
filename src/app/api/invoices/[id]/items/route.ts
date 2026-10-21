import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import { hasPermission } from "@/lib/rbac/guard";

export const dynamic = "force-dynamic";

const invoiceItemModel = (prisma as any).invoiceItem;

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { id } = await params;
    // InvoiceItem is not tenant-scoped: go through the (scoped) invoice first
    if (!(await prisma.invoice.findUnique({ where: { id }, select: { id: true } }))) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }
    const items = await invoiceItemModel.findMany({
      where: { invoiceId: id },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });

    return NextResponse.json({ success: true, items });
  } catch (error) {
    console.error("[invoice items GET]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const role = (session.user as any).role as UserRole;
    if (!hasPermission(role, "UPDATE_INVOICE")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id } = await params;
    const body = await req.json();
    const { description, amount } = body;

    if (!description?.trim() || !amount) {
      return NextResponse.json({ error: "description and amount required" }, { status: 400 });
    }

    if (!(await prisma.invoice.findUnique({ where: { id }, select: { id: true } }))) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }

    const item = await invoiceItemModel.create({
      data: { invoiceId: id, description: description.trim(), amount: parseFloat(amount) },
    });

    // Recalculate invoice total
    const allItems = await invoiceItemModel.findMany({ where: { invoiceId: id } });
    const total = allItems.reduce((sum: number, i: any) => sum + Number(i.amount), 0);
    await prisma.invoice.update({ where: { id }, data: { amount: total } });

    return NextResponse.json({ success: true, item }, { status: 201 });
  } catch (error) {
    console.error("[invoice items POST]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
