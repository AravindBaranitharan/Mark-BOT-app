"use client";

import { useMemo } from "react";
import { Camera } from "lucide-react";
import type { BoardShootRef } from "@/lib/board/types";
import { formatShootDate, isInactiveShoot } from "./shoot-utils";
import { TagPicker, type TagItem } from "./tag-picker";

interface ShootsFieldProps {
  /** Everything selectable, including the task's own shoots */
  options: BoardShootRef[];
  selectedIds: string[];
  onChange: (shootIds: string[]) => void;
  disabled?: boolean;
}

/** Tag a task with the client's shoots. */
export function ShootsField({
  options,
  selectedIds,
  onChange,
  disabled,
}: ShootsFieldProps) {
  const items = useMemo<TagItem[]>(
    () =>
      options.map((shoot) => {
        const date = formatShootDate(shoot.date);
        return {
          id: shoot.id,
          title: shoot.title,
          meta: date,
          searchText: date,
          badge: { label: shoot.status },
          inactive: isInactiveShoot(shoot),
        };
      }),
    [options],
  );

  return (
    <TagPicker
      id="task-shoots"
      items={items}
      selectedIds={selectedIds}
      onChange={onChange}
      disabled={disabled}
      Icon={Camera}
      noun="shoot"
      emptyText="No shoots for this client yet"
    />
  );
}
