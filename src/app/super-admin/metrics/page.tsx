"use client";

import { useEffect, useState } from "react";
import { Building2, Users, AlertTriangle, TrendingUp } from "lucide-react";

type Status = "TRIAL" | "ACTIVE" | "SUSPENDED" | "CANCELLED";
type OrgRow = {
  id: string;
  name: string;
  status: Status;
  plan: string;
  _count: { users: number; clients: number; shoots: number };
};

export default function MetricsPage() {
  const [orgs, setOrgs] = useState<OrgRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/super-admin/organizations")
      .then((r) => r.json())
      .then((d) => setOrgs(d.organizations || []))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="text-sm text-[#6A6C6A]">Loading metrics…</p>;

  const totals = orgs.reduce(
    (acc, o) => ({
      orgs: acc.orgs + 1,
      users: acc.users + o._count.users,
      clients: acc.clients + o._count.clients,
      trial: acc.trial + (o.status === "TRIAL" ? 1 : 0),
      active: acc.active + (o.status === "ACTIVE" ? 1 : 0),
      suspended: acc.suspended + (o.status === "SUSPENDED" ? 1 : 0),
    }),
    { orgs: 0, users: 0, clients: 0, trial: 0, active: 0, suspended: 0 },
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight text-[#0E0F0C]">Platform metrics</h1>
        <p className="mt-1 text-sm text-[#6A6C6A]">Aggregate view across all tenants.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <KPI label="Organizations" value={totals.orgs} icon={Building2} />
        <KPI label="Total users" value={totals.users} icon={Users} />
        <KPI label="Total clients managed" value={totals.clients} icon={TrendingUp} />
        <KPI label="Suspended" value={totals.suspended} icon={AlertTriangle} accent="red" />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatusCard label="On trial" value={totals.trial} tone="amber" />
        <StatusCard label="Active" value={totals.active} tone="emerald" />
        <StatusCard label="Suspended / cancelled" value={totals.suspended} tone="red" />
      </div>

      <section className="rounded-xl border border-[rgba(14,15,12,0.08)] bg-white">
        <div className="border-b border-[rgba(14,15,12,0.06)] p-5">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#9ca3af]">
            Plan distribution
          </h2>
        </div>
        <div className="divide-y divide-[rgba(14,15,12,0.06)]">
          {["STARTER", "PROFESSIONAL", "ENTERPRISE"].map((plan) => {
            const count = orgs.filter((o) => o.plan === plan).length;
            return (
              <div key={plan} className="flex items-center justify-between px-5 py-3 text-sm">
                <span className="text-[#454745]">{plan}</span>
                <span className="font-semibold text-[#0E0F0C]">{count}</span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function KPI({
  label,
  value,
  icon: Icon,
  accent,
}: {
  label: string;
  value: number;
  icon: React.ComponentType<{ className?: string }>;
  accent?: "red";
}) {
  return (
    <div className="rounded-xl border border-[rgba(14,15,12,0.08)] bg-white p-5">
      <div className="flex items-center justify-between">
        <Icon className={`h-4 w-4 ${accent === "red" ? "text-red-500" : "text-[#9ca3af]"}`} />
      </div>
      <p className="mt-3 text-[11px] uppercase tracking-wider text-[#9ca3af]">{label}</p>
      <p className="mt-1 text-3xl font-semibold text-[#0E0F0C]">{value}</p>
    </div>
  );
}

function StatusCard({ label, value, tone }: { label: string; value: number; tone: "amber" | "emerald" | "red" }) {
  const cls =
    tone === "amber"
      ? "bg-amber-50 text-amber-900"
      : tone === "emerald"
        ? "bg-emerald-50 text-emerald-900"
        : "bg-red-50 text-red-900";
  return (
    <div className={`rounded-xl p-5 ${cls}`}>
      <p className="text-xs uppercase tracking-wider opacity-70">{label}</p>
      <p className="mt-2 text-2xl font-semibold">{value}</p>
    </div>
  );
}
