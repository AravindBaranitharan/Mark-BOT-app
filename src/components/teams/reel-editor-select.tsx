"use client";

import { useEffect, useState } from "react";
import { logger } from "@/lib/logger";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/** A staff member who can be picked as a reel's editor (from /api/clients/[id]/reel-editors). */
export interface ReelEditorOption {
  id: string;
  name: string;
  position: string | null;
  isEditor: boolean;
  onClientTeam: boolean;
}

/** What the user chose: a staff member, "Freelancer" (free text), or nobody. */
export type ReelEditorChange =
  | { videoEditorId: string; videoEditor: string }
  | { videoEditorId: null; videoEditor: string | null };

const FREELANCER = "Freelancer";
const NONE = "__none";
const LEGACY = "__legacy";

/** Staff who can edit this client's reels; loaded once per drawer, not once per row. */
export function useReelEditorOptions(clientId: string | null | undefined, enabled: boolean) {
  const [options, setOptions] = useState<ReelEditorOption[]>([]);
  useEffect(() => {
    if (!enabled || !clientId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/clients/${clientId}/reel-editors`);
        if (!res.ok) {
          if (!cancelled) setOptions([]);
          return;
        }
        const json = await res.json();
        if (!cancelled) setOptions(json.data ?? []);
      } catch (error) {
        logger.error("Failed to load video editors:", error);
        if (!cancelled) setOptions([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [clientId, enabled]);
  return options;
}

interface ReelEditorSelectProps {
  options: ReelEditorOption[];
  /** The assigned editor's user id, if any */
  videoEditorId?: string | null;
  /** The assigned editor's current name */
  videoEditorUserName?: string | null;
  /** Legacy free-text editor (also mirrors the assigned editor's name) */
  videoEditor?: string | null;
  disabled?: boolean;
  onChange: (change: ReelEditorChange) => void;
}

/** Picks the video editor of a reel from the client's staff instead of typing a name. */
export function ReelEditorSelect({
  options,
  videoEditorId,
  videoEditorUserName,
  videoEditor,
  disabled,
  onChange,
}: ReelEditorSelectProps) {
  const legacy = videoEditor?.trim() || "";
  const isFreelancer = !videoEditorId && legacy.toLowerCase() === FREELANCER.toLowerCase();
  const isLegacy = !videoEditorId && !!legacy && !isFreelancer;
  const value = videoEditorId || (isFreelancer ? FREELANCER : isLegacy ? LEGACY : "");
  const assignedMissing =
    !!videoEditorId && !options.some((option) => option.id === videoEditorId);

  return (
    <Select
      value={value}
      disabled={disabled}
      onValueChange={(selected) => {
        if (selected === LEGACY || selected === (videoEditorId || "")) return;
        if (selected === NONE) return onChange({ videoEditorId: null, videoEditor: null });
        if (selected === FREELANCER) {
          return onChange({ videoEditorId: null, videoEditor: FREELANCER });
        }
        const picked = options.find((option) => option.id === selected);
        if (picked) onChange({ videoEditorId: picked.id, videoEditor: picked.name });
      }}
    >
      <SelectTrigger className="h-8 text-sm">
        <SelectValue placeholder="Select editor" />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.id} value={option.id}>
            {option.name}
          </SelectItem>
        ))}
        {assignedMissing && (
          <SelectItem value={videoEditorId as string}>
            {videoEditorUserName || legacy || "Assigned editor"}
          </SelectItem>
        )}
        {isLegacy && <SelectItem value={LEGACY}>{legacy}</SelectItem>}
        <SelectItem value={FREELANCER}>{FREELANCER}</SelectItem>
        {value !== "" && <SelectItem value={NONE}>Unassigned</SelectItem>}
      </SelectContent>
    </Select>
  );
}
