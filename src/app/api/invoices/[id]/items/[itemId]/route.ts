import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import { hasPermission } from "@/lib/rbac/guard";

export const dynamic = "force-dynamic";

const invoiceItemModel = (prisma as any).invoiceItem;

// InvoiceItem is not tenant-scoped, so the invoice (which is) must be found first and the
// item must really be one of its lines
async function itemBelongsToCallerInvoice(invoiceId: string, itemId: string) {
  const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId }, select: { id: true } });
  if (!invoice) return false;
  const item = await invoiceItemModel.findFirst({ where: { id: itemId, invoiceId }, select: { id: true } });
  return !!item;
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; itemId: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const role = (session.user as any).role as UserRole;
    if (!hasPermission(role, "UPDATE_INVOICE")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id, itemId } = await params;
    const body = await req.json();
    const { description, amount } = body;

    if (!(await itemBelongsToCallerInvoice(id, itemId))) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 });
    }

    const item = await invoiceItemModel.update({
      where: { id: itemId },
      data: {
        ...(description?.trim() && { description: description.trim() }),
        ...(amount !== undefined && { amount: parseFloat(amount) }),
      },
    });

    // Recalculate total
    const allItems = await invoiceItemModel.findMany({ where: { invoiceId: id } });
    const total = allItems.reduce((sum: number, i: any) => sum + Number(i.amount), 0);
    await prisma.invoice.update({ where: { id }, data: { amount: total } });

    return NextResponse.json({ success: true, item });
  } catch (error) {
    console.error("[invoice item PATCH]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; itemId: string }> }
) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const role = (session.user as any).role as UserRole;
    if (!hasPermission(role, "UPDATE_INVOICE")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { id, itemId } = await params;
    if (!(await itemBelongsToCallerInvoice(id, itemId))) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 });
    }
    await invoiceItemModel.delete({ where: { id: itemId } });

    // Recalculate total
    const allItems = await invoiceItemModel.findMany({ where: { invoiceId: id } });
    const total = allItems.reduce((sum: number, i: any) => sum + Number(i.amount), 0);
    if (total > 0) {
      await prisma.invoice.update({ where: { id }, data: { amount: total } });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[invoice item DELETE]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
