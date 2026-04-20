"use client";

import { useSession } from "next-auth/react";
import { useEffect, useState, useCallback } from "react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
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
  Camera, Search, Plus, MapPin, Calendar, Clock, Users,
  CheckCircle2, XCircle, ChevronRight,
} from "lucide-react";

interface Shoot {
  id: string;
  title: string;
  date: string;
  location?: string;
  shootType: string;
  duration: string;
  timeSlot?: string;
  status: string;
  contactPerson?: string;
  notes?: string;
  client?: { id: string; name: string; niche?: string };
  team?: { id: string; name: string };
}

interface ShootClient { id: string; name: string }
interface ShootTeam { id: string; name: string }

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: React.ComponentType<{ className?: string }> }> = {
  scheduled:  { label: "Scheduled",  color: "bg-blue-100 text-blue-700",    icon: Calendar },
  completed:  { label: "Completed",  color: "bg-[#9FE870] text-[#163300]",  icon: CheckCircle2 },
  cancelled:  { label: "Cancelled",  color: "bg-red-100 text-red-700",      icon: XCircle },
  postponed:  { label: "Postponed",  color: "bg-amber-100 text-amber-700",  icon: Clock },
};

const TABS = ["all", "scheduled", "completed", "cancelled"] as const;
type Tab = (typeof TABS)[number];

export default function ShootsPage() {
  const { data: session } = useSession();
  const [shoots, setShoots] = useState<Shoot[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<Tab>("all");
  const [clients, setClients] = useState<ShootClient[]>([]);
  const [teams, setTeams] = useState<ShootTeam[]>([]);

  // Create dialog
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    title: "", clientId: "", teamId: "", date: "", location: "",
    shootType: "indoor", duration: "full", timeSlot: "", contactPerson: "", notes: "",
  });

  // Detail drawer
  const [selected, setSelected] = useState<Shoot | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  const canCreate = ["DIRECTOR", "PROJECT_MANAGER", "TEAM_MANAGER"].includes((session?.user as any)?.role ?? "");

  const fetchShoots = useCallback(async () => {
    const params = new URLSearchParams();
    if (activeTab !== "all") params.set("status", activeTab);
    const res = await fetch(`/api/shoots?${params}`);
    const data = await res.json();
    const list: Shoot[] = Array.isArray(data) ? data : data.shoots || data.data || [];
    const filtered = search
      ? list.filter(
          (s) =>
            s.title.toLowerCase().includes(search.toLowerCase()) ||
            s.client?.name.toLowerCase().includes(search.toLowerCase()) ||
            s.location?.toLowerCase().includes(search.toLowerCase()),
        )
      : list;
    setShoots(filtered);
    setLoading(false);
  }, [activeTab, search]);

  useEffect(() => { fetchShoots(); }, [fetchShoots]);

  useEffect(() => {
    Promise.all([
      fetch("/api/clients").then((r) => r.json()),
      fetch("/api/teams").then((r) => r.json()),
    ]).then(([c, t]) => {
      setClients(c.data || c.clients || []);
      setTeams(t.teams || t.data || []);
    });
  }, []);

  const handleCreate = async () => {
    if (!form.title || !form.clientId || !form.teamId || !form.date) {
      toast.error("Title, client, team, and date are required");
      return;
    }
    setCreating(true);
    try {
      const res = await fetch("/api/shoots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          date: new Date(form.date).toISOString(),
        }),
      });
      if (res.ok) {
        toast.success("Shoot scheduled");
        setShowCreate(false);
        setForm({ title: "", clientId: "", teamId: "", date: "", location: "", shootType: "indoor", duration: "full", timeSlot: "", contactPerson: "", notes: "" });
        fetchShoots();
      } else {
        const e = await res.json();
        toast.error(e.error || "Failed to create shoot");
      }
    } finally {
      setCreating(false);
    }
  };

  const handleStatusChange = async (shootId: string, newStatus: string) => {
    setUpdatingStatus(true);
    try {
      const res = await fetch(`/api/shoots/${shootId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      if (res.ok) {
        toast.success(`Shoot marked as ${newStatus}`);
        setSelected(null);
        fetchShoots();
      } else {
        toast.error("Failed to update status");
      }
    } finally {
      setUpdatingStatus(false);
    }
  };

  const counts = TABS.reduce((acc, tab) => {
    acc[tab] = tab === "all" ? shoots.length : shoots.filter((s) => s.status === tab).length;
    return acc;
  }, {} as Record<string, number>);

  return (
    <DashboardLayout loading={loading}>
      <div className="space-y-5 p-1">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold text-[#163300] uppercase tracking-widest mb-1">Production</p>
            <h1 className="text-2xl font-bold text-[#0E0F0C]">Shoots</h1>
            <p className="text-sm text-[#6A6C6A] mt-0.5">{shoots.length} shoot{shoots.length !== 1 ? "s" : ""}</p>
          </div>
          {canCreate && (
            <Button
              onClick={() => setShowCreate(true)}
              className="bg-[#9FE870] hover:bg-[#8DD860] text-[#163300] rounded-xl font-semibold"
            >
              <Plus className="w-4 h-4 mr-1.5" /> Schedule Shoot
            </Button>
          )}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-48 max-w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#6A6C6A]" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by title, client, location…"
              className="pl-9 h-10 rounded-xl border-[rgba(14,15,12,0.15)]"
            />
          </div>
          <div className="flex gap-2 flex-wrap">
            {TABS.map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-3 py-1.5 rounded-full text-sm font-medium capitalize transition-colors ${
                  activeTab === tab
                    ? "bg-[#163300] text-white"
                    : "bg-[rgba(22,51,0,0.06)] text-[#163300] hover:bg-[rgba(22,51,0,0.1)]"
                }`}
              >
                {tab === "all" ? "All" : tab.charAt(0).toUpperCase() + tab.slice(1)}
                <span className="ml-1.5 opacity-60 text-xs">({counts[tab]})</span>
              </button>
            ))}
          </div>
        </div>

        {/* Shoot grid */}
        {shoots.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] py-16 text-center">
            <Camera className="w-10 h-10 text-[#9FE870] mx-auto mb-3" />
            <p className="text-sm font-medium text-[#0E0F0C]">No shoots found</p>
            {canCreate && (
              <Button onClick={() => setShowCreate(true)} variant="outline" className="mt-3 rounded-xl">
                Schedule your first shoot
              </Button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {shoots.map((shoot) => {
              const cfg = STATUS_CONFIG[shoot.status] || STATUS_CONFIG.scheduled;
              const isPast = new Date(shoot.date) < new Date();
              return (
                <button
                  key={shoot.id}
                  onClick={() => setSelected(shoot)}
                  className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-5 text-left hover:border-[rgba(22,51,0,0.2)] hover:shadow-sm transition-all group"
                >
                  <div className="flex items-start justify-between mb-3">
                    <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${cfg.color}`}>
                      {cfg.label}
                    </span>
                    <ChevronRight className="w-4 h-4 text-[#6A6C6A] opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>

                  <h3 className="font-semibold text-[#0E0F0C] leading-snug mb-2 line-clamp-2">{shoot.title}</h3>

                  <div className="space-y-1.5 text-xs text-[#6A6C6A]">
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 flex-shrink-0" />
                      <span className={isPast && shoot.status === "scheduled" ? "text-red-500 font-medium" : ""}>
                        {new Date(shoot.date).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
                        {shoot.duration === "half" && shoot.timeSlot && ` · ${shoot.timeSlot}`}
                      </span>
                    </div>
                    {shoot.location && (
                      <div className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                        <span className="truncate">{shoot.location}</span>
                      </div>
                    )}
                    {shoot.client && (
                      <div className="flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 flex-shrink-0" />
                        <span className="truncate">{shoot.client.name}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 mt-3 pt-3 border-t border-[rgba(14,15,12,0.05)]">
                    <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${shoot.shootType === "outdoor" ? "bg-blue-50 text-blue-600" : "bg-[rgba(22,51,0,0.06)] text-[#163300]"}`}>
                      {shoot.shootType}
                    </span>
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[rgba(22,51,0,0.06)] text-[#163300]">
                      {shoot.duration === "full" ? "Full day" : `Half · ${shoot.timeSlot}`}
                    </span>
                    {shoot.team && (
                      <span className="text-[10px] text-[#6A6C6A] truncate ml-auto">{shoot.team.name}</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Shoot Detail Dialog */}
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent className="rounded-2xl max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[#0E0F0C] pr-8 leading-snug">{selected?.title}</DialogTitle>
          </DialogHeader>
          {selected && (
            <div className="space-y-4">
              <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${STATUS_CONFIG[selected.status]?.color}`}>
                {STATUS_CONFIG[selected.status]?.label}
              </span>

              <div className="grid grid-cols-2 gap-3 text-sm">
                {[
                  { label: "Date", value: new Date(selected.date).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) },
                  { label: "Duration", value: selected.duration === "full" ? "Full day" : `Half day · ${selected.timeSlot}` },
                  { label: "Type", value: selected.shootType.charAt(0).toUpperCase() + selected.shootType.slice(1) },
                  { label: "Location", value: selected.location || "—" },
                  { label: "Client", value: selected.client?.name || "—" },
                  { label: "Team", value: selected.team?.name || "—" },
                  { label: "Contact", value: selected.contactPerson || "—" },
                ].map(({ label, value }) => (
                  <div key={label}>
                    <p className="text-xs text-[#6A6C6A]">{label}</p>
                    <p className="font-medium text-[#0E0F0C]">{value}</p>
                  </div>
                ))}
              </div>

              {selected.notes && (
                <div className="bg-[rgba(22,51,0,0.04)] rounded-xl p-3 text-sm text-[#454745]">
                  {selected.notes}
                </div>
              )}

              {canCreate && selected.status === "scheduled" && (
                <div className="flex gap-2 pt-2 border-t border-[rgba(14,15,12,0.06)]">
                  <Button
                    onClick={() => handleStatusChange(selected.id, "completed")}
                    disabled={updatingStatus}
                    className="flex-1 bg-[#9FE870] hover:bg-[#8DD860] text-[#163300] rounded-xl font-semibold"
                  >
                    <CheckCircle2 className="w-4 h-4 mr-1.5" /> Mark Complete
                  </Button>
                  <Button
                    onClick={() => handleStatusChange(selected.id, "cancelled")}
                    disabled={updatingStatus}
                    variant="outline"
                    className="rounded-xl text-red-600 border-red-200 hover:bg-red-50"
                  >
                    <XCircle className="w-4 h-4 mr-1.5" /> Cancel
                  </Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Create Shoot Dialog */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="rounded-2xl max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-[#0E0F0C]">Schedule a Shoot</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-[#454745]">Title *</label>
              <Input value={form.title} onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))} placeholder="e.g. FitLife – April Batch 1" className="h-11 rounded-xl border-[rgba(14,15,12,0.15)]" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#454745]">Client *</label>
                <Select value={form.clientId} onValueChange={(v) => setForm((f) => ({ ...f, clientId: v }))}>
                  <SelectTrigger className="h-11 rounded-xl border-[rgba(14,15,12,0.15)]"><SelectValue placeholder="Select…" /></SelectTrigger>
                  <SelectContent>{clients.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#454745]">Team</label>
                <Select value={form.teamId} onValueChange={(v) => setForm((f) => ({ ...f, teamId: v }))}>
                  <SelectTrigger className="h-11 rounded-xl border-[rgba(14,15,12,0.15)]"><SelectValue placeholder="Select…" /></SelectTrigger>
                  <SelectContent>{teams.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#454745]">Date *</label>
                <Input type="date" value={form.date} onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} className="h-11 rounded-xl border-[rgba(14,15,12,0.15)]" />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#454745]">Duration</label>
                <Select value={form.duration} onValueChange={(v) => setForm((f) => ({ ...f, duration: v }))}>
                  <SelectTrigger className="h-11 rounded-xl border-[rgba(14,15,12,0.15)]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="full">Full Day</SelectItem>
                    <SelectItem value="half">Half Day</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            {form.duration === "half" && (
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#454745]">Time Slot</label>
                <Select value={form.timeSlot} onValueChange={(v) => setForm((f) => ({ ...f, timeSlot: v }))}>
                  <SelectTrigger className="h-11 rounded-xl border-[rgba(14,15,12,0.15)]"><SelectValue placeholder="Select slot…" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="forenoon">Forenoon</SelectItem>
                    <SelectItem value="afternoon">Afternoon</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#454745]">Shoot Type</label>
                <Select value={form.shootType} onValueChange={(v) => setForm((f) => ({ ...f, shootType: v }))}>
                  <SelectTrigger className="h-11 rounded-xl border-[rgba(14,15,12,0.15)]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="indoor">Indoor</SelectItem>
                    <SelectItem value="outdoor">Outdoor</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-[#454745]">Contact Person</label>
                <Input value={form.contactPerson} onChange={(e) => setForm((f) => ({ ...f, contactPerson: e.target.value }))} placeholder="Client's POC name" className="h-11 rounded-xl border-[rgba(14,15,12,0.15)]" />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-[#454745]">Location</label>
              <Input value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))} placeholder="e.g. FitLife Studio, Koramangala" className="h-11 rounded-xl border-[rgba(14,15,12,0.15)]" />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-[#454745]">Notes</label>
              <Input value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} placeholder="Equipment, instructions…" className="h-11 rounded-xl border-[rgba(14,15,12,0.15)]" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)} className="rounded-xl">Cancel</Button>
            <Button onClick={handleCreate} disabled={creating} className="bg-[#9FE870] hover:bg-[#8DD860] text-[#163300] rounded-xl font-semibold">
              {creating ? "Scheduling…" : "Schedule Shoot"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
