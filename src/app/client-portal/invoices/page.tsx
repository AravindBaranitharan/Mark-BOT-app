"use client";

import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Download, Receipt } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

interface Invoice {
  id: string;
  number: string;
  amount: string;
  status: "SENT" | "OVERDUE" | "PAID";
  dueDate: string;
  paidDate: string | null;
  createdAt: string;
}

const STATUS_STYLE: Record<Invoice["status"], { label: string; color: string }> = {
  SENT: { label: "Due", color: "bg-blue-100 text-blue-700" },
  OVERDUE: { label: "Overdue", color: "bg-red-100 text-red-700" },
  PAID: { label: "Paid", color: "bg-[#9FE870] text-[#163300]" },
};

const formatDate = (d: string) =>
  new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

const formatAmount = (v: number) => `₹${v.toLocaleString("en-IN")}`;

export default function ClientInvoicesPage() {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/client-portal/invoices")
      .then((r) => r.json())
      .then((d) => setInvoices(d.invoices || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const pending = useMemo(
    () => invoices.filter((i) => i.status !== "PAID").sort((a, b) => +new Date(a.dueDate) - +new Date(b.dueDate)),
    [invoices],
  );
  const paid = useMemo(() => invoices.filter((i) => i.status === "PAID"), [invoices]);

  const total = (list: Invoice[]) => list.reduce((s, i) => s + parseFloat(i.amount), 0);
  const overdue = pending.filter((i) => i.status === "OVERDUE");

  const download = async (inv: Invoice) => {
    setDownloading(inv.id);
    try {
      const res = await fetch(`/api/invoices/${inv.id}/pdf`);
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${inv.number}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Could not download the invoice");
    } finally {
      setDownloading(null);
    }
  };

  const renderTable = (list: Invoice[], emptyLabel: string) =>
    list.length === 0 ? (
      <div className="py-16 text-center text-sm text-[#6A6C6A]">
        <Receipt className="w-8 h-8 mx-auto mb-2 opacity-40" />
        {emptyLabel}
      </div>
    ) : (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Invoice #</TableHead>
            <TableHead>Date</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Amount</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.map((inv) => {
            const style = STATUS_STYLE[inv.status];
            const isLate = inv.status === "OVERDUE";
            return (
              <TableRow key={inv.id} className={isLate ? "bg-red-50/60 hover:bg-red-50" : ""}>
                <TableCell className="font-medium">{inv.number}</TableCell>
                <TableCell className={isLate ? "text-red-600" : "text-muted-foreground"}>
                  {inv.status === "PAID" && inv.paidDate
                    ? `Paid ${formatDate(inv.paidDate)}`
                    : `Due ${formatDate(inv.dueDate)}`}
                </TableCell>
                <TableCell>
                  <Badge className={`${style.color} border-0`}>{style.label}</Badge>
                </TableCell>
                <TableCell className="text-right font-semibold">
                  {formatAmount(parseFloat(inv.amount))}
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={downloading === inv.id}
                    onClick={() => download(inv)}
                    className="gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF
                  </Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    );

  return (
    <DashboardLayout loading={loading}>
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#0E0F0C]">Invoices</h1>
          <p className="text-sm text-[#6A6C6A] mt-1">Track what is due and download your invoices.</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.12)] p-4">
            <p className="text-xs text-[#6A6C6A]">Pending amount</p>
            <p className="text-xl font-bold text-[#0E0F0C]">{formatAmount(total(pending))}</p>
            <p className="text-xs text-[#6A6C6A]">{pending.length} invoice{pending.length !== 1 ? "s" : ""}</p>
          </div>
          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.12)] p-4">
            <p className="text-xs text-[#6A6C6A]">Overdue</p>
            <p className={`text-xl font-bold ${overdue.length ? "text-red-600" : "text-[#0E0F0C]"}`}>
              {formatAmount(total(overdue))}
            </p>
            <p className="text-xs text-[#6A6C6A]">{overdue.length} invoice{overdue.length !== 1 ? "s" : ""}</p>
          </div>
          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.12)] p-4">
            <p className="text-xs text-[#6A6C6A]">Paid to date</p>
            <p className="text-xl font-bold text-[#0E0F0C]">{formatAmount(total(paid))}</p>
            <p className="text-xs text-[#6A6C6A]">{paid.length} invoice{paid.length !== 1 ? "s" : ""}</p>
          </div>
        </div>

        <Tabs defaultValue="pending">
          <TabsList>
            <TabsTrigger value="pending">Pending ({pending.length})</TabsTrigger>
            <TabsTrigger value="paid">Paid ({paid.length})</TabsTrigger>
          </TabsList>
          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.12)] overflow-hidden mt-4">
            <TabsContent value="pending" className="mt-0">
              {renderTable(pending, "You have no pending invoices.")}
            </TabsContent>
            <TabsContent value="paid" className="mt-0">
              {renderTable(paid, "No paid invoices yet.")}
            </TabsContent>
          </div>
        </Tabs>
      </div>
    </DashboardLayout>
  );
}
