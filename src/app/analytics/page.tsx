"use client";

import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { AnalyticsSkeleton } from "@/components/layout/skeletons";
import { LineChart } from "@/components/dashboard/charts/line-chart";
import { PieChart } from "@/components/dashboard/charts/pie-chart";
import { ProgressChart } from "@/components/dashboard/charts/progress-chart";
import {
  BarChart3, TrendingUp, Users, FileText, DollarSign,
  Camera, CheckCircle, Clock, AlertTriangle, Video,
} from "lucide-react";

interface AnalyticsData {
  revenueTrend: { label: string; value: number; color: string }[];
  invoiceStatus: { label: string; value: number; amount: number; color: string }[];
  financialSummary: { totalRevenue: number; outstanding: number; overdue: number; collectionRate: number };
  shootStats: { completed?: number; scheduled?: number; cancelled?: number; postponed?: number; thisMonth: number; timeline: { label: string; value: number; color: string }[] };
  taskProgress: { label: string; value: number; total: number; status: "completed" | "in-progress" | "pending" | "overdue"; color: string }[];
  reelDistribution: { label: string; value: number; color: string }[];
  summary: { totalClients: number; totalStaff: number; completedTasks: number; totalTasks: number };
  attendanceThisMonth: Record<string, number>;
}

function StatCard({ icon: Icon, label, value, sub, accent = false }: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string | number;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-5">
      <div className={`w-9 h-9 rounded-xl flex items-center justify-center mb-3 ${accent ? "bg-[#163300]" : "bg-[rgba(22,51,0,0.08)]"}`}>
        <Icon className={`w-4 h-4 ${accent ? "text-[#9FE870]" : "text-[#163300]"}`} />
      </div>
      <p className="text-2xl font-bold text-[#0E0F0C]">{value}</p>
      <p className="text-xs text-[#6A6C6A] mt-0.5">{label}</p>
      {sub && <p className="text-xs text-[#163300] font-medium mt-0.5">{sub}</p>}
    </div>
  );
}

export default function AnalyticsPage() {
  const { data: session } = useSession();
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!session?.user?.id) return;
    fetch("/api/analytics")
      .then((r) => r.json())
      .then(setData)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [session?.user?.id]);

  const fmt = (n: number) =>
    n >= 100000 ? `₹${(n / 100000).toFixed(1)}L` : n >= 1000 ? `₹${(n / 1000).toFixed(1)}k` : `₹${n}`;

  return (
    <DashboardLayout loading={loading} skeleton={<AnalyticsSkeleton />}>
      <div className="space-y-6 p-1">
        {/* Header */}
        <div>
          <p className="text-xs font-semibold text-[#163300] uppercase tracking-widest mb-1">Reports</p>
          <h1 className="text-2xl font-bold text-[#0E0F0C] flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-[#163300]" /> Analytics
          </h1>
          <p className="text-sm text-[#6A6C6A] mt-0.5">Live data from your production pipeline</p>
        </div>

        {/* Top KPI strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard icon={Users} label="Active Clients" value={data?.summary.totalClients ?? "—"} accent />
          <StatCard icon={Users} label="Team Members" value={data?.summary.totalStaff ?? "—"} />
          <StatCard icon={CheckCircle} label="Tasks Completed" value={data?.summary.completedTasks ?? "—"} sub={data ? `of ${data.summary.totalTasks} total` : undefined} />
          <StatCard icon={Camera} label="Shoots This Month" value={data?.shootStats.thisMonth ?? "—"} />
        </div>

        {/* Revenue + Invoice status */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-5">
            <p className="text-sm font-semibold text-[#0E0F0C] mb-4">Revenue Trend (6 months)</p>
            {data?.revenueTrend && data.revenueTrend.some((r) => r.value > 0) ? (
              <LineChart title="" description="" data={data.revenueTrend} trend={{ value: 0, isPositive: true, label: "" }} />
            ) : (
              <div className="space-y-2 mt-2">
                {data?.revenueTrend.map((m) => (
                  <div key={m.label} className="flex items-center gap-3">
                    <span className="text-xs text-[#6A6C6A] w-8">{m.label}</span>
                    <div className="flex-1 h-2 bg-[rgba(22,51,0,0.06)] rounded-full">
                      <div className="h-2 bg-[#9FE870] rounded-full" style={{ width: "0%" }} />
                    </div>
                    <span className="text-xs font-medium text-[#0E0F0C] w-12 text-right">{fmt(m.value)}</span>
                  </div>
                ))}
                <p className="text-xs text-[#6A6C6A] text-center py-4">No paid invoices recorded yet</p>
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-5">
            <p className="text-sm font-semibold text-[#0E0F0C] mb-4">Invoice Status</p>
            {data?.invoiceStatus && data.invoiceStatus.length > 0 ? (
              <PieChart title="" description="" data={data.invoiceStatus} />
            ) : (
              <p className="text-sm text-[#6A6C6A] py-8 text-center">No invoices yet</p>
            )}
          </div>
        </div>

        {/* Financial summary */}
        <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-5">
          <div className="flex items-center gap-2 mb-4">
            <DollarSign className="w-4 h-4 text-[#163300]" />
            <p className="text-sm font-semibold text-[#0E0F0C]">Financial Summary</p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: "Total Revenue", value: fmt(data?.financialSummary.totalRevenue ?? 0), icon: TrendingUp, color: "text-[#163300]" },
              { label: "Outstanding", value: fmt(data?.financialSummary.outstanding ?? 0), icon: Clock, color: "text-blue-600" },
              { label: "Overdue", value: fmt(data?.financialSummary.overdue ?? 0), icon: AlertTriangle, color: "text-red-500" },
              { label: "Collection Rate", value: `${data?.financialSummary.collectionRate ?? 0}%`, icon: CheckCircle, color: "text-[#9FE870]" },
            ].map(({ label, value, icon: Icon, color }) => (
              <div key={label} className="flex items-start gap-3 p-3 rounded-xl bg-[rgba(22,51,0,0.03)]">
                <Icon className={`w-4 h-4 mt-0.5 flex-shrink-0 ${color}`} />
                <div>
                  <p className={`text-lg font-bold ${color}`}>{value}</p>
                  <p className="text-xs text-[#6A6C6A]">{label}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Content + Shoot stats */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-5">
            <div className="flex items-center gap-2 mb-4">
              <Video className="w-4 h-4 text-[#163300]" />
              <p className="text-sm font-semibold text-[#0E0F0C]">Content Status Distribution</p>
            </div>
            {data?.reelDistribution && data.reelDistribution.length > 0 ? (
              <PieChart title="" description="" data={data.reelDistribution} />
            ) : (
              <p className="text-sm text-[#6A6C6A] py-8 text-center">No reels created yet</p>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-5">
            <div className="flex items-center gap-2 mb-4">
              <Camera className="w-4 h-4 text-[#163300]" />
              <p className="text-sm font-semibold text-[#0E0F0C]">Shoot Activity (6 months)</p>
            </div>
            {data?.shootStats.timeline && data.shootStats.timeline.some((s) => s.value > 0) ? (
              <LineChart title="" description="" data={data.shootStats.timeline} trend={{ value: 0, isPositive: true, label: "" }} />
            ) : (
              <div className="space-y-2 mt-2">
                {data?.shootStats.timeline.map((m) => (
                  <div key={m.label} className="flex items-center gap-3">
                    <span className="text-xs text-[#6A6C6A] w-8">{m.label}</span>
                    <div className="flex-1 h-2 bg-[rgba(22,51,0,0.06)] rounded-full">
                      <div className="h-2 bg-[#163300] rounded-full" style={{ width: `${Math.min(m.value * 10, 100)}%` }} />
                    </div>
                    <span className="text-xs font-medium text-[#0E0F0C] w-6 text-right">{m.value}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="grid grid-cols-3 sm:grid-cols-3 gap-3 mt-4 pt-4 border-t border-[rgba(14,15,12,0.06)]">
              {[
                { label: "Completed", value: data?.shootStats.completed ?? 0, color: "text-[#163300]" },
                { label: "Scheduled", value: data?.shootStats.scheduled ?? 0, color: "text-blue-600" },
                { label: "Cancelled", value: data?.shootStats.cancelled ?? 0, color: "text-red-500" },
              ].map(({ label, value, color }) => (
                <div key={label} className="text-center">
                  <p className={`text-xl font-bold ${color}`}>{value}</p>
                  <p className="text-xs text-[#6A6C6A]">{label}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Task completion */}
        <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-5">
          <div className="flex items-center gap-2 mb-4">
            <FileText className="w-4 h-4 text-[#163300]" />
            <p className="text-sm font-semibold text-[#0E0F0C]">Task Completion</p>
          </div>
          {data?.taskProgress && data.taskProgress.some((t) => t.total > 0) ? (
            <ProgressChart title="" description="" data={data.taskProgress} />
          ) : (
            <p className="text-sm text-[#6A6C6A] py-4 text-center">No tasks created yet</p>
          )}
        </div>

        {/* Attendance this month */}
        <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-5">
          <p className="text-sm font-semibold text-[#0E0F0C] mb-4">Attendance This Month</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: "Present", key: "PRESENT", color: "bg-[#9FE870] text-[#163300]" },
              { label: "Absent", key: "ABSENT", color: "bg-red-100 text-red-700" },
              { label: "WFH", key: "WORK_FROM_HOME", color: "bg-blue-100 text-blue-700" },
              { label: "On Leave", key: "LEAVE", color: "bg-amber-100 text-amber-700" },
            ].map(({ label, key, color }) => (
              <div key={key} className={`rounded-xl px-4 py-3 ${color}`}>
                <p className="text-2xl font-bold">{data?.attendanceThisMonth[key] ?? 0}</p>
                <p className="text-xs mt-0.5">{label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
