"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Building2, Plus, Users, Briefcase, Calendar } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";

type Plan = "STARTER" | "PROFESSIONAL" | "ENTERPRISE";
type Status = "TRIAL" | "ACTIVE" | "SUSPENDED" | "CANCELLED";

type OrgRow = {
  id: string;
  name: string;
  slug: string;
  status: Status;
  plan: Plan;
  seatLimit: number;
  trialEndsAt: string | null;
  suspendedAt: string | null;
  createdAt: string;
  _count: { users: number; clients: number; shoots: number };
};

const statusStyle: Record<Status, string> = {
  TRIAL: "bg-amber-100 text-amber-800",
  ACTIVE: "bg-emerald-100 text-emerald-800",
  SUSPENDED: "bg-red-100 text-red-800",
  CANCELLED: "bg-gray-200 text-gray-700",
};

export default function SuperAdminHome() {
  const [orgs, setOrgs] = useState<OrgRow[] | null>(null);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [createdCredentials, setCreatedCredentials] = useState<
    { email: string; tempPassword: string; orgName: string } | null
  >(null);

  const [form, setForm] = useState({
    organizationName: "",
    directorName: "",
    directorEmail: "",
    plan: "STARTER" as Plan,
    seatLimit: 10,
    trialDays: 14,
    notes: "",
  });

  async function refresh() {
    const res = await fetch("/api/super-admin/organizations");
    if (!res.ok) {
      toast.error("Failed to load organizations");
      return;
    }
    const data = await res.json();
    setOrgs(data.organizations);
  }

  useEffect(() => {
    refresh();
  }, []);

  const filtered = useMemo(() => {
    if (!orgs) return null;
    const q = search.trim().toLowerCase();
    if (!q) return orgs;
    return orgs.filter(
      (o) => o.name.toLowerCase().includes(q) || o.slug.toLowerCase().includes(q),
    );
  }, [orgs, search]);

  async function submitNewBuyer() {
    if (!form.organizationName.trim() || !form.directorEmail.trim() || !form.directorName.trim()) {
      toast.error("Fill the required fields");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/super-admin/organizations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to create");
        return;
      }
      toast.success(`Workspace ${form.organizationName} provisioned`);
      setCreatedCredentials({
        email: form.directorEmail,
        tempPassword: data.tempPassword,
        orgName: form.organizationName,
      });
      setForm({
        organizationName: "",
        directorName: "",
        directorEmail: "",
        plan: "STARTER",
        seatLimit: 10,
        trialDays: 14,
        notes: "",
      });
      setOpen(false);
      await refresh();
    } catch {
      toast.error("Network error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-[#0E0F0C]">Organizations</h1>
          <p className="mt-1 text-sm text-[#6A6C6A]">
            All tenants on the platform. Add a new buyer to provision a workspace.
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button className="bg-[#163300] text-[#9FE870] hover:bg-[#1f4500]">
              <Plus className="mr-2 h-4 w-4" /> Add buyer
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle>Provision new workspace</DialogTitle>
              <DialogDescription>
                Creates the organization, a Director user, and emails them login credentials.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <div>
                <Label htmlFor="organizationName">Agency / company name</Label>
                <Input
                  id="organizationName"
                  value={form.organizationName}
                  onChange={(e) => setForm({ ...form, organizationName: e.target.value })}
                  placeholder="Acme Studios"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="directorName">Director name</Label>
                  <Input
                    id="directorName"
                    value={form.directorName}
                    onChange={(e) => setForm({ ...form, directorName: e.target.value })}
                  />
                </div>
                <div>
                  <Label htmlFor="directorEmail">Director email</Label>
                  <Input
                    id="directorEmail"
                    type="email"
                    value={form.directorEmail}
                    onChange={(e) => setForm({ ...form, directorEmail: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <Label>Plan</Label>
                  <Select
                    value={form.plan}
                    onValueChange={(v) => setForm({ ...form, plan: v as Plan })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="STARTER">Starter</SelectItem>
                      <SelectItem value="PROFESSIONAL">Professional</SelectItem>
                      <SelectItem value="ENTERPRISE">Enterprise</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="seatLimit">Seats</Label>
                  <Input
                    id="seatLimit"
                    type="number"
                    min={1}
                    value={form.seatLimit}
                    onChange={(e) => setForm({ ...form, seatLimit: Number(e.target.value) })}
                  />
                </div>
                <div>
                  <Label htmlFor="trialDays">Trial days</Label>
                  <Input
                    id="trialDays"
                    type="number"
                    min={0}
                    value={form.trialDays}
                    onChange={(e) => setForm({ ...form, trialDays: Number(e.target.value) })}
                  />
                </div>
              </div>
              <div>
                <Label htmlFor="notes">Internal notes (optional)</Label>
                <Textarea
                  id="notes"
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setOpen(false)} disabled={submitting}>
                Cancel
              </Button>
              <Button
                onClick={submitNewBuyer}
                disabled={submitting}
                className="bg-[#163300] text-[#9FE870] hover:bg-[#1f4500]"
              >
                {submitting ? "Provisioning…" : "Create workspace"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      <Input
        placeholder="Search by name or slug"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="max-w-sm"
      />

      {filtered === null ? (
        <p className="text-sm text-[#6A6C6A]">Loading…</p>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[rgba(14,15,12,0.15)] bg-white p-10 text-center">
          <Building2 className="mx-auto h-8 w-8 text-[#9ca3af]" />
          <p className="mt-3 text-sm text-[#6A6C6A]">No organizations yet. Add your first buyer.</p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((o) => (
            <Link
              key={o.id}
              href={`/super-admin/${o.id}`}
              className="group rounded-xl border border-[rgba(14,15,12,0.08)] bg-white p-5 transition hover:border-[#163300] hover:shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-base font-semibold text-[#0E0F0C]">{o.name}</p>
                  <p className="text-xs text-[#9ca3af]">{o.slug}</p>
                </div>
                <Badge className={statusStyle[o.status]}>{o.status}</Badge>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 text-xs text-[#454745]">
                <Stat icon={Users} label="Users" value={o._count.users} />
                <Stat icon={Briefcase} label="Clients" value={o._count.clients} />
                <Stat icon={Calendar} label="Shoots" value={o._count.shoots} />
              </div>
              <p className="mt-4 text-[11px] text-[#9ca3af]">
                {o.plan} · {o.seatLimit} seats
                {o.trialEndsAt && o.status === "TRIAL"
                  ? ` · trial ends ${new Date(o.trialEndsAt).toLocaleDateString()}`
                  : ""}
              </p>
            </Link>
          ))}
        </div>
      )}

      {createdCredentials && (
        <Dialog open={!!createdCredentials} onOpenChange={() => setCreatedCredentials(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{createdCredentials.orgName} is live</DialogTitle>
              <DialogDescription>
                A welcome email has been sent. Copy these credentials in case the email fails.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-3 rounded-lg bg-[#FAFAF7] p-4 text-sm">
              <div>
                <p className="text-xs uppercase tracking-wider text-[#9ca3af]">Email</p>
                <p className="font-mono text-[#0E0F0C]">{createdCredentials.email}</p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wider text-[#9ca3af]">Temp password</p>
                <p className="font-mono font-semibold text-[#0E0F0C]">
                  {createdCredentials.tempPassword}
                </p>
              </div>
            </div>
            <DialogFooter>
              <Button onClick={() => setCreatedCredentials(null)}>Done</Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-lg bg-[#FAFAF7] p-2">
      <Icon className="h-3 w-3 text-[#9ca3af]" />
      <p className="mt-1 text-[10px] uppercase tracking-wider text-[#9ca3af]">{label}</p>
      <p className="text-sm font-semibold text-[#0E0F0C]">{value}</p>
    </div>
  );
}
