"use client";

import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { FileText, Image as ImageIcon, Music, Trash2, Upload, Video } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";

interface UploadItem {
  id: string;
  name: string;
  description: string | null;
  type: string;
  fileSize: number;
  clientCategory: "brand_asset" | "reference" | null;
  createdAt: string;
}

type Category = "brand_asset" | "reference";

const CATEGORY_LABEL: Record<Category, string> = {
  brand_asset: "Brand asset",
  reference: "Reference",
};

const TYPE_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  image: ImageIcon,
  video: Video,
  audio: Music,
  document: FileText,
};

const MAX_MB = 50;

const formatSize = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / (1024 * 1024)).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export default function ClientUploadsPage() {
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<Category>("brand_asset");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    return fetch("/api/client-portal/uploads")
      .then((r) => r.json())
      .then((d) => setUploads(d.uploads || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const pickFile = (f: File | null) => {
    if (f && f.size > MAX_MB * 1024 * 1024) {
      toast.error(`Files must be under ${MAX_MB} MB`);
      if (inputRef.current) inputRef.current.value = "";
      return;
    }
    setFile(f);
  };

  const submit = async () => {
    if (!file) return;
    setSubmitting(true);
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("category", category);
      body.append("note", note);
      const res = await fetch("/api/client-portal/uploads", { method: "POST", body });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Upload failed");
        return;
      }
      toast.success("File shared with your team");
      setFile(null);
      setNote("");
      if (inputRef.current) inputRef.current.value = "";
      await load();
    } catch {
      toast.error("Upload failed");
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async (id: string) => {
    setDeleting(id);
    try {
      const res = await fetch(`/api/client-portal/uploads/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      setUploads((prev) => prev.filter((u) => u.id !== id));
      toast.success("File removed");
    } catch {
      toast.error("Could not remove the file");
    } finally {
      setDeleting(null);
    }
  };

  return (
    <DashboardLayout loading={loading}>
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#0E0F0C]">Uploads</h1>
          <p className="text-sm text-[#6A6C6A] mt-1">
            Send logos, brand guidelines, footage or reference material to your team.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.12)] p-5 space-y-4">
          <div className="flex gap-2">
            {(Object.keys(CATEGORY_LABEL) as Category[]).map((c) => (
              <button
                key={c}
                onClick={() => setCategory(c)}
                className={`text-sm font-semibold px-4 py-1.5 rounded-full transition-colors ${
                  category === c
                    ? "bg-[#163300] text-white"
                    : "bg-white border border-[rgba(14,15,12,0.15)] text-[#0E0F0C] hover:bg-gray-50"
                }`}
              >
                {CATEGORY_LABEL[c]}
              </button>
            ))}
          </div>

          <div className="space-y-1">
            <label htmlFor="upload-file" className="text-sm font-medium text-[#0E0F0C]">
              File
            </label>
            <input
              id="upload-file"
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/quicktime,video/webm,audio/mpeg,audio/wav,audio/ogg,application/pdf,.doc,.docx"
              onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
              className="block w-full text-sm text-[#0E0F0C] file:mr-3 file:rounded-full file:border-0 file:bg-[#9FE870] file:px-4 file:py-1.5 file:text-sm file:font-semibold file:text-[#163300]"
            />
            <p className="text-xs text-[#6A6C6A]">
              Images, video, audio, PDF or Word documents up to {MAX_MB} MB.
            </p>
          </div>

          <div className="space-y-1">
            <label htmlFor="upload-note" className="text-sm font-medium text-[#0E0F0C]">
              Note for the team (optional)
            </label>
            <textarea
              id="upload-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full text-sm rounded-xl border border-[rgba(14,15,12,0.15)] p-2.5 focus:outline-none focus:ring-2 focus:ring-[#9FE870]"
            />
          </div>

          <button
            onClick={submit}
            disabled={!file || submitting}
            className="flex items-center gap-2 text-sm font-semibold px-5 py-2 rounded-full bg-[#9FE870] text-[#163300] hover:bg-[#8DD860] disabled:opacity-50 transition-colors"
          >
            <Upload className="w-4 h-4" />
            {submitting ? "Uploading…" : "Send to team"}
          </button>
        </div>

        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-[#0E0F0C]">
            Your uploads ({uploads.length})
          </h2>
          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.12)] overflow-hidden">
            {uploads.length === 0 ? (
              <div className="py-16 text-center text-sm text-[#6A6C6A]">
                You have not uploaded anything yet.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>File</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Size</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {uploads.map((u) => {
                    const Icon = TYPE_ICON[u.type] || FileText;
                    return (
                      <TableRow key={u.id}>
                        <TableCell>
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Icon className="w-4 h-4 text-[#163300] shrink-0" />
                            <div className="min-w-0">
                              <p className="font-medium truncate">{u.name}</p>
                              {u.description && (
                                <p className="text-xs text-muted-foreground truncate">
                                  {u.description}
                                </p>
                              )}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {u.clientCategory ? CATEGORY_LABEL[u.clientCategory] : "File"}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {formatSize(u.fileSize)}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {new Date(u.createdAt).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Remove ${u.name}`}
                            onClick={() => remove(u.id)}
                            disabled={deleting === u.id}
                            className="h-8 w-8 p-0 text-red-600 hover:text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
