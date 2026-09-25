"use client";

import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Download, Receipt } from "lucide-react";

interface Invoice {
  id: string;
  number: string;
  amount: string;
  status: "SENT" | "OVERDUE" | "PAID";
  dueDate: string;
  paidDate: string | null;
  createdAt: string;
}

type Tab = "pending" | "paid";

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
  const [tab, setTab] = useState<Tab>("pending");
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
  const shown = tab === "pending" ? pending : paid;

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

        <div className="flex gap-2">
          {(["pending", "paid"] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`text-sm font-semibold px-4 py-1.5 rounded-full transition-colors ${
                tab === t
                  ? "bg-[#163300] text-white"
                  : "bg-white border border-[rgba(14,15,12,0.15)] text-[#0E0F0C] hover:bg-gray-50"
              }`}
            >
              {t === "pending" ? `Pending (${pending.length})` : `Paid (${paid.length})`}
            </button>
          ))}
        </div>

        {shown.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.12)] p-10 text-center text-sm text-[#6A6C6A]">
            <Receipt className="w-8 h-8 mx-auto mb-2 opacity-40" />
            {tab === "pending" ? "You have no pending invoices." : "No paid invoices yet."}
          </div>
        ) : (
          <div className="space-y-3">
            {shown.map((inv) => {
              const style = STATUS_STYLE[inv.status];
              const isLate = inv.status === "OVERDUE";
              return (
                <div
                  key={inv.id}
                  className="bg-white rounded-2xl border border-[rgba(14,15,12,0.12)] p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-semibold text-[#0E0F0C]">{inv.number}</p>
                    <p className={`text-xs ${isLate ? "text-red-600" : "text-[#6A6C6A]"}`}>
                      {inv.status === "PAID" && inv.paidDate
                        ? `Paid on ${formatDate(inv.paidDate)}`
                        : `Due ${formatDate(inv.dueDate)}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`text-xs font-medium px-2.5 py-1 rounded-full ${style.color}`}>
                      {style.label}
                    </span>
                    <p className="font-bold text-[#0E0F0C]">{formatAmount(parseFloat(inv.amount))}</p>
                    <button
                      onClick={() => download(inv)}
                      disabled={downloading === inv.id}
                      className="flex items-center gap-1.5 text-sm font-semibold px-3 py-1.5 rounded-full border border-[rgba(14,15,12,0.15)] hover:bg-gray-50 disabled:opacity-50 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      PDF
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
