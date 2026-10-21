import fs from "fs";
import path from "path";
import { generateInvoicePDF } from "../src/lib/pdf/invoice";

async function main() {
  const pdfBytes = await generateInvoicePDF({
    number: "INV-2026-0001",
    amount: 45000,
    status: "SENT",
    dueDate: new Date("2026-11-15"),
    paidDate: null,
    createdAt: new Date("2026-10-21"),
    client: {
      name: "Acme Corp",
      email: "contact@acmecorp.com",
      phone: "+91 98765 43210",
      company: "Acme Corporation",
    },
    creator: { name: "Admin Director" },
  });

  const outPath = path.resolve(process.argv[2] ?? "sample-invoice.pdf");
  fs.writeFileSync(outPath, pdfBytes);
  console.log(`Wrote ${outPath} (${pdfBytes.length} bytes)`);
}

main();
