"use client";

import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { useEffect, useRef, useState } from "react";
import { Download, FileVideo, FileImage, FileAudio, File, Package } from "lucide-react";
import { toast } from "sonner";

interface Asset {
  id: string;
  name: string;
  type: string;
  mimeType: string;
  fileSize: number;
  createdAt: string;
  approvedBy: { name: string } | null;
  shoot: { title: string; date: string } | null;
}

const LS_KEY = "wynza_deliverables_last_visit";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + " GB";
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" });
  const time = d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
  return `${date}, ${time}`;
}

function FileIcon({ type }: { type: string }) {
  if (type === "video") return <FileVideo className="h-8 w-8 text-blue-500" />;
  if (type === "image") return <FileImage className="h-8 w-8 text-emerald-500" />;
  if (type === "audio") return <FileAudio className="h-8 w-8 text-purple-500" />;
  return <File className="h-8 w-8 text-gray-400" />;
}

const TYPE_TABS = ["All", "Video", "Image", "Audio", "Document"] as const;
type TypeTab = (typeof TYPE_TABS)[number];

export default function ClientAssetsPage() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TypeTab>("All");
  // Timestamp of the client's PREVIOUS visit — assets newer than this are "NEW"
  const lastVisitRef = useRef<Date | null>(null);
  const [seenIds, setSeenIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    // Read previous visit time before fetching
    const stored = localStorage.getItem(LS_KEY);
    if (stored) lastVisitRef.current = new Date(stored);

    fetch("/api/client-portal/assets")
      .then((r) => r.json())
      .then((d) => {
        const list: Asset[] = d.data || [];
        setAssets(list);

        // Mark current visit — next time these assets won't be NEW
        localStorage.setItem(LS_KEY, new Date().toISOString());
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  function isNew(asset: Asset): boolean {
    if (!lastVisitRef.current) return false; // first ever visit — nothing is "new"
    return new Date(asset.createdAt) > lastVisitRef.current && !seenIds.has(asset.id);
  }

  function markSeen(id: string) {
    setSeenIds((prev) => new Set([...prev, id]));
  }

  async function handleDownload(id: string, name: string) {
    markSeen(id);
    try {
      const res = await fetch(`/api/assets/${id}/download?t=${Date.now()}`, { cache: "no-store" });
      const data = await res.json();
      if (data.success && data.url) {
        window.open(data.url, "_blank", "noopener,noreferrer");
      } else {
        toast.error("Failed to get download link");
      }
    } catch {
      toast.error("Download failed");
    }
  }

  const filtered = assets.filter((a) => {
    if (activeTab === "All") return true;
    return a.type.toLowerCase() === activeTab.toLowerCase();
  });

  const newCount = assets.filter(isNew).length;

  const countByType = (type: TypeTab) =>
    type === "All" ? assets.length : assets.filter((a) => a.type.toLowerCase() === type.toLowerCase()).length;

  return (
    <DashboardLayout loading={loading}>
      <div className="space-y-5 p-1">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#163300] uppercase tracking-widest mb-1">Client Portal</p>
            <h1 className="text-2xl font-bold text-[#0E0F0C]">Deliverables</h1>
            <p className="text-sm text-[#6A6C6A] mt-0.5">
              {assets.length} approved file{assets.length !== 1 ? "s" : ""} ready for download
            </p>
          </div>
          {newCount > 0 && (
            <div className="flex-shrink-0 flex items-center gap-1.5 bg-[#163300] text-white text-xs font-semibold px-3 py-1.5 rounded-full mt-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#9FE870] animate-pulse" />
              {newCount} new
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex gap-2 flex-wrap">
          {TYPE_TABS.map((tab) => (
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
              {tab !== "All" && countByType(tab) > 0 && (
                <span className="ml-1.5 text-xs opacity-70">({countByType(tab)})</span>
              )}
            </button>
          ))}
        </div>

        {/* Assets grid */}
        {filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] py-20 text-center">
            <Package className="w-10 h-10 text-[#9FE870] mx-auto mb-3" />
            <p className="text-sm font-medium text-[#0E0F0C]">No deliverables yet</p>
            <p className="text-xs text-[#6A6C6A] mt-1">
              Approved files from your team will appear here
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map((asset) => {
              const _isNew = isNew(asset);
              return (
                <div
                  key={asset.id}
                  onMouseEnter={() => _isNew && markSeen(asset.id)}
                  className={`bg-white rounded-2xl border transition-all ${
                    _isNew
                      ? "border-[#9FE870] shadow-sm shadow-[#9FE870]/30"
                      : "border-[rgba(14,15,12,0.08)] hover:border-[rgba(14,15,12,0.15)]"
                  } p-4 hover:shadow-md`}
                >
                  <div className="flex items-start justify-between mb-3">
                    <FileIcon type={asset.type} />
                    <div className="flex items-center gap-1.5 flex-wrap justify-end">
                      {_isNew && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#163300] text-[#9FE870] uppercase tracking-wide">
                          New
                        </span>
                      )}
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#9FE870]/20 text-[#163300]">
                        Approved
                      </span>
                    </div>
                  </div>

                  <p className="font-medium text-sm text-[#0E0F0C] truncate mb-1">{asset.name}</p>
                  <p className="text-xs text-[#6A6C6A] mb-3">{formatBytes(asset.fileSize)}</p>

                  {asset.shoot && (
                    <p className="text-xs text-[#163300] bg-[#9FE870]/15 rounded-lg px-2 py-1 truncate mb-2">
                      {asset.shoot.title}
                    </p>
                  )}

                  <div className="flex items-center justify-between mt-3 pt-3 border-t border-[rgba(14,15,12,0.06)]">
                    <p className="text-xs text-[#6A6C6A]">
                      {formatDateTime(asset.createdAt)}
                    </p>
                    <button
                      onClick={() => handleDownload(asset.id, asset.name)}
                      className="flex items-center gap-1.5 text-xs font-medium text-[#163300] bg-[#9FE870]/20 hover:bg-[#9FE870]/40 px-3 py-1.5 rounded-lg transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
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
