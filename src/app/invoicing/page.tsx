"use client";

import { useSession } from "next-auth/react";
import { useEffect, useState, useCallback } from "react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { InvoicingSkeleton } from "@/components/layout/skeletons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  DollarSign, Search, Plus, FileText, CheckCircle2,
  Clock, AlertTriangle, Send, Eye, Pencil, X, Download,
} from "lucide-react";

interface InvoiceClient { id: string; name: string; email: string; niche?: string }
interface Invoice {
  id: string;
  number: string;
  amount: string;
  status: "DRAFT" | "SENT" | "PAID" | "OVERDUE" | "CANCELLED";
  dueDate: string;
  paidDate?: string | null;
  createdAt: string;
  client: InvoiceClient;
  creator?: { name: string };
}

const STATUS_STYLES: Record<string, string> = {
  PAID:      "bg-[#9FE870] text-[#163300]",
  SENT:      "bg-blue-100 text-blue-700",
  OVERDUE:   "bg-red-100 text-red-700",
  DRAFT:     "bg-gray-100 text-gray-600",
  CANCELLED: "bg-gray-100 text-gray-400",
};

const STATUS_LABEL: Record<string, string> = {
  PAID: "Paid", SENT: "Sent", OVERDUE: "Overdue", DRAFT: "Draft", CANCELLED: "Cancelled",
};

export default function InvoicingPage() {
  const { data: session } = useSession();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [clients, setClients] = useState<InvoiceClient[]>([]);

  // Create dialog
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ clientId: "", amount: "", dueDate: "" });

  // Status update dialog
  const [editInvoice, setEditInvoice] = useState<Invoice | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [newStatus, setNewStatus] = useState("");

  const canManage = ["DIRECTOR", "ACCOUNTANT"].includes((session?.user as any)?.role ?? "");

  const fetchInvoices = useCallback(async () => {
    const params = new URLSearchParams();
    if (filterStatus !== "all") params.set("status", filterStatus);
    if (search) params.set("search", search);
    const res = await fetch(`/api/invoices?${params}`);
    const data = await res.json();
    setInvoices(data.invoices || []);
    setLoading(false);
  }, [filterStatus, search]);

  useEffect(() => { fetchInvoices(); }, [fetchInvoices]);

  useEffect(() => {
    fetch("/api/clients")
      .then((r) => r.json())
      .then((d) => setClients(d.data || d.clients || []));
  }, []);

  const handleCreate = async () => {
    if (!form.clientId || !form.amount || !form.dueDate) {
      toast.error("All fields are required");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (res.ok) {
        toast.success("Invoice created");
        setShowCreate(false);
        setForm({ clientId: "", amount: "", dueDate: "" });
        fetchInvoices();
      } else {
        const e = await res.json();
        toast.error(e.error || "Failed to create invoice");
      }
    } finally {
      setCreating(false);
    }
  };

  const handleDownloadPDF = (inv: Invoice) => {
    const a = document.createElement("a");
    a.href = `/api/invoices/${inv.id}/pdf`;
    a.download = `${inv.number}.pdf`;
    a.click();
  };

  const handleStatusUpdate = async () => {
    if (!editInvoice || !newStatus) return;
    setUpdatingStatus(true);
    try {
      const res = await fetch(`/api/invoices/${editInvoice.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (res.ok) {
        if (newStatus === "SENT") {
          toast.success(`Invoice sent to ${editInvoice.client.email} with PDF attached`);
        } else {
          toast.success(`Invoice marked as ${STATUS_LABEL[newStatus]}`);
        }
        setEditInvoice(null);
        fetchInvoices();
      } else {
        toast.error("Failed to update status");
      }
    } finally {
      setUpdatingStatus(false);
    }
  };

  const totalRevenue = invoices.filter((i) => i.status === "PAID").reduce((s, i) => s + parseFloat(i.amount), 0);
  const pending = invoices.filter((i) => i.status === "SENT").reduce((s, i) => s + parseFloat(i.amount), 0);
  const overdueAmt = invoices.filter((i) => i.status === "OVERDUE").reduce((s, i) => s + parseFloat(i.amount), 0);
  const fmt = (n: number) => `₹${n >= 1000 ? (n / 1000).toFixed(1) + "k" : n.toFixed(0)}`;

  return (
    <DashboardLayout loading={loading} skeleton={<InvoicingSkeleton />}>
      <div className="space-y-5 p-1">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold text-[#163300] uppercase tracking-widest mb-1">Finance</p>
            <h1 className="text-2xl font-bold text-[#0E0F0C]">Invoicing</h1>
            <p className="text-sm text-[#6A6C6A] mt-0.5">{invoices.length} invoice{invoices.length !== 1 ? "s" : ""} total</p>
          </div>
          {canManage && (
            <Button onClick={() => setShowCreate(true)} className="bg-[#9FE870] hover:bg-[#8DD860] text-[#163300] rounded-xl font-semibold">
              <Plus className="w-4 h-4 mr-1.5" /> New Invoice
            </Button>
          )}
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: "Total Collected", value: fmt(totalRevenue), icon: CheckCircle2, color: "bg-[#163300]", textColor: "text-white" },
            { label: "Pending", value: fmt(pending), icon: Clock, color: "bg-blue-50", textColor: "text-blue-600" },
            { label: "Overdue", value: fmt(overdueAmt), icon: AlertTriangle, color: "bg-red-50", textColor: "text-red-600" },
            { label: "Total Invoices", value: invoices.length, icon: FileText, color: "bg-[rgba(22,51,0,0.06)]", textColor: "text-[#163300]" },
          ].map(({ label, value, icon: Icon, color, textColor }) => (
            <div key={label} className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-5">
              <div className={`w-9 h-9 rounded-xl ${color} flex items-center justify-center mb-3`}>
                <Icon className={`w-4 h-4 ${textColor}`} />
              </div>
              <p className="text-2xl font-bold text-[#0E0F0C]">{value}</p>
              <p className="text-xs text-[#6A6C6A] mt-0.5">{label}</p>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="flex gap-3 flex-wrap">
          <div className="relative flex-1 min-w-48 max-w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6A6C6A]" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by invoice # or client…"
              className="pl-9 h-10 rounded-xl border-[rgba(14,15,12,0.15)]"
            />
          </div>
          <div className="flex gap-2 flex-wrap">
            {["all", "DRAFT", "SENT", "PAID", "OVERDUE"].map((s) => (
              <button
                key={s}
                onClick={() => setFilterStatus(s)}
                className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                  filterStatus === s
                    ? "bg-[#163300] text-white"
                    : "bg-[rgba(22,51,0,0.06)] text-[#163300] hover:bg-[rgba(22,51,0,0.1)]"
                }`}
              >
                {s === "all" ? "All" : STATUS_LABEL[s]}
              </button>
            ))}
          </div>
        </div>

        {/* Table */}
        <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] overflow-hidden">
          {invoices.length === 0 ? (
            <div className="py-16 text-center">
              <DollarSign className="w-10 h-10 text-[#9FE870] mx-auto mb-3" />
              <p className="text-sm font-medium text-[#0E0F0C]">No invoices yet</p>
              {canManage && (
                <Button onClick={() => setShowCreate(true)} variant="outline" className="mt-3 rounded-xl">
                  Create your first invoice
                </Button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
            <div className="min-w-[600px]">
              <div className="grid grid-cols-12 gap-2 px-4 py-3 border-b border-[rgba(14,15,12,0.06)] text-xs font-semibold text-[#6A6C6A] uppercase tracking-wide">
                <div className="col-span-2">Invoice #</div>
                <div className="col-span-3">Client</div>
                <div className="col-span-2">Amount</div>
                <div className="col-span-2">Status</div>
                <div className="col-span-2">Due Date</div>
                <div className="col-span-1" />
              </div>
              {invoices.map((inv) => (
                <div key={inv.id} className="grid grid-cols-12 gap-2 px-4 py-3.5 border-b border-[rgba(14,15,12,0.04)] hover:bg-[rgba(22,51,0,0.02)] transition-colors items-center last:border-0">
                  <div className="col-span-2">
                    <p className="text-sm font-mono font-medium text-[#0E0F0C]">{inv.number}</p>
                    <p className="text-xs text-[#6A6C6A]">{new Date(inv.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" })}</p>
                  </div>
                  <div className="col-span-3">
                    <p className="text-sm font-medium text-[#0E0F0C] truncate">{inv.client.name}</p>
                    <p className="text-xs text-[#6A6C6A] truncate">{inv.client.email}</p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-sm font-bold text-[#0E0F0C]">₹{parseFloat(inv.amount).toLocaleString("en-IN")}</p>
                  </div>
                  <div className="col-span-2">
                    <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${STATUS_STYLES[inv.status]}`}>
                      {STATUS_LABEL[inv.status]}
                    </span>
                    {inv.paidDate && (
                      <p className="text-xs text-[#6A6C6A] mt-0.5">
                        {new Date(inv.paidDate).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                      </p>
                    )}
                  </div>
                  <div className="col-span-2">
                    <p className={`text-xs font-medium ${new Date(inv.dueDate) < new Date() && inv.status !== "PAID" ? "text-red-600" : "text-[#6A6C6A]"}`}>
                      {new Date(inv.dueDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" })}
                    </p>
                  </div>
                  <div className="col-span-1 flex items-center gap-1">
                    <button
                      onClick={() => handleDownloadPDF(inv)}
                      title="Download PDF"
                      className="p-1.5 rounded-lg hover:bg-[rgba(22,51,0,0.06)] text-[#6A6C6A] hover:text-[#163300] transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    {canManage && inv.status !== "PAID" && inv.status !== "CANCELLED" && (
                      <button
                        onClick={() => { setEditInvoice(inv); setNewStatus(inv.status); }}
                        title="Update status"
                        className="p-1.5 rounded-lg hover:bg-[rgba(22,51,0,0.06)] text-[#6A6C6A] hover:text-[#163300] transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            </div>
          )}
        </div>
      </div>

      {/* Create Invoice Dialog */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="rounded-2xl max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[#0E0F0C]">New Invoice</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-[#454745]">Client</label>
              <Select value={form.clientId} onValueChange={(v) => setForm((f) => ({ ...f, clientId: v }))}>
                <SelectTrigger className="h-11 rounded-xl border-[rgba(14,15,12,0.15)]">
                  <SelectValue placeholder="Select a client…" />
                </SelectTrigger>
                <SelectContent>
                  {clients.map((c) => (
                    <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-[#454745]">Amount (₹)</label>
              <Input
                type="number"
                placeholder="e.g. 25000"
                value={form.amount}
                onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))}
                className="h-11 rounded-xl border-[rgba(14,15,12,0.15)]"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-[#454745]">Due Date</label>
              <Input
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                className="h-11 rounded-xl border-[rgba(14,15,12,0.15)]"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleCreate} disabled={creating} className="bg-[#9FE870] hover:bg-[#8DD860] text-[#163300] rounded-xl font-semibold">
              {creating ? "Creating…" : "Create Invoice"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Update Status Dialog */}
      <Dialog open={!!editInvoice} onOpenChange={(o) => !o && setEditInvoice(null)}>
        <DialogContent className="rounded-2xl max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-[#0E0F0C]">Update — {editInvoice?.number}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <p className="text-sm text-[#6A6C6A]">
              {editInvoice?.client.name} · ₹{parseFloat(editInvoice?.amount ?? "0").toLocaleString("en-IN")}
            </p>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-[#454745]">Status</label>
              <Select value={newStatus} onValueChange={setNewStatus}>
                <SelectTrigger className="h-11 rounded-xl border-[rgba(14,15,12,0.15)]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["DRAFT", "SENT", "PAID", "OVERDUE", "CANCELLED"].map((s) => (
                    <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditInvoice(null)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleStatusUpdate} disabled={updatingStatus || newStatus === editInvoice?.status} className="bg-[#9FE870] hover:bg-[#8DD860] text-[#163300] rounded-xl font-semibold">
              {updatingStatus ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
