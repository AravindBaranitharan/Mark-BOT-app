import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { generateInvoicePDF } from "@/lib/pdf/invoice";
import { canViewInvoice } from "@/lib/client-portal/invoice-access";

export const dynamic = "force-dynamic";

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
        client: { select: { name: true, email: true, phone: true, company: true } },
        creator: { select: { name: true } },
      },
    });

    if (!invoice || !(await canViewInvoice(session.user, invoice))) {
      return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    }

    const pdfBytes = await generateInvoicePDF({
      number: invoice.number,
      amount: Number(invoice.amount),
      status: invoice.status,
      dueDate: invoice.dueDate,
      paidDate: invoice.paidDate,
      createdAt: invoice.createdAt,
      client: invoice.client,
      creator: invoice.creator,
    });

    const buffer = Buffer.from(pdfBytes);
    return new NextResponse(buffer, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${invoice.number}.pdf"`,
        "Content-Length": buffer.byteLength.toString(),
      },
    });
  } catch (error) {
    console.error("[invoice PDF GET]", error);
    return NextResponse.json({ error: "Failed to generate PDF" }, { status: 500 });
  }
}
