import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { UserRole } from "@prisma/client";
import { hasPermission } from "@/lib/rbac/guard";

export const dynamic = "force-dynamic";

const invoiceItemModel = (prisma as any).invoiceItem;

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
