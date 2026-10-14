"use client";

import { useMemo } from "react";
import { FileText } from "lucide-react";
import type { BoardTopicRef } from "@/lib/board/types";
import { getTopicStatus } from "@/lib/client-topics/constants";
import { TagPicker, type TagItem } from "./tag-picker";

/** "2026-10" -> "October 2026" */
export function topicMonthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m) return month;
  return new Date(y, m - 1, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}

interface TopicsFieldProps {
  /** Everything selectable, including the task's own topics */
  options: BoardTopicRef[];
  selectedIds: string[];
  onChange: (topicIds: string[]) => void;
  disabled?: boolean;
}

/** Tag a task with the client's monthly topics. */
export function TopicsField({
  options,
  selectedIds,
  onChange,
  disabled,
}: TopicsFieldProps) {
  const items = useMemo<TagItem[]>(
    () =>
      options.map((topic) => {
        const month = topicMonthLabel(topic.month);
        const status = getTopicStatus(topic.status);
        return {
          id: topic.id,
          title: topic.title,
          meta: month,
          searchText: `${month} ${status.label}`,
          badge: { label: status.label, className: status.badge },
        };
      }),
    [options],
  );

  return (
    <TagPicker
      id="task-topics"
      items={items}
      selectedIds={selectedIds}
      onChange={onChange}
      disabled={disabled}
      Icon={FileText}
      noun="topic"
      emptyText="No topics for this client yet"
    />
  );
}

/** Options to pick from: the client's topics plus the task's own. */
export function mergeTopicOptions(
  options: BoardTopicRef[],
  own: BoardTopicRef[],
): BoardTopicRef[] {
  const byId = new Map<string, BoardTopicRef>();
  for (const topic of options) byId.set(topic.id, topic);
  for (const topic of own) if (!byId.has(topic.id)) byId.set(topic.id, topic);
  return [...byId.values()];
}
