"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string;
  month: string;
  monthLabel: string;
  onImported: () => void;
}

export function TopicImportDialog({
  open,
  onOpenChange,
  clientId,
  month,
  monthLabel,
  onImported,
}: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) setFile(null);
  }, [open]);

  const handleUpload = async () => {
    if (!file) return;
    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", file);
      body.append("month", month);
      const res = await fetch(`/api/clients/${clientId}/topics/import`, {
        method: "POST",
        body,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        toast.error(json.error || "Failed to import topics");
        return;
      }

      const { created, skippedDuplicates, skippedInvalid, unknownStatuses } = json.data;
      const notes = [
        skippedDuplicates && `${skippedDuplicates} duplicate${skippedDuplicates > 1 ? "s" : ""} skipped`,
        skippedInvalid && `${skippedInvalid} row${skippedInvalid > 1 ? "s" : ""} without a valid name skipped`,
        unknownStatuses && `${unknownStatuses} unrecognised status${unknownStatuses > 1 ? "es" : ""} set to Draft`,
      ].filter(Boolean);
      toast.success(
        `Imported ${created} topic${created === 1 ? "" : "s"}`,
        notes.length ? { description: notes.join(" · ") } : undefined,
      );
      onOpenChange(false);
      onImported();
    } catch {
      toast.error("Failed to import topics");
    } finally {
      setUploading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Upload topics for {monthLabel}</DialogTitle>
          <DialogDescription>
            Upload an Excel (.xlsx) sheet. Use a header row with these columns:
            <span className="block mt-2 font-mono text-xs text-foreground">
              Name · Description · Type · Status
            </span>
            <span className="block mt-2">
              Only Name is required. Status can be Draft, In Review, Approved,
              Changes Requested, Rejected or On Hold; anything else becomes
              Draft. Topics already in this month are skipped.
            </span>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Input
            ref={inputRef}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          {file && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <FileSpreadsheet className="h-4 w-4" />
              {file.name}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={uploading}>
            Cancel
          </Button>
          <Button onClick={handleUpload} disabled={!file || uploading}>
            {uploading ? "Uploading…" : "Upload"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
