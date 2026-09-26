"use client";

import { useSession } from "next-auth/react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Upload, Search, Grid3X3, List, FileVideo, FileImage, FileAudio, File,
  Download, CheckCircle, Clock, XCircle, Trash2, X, Package, Eye,
} from "lucide-react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { AssetsSkeleton } from "@/components/layout/skeletons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

interface Asset {
  id: string;
  name: string;
  description?: string;
  s3Key: string;
  fileSize: number;
  mimeType: string;
  type: string;
  status: string;
  rejectedNote?: string;
  isDeliverable: boolean;
  clientCategory?: string | null;
  createdAt: string;
  downloadUrl?: string;
  uploadedBy: { id: string; name: string; email: string };
  approvedBy?: { id: string; name: string } | null;
  client?: { id: string; name: string; company?: string } | null;
  shoot?: { id: string; title: string; date: string } | null;
}

interface Client { id: string; name: string; company?: string }
interface Shoot { id: string; title: string; date: string }

function formatBytes(bytes: number): string {
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + " GB";
}

function getFileType(mimeType: string): string {
  if (mimeType.startsWith("video/")) return "video";
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType.startsWith("audio/")) return "audio";
  return "document";
}

function FileIcon({ type, className }: { type: string; className?: string }) {
  const cls = className || "h-8 w-8";
  if (type === "video") return <FileVideo className={`${cls} text-blue-500`} />;
  if (type === "image") return <FileImage className={`${cls} text-emerald-500`} />;
  if (type === "audio") return <FileAudio className={`${cls} text-purple-500`} />;
  return <File className={`${cls} text-gray-400`} />;
}

function StatusBadge({ status }: { status: string }) {
  if (status === "approved") return <Badge className="bg-[#9FE870]/20 text-[#163300] border-0 text-xs">Approved</Badge>;
  if (status === "rejected") return <Badge className="bg-red-100 text-red-700 border-0 text-xs">Rejected</Badge>;
  return <Badge className="bg-amber-100 text-amber-700 border-0 text-xs">Pending Review</Badge>;
}

function ClientUploadBadge({ category }: { category?: string | null }) {
  if (!category) return null;
  return (
    <Badge className="bg-blue-50 text-blue-700 border-0 text-[10px] font-semibold">
      Client upload · {category === "brand_asset" ? "Brand asset" : "Reference"}
    </Badge>
  );
}

export default function AssetsPage() {
  const { data: session } = useSession();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [shoots, setShoots] = useState<Shoot[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterClient, setFilterClient] = useState("all");
  const [filterSource, setFilterSource] = useState("all");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [showUpload, setShowUpload] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [showRejectDialog, setShowRejectDialog] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<string | null>(null);

  const role = session?.user?.role;
  const canApprove = role === "DIRECTOR" || role === "PROJECT_MANAGER" || role === "TEAM_MANAGER";
  const canDelete = role === "DIRECTOR" || role === "PROJECT_MANAGER" || role === "TEAM_MANAGER";

  async function handleDownload(id: string) {
    try {
      const res = await fetch(`/api/assets/${id}/download?t=${Date.now()}`, { cache: "no-store" });
      const data = await res.json();
      if (data.success && data.url) {
        const a = document.createElement("a");
        a.href = data.url;
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else {
        toast.error("Failed to get download link");
      }
    } catch {
      toast.error("Download failed");
    }
  }

  async function handlePreview(id: string) {
    try {
      const res = await fetch(`/api/assets/${id}/download?inline=true&t=${Date.now()}`, { cache: "no-store" });
      const data = await res.json();
      if (data.success && data.url) {
        window.open(data.url, "_blank", "noopener,noreferrer");
      } else {
        toast.error("Failed to get preview link");
      }
    } catch {
      toast.error("Preview failed");
    }
  }

  useEffect(() => {
    if (session?.user?.id) {
      fetchAssets();
      fetchClients();
      fetchShoots();
    }
  }, [session]);

  async function fetchAssets() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (filterClient !== "all") params.set("clientId", filterClient);
      if (filterType !== "all") params.set("type", filterType);
      if (filterStatus !== "all") params.set("status", filterStatus);
      if (search) params.set("search", search);
      if (filterSource === "client") params.set("source", "client");
      const res = await fetch(`/api/assets?${params}`);
      const data = await res.json();
      if (data.success) setAssets(data.data);
    } finally {
      setLoading(false);
    }
  }

  async function fetchClients() {
    const res = await fetch("/api/clients?minimal=1");
    const data = await res.json();
    if (data.success) setClients(data.data || data.clients || []);
  }

  async function fetchShoots() {
    const res = await fetch("/api/shoots?light=1");
    const data = await res.json();
    if (data.success) setShoots(data.data || []);
  }

  useEffect(() => {
    if (session?.user?.id) fetchAssets();
  }, [filterType, filterStatus, filterClient, filterSource]);

  async function handleApprove(id: string) {
    const res = await fetch(`/api/assets/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "approved" }),
    });
    if (res.ok) {
      toast.success("Asset approved");
      fetchAssets();
      setSelectedAsset(null);
    } else {
      toast.error("Failed to approve");
    }
  }

  async function handleReject(id: string) {
    const res = await fetch(`/api/assets/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "rejected", rejectedNote: rejectNote }),
    });
    if (res.ok) {
      toast.success("Asset rejected");
      setShowRejectDialog(false);
      setRejectNote("");
      setRejectTarget(null);
      fetchAssets();
      setSelectedAsset(null);
    } else {
      toast.error("Failed to reject");
    }
  }

  async function handleDelete(id: string) {
    if (!confirm("Delete this asset? This cannot be undone.")) return;
    const res = await fetch(`/api/assets/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Asset deleted");
      fetchAssets();
      setSelectedAsset(null);
    } else {
      toast.error("Failed to delete");
    }
  }

  async function handleToggleDeliverable(id: string, value: boolean) {
    const res = await fetch(`/api/assets/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isDeliverable: value }),
    });
    if (res.ok) {
      toast.success(value ? "Added to deliverables" : "Removed from deliverables");
      fetchAssets();
      setSelectedAsset((prev) => prev ? { ...prev, isDeliverable: value } : null);
    } else {
      toast.error("Failed to update");
    }
  }

  const filtered = assets.filter((a) => {
    if (search && !a.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const stats = {
    total: assets.length,
    pending: assets.filter((a) => a.status === "uploaded").length,
    approved: assets.filter((a) => a.status === "approved").length,
    totalSize: assets.reduce((sum, a) => sum + a.fileSize, 0),
  };

  return (
    <DashboardLayout loading={loading} skeleton={<AssetsSkeleton />}>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#0E0F0C]">Assets</h1>
            <p className="text-sm text-[#454745] mt-0.5">Upload, manage, and approve creative files</p>
          </div>
          <Button
            onClick={() => setShowUpload(true)}
            className="bg-[#163300] hover:bg-[#163300]/90 text-white rounded-xl h-10"
          >
            <Upload className="h-4 w-4 mr-2" />
            Upload Asset
          </Button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: "Total Assets", value: stats.total, icon: <Upload className="h-4 w-4" />, color: "text-[#163300]" },
            { label: "Pending Review", value: stats.pending, icon: <Clock className="h-4 w-4" />, color: "text-amber-600" },
            { label: "Approved", value: stats.approved, icon: <CheckCircle className="h-4 w-4" />, color: "text-emerald-600" },
            { label: "Total Size", value: formatBytes(stats.totalSize), icon: <FileVideo className="h-4 w-4" />, color: "text-blue-600" },
          ].map((s) => (
            <div key={s.label} className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-[#454745]">{s.label}</span>
                <span className={s.color}>{s.icon}</span>
              </div>
              <div className="text-2xl font-bold text-[#0E0F0C]">{s.value}</div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-3 items-center">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#454745]" />
            <Input
              placeholder="Search assets..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && fetchAssets()}
              className="pl-9 rounded-xl border-[rgba(14,15,12,0.15)] h-10"
            />
          </div>
          <Select value={filterType} onValueChange={(v) => setFilterType(v)}>
            <SelectTrigger className="w-36 rounded-xl border-[rgba(14,15,12,0.15)] h-10">
              <SelectValue placeholder="All Types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              <SelectItem value="video">Video</SelectItem>
              <SelectItem value="image">Image</SelectItem>
              <SelectItem value="audio">Audio</SelectItem>
              <SelectItem value="document">Document</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterStatus} onValueChange={(v) => setFilterStatus(v)}>
            <SelectTrigger className="w-40 rounded-xl border-[rgba(14,15,12,0.15)] h-10">
              <SelectValue placeholder="All Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="uploaded">Pending Review</SelectItem>
              <SelectItem value="approved">Approved</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filterClient} onValueChange={(v) => setFilterClient(v)}>
            <SelectTrigger className="w-44 rounded-xl border-[rgba(14,15,12,0.15)] h-10">
              <SelectValue placeholder="All Clients" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Clients</SelectItem>
              {clients.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={filterSource} onValueChange={(v) => setFilterSource(v)}>
            <SelectTrigger className="w-40 rounded-xl border-[rgba(14,15,12,0.15)] h-10">
              <SelectValue placeholder="All sources" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All sources</SelectItem>
              <SelectItem value="client">From clients</SelectItem>
            </SelectContent>
          </Select>
          <div className="flex items-center gap-1 ml-auto">
            <Button
              variant={viewMode === "grid" ? "default" : "outline"}
              size="sm"
              onClick={() => setViewMode("grid")}
              className="rounded-xl h-9 w-9 p-0"
            >
              <Grid3X3 className="h-4 w-4" />
            </Button>
            <Button
              variant={viewMode === "list" ? "default" : "outline"}
              size="sm"
              onClick={() => setViewMode("list")}
              className="rounded-xl h-9 w-9 p-0"
            >
              <List className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Assets */}
        {filtered.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-16 text-center">
            <Upload className="h-10 w-10 mx-auto mb-3 text-[#454745]" />
            <p className="text-[#0E0F0C] font-medium">No assets found</p>
            <p className="text-sm text-[#454745] mt-1">Upload your first asset to get started</p>
          </div>
        ) : viewMode === "grid" ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filtered.map((asset) => (
              <div
                key={asset.id}
                onClick={() => setSelectedAsset(asset)}
                className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] p-4 cursor-pointer hover:shadow-md hover:border-[rgba(14,15,12,0.15)] transition-all"
              >
                <div className="flex items-start justify-between mb-3">
                  <FileIcon type={asset.type} />
                  <div className="flex flex-col items-end gap-1">
                    <StatusBadge status={asset.status} />
                    <ClientUploadBadge category={asset.clientCategory} />
                    {asset.isDeliverable && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#163300] text-white flex items-center gap-1">
                        <Package className="w-2.5 h-2.5" /> Deliverable
                      </span>
                    )}
                  </div>
                </div>
                <p className="font-medium text-sm text-[#0E0F0C] truncate mb-1">{asset.name}</p>
                <p className="text-xs text-[#454745] mb-3">{formatBytes(asset.fileSize)}</p>
                {asset.client && (
                  <p className="text-xs text-[#163300] bg-[#9FE870]/15 rounded-lg px-2 py-1 truncate mb-2">
                    {asset.client.name}
                  </p>
                )}
                <p className="text-xs text-[#454745]">
                  {asset.uploadedBy.name} · {new Date(asset.createdAt).toLocaleDateString("en-IN")} {new Date(asset.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[rgba(14,15,12,0.08)]">
                  <th className="text-left px-4 py-3 text-xs font-medium text-[#454745]">Name</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-[#454745]">Type</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-[#454745]">Client</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-[#454745]">Size</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-[#454745]">Status</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-[#454745]">Uploaded</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((asset) => (
                  <tr
                    key={asset.id}
                    onClick={() => setSelectedAsset(asset)}
                    className="border-b border-[rgba(14,15,12,0.06)] hover:bg-[rgba(14,15,12,0.02)] cursor-pointer transition-colors last:border-0"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <FileIcon type={asset.type} className="h-5 w-5" />
                        <span className="font-medium text-[#0E0F0C] truncate max-w-[180px]">{asset.name}</span>
                        <ClientUploadBadge category={asset.clientCategory} />
                      </div>
                    </td>
                    <td className="px-4 py-3 capitalize text-[#454745]">{asset.type}</td>
                    <td className="px-4 py-3 text-[#454745]">{asset.client?.name || "—"}</td>
                    <td className="px-4 py-3 text-[#454745]">{formatBytes(asset.fileSize)}</td>
                    <td className="px-4 py-3"><StatusBadge status={asset.status} /></td>
                    <td className="px-4 py-3 text-[#454745]">{new Date(asset.createdAt).toLocaleDateString("en-IN")} {new Date(asset.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={(e) => { e.stopPropagation(); handlePreview(asset.id); }}
                          className="text-[#454745] hover:opacity-70"
                          title="Preview"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); handleDownload(asset.id); }}
                          className="text-[#163300] hover:opacity-70"
                          title="Download"
                        >
                          <Download className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Deliverables Section */}
        {(() => {
          const deliverables = assets.filter((a) => a.isDeliverable);
          const byClient = deliverables.reduce<Record<string, { name: string; assets: Asset[] }>>((acc, a) => {
            const key = a.client?.id || "none";
            if (!acc[key]) acc[key] = { name: a.client?.name || "No Client", assets: [] };
            acc[key].assets.push(a);
            return acc;
          }, {});

          return (
            <div className="pt-2 border-t border-[rgba(14,15,12,0.08)] space-y-4">
              <div className="flex items-center gap-3">
                <Package className="h-5 w-5 text-[#163300]" />
                <h2 className="text-lg font-semibold text-[#0E0F0C]">Deliverables</h2>
                {deliverables.length > 0 && (
                  <span className="text-xs bg-[#9FE870]/30 text-[#163300] font-semibold px-2.5 py-0.5 rounded-full">
                    {deliverables.length}
                  </span>
                )}
                <span className="text-sm text-[#454745]">Approved assets shared with clients via their portal</span>
              </div>

              {deliverables.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.08)] py-12 text-center">
                  <Package className="h-8 w-8 text-[#454745] mx-auto mb-3" />
                  <p className="text-sm font-medium text-[#0E0F0C]">No deliverables yet</p>
                  <p className="text-xs text-[#454745] mt-1">Approve an asset then click "Add to Deliverables" to share it with the client</p>
                </div>
              ) : (
                <div className="space-y-5">
                  {Object.entries(byClient).map(([key, group]) => (
                    <div key={key}>
                      <div className="flex items-center gap-2 mb-3">
                        <span className="text-sm font-semibold text-[#163300] bg-[#9FE870]/15 rounded-lg px-3 py-1">
                          {group.name}
                        </span>
                        <span className="text-xs text-[#454745]">{group.assets.length} file{group.assets.length !== 1 ? "s" : ""}</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                        {group.assets.map((asset) => (
                          <div
                            key={asset.id}
                            className="bg-white rounded-2xl border border-[#9FE870]/40 p-4 hover:shadow-sm transition-all"
                          >
                            <div className="flex items-start justify-between mb-3">
                              <FileIcon type={asset.type} />
                              <button
                                onClick={() => handleToggleDeliverable(asset.id, false)}
                                className="text-xs text-[#454745] hover:text-red-500 font-medium transition-colors"
                              >
                                Remove
                              </button>
                            </div>
                            <p className="font-medium text-sm text-[#0E0F0C] truncate mb-1">{asset.name}</p>
                            <p className="text-xs text-[#454745] mb-2">{formatBytes(asset.fileSize)}</p>
                            <p className="text-xs text-[#454745]">
                              {new Date(asset.createdAt).toLocaleDateString("en-IN")} {new Date(asset.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}
      </div>

      {/* Upload Dialog */}
      <UploadDialog
        open={showUpload}
        onClose={() => setShowUpload(false)}
        clients={clients}
        shoots={shoots}
        onSuccess={() => { setShowUpload(false); fetchAssets(); }}
      />

      {/* Asset Detail Dialog */}
      {selectedAsset && (
        <Dialog open={!!selectedAsset} onOpenChange={() => setSelectedAsset(null)}>
          <DialogContent className="max-w-lg rounded-2xl">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <FileIcon type={selectedAsset.type} className="h-5 w-5" />
                <span className="truncate">{selectedAsset.name}</span>
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <StatusBadge status={selectedAsset.status} />
                  <ClientUploadBadge category={selectedAsset.clientCategory} />
                </div>
                <span className="text-sm text-[#454745]">{formatBytes(selectedAsset.fileSize)}</span>
              </div>
              {selectedAsset.description && (
                <p className="text-sm text-[#454745]">{selectedAsset.description}</p>
              )}
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-xs text-[#454745] mb-0.5">Uploaded by</p>
                  <p className="font-medium text-[#0E0F0C]">{selectedAsset.uploadedBy.name}</p>
                </div>
                <div>
                  <p className="text-xs text-[#454745] mb-0.5">Date</p>
                  <p className="font-medium text-[#0E0F0C]">{new Date(selectedAsset.createdAt).toLocaleDateString("en-IN")} {new Date(selectedAsset.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</p>
                </div>
                {selectedAsset.client && (
                  <div>
                    <p className="text-xs text-[#454745] mb-0.5">Client</p>
                    <p className="font-medium text-[#0E0F0C]">{selectedAsset.client.name}</p>
                  </div>
                )}
                {selectedAsset.shoot && (
                  <div>
                    <p className="text-xs text-[#454745] mb-0.5">Shoot</p>
                    <p className="font-medium text-[#0E0F0C]">{selectedAsset.shoot.title}</p>
                  </div>
                )}
                {selectedAsset.approvedBy && (
                  <div>
                    <p className="text-xs text-[#454745] mb-0.5">Approved by</p>
                    <p className="font-medium text-[#0E0F0C]">{selectedAsset.approvedBy.name}</p>
                  </div>
                )}
              </div>
              {selectedAsset.rejectedNote && (
                <div className="bg-red-50 rounded-xl p-3">
                  <p className="text-xs font-medium text-red-700 mb-1">Rejection reason</p>
                  <p className="text-sm text-red-600">{selectedAsset.rejectedNote}</p>
                </div>
              )}
              <div className="space-y-3 pt-2">
                {/* File actions */}
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-xl"
                    onClick={() => handlePreview(selectedAsset.id)}
                  >
                    <Eye className="h-4 w-4 mr-1.5" /> Preview
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="rounded-xl"
                    onClick={() => handleDownload(selectedAsset.id)}
                  >
                    <Download className="h-4 w-4 mr-1.5" /> Download
                  </Button>
                </div>

                {/* Moderation actions */}
                {canApprove && (
                  <div className="flex flex-wrap gap-2">
                    {selectedAsset.status !== "approved" && (
                      <Button
                        size="sm"
                        onClick={() => handleApprove(selectedAsset.id)}
                        className="rounded-xl bg-[#9FE870] text-[#163300] hover:bg-[#9FE870]/80"
                      >
                        <CheckCircle className="h-4 w-4 mr-1.5" /> Approve
                      </Button>
                    )}
                    {selectedAsset.status !== "rejected" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => { setRejectTarget(selectedAsset.id); setShowRejectDialog(true); }}
                        className="rounded-xl border-red-200 text-red-600 hover:bg-red-50"
                      >
                        <XCircle className="h-4 w-4 mr-1.5" /> Reject
                      </Button>
                    )}
                    {selectedAsset.status === "approved" && (
                      <Button
                        size="sm"
                        onClick={() => handleToggleDeliverable(selectedAsset.id, !selectedAsset.isDeliverable)}
                        className={`rounded-xl ${selectedAsset.isDeliverable ? "bg-[#163300] text-white hover:bg-[#163300]/80" : "bg-[#9FE870]/20 text-[#163300] hover:bg-[#9FE870]/40 border border-[#9FE870]"}`}
                      >
                        {selectedAsset.isDeliverable ? (
                          <CheckCircle className="h-4 w-4 mr-1.5" />
                        ) : (
                          <Package className="h-4 w-4 mr-1.5" />
                        )}
                        {selectedAsset.isDeliverable ? "In Deliverables" : "Add to Deliverables"}
                      </Button>
                    )}
                  </div>
                )}

                {/* Danger zone */}
                {canDelete && (
                  <div className="border-t border-[rgba(14,15,12,0.06)] pt-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleDelete(selectedAsset.id)}
                      className="rounded-xl border-red-200 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4 mr-1.5" /> Delete
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Reject Dialog */}
      <Dialog open={showRejectDialog} onOpenChange={setShowRejectDialog}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle>Reject Asset</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium text-[#454745]">Reason (optional)</label>
              <textarea
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                placeholder="Explain why this asset is being rejected..."
                rows={3}
                className="mt-1.5 w-full text-sm rounded-xl border border-[rgba(14,15,12,0.15)] p-3 resize-none focus:outline-none focus:ring-2 focus:ring-[#163300]/20"
              />
            </div>
            <div className="flex gap-2 justify-end">
              <Button variant="outline" className="rounded-xl" onClick={() => setShowRejectDialog(false)}>Cancel</Button>
              <Button
                className="rounded-xl bg-red-600 hover:bg-red-700 text-white"
                onClick={() => rejectTarget && handleReject(rejectTarget)}
              >
                Reject
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}

type FileItem = {
  id: string;
  file: File;
  status: "pending" | "uploading" | "done" | "error";
  progress: number;
  error?: string;
};

function UploadDialog({
  open, onClose, clients, shoots, onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  clients: Client[];
  shoots: Shoot[];
  onSuccess: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<FileItem[]>([]);
  const [clientId, setClientId] = useState("");
  const [shootId, setShootId] = useState("");
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);

  function addFiles(newFiles: FileList | File[]) {
    const items: FileItem[] = Array.from(newFiles).map((f) => ({
      id: Math.random().toString(36).slice(2),
      file: f,
      status: "pending",
      progress: 0,
    }));
    setFiles((prev) => [...prev, ...items]);
  }

  function removeFile(id: string) {
    setFiles((prev) => prev.filter((f) => f.id !== id));
  }

  function reset() {
    setFiles([]);
    setClientId("");
    setShootId("");
  }

  function updateFile(id: string, patch: Partial<FileItem>) {
    setFiles((prev) => prev.map((f) => f.id === id ? { ...f, ...patch } : f));
  }

  async function uploadSingle(item: FileItem): Promise<boolean> {
    try {
      updateFile(item.id, { status: "uploading", progress: 20 });

      const formData = new FormData();
      formData.append("file", item.file);
      if (clientId) formData.append("clientId", clientId);
      if (shootId) formData.append("shootId", shootId);

      updateFile(item.id, { progress: 50 });

      const res = await fetch("/api/assets/upload", {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!data.success) throw new Error(data.error);

      updateFile(item.id, { status: "done", progress: 100 });
      return true;
    } catch (err: any) {
      updateFile(item.id, { status: "error", error: err.message || "Upload failed" });
      return false;
    }
  }

  async function handleUpload() {
    if (files.length === 0) return;
    setUploading(true);
    const pending = files.filter((f) => f.status === "pending" || f.status === "error");
    let successCount = 0;
    for (const item of pending) {
      const ok = await uploadSingle(item);
      if (ok) successCount++;
    }
    setUploading(false);
    if (successCount > 0) {
      toast.success(`${successCount} file${successCount > 1 ? "s" : ""} uploaded`);
      onSuccess();
      // Keep dialog open if some failed
      const hasFailed = files.some((f) => f.status === "error");
      if (!hasFailed) { reset(); onClose(); }
    }
  }

  const pendingCount = files.filter((f) => f.status === "pending" || f.status === "error").length;

  return (
    <Dialog open={open} onOpenChange={() => { if (!uploading) { reset(); onClose(); } }}>
      <DialogContent className="max-w-lg rounded-2xl">
        <DialogHeader>
          <DialogTitle>Upload Assets</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          {/* Drop zone */}
          <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
            }}
            onClick={() => fileRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-6 text-center cursor-pointer transition-colors ${
              dragging ? "border-[#163300] bg-[#9FE870]/10" : "border-[rgba(14,15,12,0.15)] hover:border-[rgba(14,15,12,0.3)]"
            }`}
          >
            <input
              ref={fileRef}
              type="file"
              className="hidden"
              multiple
              accept="video/*,image/*,audio/*,.pdf,.doc,.docx"
              onChange={(e) => e.target.files && addFiles(e.target.files)}
            />
            <Upload className="h-7 w-7 mx-auto mb-2 text-[#454745]" />
            <p className="text-sm text-[#0E0F0C] font-medium">Drop files here or click to browse</p>
            <p className="text-xs text-[#454745] mt-1">Multiple files supported — video, image, audio, document</p>
          </div>

          {/* File queue */}
          {files.length > 0 && (
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {files.map((item) => (
                <div key={item.id} className="flex items-center gap-3 bg-[rgba(14,15,12,0.03)] rounded-xl px-3 py-2 overflow-hidden">
                  <FileIcon type={getFileType(item.file.type)} className="h-5 w-5 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-[#0E0F0C] truncate">{item.file.name}</p>
                    <div className="flex items-center gap-2 mt-0.5">
                      <p className="text-xs text-[#454745]">{formatBytes(item.file.size)}</p>
                      {item.status === "uploading" && (
                        <div className="flex-1 h-1.5 bg-[rgba(14,15,12,0.08)] rounded-full overflow-hidden">
                          <div className="h-full bg-[#9FE870] transition-all duration-300 rounded-full" style={{ width: `${item.progress}%` }} />
                        </div>
                      )}
                      {item.status === "done" && (
                        <span className="flex items-center gap-1 text-xs text-emerald-600 font-medium">
                          <CheckCircle className="h-3.5 w-3.5" /> Done
                        </span>
                      )}
                      {item.status === "error" && <span className="text-xs text-red-500 truncate">{item.error}</span>}
                    </div>
                  </div>
                  {item.status !== "uploading" && item.status !== "done" && (
                    <button onClick={() => removeFile(item.id)} className="text-[#454745] hover:text-red-500 flex-shrink-0">
                      <X className="h-4 w-4" />
                    </button>
                  )}
                  {item.status === "done" && <CheckCircle className="h-4 w-4 text-emerald-500 flex-shrink-0" />}
                </div>
              ))}
            </div>
          )}

          {/* Client + Shoot */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-[#454745]">Client</label>
              <Select value={clientId} onValueChange={setClientId}>
                <SelectTrigger className="rounded-xl border-[rgba(14,15,12,0.15)] h-9 text-sm">
                  <SelectValue placeholder="Select…" />
                </SelectTrigger>
                <SelectContent>
                  {clients.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-[#454745]">Shoot</label>
              <Select value={shootId} onValueChange={setShootId}>
                <SelectTrigger className="rounded-xl border-[rgba(14,15,12,0.15)] h-9 text-sm">
                  <SelectValue placeholder="Select…" />
                </SelectTrigger>
                <SelectContent>
                  {shoots.map((s) => <SelectItem key={s.id} value={s.id}>{s.title}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex gap-2 justify-end pt-1">
            <Button variant="outline" className="rounded-xl" onClick={() => { reset(); onClose(); }} disabled={uploading}>
              Cancel
            </Button>
            <Button
              onClick={handleUpload}
              disabled={pendingCount === 0 || uploading}
              className="rounded-xl bg-[#163300] hover:bg-[#163300]/90 text-white"
            >
              {uploading ? "Uploading…" : `Upload ${pendingCount > 0 ? `${pendingCount} file${pendingCount > 1 ? "s" : ""}` : ""}`}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
