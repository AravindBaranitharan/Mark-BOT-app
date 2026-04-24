import { PDFDocument, StandardFonts, rgb, PageSizes } from "pdf-lib";

const fmtAmount = (n: number) => `Rs. ${n.toLocaleString("en-US")}`;

export interface InvoicePDFData {
  number: string;
  amount: number;
  status: string;
  dueDate: Date;
  paidDate?: Date | null;
  createdAt: Date;
  client: {
    name: string;
    email?: string | null;
    phone?: string | null;
    company?: string | null;
  };
  creator: {
    name: string;
  };
}

const FOREST_GREEN = rgb(0.086, 0.2, 0);
const LIME_GREEN = rgb(0.624, 0.91, 0.439);
const LIGHT_GRAY = rgb(0.96, 0.97, 0.96);
const MID_GRAY = rgb(0.6, 0.62, 0.6);
const DARK = rgb(0.055, 0.059, 0.047);

export async function generateInvoicePDF(data: InvoicePDFData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage(PageSizes.A4);
  const { width, height } = page.getSize();

  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const margin = 50;
  const contentWidth = width - margin * 2;

  // ── Header bar ─────────────────────────────────────────────────────────────
  page.drawRectangle({
    x: 0,
    y: height - 90,
    width,
    height: 90,
    color: FOREST_GREEN,
  });

  page.drawText("Mark Bot", { x: margin, y: height - 42, size: 22, font: bold, color: LIME_GREEN });
  page.drawText("Digital Marketing", { x: margin + 110, y: height - 42, size: 11, font: regular, color: rgb(1, 1, 1) });
  page.drawText("TAX INVOICE", { x: width - margin - 95, y: height - 42, size: 13, font: bold, color: rgb(1, 1, 1) });

  // Invoice number below header
  page.drawText(data.number, { x: width - margin - 130, y: height - 62, size: 11, font: regular, color: LIME_GREEN });

  // ── Invoice meta (top section) ──────────────────────────────────────────────
  const topY = height - 115;

  page.drawText("INVOICE DATE", { x: margin, y: topY, size: 8, font: bold, color: MID_GRAY });
  page.drawText(
    data.createdAt.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }),
    { x: margin, y: topY - 14, size: 10, font: regular, color: DARK }
  );

  page.drawText("DUE DATE", { x: margin + 150, y: topY, size: 8, font: bold, color: MID_GRAY });
  page.drawText(
    data.dueDate.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }),
    { x: margin + 150, y: topY - 14, size: 10, font: regular, color: DARK }
  );

  const statusColor = data.status === "PAID" ? rgb(0.06, 0.47, 0.14) :
    data.status === "OVERDUE" ? rgb(0.72, 0.15, 0.15) :
    data.status === "SENT" ? rgb(0.09, 0.28, 0.7) : MID_GRAY;
  page.drawText("STATUS", { x: margin + 310, y: topY, size: 8, font: bold, color: MID_GRAY });
  page.drawText(data.status, { x: margin + 310, y: topY - 14, size: 10, font: bold, color: statusColor });

  // ── Divider ────────────────────────────────────────────────────────────────
  page.drawLine({ start: { x: margin, y: topY - 32 }, end: { x: width - margin, y: topY - 32 }, thickness: 0.5, color: LIGHT_GRAY });

  // ── Billed To ─────────────────────────────────────────────────────────────
  const billedY = topY - 50;

  page.drawText("BILLED TO", { x: margin, y: billedY, size: 8, font: bold, color: MID_GRAY });
  page.drawText(data.client.name, { x: margin, y: billedY - 16, size: 12, font: bold, color: DARK });
  if (data.client.company) {
    page.drawText(data.client.company, { x: margin, y: billedY - 31, size: 10, font: regular, color: MID_GRAY });
  }
  if (data.client.email) {
    page.drawText(data.client.email, { x: margin, y: billedY - 45, size: 9, font: regular, color: MID_GRAY });
  }
  if (data.client.phone) {
    page.drawText(data.client.phone, { x: margin, y: billedY - 58, size: 9, font: regular, color: MID_GRAY });
  }

  // Prepared by (right side)
  page.drawText("PREPARED BY", { x: width - margin - 130, y: billedY, size: 8, font: bold, color: MID_GRAY });
  page.drawText(data.creator.name, { x: width - margin - 130, y: billedY - 16, size: 10, font: bold, color: DARK });
  page.drawText("Mark Bot Digital Marketing", { x: width - margin - 130, y: billedY - 31, size: 9, font: regular, color: MID_GRAY });

  // ── Services table header ──────────────────────────────────────────────────
  const tableY = billedY - 95;

  page.drawRectangle({ x: margin, y: tableY, width: contentWidth, height: 26, color: FOREST_GREEN });
  page.drawText("Description", { x: margin + 12, y: tableY + 9, size: 9, font: bold, color: rgb(1, 1, 1) });
  page.drawText("Amount (INR)", { x: width - margin - 110, y: tableY + 9, size: 9, font: bold, color: rgb(1, 1, 1) });

  // ── Single service row ─────────────────────────────────────────────────────
  const rowY = tableY - 26;
  page.drawRectangle({ x: margin, y: rowY, width: contentWidth, height: 26, color: LIGHT_GRAY });
  page.drawText("Digital Marketing Services", { x: margin + 12, y: rowY + 9, size: 10, font: regular, color: DARK });
  const amountStr = fmtAmount(data.amount);
  const amountWidth = bold.widthOfTextAtSize(amountStr, 10);
  page.drawText(amountStr, { x: width - margin - 12 - amountWidth, y: rowY + 9, size: 10, font: bold, color: DARK });

  // ── Total box ─────────────────────────────────────────────────────────────
  const totalBoxY = rowY - 46;
  page.drawRectangle({ x: width - margin - 200, y: totalBoxY, width: 200, height: 36, color: FOREST_GREEN });
  page.drawText("TOTAL DUE", { x: width - margin - 188, y: totalBoxY + 22, size: 8, font: bold, color: LIME_GREEN });
  const totalStr = fmtAmount(data.amount);
  const totalW = bold.widthOfTextAtSize(totalStr, 14);
  page.drawText(totalStr, { x: width - margin - 12 - totalW, y: totalBoxY + 8, size: 14, font: bold, color: rgb(1, 1, 1) });

  // Paid date note
  if (data.status === "PAID" && data.paidDate) {
    page.drawText(
      `Paid on ${data.paidDate.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}`,
      { x: margin, y: totalBoxY + 10, size: 9, font: regular, color: rgb(0.06, 0.47, 0.14) }
    );
  }

  // ── Payment note ──────────────────────────────────────────────────────────
  const noteY = totalBoxY - 40;
  page.drawLine({ start: { x: margin, y: noteY + 16 }, end: { x: width - margin, y: noteY + 16 }, thickness: 0.5, color: LIGHT_GRAY });
  page.drawText("Payment Terms", { x: margin, y: noteY, size: 8, font: bold, color: MID_GRAY });
  page.drawText("Please transfer the amount to the bank account shared by your account manager.", { x: margin, y: noteY - 13, size: 8, font: regular, color: MID_GRAY });

  // ── Footer ─────────────────────────────────────────────────────────────────
  page.drawRectangle({ x: 0, y: 0, width, height: 32, color: FOREST_GREEN });
  page.drawText("Mark Bot Digital Marketing  •  For queries: contact your account manager", { x: margin, y: 11, size: 8, font: regular, color: rgb(1, 1, 1) });

  return doc.save();
}
