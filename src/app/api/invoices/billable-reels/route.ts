import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";
import { listBillableReels } from "@/lib/invoices/billable-reels";

// GET /api/invoices/billable-reels?clientId=... : the client's uploaded reels not on an invoice yet
export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!hasPermission((session.user as any).role, "CREATE_INVOICE")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const clientId = new URL(req.url).searchParams.get("clientId");
    if (!clientId) return NextResponse.json({ error: "clientId is required" }, { status: 400 });

    const client = await prisma.client.findUnique({ where: { id: clientId }, select: { id: true } });
    if (!client) return NextResponse.json({ error: "Client not found" }, { status: 404 });

    return NextResponse.json({ reels: await listBillableReels(clientId) });
  } catch (error) {
    console.error("[invoices billable-reels GET]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
