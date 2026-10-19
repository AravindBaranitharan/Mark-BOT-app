import type { InvoicePDFData } from "@/lib/pdf/invoice";

/** What the PDF needs from an invoice, loaded with `invoicePdfInclude`. */
export const invoicePdfInclude = {
  client: { select: { name: true, email: true, phone: true, company: true } },
  creator: { select: { name: true } },
  items: { select: { description: true, amount: true, kind: true }, orderBy: [{ createdAt: "asc" as const }, { id: "asc" as const }] },
};

export function toInvoicePdfData(invoice: {
  number: string;
  amount: unknown;
  status: string;
  dueDate: Date;
  paidDate: Date | null;
  createdAt: Date;
  client: InvoicePDFData["client"];
  creator: InvoicePDFData["creator"];
  items: { description: string; amount: unknown; kind: string }[];
}): InvoicePDFData {
  return {
    number: invoice.number,
    amount: Number(invoice.amount),
    status: invoice.status,
    dueDate: invoice.dueDate,
    paidDate: invoice.paidDate,
    createdAt: invoice.createdAt,
    client: invoice.client,
    creator: invoice.creator,
    items: invoice.items.map((i) => ({ description: i.description, amount: Number(i.amount), kind: i.kind })),
  };
}
