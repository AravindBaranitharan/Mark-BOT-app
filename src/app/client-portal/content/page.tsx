"use client";

import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Video, ExternalLink, MessageSquare } from "lucide-react";

interface Reel {
  id: string;
  topics: string | null;
  topic: { id: string; name: string } | null;
  videoStatus: string | null;
  writersName: string | null;
  videoEditor: string | null;
  postedBy: string | null;
  postedDate: string | null;
  link: string | null;
  videoAssetId: string | null;
  shootDate: string | null;
  shoot: { id: string; title: string; date: string; location: string } | null;
  contentComments: Array<{
    id: string;
    author: { name: string; role: string };
    createdAt: string;
  }>;
  displayOrder: number | null;
  createdAt: string;
}

const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  posted:      { label: "Posted",      color: "bg-[#9FE870] text-[#163300]" },
  Posted:      { label: "Posted",      color: "bg-[#9FE870] text-[#163300]" },
  completed:   { label: "Completed",   color: "bg-[#9FE870] text-[#163300]" },
  delivered:   { label: "Delivered",   color: "bg-blue-100 text-blue-700" },
  in_qc:       { label: "In QC",       color: "bg-purple-100 text-purple-700" },
  in_editing:  { label: "In Editing",  color: "bg-amber-100 text-amber-700" },
  stashed:     { label: "Ready",       color: "bg-cyan-100 text-cyan-700" },
  not_started: { label: "Not Started", color: "bg-gray-100 text-gray-500" },
};

function statusConfig(s: string | null) {
  if (!s) return { label: "Pending", color: "bg-gray-100 text-gray-500" };
  return STATUS_CONFIG[s] || { label: s, color: "bg-gray-100 text-gray-500" };
}

const TABS = ["All", "Posted", "In Production", "In Review"] as const;
type Tab = (typeof TABS)[number];

function filterReels(reels: Reel[], tab: Tab) {
  if (tab === "All") return reels;
  if (tab === "Posted")
    return reels.filter((r) => r.videoStatus === "posted" || r.videoStatus === "Posted" || r.videoStatus === "completed");
  if (tab === "In Production")
    return reels.filter((r) => r.videoStatus === "in_editing" || r.videoStatus === "not_started" || !r.videoStatus);
  if (tab === "In Review")
    return reels.filter((r) => r.videoStatus === "in_qc" || r.videoStatus === "stashed" || r.videoStatus === "delivered");
  return reels;
}

export default function ClientContentPage() {
  const [reels, setReels] = useState<Reel[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<Tab>("All");

  useEffect(() => {
    fetch("/api/client-portal/content")
      .then((r) => r.json())
      .then((d) => setReels(d.reels || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const filtered = filterReels(reels, activeTab);

  return (
    <DashboardLayout loading={loading}>
      <div className="space-y-5 p-1">
        {/* Header */}
        <div>
          <p className="text-xs font-semibold text-[#163300] uppercase tracking-widest mb-1">My Content</p>
          <h1 className="text-2xl font-bold text-[#0E0F0C]">Video Library</h1>
          <p className="text-sm text-[#6A6C6A] mt-0.5">{reels.length} video{reels.length !== 1 ? "s" : ""} total</p>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 flex-wrap">
          {TABS.map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${
                activeTab === tab
                  ? "bg-[#163300] text-white"
                  : "bg-[rgba(22,51,0,0.06)] text-[#163300] hover:bg-[rgba(22,51,0,0.1)]"
              }`}
            >
              {tab}
              {tab !== "All" && (
                <span className="ml-1.5 text-xs opacity-70">
                  ({filterReels(reels, tab).length})
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Content List */}
        <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] overflow-hidden">
          {filtered.length === 0 ? (
            <div className="py-16 text-center">
              <Video className="w-10 h-10 text-[#9FE870] mx-auto mb-3" />
              <p className="text-sm font-medium text-[#0E0F0C]">No videos in this category yet</p>
              <p className="text-xs text-[#6A6C6A] mt-1">Content will appear here as your team creates it</p>
            </div>
          ) : (
            <>
              {/* Table header */}
              <div className="grid grid-cols-12 gap-2 px-4 py-3 border-b border-[rgba(14,15,12,0.06)] text-xs font-semibold text-[#6A6C6A] uppercase tracking-wide">
                <div className="col-span-1">#</div>
                <div className="col-span-5">Topic</div>
                <div className="col-span-2">Status</div>
                <div className="col-span-2">Shoot Date</div>
                <div className="col-span-1">Comments</div>
                <div className="col-span-1">Link</div>
              </div>

              {/* Rows */}
              {filtered.map((reel, index) => {
                const cfg = statusConfig(reel.videoStatus);
                const topicName = reel.topic?.name || reel.topics || "Untitled";
                const shootDate = reel.shoot?.date || reel.shootDate;

                return (
                  <Link
                    key={reel.id}
                    href={`/client-portal/content/${reel.id}`}
                    className="grid grid-cols-12 gap-2 px-4 py-3.5 border-b border-[rgba(14,15,12,0.04)] hover:bg-[rgba(22,51,0,0.03)] transition-colors items-center group last:border-0"
                  >
                    <div className="col-span-1 text-sm font-mono text-[#6A6C6A]">
                      {String(index + 1).padStart(2, "0")}
                    </div>
                    <div className="col-span-5">
                      <p className="text-sm font-medium text-[#0E0F0C] group-hover:text-[#163300] transition-colors line-clamp-1">
                        {topicName}
                      </p>
                      {reel.videoEditor && (
                        <p className="text-xs text-[#6A6C6A] mt-0.5">Editor: {reel.videoEditor}</p>
                      )}
                    </div>
                    <div className="col-span-2">
                      <span className={`text-xs font-medium px-2.5 py-0.5 rounded-full ${cfg.color}`}>
                        {cfg.label}
                      </span>
                    </div>
                    <div className="col-span-2 text-xs text-[#6A6C6A]">
                      {shootDate
                        ? new Date(shootDate).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" })
                        : "—"}
                    </div>
                    <div className="col-span-1">
                      {reel.contentComments.length > 0 ? (
                        <div className="flex items-center gap-1 text-xs text-[#163300]">
                          <MessageSquare className="w-3.5 h-3.5" />
                          {reel.contentComments.length}
                        </div>
                      ) : (
                        <span className="text-xs text-[#6A6C6A]">—</span>
                      )}
                    </div>
                    <div className="col-span-1" onClick={(e) => e.stopPropagation()}>
                      {reel.videoAssetId ? (
                        <Video className="w-3.5 h-3.5 text-[#163300]" />
                      ) : reel.link ? (
                        <a
                          href={reel.link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#163300] hover:text-[#9FE870] transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      ) : (
                        <span className="text-xs text-[#6A6C6A]">—</span>
                      )}
                    </div>
                  </Link>
                );
              })}
            </>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}
