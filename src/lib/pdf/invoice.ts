import { PDFDocument, StandardFonts, rgb, PageSizes, type PDFFont } from "pdf-lib";
import { fromPaise, summarizeItems, toPaise } from "@/lib/invoices/breakdown";

const fmtAmount = (n: number) =>
  `Rs. ${n.toLocaleString("en-IN", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

/** dd/mm/yyyy in Indian time, so an evening invoice does not print the next day's date. */
export const fmtDate = (d: Date) =>
  d.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Kolkata" });

/** The standard PDF fonts only draw Latin-1; anything else (Tamil, emoji, ...) would throw. */
const safe = (text: string) => text.replace(/\s+/g, " ").replace(/[^\x20-\x7E\xA0-\xFF]/g, "?").trim();

/** Cut text with an ellipsis so it fits the width. */
function fit(text: string, font: PDFFont, size: number, maxWidth: number) {
  let t = safe(text);
  if (font.widthOfTextAtSize(t, size) <= maxWidth) return t;
  while (t.length > 1 && font.widthOfTextAtSize(`${t}...`, size) > maxWidth) t = t.slice(0, -1);
  return `${t.trimEnd()}...`;
}

export interface InvoicePDFItem {
  description: string;
  amount: number;
  /** "reel" | "shoot" | "service" */
  kind?: string | null;
}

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
  /** Cost lines. When present the PDF prints the breakdown; otherwise one summary line. */
  items?: InvoicePDFItem[];
}

const FOREST_GREEN = rgb(0.086, 0.2, 0);
const LIME_GREEN = rgb(0.624, 0.91, 0.439);
const LIGHT_GRAY = rgb(0.96, 0.97, 0.96);
const MID_GRAY = rgb(0.6, 0.62, 0.6);
const DARK = rgb(0.055, 0.059, 0.047);
const WHITE = rgb(1, 1, 1);

export async function generateInvoicePDF(data: InvoicePDFData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  let page = doc.addPage(PageSizes.A4);
  const { width, height } = page.getSize();

  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  const margin = 50;
  const contentWidth = width - margin * 2;
  const footerTop = 32;

  const drawFooter = () => {
    page.drawRectangle({ x: 0, y: 0, width, height: footerTop, color: FOREST_GREEN });
    page.drawText("Mark Bot Digital Marketing  •  For queries: contact your account manager", {
      x: margin, y: 11, size: 8, font: regular, color: WHITE,
    });
  };
  const rightText = (text: string, rightX: number, y: number, size: number, font: PDFFont, color = DARK) =>
    page.drawText(text, { x: rightX - font.widthOfTextAtSize(text, size), y, size, font, color });

  // ── Header bar ─────────────────────────────────────────────────────────────
  page.drawRectangle({ x: 0, y: height - 90, width, height: 90, color: FOREST_GREEN });
  page.drawText("Mark Bot", { x: margin, y: height - 42, size: 22, font: bold, color: LIME_GREEN });
  page.drawText("Digital Marketing", { x: margin + 110, y: height - 42, size: 11, font: regular, color: WHITE });
  page.drawText("TAX INVOICE", { x: width - margin - 95, y: height - 42, size: 13, font: bold, color: WHITE });
  page.drawText(safe(data.number), { x: width - margin - 130, y: height - 62, size: 11, font: regular, color: LIME_GREEN });

  // ── Invoice meta (top section) ──────────────────────────────────────────────
  const topY = height - 115;

  page.drawText("DATE", { x: margin, y: topY, size: 8, font: bold, color: MID_GRAY });
  page.drawText(fmtDate(data.createdAt), { x: margin, y: topY - 14, size: 10, font: regular, color: DARK });

  page.drawText("DUE DATE", { x: margin + 150, y: topY, size: 8, font: bold, color: MID_GRAY });
  page.drawText(fmtDate(data.dueDate), { x: margin + 150, y: topY - 14, size: 10, font: regular, color: DARK });

  const statusColor =
    data.status === "PAID" ? rgb(0.06, 0.47, 0.14)
    : data.status === "OVERDUE" ? rgb(0.72, 0.15, 0.15)
    : data.status === "SENT" ? rgb(0.09, 0.28, 0.7)
    : MID_GRAY;
  page.drawText("STATUS", { x: margin + 310, y: topY, size: 8, font: bold, color: MID_GRAY });
  page.drawText(safe(data.status), { x: margin + 310, y: topY - 14, size: 10, font: bold, color: statusColor });

  page.drawLine({
    start: { x: margin, y: topY - 32 }, end: { x: width - margin, y: topY - 32 }, thickness: 0.5, color: LIGHT_GRAY,
  });

  // ── Billed To ─────────────────────────────────────────────────────────────
  const billedY = topY - 50;
  page.drawText("CLIENT NAME", { x: margin, y: billedY, size: 8, font: bold, color: MID_GRAY });
  page.drawText(fit(data.client.name, bold, 12, 300), { x: margin, y: billedY - 16, size: 12, font: bold, color: DARK });
  if (data.client.company) {
    page.drawText(fit(data.client.company, regular, 10, 300), { x: margin, y: billedY - 31, size: 10, font: regular, color: MID_GRAY });
  }
  if (data.client.email) {
    page.drawText(fit(data.client.email, regular, 9, 300), { x: margin, y: billedY - 45, size: 9, font: regular, color: MID_GRAY });
  }
  if (data.client.phone) {
    page.drawText(fit(data.client.phone, regular, 9, 300), { x: margin, y: billedY - 58, size: 9, font: regular, color: MID_GRAY });
  }

  page.drawText("PREPARED BY", { x: width - margin - 130, y: billedY, size: 8, font: bold, color: MID_GRAY });
  page.drawText(fit(data.creator.name, bold, 10, 130), { x: width - margin - 130, y: billedY - 16, size: 10, font: bold, color: DARK });
  page.drawText("Mark Bot Digital Marketing", { x: width - margin - 130, y: billedY - 31, size: 9, font: regular, color: MID_GRAY });

  // ── Cost table ─────────────────────────────────────────────────────────────
  const drawTableHeader = (y: number) => {
    page.drawRectangle({ x: margin, y, width: contentWidth, height: 26, color: FOREST_GREEN });
    page.drawText("Description", { x: margin + 12, y: y + 9, size: 9, font: bold, color: WHITE });
    page.drawText("Amount (INR)", { x: width - margin - 110, y: y + 9, size: 9, font: bold, color: WHITE });
  };

  const items = data.items?.filter((i) => Number.isFinite(Number(i.amount))) ?? [];
  const lines: InvoicePDFItem[] =
    items.length > 0 ? [...items] : [{ description: "Digital Marketing Services", amount: data.amount, kind: "service" }];
  // The total must equal the invoice amount. If the amount was edited after the lines were
  // written, show the difference as its own line instead of printing a different total.
  if (items.length > 0) {
    const diff = toPaise(data.amount) - toPaise(summarizeItems(items).total);
    if (diff !== 0) lines.push({ description: "Adjustment", amount: fromPaise(diff), kind: "service" });
  }

  let y = billedY - 95;
  drawTableHeader(y);
  y -= 26;

  let shade = true;
  for (const line of lines) {
    // Keep the rows clear of the footer and of the summary, starting a new page when full
    if (y < footerTop + 220) {
      drawFooter();
      page = doc.addPage(PageSizes.A4);
      y = height - 60;
      drawTableHeader(y);
      y -= 26;
      shade = true;
    }
    if (shade) page.drawRectangle({ x: margin, y, width: contentWidth, height: 24, color: LIGHT_GRAY });
    shade = !shade;
    page.drawText(fit(line.description, regular, 10, contentWidth - 160), {
      x: margin + 12, y: y + 8, size: 10, font: regular, color: DARK,
    });
    rightText(fmtAmount(Number(line.amount)), width - margin - 12, y + 8, 10, bold);
    y -= 24;
  }

  // ── Summary: monthly cost for N reels / shoot expenses / total ──────────────
  const summary = summarizeItems(lines);
  // A bare "Digital Marketing Services" line (no items) is its own total, so it gets no summary
  const rows: [string, number][] = [];
  if (items.length > 0) {
    if (summary.reelCount > 0) {
      rows.push([`Monthly cost for ${summary.reelCount} reel${summary.reelCount === 1 ? "" : "s"}`, summary.reelTotal]);
    }
    if (summary.shootTotal > 0) rows.push(["Shoot expenses cost", summary.shootTotal]);
    if (summary.otherTotal !== 0) {
      rows.push([summary.reelCount > 0 || summary.shootTotal > 0 ? "Other charges" : "Services", summary.otherTotal]);
    }
  }

  y -= 14;
  const labelX = width - margin - 260;
  for (const [label, amount] of rows) {
    page.drawText(label, { x: labelX, y, size: 10, font: regular, color: DARK });
    rightText(fmtAmount(amount), width - margin - 12, y, 10, bold);
    y -= 20;
  }

  // The total is the sum of the lines shown, so the printed breakdown always adds up
  const totalBoxY = y - 30;
  page.drawRectangle({ x: width - margin - 260, y: totalBoxY, width: 260, height: 36, color: FOREST_GREEN });
  page.drawText("TOTAL COST", { x: width - margin - 248, y: totalBoxY + 22, size: 8, font: bold, color: LIME_GREEN });
  rightText(fmtAmount(summary.total), width - margin - 12, totalBoxY + 8, 14, bold, WHITE);

  if (data.status === "PAID" && data.paidDate) {
    page.drawText(`Paid on ${fmtDate(data.paidDate)}`, {
      x: margin, y: totalBoxY + 10, size: 9, font: regular, color: rgb(0.06, 0.47, 0.14),
    });
  }

  // ── Payment note ──────────────────────────────────────────────────────────
  const noteY = Math.max(totalBoxY - 40, footerTop + 30);
  page.drawLine({
    start: { x: margin, y: noteY + 16 }, end: { x: width - margin, y: noteY + 16 }, thickness: 0.5, color: LIGHT_GRAY,
  });
  page.drawText("Payment Terms", { x: margin, y: noteY, size: 8, font: bold, color: MID_GRAY });
  page.drawText("Please transfer the amount to the bank account shared by your account manager.", {
    x: margin, y: noteY - 13, size: 8, font: regular, color: MID_GRAY,
  });

  drawFooter();
  return doc.save();
}
