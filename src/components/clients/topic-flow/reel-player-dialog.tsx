"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Maximize2 } from "lucide-react";
import { logger } from "@/lib/logger";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";

export interface PlayableReel {
  assetId: string;
  name: string;
}

type PlayerState =
  | { status: "loading" }
  | { status: "ready"; url: string }
  | { status: "error"; message: string; url?: string };

async function fetchSignedUrl(assetId: string): Promise<string> {
  const res = await fetch(`/api/assets/${assetId}/download?inline=true&t=${Date.now()}`, {
    cache: "no-store",
  });
  const json = await res.json();
  if (!res.ok || !json.success || !json.url) throw new Error(json.error || "Failed to load video");
  return json.url as string;
}

/** In-page player for a reel: native <video> controls, plus an explicit fullscreen button. */
export function ReelPlayerDialog({
  reel,
  onClose,
}: {
  reel: PlayableReel | null;
  onClose: () => void;
}) {
  const [state, setState] = useState<PlayerState>({ status: "loading" });
  const videoRef = useRef<HTMLVideoElement>(null);
  const retried = useRef(false);
  // Where to resume after a fresh link loads; applied by onLoadedMetadata on the new <video>
  const resumeAt = useRef(0);
  const assetId = reel?.assetId;
  // The reel currently shown, so a slow refresh for a closed or replaced reel is dropped
  const assetIdRef = useRef(assetId);
  assetIdRef.current = assetId;

  useEffect(() => {
    if (!assetId) return;
    let cancelled = false;
    retried.current = false;
    resumeAt.current = 0;
    setState({ status: "loading" });
    fetchSignedUrl(assetId)
      .then((url) => {
        if (!cancelled) setState({ status: "ready", url });
      })
      .catch((err) => {
        if (cancelled) return;
        logger.error("Failed to load reel video:", err);
        setState({ status: "error", message: "Couldn't load this video." });
      });
    return () => {
      cancelled = true;
    };
  }, [assetId]);

  // Signed links expire after a few minutes. If playback or a seek fails after that,
  // fetch a fresh link once and resume from where the viewer was.
  const handleVideoError = useCallback(async () => {
    if (!assetId || state.status !== "ready") return;
    const failedUrl = state.url;
    if (retried.current) {
      setState({
        status: "error",
        url: failedUrl,
        message:
          "This video can't be played in the browser. It may be in a format browsers don't support, such as AVI.",
      });
      return;
    }
    retried.current = true;
    const position = videoRef.current?.currentTime ?? 0;
    try {
      const url = await fetchSignedUrl(assetId);
      if (assetIdRef.current !== assetId) return; // the viewer moved on while we were fetching
      resumeAt.current = position;
      setState({ status: "ready", url });
    } catch {
      if (assetIdRef.current !== assetId) return;
      setState({ status: "error", message: "Couldn't load this video." });
    }
  }, [assetId, state]);

  const goFullscreen = () => {
    const video = videoRef.current as
      | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
      | null;
    if (!video) return;
    if (video.requestFullscreen) video.requestFullscreen().catch(() => {});
    else video.webkitEnterFullscreen?.(); // iOS Safari
  };

  return (
    <Dialog open={!!reel} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton
        className="gap-0 overflow-hidden border-neutral-800 bg-neutral-950 p-0 text-neutral-100 sm:max-w-3xl"
      >
        <div className="flex items-center gap-3 border-b border-neutral-800 py-3 pl-5 pr-14">
          <DialogTitle className="min-w-0 flex-1 truncate text-sm font-medium text-neutral-100">
            {reel?.name}
          </DialogTitle>
          <DialogDescription className="sr-only">Reel video player</DialogDescription>
          {state.status === "ready" && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-neutral-200 hover:bg-neutral-800 hover:text-white"
              onClick={goFullscreen}
            >
              <Maximize2 className="h-4 w-4" />
              Fullscreen
            </Button>
          )}
        </div>

        <div className="grid min-h-[260px] place-items-center bg-black">
          {state.status === "loading" && (
            <p className="text-sm text-neutral-400" role="status">
              Loading video…
            </p>
          )}

          {state.status === "error" && (
            <div className="space-y-3 px-6 py-10 text-center">
              <p className="text-sm text-neutral-300">{state.message}</p>
              {state.url && (
                <Button asChild variant="outline" size="sm" className="text-neutral-900">
                  <a href={state.url} download={reel?.name}>
                    <Download className="h-4 w-4" />
                    Download instead
                  </a>
                </Button>
              )}
            </div>
          )}

          {state.status === "ready" && (
            <video
              key={state.url}
              ref={videoRef}
              src={state.url}
              controls
              autoPlay
              playsInline
              preload="metadata"
              controlsList="nodownload"
              onError={handleVideoError}
              onLoadedMetadata={(e) => {
                // A refreshed link remounts the video; pick up where the viewer left off
                if (resumeAt.current > 0) {
                  e.currentTarget.currentTime = resumeAt.current;
                  resumeAt.current = 0;
                  e.currentTarget.play().catch(() => {});
                }
              }}
              // It played, so the link is good: allow one more refresh if it expires again later
              onLoadedData={() => {
                retried.current = false;
              }}
              className="max-h-[75vh] w-auto max-w-full bg-black"
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
