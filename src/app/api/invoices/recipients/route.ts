import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { hasPermission } from "@/lib/rbac/guard";
import { getInvoiceRecipientOptions } from "@/lib/invoices/recipients";

// Addresses an invoice for the given client can be sent to (drives the "Send to" dropdown)
export async function GET(req: NextRequest) {
  try {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (!hasPermission((session.user as any).role, "CREATE_INVOICE")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const clientId = new URL(req.url).searchParams.get("clientId");
    if (!clientId) return NextResponse.json({ error: "clientId is required" }, { status: 400 });

    const recipients = await getInvoiceRecipientOptions(clientId);
    if (!recipients) return NextResponse.json({ error: "Client not found" }, { status: 404 });

    return NextResponse.json({ recipients });
  } catch (error) {
    console.error("[invoices/recipients GET]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
