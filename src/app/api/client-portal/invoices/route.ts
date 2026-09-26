import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import {
  getClientAccountForUser,
  CLIENT_VISIBLE_INVOICE_STATUSES,
} from "@/lib/client-portal/account";

export async function GET() {
  try {
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const account = await getClientAccountForUser(session.user.id);
    if (!account) {
      return NextResponse.json({ error: "Client account not found" }, { status: 404 });
    }

    const invoices = await prisma.invoice.findMany({
      where: {
        clientId: account.clientId,
        status: { in: [...CLIENT_VISIBLE_INVOICE_STATUSES] },
      },
      orderBy: { dueDate: "desc" },
      take: 200,
      select: {
        id: true,
        number: true,
        amount: true,
        status: true,
        dueDate: true,
        paidDate: true,
        createdAt: true,
        viewedByClientAt: true,
      },
    });

    // Best-effort "viewed by client" tracking for staff
    const unviewedIds = invoices.filter((i) => !i.viewedByClientAt).map((i) => i.id);
    if (unviewedIds.length > 0) {
      try {
        await prisma.invoice.updateMany({
          where: { id: { in: unviewedIds }, clientId: account.clientId, viewedByClientAt: null },
          data: { viewedByClientAt: new Date() },
        });
      } catch (viewError) {
        console.error("[client-portal/invoices view tracking]", viewError);
      }
    }

    return NextResponse.json({
      invoices: invoices.map(({ viewedByClientAt: _viewed, ...rest }) => rest),
    });
  } catch (error) {
    console.error("[client-portal/invoices GET]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
