"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowLeft, AlertTriangle, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Plan = "STARTER" | "PROFESSIONAL" | "ENTERPRISE";
type Status = "TRIAL" | "ACTIVE" | "SUSPENDED" | "CANCELLED";

type OrgDetail = {
  id: string;
  name: string;
  slug: string;
  status: Status;
  plan: Plan;
  seatLimit: number;
  trialEndsAt: string;
  suspendedAt: string | null;
  notes: string | null;
  createdAt: string;
  _count: { users: number; clients: number; shoots: number; assets: number; invoices: number };
  users: {
    id: string;
    email: string;
    name: string | null;
    role: string;
    isActive: boolean;
    createdAt: string;
  }[];
};

const statusStyle: Record<Status, string> = {
  TRIAL: "bg-amber-100 text-amber-800",
  ACTIVE: "bg-emerald-100 text-emerald-800",
  SUSPENDED: "bg-red-100 text-red-800",
  CANCELLED: "bg-gray-200 text-gray-700",
};

export default function OrgDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [org, setOrg] = useState<OrgDetail | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const res = await fetch(`/api/super-admin/organizations/${id}`);
    if (!res.ok) {
      toast.error("Failed to load organization");
      return;
    }
    const data = await res.json();
    setOrg(data.organization);
  }

  useEffect(() => {
    load();
  }, [id]);

  async function patch(body: Record<string, unknown>) {
    setBusy(true);
    try {
      const res = await fetch(`/api/super-admin/organizations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Update failed");
        return;
      }
      toast.success("Updated");
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!confirm("Cancel this workspace? All access will stop immediately.")) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/super-admin/organizations/${id}`, { method: "DELETE" });
      if (!res.ok) {
        toast.error("Cancel failed");
        return;
      }
      toast.success("Workspace cancelled");
      router.push("/super-admin");
    } finally {
      setBusy(false);
    }
  }

  if (!org) {
    return <p className="text-sm text-[#6A6C6A]">Loading…</p>;
  }

  const isTrial = org.status === "TRIAL";
  const isSuspended = org.status === "SUSPENDED";
  const isCancelled = org.status === "CANCELLED";

  return (
    <div className="space-y-6">
      <Link
        href="/super-admin"
        className="inline-flex items-center gap-1.5 text-sm text-[#6A6C6A] hover:text-[#0E0F0C]"
      >
        <ArrowLeft className="h-4 w-4" /> All organizations
      </Link>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-semibold tracking-tight text-[#0E0F0C]">{org.name}</h1>
            <Badge className={statusStyle[org.status]}>{org.status}</Badge>
          </div>
          <p className="mt-1 text-sm text-[#6A6C6A]">{org.slug} · created {new Date(org.createdAt).toLocaleDateString()}</p>
        </div>
        <div className="flex gap-2">
          {isTrial && (
            <Button
              onClick={() => patch({ status: "ACTIVE" })}
              disabled={busy}
              className="bg-[#163300] text-[#9FE870] hover:bg-[#1f4500]"
            >
              <Play className="mr-1 h-4 w-4" /> Activate
            </Button>
          )}
          {(isSuspended || isCancelled) && (
            <Button
              onClick={() => patch({ status: "ACTIVE" })}
              disabled={busy}
              className="bg-[#163300] text-[#9FE870] hover:bg-[#1f4500]"
            >
              <Play className="mr-1 h-4 w-4" /> Reactivate
            </Button>
          )}
          {!isSuspended && !isCancelled && (
            <Button
              variant="outline"
              onClick={() => patch({ status: "SUSPENDED" })}
              disabled={busy}
            >
              <Pause className="mr-1 h-4 w-4" /> Suspend
            </Button>
          )}
          {!isCancelled && (
            <Button
              variant="outline"
              onClick={cancel}
              disabled={busy}
              className="border-red-200 text-red-700 hover:bg-red-50"
            >
              <AlertTriangle className="mr-1 h-4 w-4" /> Cancel
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-5">
        <Stat label="Users" value={org._count.users} />
        <Stat label="Clients" value={org._count.clients} />
        <Stat label="Shoots" value={org._count.shoots} />
        <Stat label="Assets" value={org._count.assets} />
        <Stat label="Invoices" value={org._count.invoices} />
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-xl border border-[rgba(14,15,12,0.08)] bg-white p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#9ca3af]">
            Plan & limits
          </h2>
          <div className="mt-4 space-y-3 text-sm">
            <Row label="Plan">
              <Select
                value={org.plan}
                onValueChange={(v) => patch({ plan: v })}
              >
                <SelectTrigger className="w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="STARTER">Starter</SelectItem>
                  <SelectItem value="PROFESSIONAL">Professional</SelectItem>
                  <SelectItem value="ENTERPRISE">Enterprise</SelectItem>
                </SelectContent>
              </Select>
            </Row>
            <Row label="Seat limit">
              <span className="text-[#0E0F0C]">{org.seatLimit}</span>
            </Row>
            <Row label="Access expires">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={
                    org.trialEndsAt
                      ? new Date(org.trialEndsAt).toISOString().slice(0, 10)
                      : ""
                  }
                  onChange={(e) => {
                    const v = e.target.value;
                    // Every org must always have an access-expiry date —
                    // there is no "unlimited" state — so clearing the field
                    // is rejected rather than sent as null.
                    if (!v) {
                      toast.error("An access-expiry date is required");
                      return;
                    }
                    patch({
                      trialEndsAt: new Date(v + "T12:00:00Z").toISOString(),
                    });
                  }}
                  disabled={busy}
                  className="rounded-md border border-[rgba(14,15,12,0.12)] bg-white px-2 py-1 text-sm text-[#0E0F0C]"
                />
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    const base = org.trialEndsAt
                      ? new Date(org.trialEndsAt)
                      : new Date();
                    const extended = new Date(base.getTime() + 30 * 86_400_000);
                    patch({ trialEndsAt: extended.toISOString() });
                  }}
                >
                  +30 days
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => {
                    const base = org.trialEndsAt
                      ? new Date(org.trialEndsAt)
                      : new Date();
                    const extended = new Date(base.getTime() + 365 * 86_400_000);
                    patch({ trialEndsAt: extended.toISOString() });
                  }}
                >
                  +1 year
                </Button>
              </div>
            </Row>
            <Row label="Suspended at">
              <span className="text-[#0E0F0C]">
                {org.suspendedAt ? new Date(org.suspendedAt).toLocaleString() : "—"}
              </span>
            </Row>
          </div>
        </section>

        <section className="rounded-xl border border-[rgba(14,15,12,0.08)] bg-white p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#9ca3af]">Notes</h2>
          <p className="mt-3 whitespace-pre-wrap text-sm text-[#454745]">
            {org.notes?.trim() || "No internal notes."}
          </p>
        </section>
      </div>

      <section className="rounded-xl border border-[rgba(14,15,12,0.08)] bg-white">
        <div className="border-b border-[rgba(14,15,12,0.06)] p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#9ca3af]">
            Users ({org.users.length})
          </h2>
        </div>
        <div className="divide-y divide-[rgba(14,15,12,0.06)]">
          {org.users.map((u) => (
            <div key={u.id} className="flex items-center justify-between px-5 py-3 text-sm">
              <div>
                <p className="font-medium text-[#0E0F0C]">{u.name || "—"}</p>
                <p className="text-xs text-[#9ca3af]">{u.email}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-[#454745]">{u.role}</span>
                <Badge
                  className={
                    u.isActive ? "bg-emerald-100 text-emerald-800" : "bg-gray-200 text-gray-700"
                  }
                >
                  {u.isActive ? "Active" : "Inactive"}
                </Badge>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-[rgba(14,15,12,0.08)] bg-white p-4">
      <p className="text-[11px] uppercase tracking-wider text-[#9ca3af]">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-[#0E0F0C]">{value}</p>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-[#6A6C6A]">{label}</span>
      {children}
    </div>
  );
}
