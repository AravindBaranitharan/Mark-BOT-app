"use client";

import { useSession } from "next-auth/react";
import { useEffect, useState, useCallback } from "react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { InvoicingSkeleton } from "@/components/layout/skeletons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { BreakageFees } from "@/components/settings/breakage-fees";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { InvoiceCostFields, type BillableReelRow } from "@/components/invoicing/invoice-cost-fields";
import { costToPayload, costTotals, emptyCostForm, latestReelMonth, reelsForMonth, selectMonth, type CostFormState } from "@/lib/invoices/cost-form";
import {
  DollarSign, Search, Plus, FileText, CheckCircle2,
  Clock, AlertTriangle, Send, Eye, Pencil, X, Download, Layers, Trash2,
} from "lucide-react";

interface InvoiceClient { id: string; name: string; email: string; niche?: string }
interface Invoice {
  id: string;
  number: string;
  amount: string;
  status: "DRAFT" | "SENT" | "PAID" | "OVERDUE" | "CANCELLED";
  dueDate: string;
  paidDate?: string | null;
  viewedByClientAt?: string | null;
  recipientEmail?: string | null;
  createdAt: string;
  client: InvoiceClient;
  creator?: { name: string };
}
interface RecipientOption { email: string; label: string }
interface BreakageFeeOption {
  shootStageId: string;
  stage: string;
  label: string;
  shootTitle: string;
  completedAt: string | null;
  amount: number;
}
interface InvoiceItem {
  id: string;
  description: string;
  amount: string;
}

// Radix Select rejects empty-string item values, so "everyone" gets a sentinel
const ALL_RECIPIENTS = "__all__";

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
  const [form, setForm] = useState({ clientId: "", dueDate: "", recipientEmail: ALL_RECIPIENTS });
  const [cost, setCost] = useState<CostFormState>(emptyCostForm());
  const [billableReels, setBillableReels] = useState<BillableReelRow[]>([]);
  const [reelsLoading, setReelsLoading] = useState(false);
  const [reelsFailed, setReelsFailed] = useState(false);
  const [recipients, setRecipients] = useState<RecipientOption[]>([]);
  const [recipientsLoading, setRecipientsLoading] = useState(false);
  const [showBreakageFees, setShowBreakageFees] = useState(false);
  const [breakageFeeOptions, setBreakageFeeOptions] = useState<BreakageFeeOption[]>([]);
  const [selectedBreakageFeeIds, setSelectedBreakageFeeIds] = useState<Set<string>>(new Set());
  const [loadingBreakageFees, setLoadingBreakageFees] = useState(false);
  const [breakageFeesError, setBreakageFeesError] = useState(false);
  const [showFeeEditor, setShowFeeEditor] = useState(false);

  // Status update dialog
  const [editInvoice, setEditInvoice] = useState<Invoice | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [newStatus, setNewStatus] = useState("");

  // Line items dialog
  const [itemsInvoice, setItemsInvoice] = useState<Invoice | null>(null);
  const [items, setItems] = useState<InvoiceItem[]>([]);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [newItem, setNewItem] = useState({ description: "", amount: "" });
  const [addingItem, setAddingItem] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editItemDraft, setEditItemDraft] = useState({ description: "", amount: "" });

  const canManage = ["DIRECTOR", "ACCOUNTANT"].includes((session?.user as any)?.role ?? "");
  // Settings → Fees (PUT /api/settings/breakage-fees) is DIRECTOR-only, so only show the
  // inline "Edit fees" affordance to roles that can actually save it.
  const canEditFees = (session?.user as any)?.role === "DIRECTOR";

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

  // Load the client's contact emails for the "Send to" dropdown
  useEffect(() => {
    setRecipients([]);
    if (!form.clientId) return;
    let cancelled = false;
    setRecipientsLoading(true);
    fetch(`/api/invoices/recipients?clientId=${encodeURIComponent(form.clientId)}`)
      .then((r) => (r.ok ? r.json() : { recipients: [] }))
      .then((d) => { if (!cancelled) setRecipients(d.recipients || []); })
      .catch(() => { if (!cancelled) setRecipients([]); })
      .finally(() => { if (!cancelled) setRecipientsLoading(false); });
    return () => { cancelled = true; };
  }, [form.clientId]);

  // Breakage fees are scoped to the selected client only — reload whenever it changes,
  // and clear any selection made for a previously-selected client.
  const loadBreakageFeeOptions = useCallback(async () => {
    if (!form.clientId) return;
    setLoadingBreakageFees(true);
    setBreakageFeesError(false);
    try {
      const res = await fetch(`/api/invoices/breakage-fees?clientId=${encodeURIComponent(form.clientId)}`);
      if (!res.ok) { setBreakageFeesError(true); setBreakageFeeOptions([]); return; }
      const data = await res.json();
      setBreakageFeeOptions(data.data?.options || []);
    } catch {
      setBreakageFeesError(true);
      setBreakageFeeOptions([]);
    } finally {
      setLoadingBreakageFees(false);
    }
  }, [form.clientId]);

  useEffect(() => {
    setBreakageFeeOptions([]);
    setSelectedBreakageFeeIds(new Set());
    setBreakageFeesError(false);
    if (!showBreakageFees || !form.clientId) return;
    loadBreakageFeeOptions();
  }, [showBreakageFees, form.clientId, loadBreakageFeeOptions]);

  const toggleBreakageFee = (shootStageId: string) => {
    setSelectedBreakageFeeIds((prev) => {
      const next = new Set(prev);
      if (next.has(shootStageId)) next.delete(shootStageId);
      else next.add(shootStageId);
      return next;
    });
  };

  const selectedBreakageFeeTotal = breakageFeeOptions
    .filter((o) => selectedBreakageFeeIds.has(o.shootStageId))
    .reduce((s, o) => s + o.amount, 0);

  const baseCostTotal = costTotals(cost, reelsForMonth(billableReels, cost.month).map((r) => r.id)).total;

  // Load the client's uploaded, not-yet-invoiced reels; all start ticked
  useEffect(() => {
    setBillableReels([]);
    setReelsFailed(false);
    setCost((c) => ({ ...c, selected: {}, prices: {}, month: "" }));
    if (!form.clientId) return;
    let cancelled = false;
    setReelsLoading(true);
    fetch(`/api/invoices/billable-reels?clientId=${encodeURIComponent(form.clientId)}`)
      .then((r) => {
        if (!r.ok) throw new Error("load failed");
        return r.json();
      })
      .then((d) => {
        if (cancelled) return;
        const reels: BillableReelRow[] = d.reels || [];
        // Open on the newest month only: older reels may already have been billed on
        // one-amount invoices, so they must be ticked on purpose
        const month = latestReelMonth(reels);
        setBillableReels(reels);
        setCost((c) => ({ ...c, month, selected: selectMonth(reels, month) }));
      })
      .catch(() => { if (!cancelled) { setBillableReels([]); setReelsFailed(true); } })
      .finally(() => { if (!cancelled) setReelsLoading(false); });
    return () => { cancelled = true; };
  }, [form.clientId]);

  const resetCreateForm = () => {
    setForm({ clientId: "", dueDate: "", recipientEmail: ALL_RECIPIENTS });
    setCost(emptyCostForm());
    setBillableReels([]);
    setReelsFailed(false);
  };

  const handleCreate = async () => {
    if (!form.clientId || !form.dueDate) {
      toast.error("Select a client and a due date");
      return;
    }
    if (cost.mode !== "single" && (reelsLoading || reelsFailed)) {
      toast.error(reelsLoading ? "Wait for the reels to finish loading" : "The reels could not be loaded");
      return;
    }
    const payload = costToPayload(cost, reelsForMonth(billableReels, cost.month).map((r) => r.id));
    if (payload.ok === false) {
      toast.error(payload.error);
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          ...payload.body,
          recipientEmail: form.recipientEmail === ALL_RECIPIENTS ? null : form.recipientEmail,
        }),
      });
      if (res.ok) {
        const { invoice } = await res.json();
        const selectedFees = breakageFeeOptions.filter((o) => selectedBreakageFeeIds.has(o.shootStageId));

        if (selectedFees.length > 0) {
          // In "single" mode the invoice has no items yet (just a flat amount), so the base
          // amount has to be re-added as its own item first or POST .../items' recalculation
          // (sum of all items) would drop it. In breakdown mode the server already created the
          // reel/shoot items on the invoice, so re-adding a base item here would double-count.
          if (cost.mode === "single") {
            await fetch(`/api/invoices/${invoice.id}/items`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ description: "Digital Marketing Services", amount: cost.singleAmount }),
            });
          }
          for (const fee of selectedFees) {
            await fetch(`/api/invoices/${invoice.id}/items`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                description: `Breakage fee — ${fee.label} (ref:${fee.shootStageId})`,
                amount: fee.amount,
              }),
            });
          }
        }

        toast.success("Invoice created and sent");
        setShowCreate(false);
        resetCreateForm();
        setShowBreakageFees(false);
        setBreakageFeeOptions([]);
        setSelectedBreakageFeeIds(new Set());
        fetchInvoices();
      } else {
        const e = await res.json();
        toast.error(e.error || "Failed to create invoice");
      }
    } finally {
      setCreating(false);
    }
  };

  const openItemsDialog = async (inv: Invoice) => {
    setItemsInvoice(inv);
    setItemsLoading(true);
    setItems([]);
    const res = await fetch(`/api/invoices/${inv.id}/items`);
    const data = await res.json();
    setItems(data.items || []);
    setItemsLoading(false);
  };

  const handleAddItem = async () => {
    if (!itemsInvoice || !newItem.description.trim() || !newItem.amount) return;
    setAddingItem(true);
    try {
      const res = await fetch(`/api/invoices/${itemsInvoice.id}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newItem),
      });
      if (res.ok) {
        const data = await res.json();
        const updated = await fetch(`/api/invoices/${itemsInvoice.id}/items`);
        const updatedData = await updated.json();
        setItems(updatedData.items || []);
        setNewItem({ description: "", amount: "" });
        fetchInvoices();
      } else {
        const e = await res.json();
        toast.error(e.error || "Failed to add item");
      }
    } finally {
      setAddingItem(false);
    }
  };

  const handleSaveEditItem = async (itemId: string) => {
    if (!itemsInvoice) return;
    const res = await fetch(`/api/invoices/${itemsInvoice.id}/items/${itemId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editItemDraft),
    });
    if (res.ok) {
      const updated = await fetch(`/api/invoices/${itemsInvoice.id}/items`);
      const data = await updated.json();
      setItems(data.items || []);
      setEditingItemId(null);
      fetchInvoices();
    } else {
      toast.error("Failed to update item");
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!itemsInvoice) return;
    const res = await fetch(`/api/invoices/${itemsInvoice.id}/items/${itemId}`, { method: "DELETE" });
    if (res.ok) {
      setItems((prev) => prev.filter((i) => i.id !== itemId));
      fetchInvoices();
    } else {
      toast.error("Failed to delete item");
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
                <div className="col-span-1">Due Date</div>
                <div className="col-span-2" />
              </div>
              {invoices.map((inv) => {
                const isOverdue =
                  inv.status === "OVERDUE" ||
                  (inv.status === "SENT" && new Date(inv.dueDate) < new Date());
                return (
                <div key={inv.id} className={`grid grid-cols-12 gap-2 px-4 py-3.5 border-b border-[rgba(14,15,12,0.04)] transition-colors items-center last:border-0 ${isOverdue ? "bg-red-50/60 hover:bg-red-50" : "hover:bg-[rgba(22,51,0,0.02)]"}`}>
                  <div className="col-span-2">
                    <p className="text-sm font-mono font-medium text-[#0E0F0C]">{inv.number}</p>
                    <p className="text-xs text-[#6A6C6A]">{new Date(inv.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" })}</p>
                  </div>
                  <div className="col-span-3">
                    <p className="text-sm font-medium text-[#0E0F0C] truncate">{inv.client.name}</p>
                    <p className="text-xs text-[#6A6C6A] truncate" title={inv.recipientEmail || undefined}>
                      To: {inv.recipientEmail || "all contacts"}
                    </p>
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
                    {(inv.status === "SENT" || inv.status === "OVERDUE") && (
                      <p className={`text-xs mt-0.5 ${inv.viewedByClientAt ? "text-[#6A6C6A]" : "text-amber-600"}`}>
                        {inv.viewedByClientAt
                          ? `Viewed by client ${new Date(inv.viewedByClientAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`
                          : "Not viewed yet"}
                      </p>
                    )}
                  </div>
                  <div className="col-span-1">
                    <p className={`text-xs font-medium ${isOverdue && inv.status !== "CANCELLED" ? "text-red-600 font-semibold" : "text-[#6A6C6A]"}`}>
                      {new Date(inv.dueDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" })}
                    </p>
                  </div>
                  <div className="col-span-2 flex items-center gap-1">
                    <button
                      onClick={() => openItemsDialog(inv)}
                      title="Line items"
                      className="p-1.5 rounded-lg hover:bg-[rgba(22,51,0,0.06)] text-[#6A6C6A] hover:text-[#163300] transition-colors"
                    >
                      <Layers className="w-3.5 h-3.5" />
                    </button>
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
                );
              })}
            </div>
            </div>
          )}
        </div>
      </div>

      {/* Create Invoice Dialog */}
      <Dialog open={showCreate} onOpenChange={(o) => { setShowCreate(o); if (!o) resetCreateForm(); }}>
        <DialogContent className="rounded-2xl max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-[#0E0F0C]">New Invoice</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-[#454745]">Client</label>
              <Select value={form.clientId} onValueChange={(v) => setForm((f) => ({ ...f, clientId: v, recipientEmail: ALL_RECIPIENTS }))}>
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
              <label className="text-sm font-medium text-[#454745]">Send to</label>
              <Select
                value={form.recipientEmail}
                onValueChange={(v) => setForm((f) => ({ ...f, recipientEmail: v }))}
                disabled={!form.clientId || recipientsLoading}
              >
                <SelectTrigger className="h-11 rounded-xl border-[rgba(14,15,12,0.15)]">
                  <SelectValue placeholder={form.clientId ? "Select recipient…" : "Select a client first"} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_RECIPIENTS}>
                    All contacts{recipients.length > 0 ? ` (${recipients.length})` : ""}
                  </SelectItem>
                  {recipients.map((r) => (
                    <SelectItem key={r.email} value={r.email}>
                      {r.email} — {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-[#6A6C6A]">
                Who receives the invoice email and the in-app alert when it is sent.
              </p>
            </div>
            <InvoiceCostFields
              state={cost}
              onChange={setCost}
              reels={billableReels}
              loading={reelsLoading}
              loadFailed={reelsFailed}
              clientSelected={!!form.clientId}
            />
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium text-[#454745]">Add breakage fees</label>
                <Switch
                  checked={showBreakageFees}
                  onCheckedChange={setShowBreakageFees}
                  disabled={!form.clientId}
                />
              </div>
              <p className="text-xs text-[#6A6C6A]">
                {form.clientId
                  ? "Bill this client for their completed shoot stages that have a breakage fee configured."
                  : "Select a client first."}
              </p>
              {showBreakageFees && form.clientId && (
                <div className="rounded-xl border border-[rgba(14,15,12,0.1)] p-3 space-y-2 max-h-56 overflow-y-auto">
                  {canEditFees && (
                    <div className="flex items-center justify-between pb-1">
                      <button
                        type="button"
                        onClick={() => setShowFeeEditor((v) => !v)}
                        className="text-xs font-medium text-[#163300] hover:underline flex items-center gap-1"
                      >
                        <Pencil className="w-3 h-3" />
                        {showFeeEditor ? "Hide fee editor" : "Edit fees"}
                      </button>
                    </div>
                  )}
                  {showFeeEditor && canEditFees && (
                    <div className="pb-2 mb-2 border-b border-[rgba(14,15,12,0.06)]">
                      <BreakageFees
                        onSaved={() => {
                          setShowFeeEditor(false);
                          loadBreakageFeeOptions();
                        }}
                      />
                      <p className="text-xs text-[#6A6C6A] mt-2">
                        These amounts apply org-wide (Settings → Fees), not just this invoice.
                      </p>
                    </div>
                  )}
                  {loadingBreakageFees ? (
                    <p className="text-xs text-[#6A6C6A] text-center py-2">Loading…</p>
                  ) : breakageFeesError ? (
                    <div className="text-center py-2 space-y-1.5">
                      <p className="text-xs text-red-600">Couldn't load breakage fees.</p>
                      <button
                        type="button"
                        onClick={loadBreakageFeeOptions}
                        className="text-xs font-medium text-[#163300] hover:underline"
                      >
                        Retry
                      </button>
                    </div>
                  ) : breakageFeeOptions.length === 0 ? (
                    <p className="text-xs text-[#6A6C6A] text-center py-2">
                      No completed stages with a breakage fee for this client yet.
                      {canEditFees && !showFeeEditor && " If a fee is missing, use \"Edit fees\" above."}
                    </p>
                  ) : (
                    breakageFeeOptions.map((opt) => (
                      <label
                        key={opt.shootStageId}
                        className="flex items-center gap-2.5 text-sm cursor-pointer"
                      >
                        <Checkbox
                          checked={selectedBreakageFeeIds.has(opt.shootStageId)}
                          onCheckedChange={() => toggleBreakageFee(opt.shootStageId)}
                        />
                        <span className="flex-1 min-w-0">
                          <span className="block text-[#0E0F0C] truncate">{opt.label}</span>
                          <span className="block text-xs text-[#6A6C6A] truncate">
                            {opt.shootTitle}
                            {opt.completedAt
                              ? ` · ${new Date(opt.completedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`
                              : ""}
                          </span>
                        </span>
                        <span className="text-sm font-semibold text-[#0E0F0C]">
                          ₹{opt.amount.toLocaleString("en-IN")}
                        </span>
                      </label>
                    ))
                  )}
                  {selectedBreakageFeeIds.size > 0 && (
                    <p className="text-xs font-medium text-[#163300] pt-1 border-t border-[rgba(14,15,12,0.06)]">
                      + ₹{selectedBreakageFeeTotal.toLocaleString("en-IN")} breakage fee
                      {baseCostTotal > 0
                        ? ` (total ₹${(baseCostTotal + selectedBreakageFeeTotal).toLocaleString("en-IN")})`
                        : ""}
                    </p>
                  )}
                </div>
              )}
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
              {creating ? "Sending…" : "Create & Send Invoice"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Line Items Dialog */}
      <Dialog open={!!itemsInvoice} onOpenChange={(o) => { if (!o) { setItemsInvoice(null); setEditingItemId(null); setNewItem({ description: "", amount: "" }); } }}>
        <DialogContent className="rounded-2xl max-w-xl">
          <DialogHeader>
            <DialogTitle className="text-[#0E0F0C]">
              Line Items — {itemsInvoice?.number}
            </DialogTitle>
            <p className="text-sm text-[#6A6C6A]">{itemsInvoice?.client.name}</p>
          </DialogHeader>
          <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
            {itemsLoading ? (
              <p className="text-sm text-[#6A6C6A] py-4 text-center">Loading…</p>
            ) : items.length === 0 ? (
              <p className="text-sm text-[#6A6C6A] py-4 text-center">No line items yet. Add the first one below.</p>
            ) : (
              items.map((item) => (
                <div key={item.id} className="flex items-center gap-2 p-3 rounded-xl bg-[rgba(22,51,0,0.03)] border border-[rgba(14,15,12,0.06)]">
                  {editingItemId === item.id ? (
                    <>
                      <Input
                        value={editItemDraft.description}
                        onChange={(e) => setEditItemDraft((d) => ({ ...d, description: e.target.value }))}
                        placeholder="Description"
                        className="flex-1 h-8 rounded-lg text-sm border-[rgba(14,15,12,0.15)]"
                      />
                      <Input
                        type="number"
                        value={editItemDraft.amount}
                        onChange={(e) => setEditItemDraft((d) => ({ ...d, amount: e.target.value }))}
                        placeholder="Amount"
                        className="w-28 h-8 rounded-lg text-sm border-[rgba(14,15,12,0.15)]"
                      />
                      <button onClick={() => handleSaveEditItem(item.id)} className="p-1.5 rounded-lg bg-[#9FE870] text-[#163300] hover:bg-[#8DD860]">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      </button>
                      <button onClick={() => setEditingItemId(null)} className="p-1.5 rounded-lg hover:bg-[rgba(22,51,0,0.06)] text-[#6A6C6A]">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </>
                  ) : (
                    <>
                      <span className="flex-1 text-sm text-[#0E0F0C]">{item.description}</span>
                      <span className="text-sm font-semibold text-[#0E0F0C] w-24 text-right">₹{parseFloat(item.amount).toLocaleString("en-IN")}</span>
                      {canManage && (
                        <>
                          <button onClick={() => { setEditingItemId(item.id); setEditItemDraft({ description: item.description, amount: item.amount }); }} className="p-1.5 rounded-lg hover:bg-[rgba(22,51,0,0.06)] text-[#6A6C6A] hover:text-[#163300]">
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button onClick={() => handleDeleteItem(item.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-[#6A6C6A] hover:text-red-600">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </>
                  )}
                </div>
              ))
            )}
          </div>
          {items.length > 0 && (
            <div className="flex justify-end pt-1 border-t border-[rgba(14,15,12,0.06)]">
              <span className="text-sm font-bold text-[#0E0F0C]">
                Total: ₹{items.reduce((s, i) => s + parseFloat(i.amount), 0).toLocaleString("en-IN")}
              </span>
            </div>
          )}
          {canManage && (
            <div className="flex items-center gap-2 pt-2 border-t border-[rgba(14,15,12,0.06)]">
              <Input
                value={newItem.description}
                onChange={(e) => setNewItem((d) => ({ ...d, description: e.target.value }))}
                placeholder="Service description…"
                className="flex-1 h-9 rounded-xl text-sm border-[rgba(14,15,12,0.15)]"
                onKeyDown={(e) => e.key === "Enter" && handleAddItem()}
              />
              <Input
                type="number"
                value={newItem.amount}
                onChange={(e) => setNewItem((d) => ({ ...d, amount: e.target.value }))}
                placeholder="Amount"
                className="w-28 h-9 rounded-xl text-sm border-[rgba(14,15,12,0.15)]"
                onKeyDown={(e) => e.key === "Enter" && handleAddItem()}
              />
              <Button onClick={handleAddItem} disabled={addingItem || !newItem.description.trim() || !newItem.amount} className="bg-[#9FE870] hover:bg-[#8DD860] text-[#163300] rounded-xl h-9 px-3 font-semibold">
                <Plus className="w-4 h-4" />
              </Button>
            </div>
          )}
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
