"use client";

import { useMemo } from "react";
import { Clapperboard } from "lucide-react";
import type { BoardReelRef } from "@/lib/board/types";
import { formatShootDate } from "./shoot-utils";
import { TagPicker, type TagItem } from "./tag-picker";

/** Status look matches the reel screens: colour-coded, matched case-insensitively. */
export function reelStatusClass(status: string | null): string {
  const key = (status ?? "").trim().toLowerCase();
  if (key === "posted" || key === "completed") {
    return "bg-green-500/15 text-green-700 dark:text-green-300";
  }
  if (key === "delivered") {
    return "bg-blue-500/15 text-blue-700 dark:text-blue-300";
  }
  if (key === "in editing" || key === "editing") {
    return "bg-amber-500/15 text-amber-700 dark:text-amber-300";
  }
  if (key === "in qc" || key === "qc") {
    return "bg-purple-500/15 text-purple-700 dark:text-purple-300";
  }
  if (key === "stashed" || key === "ready") {
    return "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300";
  }
  return "bg-muted text-muted-foreground";
}

interface ReelsFieldProps {
  /** Everything selectable, including the task's own reels */
  options: BoardReelRef[];
  selectedIds: string[];
  onChange: (reelIds: string[]) => void;
  disabled?: boolean;
}

/** Tag a task with the client's reels. */
export function ReelsField({
  options,
  selectedIds,
  onChange,
  disabled,
}: ReelsFieldProps) {
  const items = useMemo<TagItem[]>(
    () =>
      options.map((reel) => {
        const date = reel.shootDate ? formatShootDate(reel.shootDate) : null;
        return {
          id: reel.id,
          title: reel.title,
          meta: date ? `Shoot ${date}` : null,
          searchText: `${date ?? ""} ${reel.status ?? ""}`,
          badge: reel.status
            ? { label: reel.status, className: reelStatusClass(reel.status) }
            : null,
        };
      }),
    [options],
  );

  return (
    <TagPicker
      id="task-reels"
      items={items}
      selectedIds={selectedIds}
      onChange={onChange}
      disabled={disabled}
      Icon={Clapperboard}
      noun="reel"
      emptyText="No reels for this client yet"
    />
  );
}

/** Options to pick from: the client's reels plus the task's own. */
export function mergeReelOptions(
  options: BoardReelRef[],
  own: BoardReelRef[],
): BoardReelRef[] {
  const byId = new Map<string, BoardReelRef>();
  for (const reel of options) byId.set(reel.id, reel);
  for (const reel of own) if (!byId.has(reel.id)) byId.set(reel.id, reel);
  return [...byId.values()];
}
