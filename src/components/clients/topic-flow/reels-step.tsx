"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, CalendarDays, Check, FileUp, Play, Trash2 } from "lucide-react";
import { logger } from "@/lib/logger";
import { Button } from "@/components/ui/button";
import {
  formatFileSize,
  formatShootDate,
  type FlowPermissions,
  type FlowTopic,
} from "./types";
import { StepLayout } from "./step-layout";
import { ReelPlayerDialog, type PlayableReel } from "./reel-player-dialog";

interface Props {
  topic: FlowTopic;
  perms: FlowPermissions;
  /** Refetch the topic after a reel was added or removed. */
  onChanged: () => Promise<void>;
  onBack: () => void;
  onFinish: () => void;
}

const ACCEPTED = ["video/mp4", "video/quicktime", "video/webm", "video/x-msvideo"];
const MAX_BYTES = 1024 * 1024 * 1024; // matches the server's video limit

interface Upload {
  name: string;
  progress: number; // 0..1
  phase: "preparing" | "uploading";
}

/** POST the file with progress; resolves with the parsed JSON body. */
function uploadWithProgress(
  url: string,
  file: File,
  onProgress: (fraction: number) => void,
): Promise<{ ok: boolean; body: { error?: string; success?: boolean } }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      let body: { error?: string; success?: boolean } = {};
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        // non-JSON error page; status code below still decides
      }
      resolve({ ok: xhr.status >= 200 && xhr.status < 300 && body.success !== false, body });
    };
    xhr.onerror = () => reject(new Error("Network error"));
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}

export function ReelsStep({ topic, perms, onChanged, onBack, onFinish }: Props) {
  const [upload, setUpload] = useState<Upload | null>(null);
  const [over, setOver] = useState(false);
  const [playing, setPlaying] = useState<PlayableReel | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const uploaded = topic.reels.filter((r) => r.videoAsset);
  const busy = upload !== null;

  const removeReel = async (reelId: string) => {
    const res = await fetch("/api/reels", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reelIds: [reelId] }),
    });
    return res.ok;
  };

  const uploadOne = async (file: File) => {
    if (!ACCEPTED.includes(file.type)) {
      toast.error(`${file.name}: use an MP4, MOV, WebM or AVI video`);
      return;
    }
    if (file.size > MAX_BYTES) {
      toast.error(`${file.name} is larger than 1 GB`);
      return;
    }
    if (!topic.shoot) return;

    setUpload({ name: file.name, progress: 0, phase: "preparing" });
    let reelId: string | null = null;
    try {
      const created = await fetch("/api/reels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shootId: topic.shoot.id,
          reels: [
            {
              shootId: topic.shoot.id,
              shootDate: topic.shoot.date,
              topics: topic.name,
              clientTopicId: topic.id,
            },
          ],
        }),
      });
      const createdJson = await created.json().catch(() => ({}));
      reelId = createdJson?.data?.[0]?.id ?? null;
      if (!created.ok || !reelId) {
        toast.error(createdJson.error || "Couldn't create the reel");
        return;
      }

      setUpload({ name: file.name, progress: 0, phase: "uploading" });
      const { ok, body } = await uploadWithProgress(
        `/api/reels/${reelId}/video`,
        file,
        (progress) => setUpload({ name: file.name, progress, phase: "uploading" }),
      );
      if (!ok) {
        // Don't leave an empty reel behind
        await removeReel(reelId).catch(() => {});
        toast.error(body?.error || "Upload failed");
        return;
      }
      toast.success(`Uploaded ${file.name}`);
    } catch (err) {
      logger.error("Reel upload failed:", err);
      if (reelId) await removeReel(reelId).catch(() => {});
      toast.error("Upload failed");
    } finally {
      setUpload(null);
      await onChanged();
    }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || busy) return;
    for (const file of Array.from(files)) {
      // one at a time so progress stays readable and a failure doesn't cascade
      await uploadOne(file);
    }
  };

  const handleDelete = async (reelId: string, name: string) => {
    if (!confirm(`Remove "${name}" from this topic?`)) return;
    if (await removeReel(reelId)) {
      toast.success("Reel removed");
      await onChanged();
    } else {
      toast.error("Couldn't remove the reel");
    }
  };

  return (
    <StepLayout
      title="Reels"
      description={
        topic.shoot
          ? `Upload the reels shot for this topic · ${topic.shoot.title}, ${formatShootDate(topic.shoot.date)}`
          : "Upload the reels shot for this topic"
      }
      headerAside={
        uploaded.length > 0 ? (
          <span className="rounded-md bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
            {uploaded.length} uploaded
          </span>
        ) : undefined
      }
      image={{ src: "/topic-flow/reels-step.jpg", alt: "Illustration of a creator uploading a reel from a phone" }}
      tips={[
        "MP4, MOV, WebM or AVI files up to 1 GB each.",
        "You can drop several files at once; they upload one after another.",
        "Press Finish when every reel from the shoot is in.",
      ]}
      footer={
        <>
          <Button type="button" variant="outline" className="tf-press" onClick={onBack} disabled={busy}>
            <ArrowLeft className="h-4 w-4" />
            Previous
          </Button>
          <Button
            type="button"
            className="tf-press"
            onClick={onFinish}
            disabled={uploaded.length === 0 || busy}
          >
            Finish
            <Check className="h-4 w-4" />
          </Button>
        </>
      }
    >
      {uploaded.length > 0 && (
        <div className="space-y-2">
          <p
            className="tf-rise text-xs font-medium uppercase tracking-wide text-muted-foreground"
            style={{ ["--i" as string]: 1 }}
          >
            Uploaded · {uploaded.length}
          </p>
          <div className="grid gap-2">
            {uploaded.map((reel, i) => (
              <div
                key={reel.id}
                className="tf-row tf-rise"
                style={{ ["--i" as string]: Math.min(i, 5) + 2 }}
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold">
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{reel.videoAsset!.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {formatFileSize(reel.videoAsset!.fileSize)}
                  </span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="tf-press"
                  aria-label={`Play ${reel.videoAsset!.name}`}
                  onClick={() => setPlaying({ assetId: reel.videoAsset!.id, name: reel.videoAsset!.name })}
                >
                  <Play className="h-4 w-4" />
                </Button>
                {perms.deleteReel && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="tf-press"
                    aria-label={`Remove ${reel.videoAsset!.name}`}
                    onClick={() => handleDelete(reel.id, reel.videoAsset!.name)}
                    disabled={busy}
                  >
                    <Trash2 className="h-4 w-4 text-red-600" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {perms.uploadReel ? (
        <div className="tf-rise space-y-2" style={{ ["--i" as string]: 2 }}>
          {uploaded.length > 0 && (
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Add another reel
            </p>
          )}
          <div
            className="tf-drop"
            role="button"
            tabIndex={0}
            aria-disabled={busy}
            aria-label="Upload reel videos"
            data-over={over}
            data-busy={busy}
            onClick={() => !busy && inputRef.current?.click()}
            onKeyDown={(e) => {
              if ((e.key === "Enter" || e.key === " ") && !busy) {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              if (!busy) setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              handleFiles(e.dataTransfer.files);
            }}
          >
            <input
              ref={inputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm,video/x-msvideo"
              multiple
              hidden
              onChange={(e) => {
                handleFiles(e.target.files);
                e.target.value = "";
              }}
            />
            <FileUp className="h-10 w-10" strokeWidth={1.5} aria-hidden="true" />
            {upload ? (
              <>
                <span aria-live="polite">
                  {upload.phase === "preparing"
                    ? "Preparing…"
                    : `Uploading ${upload.name} · ${Math.round(upload.progress * 100)}%`}
                </span>
                <div
                  className="tf-progress"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(upload.progress * 100)}
                >
                  <span style={{ transform: `scaleX(${upload.progress})` }} />
                </div>
              </>
            ) : (
              <span>
                <span className="font-medium text-foreground underline underline-offset-2">
                  Click to upload
                </span>{" "}
                or drag and drop
                <span className="mt-1 block text-xs">MP4, MOV, WebM or AVI · up to 1 GB</span>
              </span>
            )}
          </div>
        </div>
      ) : (
        uploaded.length === 0 && (
          <p className="text-sm text-muted-foreground">You don&apos;t have permission to upload reels.</p>
        )
      )}

      <ReelPlayerDialog reel={playing} onClose={() => setPlaying(null)} />
    </StepLayout>
  );
}
