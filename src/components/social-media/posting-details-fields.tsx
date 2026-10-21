"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ImageIcon, Loader2, Trash2, Upload } from "lucide-react";
import { logger } from "@/lib/logger";
import {
  MAX_CAPTION_LENGTH,
  POSTING_PLATFORMS,
  normalizeHashtags,
  isValidTime,
  type PostingDetailsDto,
} from "@/lib/posting-details/constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/** Radix Select cannot have an item with an empty-string value. */
const NOT_SET = "__not_set__";

interface Draft {
  platform: string;
  scheduledTime: string;
  caption: string;
  hashtags: string;
}

const EMPTY_DRAFT: Draft = { platform: "", scheduledTime: "", caption: "", hashtags: "" };

function toDraft(d: PostingDetailsDto): Draft {
  return {
    platform: d.platform ?? "",
    scheduledTime: d.scheduledTime ?? "",
    caption: d.caption ?? "",
    hashtags: d.hashtags ?? "",
  };
}

/**
 * Loads and edits the posting details (platform, time, caption, hashtags, thumbnail) of one
 * posting record. `save()` resolves to true when there was nothing to save or the save worked,
 * so a caller can run it before changing the record's status.
 */
export function usePostingDetails(recordId: string | null, active: boolean) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saved, setSaved] = useState<Draft>(EMPTY_DRAFT);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [thumbnail, setThumbnail] = useState<PostingDetailsDto["thumbnail"]>(null);

  useEffect(() => {
    if (!active || !recordId) return;
    const controller = new AbortController();
    setLoading(true);
    (async () => {
      try {
        const res = await fetch(`/api/posting-records/${recordId}/details`, {
          signal: controller.signal,
        });
        const json = await res.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (res.ok && json?.success) {
          const data = json.data as PostingDetailsDto;
          setSaved(toDraft(data));
          setDraft(toDraft(data));
          setThumbnail(data.thumbnail);
        }
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          logger.error("Failed to load posting details:", err);
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [active, recordId]);

  const dirty = (Object.keys(draft) as (keyof Draft)[]).some((k) => draft[k] !== saved[k]);

  const save = useCallback(async (): Promise<boolean> => {
    if (!recordId) return true;
    if (!dirty) return true;
    if (draft.scheduledTime && !isValidTime(draft.scheduledTime)) {
      toast.error("Enter the time as HH:mm");
      return false;
    }
    const tags = normalizeHashtags(draft.hashtags);
    if ("error" in tags) {
      toast.error(tags.error);
      return false;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/posting-records/${recordId}/details`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform: draft.platform || null,
          scheduledTime: draft.scheduledTime || null,
          caption: draft.caption.trim() || null,
          hashtags: draft.hashtags,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        toast.error(json?.details?.[0]?.message || json?.error || "Failed to save posting details");
        return false;
      }
      const data = json.data as PostingDetailsDto;
      setSaved(toDraft(data));
      setDraft(toDraft(data));
      return true;
    } catch (err) {
      logger.error("Failed to save posting details:", err);
      toast.error("Failed to save posting details");
      return false;
    } finally {
      setSaving(false);
    }
  }, [recordId, draft, dirty]);

  const uploadThumbnail = useCallback(
    async (file: File) => {
      if (!recordId) return;
      setUploading(true);
      try {
        const body = new FormData();
        body.append("file", file);
        const res = await fetch(`/api/posting-records/${recordId}/thumbnail`, {
          method: "POST",
          body,
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json?.success) {
          toast.error(json?.error || "Failed to upload the thumbnail");
          return;
        }
        setThumbnail((json.data as PostingDetailsDto).thumbnail);
      } catch (err) {
        logger.error("Failed to upload posting thumbnail:", err);
        toast.error("Failed to upload the thumbnail");
      } finally {
        setUploading(false);
      }
    },
    [recordId],
  );

  const removeThumbnail = useCallback(async () => {
    if (!recordId) return;
    setUploading(true);
    try {
      const res = await fetch(`/api/posting-records/${recordId}/thumbnail`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        toast.error(json?.error || "Failed to remove the thumbnail");
        return;
      }
      setThumbnail(null);
    } catch (err) {
      logger.error("Failed to remove posting thumbnail:", err);
      toast.error("Failed to remove the thumbnail");
    } finally {
      setUploading(false);
    }
  }, [recordId]);

  return {
    loading,
    saving,
    uploading,
    draft,
    setDraft,
    dirty,
    thumbnail,
    save,
    uploadThumbnail,
    removeThumbnail,
  };
}

export type PostingDetailsState = ReturnType<typeof usePostingDetails>;

export function PostingDetailsFields({
  details,
  disabled,
}: {
  details: PostingDetailsState;
  disabled?: boolean;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const { draft, setDraft } = details;
  const busy = disabled || details.loading || details.saving;

  return (
    <div className="space-y-4 rounded-lg border p-4" aria-busy={details.loading}>
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold">Posting details</p>
        {details.loading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-2">
          <Label>Platform</Label>
          <Select
            value={draft.platform || NOT_SET}
            onValueChange={(v) =>
              setDraft((d) => ({ ...d, platform: v === NOT_SET ? "" : v }))
            }
            disabled={busy}
          >
            <SelectTrigger>
              <SelectValue placeholder="Select platform" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NOT_SET}>Not set</SelectItem>
              {POSTING_PLATFORMS.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {p.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="posting-time">Scheduled time</Label>
          <Input
            id="posting-time"
            type="time"
            value={draft.scheduledTime}
            onChange={(e) => setDraft((d) => ({ ...d, scheduledTime: e.target.value }))}
            disabled={busy}
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="posting-caption">Caption</Label>
        <Textarea
          id="posting-caption"
          rows={4}
          maxLength={MAX_CAPTION_LENGTH}
          value={draft.caption}
          onChange={(e) => setDraft((d) => ({ ...d, caption: e.target.value }))}
          disabled={busy}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="posting-hashtags">Hashtags</Label>
        <Textarea
          id="posting-hashtags"
          rows={2}
          value={draft.hashtags}
          onChange={(e) => setDraft((d) => ({ ...d, hashtags: e.target.value }))}
          placeholder="#reels #branding (separate with spaces or commas)"
          disabled={busy}
        />
      </div>

      <div className="space-y-2">
        <Label>Thumbnail</Label>
        <div className="flex items-center gap-3">
          {details.thumbnail ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={details.thumbnail.downloadUrl}
              alt={details.thumbnail.name}
              className="h-16 w-16 rounded-md border object-cover"
            />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-md border border-dashed text-muted-foreground">
              <ImageIcon className="h-5 w-5" />
            </div>
          )}
          <div className="flex flex-col items-start gap-1">
            {details.thumbnail && (
              <span className="max-w-[220px] truncate text-xs text-muted-foreground">
                {details.thumbnail.name}
              </span>
            )}
            <div className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy || details.uploading}
                onClick={() => fileRef.current?.click()}
              >
                {details.uploading ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="mr-2 h-4 w-4" />
                )}
                {details.thumbnail ? "Replace" : "Upload"}
              </Button>
              {details.thumbnail && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={busy || details.uploading}
                  onClick={() => void details.removeThumbnail()}
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Remove
                </Button>
              )}
            </div>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void details.uploadThumbnail(file);
            }}
          />
        </div>
      </div>

      {details.dirty && (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={async () => {
              if (await details.save()) toast.success("Posting details saved");
            }}
          >
            {details.saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save details
          </Button>
        </div>
      )}
    </div>
  );
}
