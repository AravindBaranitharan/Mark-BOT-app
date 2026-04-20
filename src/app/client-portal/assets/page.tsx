"use client";

import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { useEffect, useState } from "react";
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

function formatBytes(bytes: number): string {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + " GB";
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

  useEffect(() => {
    fetch("/api/client-portal/assets")
      .then((r) => r.json())
      .then((d) => setAssets(d.data || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  async function handleDownload(id: string, name: string) {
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

  const countByType = (type: TypeTab) =>
    type === "All" ? assets.length : assets.filter((a) => a.type.toLowerCase() === type.toLowerCase()).length;

  return (
    <DashboardLayout loading={loading}>
      <div className="space-y-5 p-1">
        {/* Header */}
        <div>
          <p className="text-xs font-semibold text-[#163300] uppercase tracking-widest mb-1">Client Portal</p>
          <h1 className="text-2xl font-bold text-[#0E0F0C]">Deliverables</h1>
          <p className="text-sm text-[#6A6C6A] mt-0.5">
            {assets.length} approved file{assets.length !== 1 ? "s" : ""} ready for download
          </p>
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
            {filtered.map((asset) => (
              <div
                key={asset.id}
                className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-4 hover:shadow-md hover:border-[rgba(14,15,12,0.15)] transition-all"
              >
                <div className="flex items-start justify-between mb-3">
                  <FileIcon type={asset.type} />
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#9FE870]/20 text-[#163300]">
                    Approved
                  </span>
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
                    {new Date(asset.createdAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "2-digit" })}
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
            ))}
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
