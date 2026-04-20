"use client";

import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Building2, Video, CheckCircle2, Clock, Calendar, Users, ArrowRight, TrendingUp } from "lucide-react";

interface OverviewData {
  client: {
    id: string;
    name: string;
    company: string;
    niche: string;
    startDate: string;
    email: string;
    phone: string;
  };
  stats: {
    totalVideos: number;
    postedVideos: number;
    inProduction: number;
    completedShoots: number;
    upcomingShoot: {
      id: string;
      title: string;
      date: string;
      location: string;
    } | null;
  };
  team: {
    name: string;
    members: Array<{ id: string; name: string; position: string; avatar: string | null; role: string }>;
  };
  socialMediaManager: { id: string; name: string; position: string } | null;
  designer: { id: string; name: string; position: string } | null;
  recentReels: Array<{
    id: string;
    topic: string;
    videoStatus: string;
    postedDate: string | null;
    link: string | null;
    updatedAt: string;
  }>;
}

const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  posted:       { label: "Posted",      color: "bg-[#9FE870] text-[#163300]" },
  Posted:       { label: "Posted",      color: "bg-[#9FE870] text-[#163300]" },
  completed:    { label: "Completed",   color: "bg-[#9FE870] text-[#163300]" },
  delivered:    { label: "Delivered",   color: "bg-blue-100 text-blue-700" },
  in_qc:        { label: "In QC",       color: "bg-purple-100 text-purple-700" },
  in_editing:   { label: "In Editing",  color: "bg-amber-100 text-amber-700" },
  stashed:      { label: "Ready",       color: "bg-cyan-100 text-cyan-700" },
  not_started:  { label: "Not Started", color: "bg-gray-100 text-gray-600" },
};

function statusConfig(s: string | null) {
  if (!s) return { label: "Pending", color: "bg-gray-100 text-gray-600" };
  return STATUS_CONFIG[s] || { label: s, color: "bg-gray-100 text-gray-600" };
}

export default function ClientPortalPage() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/client-portal/overview")
      .then((r) => r.json())
      .then(setData)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  return (
    <DashboardLayout loading={loading}>
      <div className="space-y-6 p-1">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs font-semibold text-[#163300] uppercase tracking-widest mb-1">Client Portal</p>
            <h1 className="text-2xl font-bold text-[#0E0F0C]">
              {data ? `Welcome back, ${data.client.name.split(" ")[0]}` : "Welcome back"}
            </h1>
            {data && (
              <p className="text-sm text-[#6A6C6A] mt-0.5">
                {data.client.company} · {data.client.niche}
              </p>
            )}
          </div>
          <Link
            href="/client-portal/content"
            className="flex items-center gap-1.5 text-sm font-medium text-[#163300] bg-[#9FE870] hover:bg-[#8DD860] px-4 py-2 rounded-xl transition-colors"
          >
            View All Content <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: "Total Videos", value: data?.stats.totalVideos ?? "—", icon: Video, color: "bg-[#163300]" },
            { label: "Posted", value: data?.stats.postedVideos ?? "—", icon: CheckCircle2, color: "bg-[#9FE870]" },
            { label: "In Production", value: data?.stats.inProduction ?? "—", icon: Clock, color: "bg-amber-400" },
            { label: "Shoots Done", value: data?.stats.completedShoots ?? "—", icon: TrendingUp, color: "bg-blue-500" },
          ].map(({ label, value, icon: Icon, color }) => (
            <div key={label} className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-5">
              <div className={`w-9 h-9 rounded-xl ${color} flex items-center justify-center mb-3`}>
                <Icon className="w-4 h-4 text-white" />
              </div>
              <p className="text-2xl font-bold text-[#0E0F0C]">{value}</p>
              <p className="text-xs text-[#6A6C6A] mt-0.5">{label}</p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Upcoming Shoot */}
          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-5">
            <div className="flex items-center gap-2 mb-4">
              <Calendar className="w-4 h-4 text-[#163300]" />
              <h2 className="text-sm font-semibold text-[#0E0F0C]">Next Shoot</h2>
            </div>
            {data?.stats.upcomingShoot ? (
              <div>
                <p className="font-semibold text-[#0E0F0C]">{data.stats.upcomingShoot.title}</p>
                <p className="text-sm text-[#6A6C6A] mt-1">
                  {new Date(data.stats.upcomingShoot.date).toLocaleDateString("en-IN", {
                    weekday: "long", day: "numeric", month: "long", year: "numeric",
                  })}
                </p>
                {data.stats.upcomingShoot.location && (
                  <p className="text-xs text-[#6A6C6A] mt-1">{data.stats.upcomingShoot.location}</p>
                )}
              </div>
            ) : (
              <p className="text-sm text-[#6A6C6A]">No upcoming shoots scheduled</p>
            )}
          </div>

          {/* Your Team */}
          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-5 lg:col-span-2">
            <div className="flex items-center gap-2 mb-4">
              <Users className="w-4 h-4 text-[#163300]" />
              <h2 className="text-sm font-semibold text-[#0E0F0C]">Your Team — {data?.team.name}</h2>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {data?.team.members.slice(0, 6).map((m) => (
                <div key={m.id} className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-[#9FE870] flex items-center justify-center flex-shrink-0">
                    <span className="text-[#163300] text-xs font-bold">
                      {m.name?.charAt(0) ?? "?"}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#0E0F0C] truncate">{m.name}</p>
                    <p className="text-[10px] text-[#6A6C6A] truncate">{m.position || m.role}</p>
                  </div>
                </div>
              ))}
              {data?.socialMediaManager && (
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center flex-shrink-0">
                    <span className="text-blue-700 text-xs font-bold">
                      {data.socialMediaManager.name?.charAt(0) ?? "?"}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#0E0F0C] truncate">{data.socialMediaManager.name}</p>
                    <p className="text-[10px] text-[#6A6C6A] truncate">Social Media</p>
                  </div>
                </div>
              )}
              {data?.designer && (
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-purple-100 flex items-center justify-center flex-shrink-0">
                    <span className="text-purple-700 text-xs font-bold">
                      {data.designer.name?.charAt(0) ?? "?"}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#0E0F0C] truncate">{data.designer.name}</p>
                    <p className="text-[10px] text-[#6A6C6A] truncate">Designer</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Recent Content */}
        <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Video className="w-4 h-4 text-[#163300]" />
              <h2 className="text-sm font-semibold text-[#0E0F0C]">Recent Content</h2>
            </div>
            <Link href="/client-portal/content" className="text-xs font-medium text-[#163300] hover:underline">
              See all →
            </Link>
          </div>

          {data?.recentReels.length === 0 ? (
            <p className="text-sm text-[#6A6C6A] py-4 text-center">No content yet</p>
          ) : (
            <div className="space-y-3">
              {data?.recentReels.map((reel) => {
                const cfg = statusConfig(reel.videoStatus);
                return (
                  <Link
                    key={reel.id}
                    href={`/client-portal/content/${reel.id}`}
                    className="flex items-center justify-between py-2.5 px-3 rounded-xl hover:bg-[rgba(22,51,0,0.04)] transition-colors group"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#0E0F0C] truncate">{reel.topic}</p>
                      <p className="text-xs text-[#6A6C6A]">
                        Updated {new Date(reel.updatedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0 ml-4">
                      <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${cfg.color}`}>
                        {cfg.label}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#6A6C6A] opacity-0 group-hover:opacity-100 transition-opacity" />
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* Contact Info */}
        <div className="bg-[rgba(22,51,0,0.04)] rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-3">
            <Building2 className="w-4 h-4 text-[#163300]" />
            <h2 className="text-sm font-semibold text-[#163300]">Your Account Details</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
            <div>
              <p className="text-xs text-[#6A6C6A]">Email</p>
              <p className="font-medium text-[#0E0F0C]">{data?.client.email || "—"}</p>
            </div>
            <div>
              <p className="text-xs text-[#6A6C6A]">Phone</p>
              <p className="font-medium text-[#0E0F0C]">{data?.client.phone || "—"}</p>
            </div>
            <div>
              <p className="text-xs text-[#6A6C6A]">Partnership Since</p>
              <p className="font-medium text-[#0E0F0C]">
                {data?.client.startDate
                  ? new Date(data.client.startDate).toLocaleDateString("en-IN", { month: "long", year: "numeric" })
                  : "—"}
              </p>
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
