"use client";

import { memo, useEffect, useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowRightFromLine,
  CalendarClock,
  CalendarX2,
  Camera,
  CircleCheck,
  Clapperboard,
  FileText,
  MessageSquare,
} from "lucide-react";
import { format } from "date-fns";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { AssigneeAvatar } from "./assignee-avatar";
import type { UiTask } from "./board-types";
import { getDueInfo, type DueTone } from "./dates";
import { PRIORITY_META } from "./priority";
import { formatShootDate, isInactiveShoot } from "./shoot-utils";
import { CARD_DESCRIPTION_MAX_WORDS, truncateWords } from "./text-utils";
import { topicMonthLabel } from "./topics-field";

const SORT_TRANSITION = {
  duration: 150,
  easing: "cubic-bezier(0.2, 0, 0, 1)",
};

const DUE_TONE: Record<DueTone, string> = {
  normal: "text-muted-foreground",
  soon: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  overdue: "bg-red-500/10 text-red-700 dark:text-red-300",
};

interface TaskCardBodyProps {
  task: UiTask;
  inDoneLane: boolean;
  /** Created in an earlier week and carried into this one */
  carried?: boolean;
  className?: string;
}

/** Visual card, shared by the in-list card and the drag overlay. */
export function TaskCardBody({
  task,
  inDoneLane,
  carried,
  className,
}: TaskCardBodyProps) {
  const priority = PRIORITY_META[task.priority];
  const PriorityIcon = priority.Icon;
  const due = task.dueDate ? getDueInfo(task.dueDate, inDoneLane) : null;
  const shoots = task.shoots ?? [];
  const firstShoot = shoots[0];
  const reels = task.reels ?? [];
  const firstReel = reels[0];
  const topics = task.topics ?? [];
  const firstTopic = topics[0];
  const comments = task.commentCount ?? 0;
  const descriptionPreview = task.description
    ? truncateWords(task.description, CARD_DESCRIPTION_MAX_WORDS)
    : "";

  return (
    <div
      className={cn(
        "relative w-full rounded-[10px] border border-border bg-card py-3 pr-3 pl-3.5 text-left shadow-[0_1px_0_0_rgb(0_0_0/0.03)]",
        task._pending && "opacity-70",
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          "absolute inset-y-0 left-0 w-[3px] rounded-l-[inherit]",
          priority.edge,
          inDoneLane && "opacity-40",
        )}
      />
      {carried ? (
        <Tooltip delayDuration={400}>
          <TooltipTrigger asChild>
            <span className="mb-1.5 inline-flex items-center gap-1 rounded bg-muted px-1.5 py-px text-xs leading-5 text-muted-foreground">
              <ArrowRightFromLine className="size-3.5" aria-hidden />
              Carried over
            </span>
          </TooltipTrigger>
          <TooltipContent side="top">
            Created {format(new Date(task.createdAt), "d MMM yyyy")}
          </TooltipContent>
        </Tooltip>
      ) : null}
      <p
        className={cn(
          "line-clamp-2 text-sm leading-[1.4] font-medium break-words",
          inDoneLane ? "text-foreground/60" : "text-foreground",
        )}
      >
        {task.title}
      </p>
      {descriptionPreview ? (
        // 20-word preview; line-clamp is a safety net for one huge unbroken word
        <p
          className={cn(
            "mt-1 line-clamp-3 text-[13px] leading-[1.45] [overflow-wrap:anywhere]",
            inDoneLane ? "text-muted-foreground/70" : "text-muted-foreground",
          )}
        >
          {descriptionPreview}
        </p>
      ) : null}
      <div className="mt-2.5 flex min-h-7 items-center gap-2 text-xs text-muted-foreground">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span
            className={cn(
              "inline-flex shrink-0 items-center",
              priority.text,
              inDoneLane && "opacity-60",
            )}
            title={`${priority.label} priority`}
          >
            <PriorityIcon className="size-4" aria-hidden />
            <span className="sr-only">Priority: {priority.label}</span>
          </span>
          {due ? (
            <span
              className={cn(
                "inline-flex shrink-0 items-center gap-1 rounded px-1 py-px leading-5",
                DUE_TONE[due.tone],
              )}
              title={due.description}
            >
              {due.tone === "overdue" ? (
                <CalendarX2 className="size-3.5" aria-hidden />
              ) : (
                <CalendarClock className="size-3.5" aria-hidden />
              )}
              {due.label}
              <span className="sr-only"> ({due.description})</span>
            </span>
          ) : null}
          {comments > 0 ? (
            <span
              className="inline-flex shrink-0 items-center gap-1 tabular-nums"
              title={`${comments} ${comments === 1 ? "comment" : "comments"}`}
            >
              <MessageSquare className="size-3.5" aria-hidden />
              {comments}
              <span className="sr-only">
                {comments === 1 ? "comment" : "comments"}
              </span>
            </span>
          ) : null}
          {firstShoot ? (
            <Tooltip delayDuration={400}>
              <TooltipTrigger asChild>
                <span
                  className={cn(
                    "inline-flex min-w-0 items-center gap-1 rounded bg-muted px-1.5 py-px leading-5",
                    isInactiveShoot(firstShoot) && "opacity-70",
                  )}
                >
                  <Camera className="size-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{firstShoot.title}</span>
                  {shoots.length > 1 ? (
                    <span className="shrink-0 font-medium tabular-nums">
                      +{shoots.length - 1}
                    </span>
                  ) : null}
                  <span className="sr-only">
                    {shoots.length === 1 ? "tagged shoot" : "tagged shoots"}
                  </span>
                </span>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-72">
                <ul className="space-y-0.5">
                  {shoots.map((shoot) => (
                    <li key={shoot.id}>
                      {shoot.title}
                      <span className="opacity-70">
                        {" "}
                        · {formatShootDate(shoot.date)}
                      </span>
                    </li>
                  ))}
                </ul>
              </TooltipContent>
            </Tooltip>
          ) : null}
          {firstTopic ? (
            <Tooltip delayDuration={400}>
              <TooltipTrigger asChild>
                <span className="inline-flex min-w-0 items-center gap-1 rounded bg-muted px-1.5 py-px leading-5">
                  <FileText className="size-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{firstTopic.title}</span>
                  {topics.length > 1 ? (
                    <span className="shrink-0 font-medium tabular-nums">
                      +{topics.length - 1}
                    </span>
                  ) : null}
                  <span className="sr-only">
                    {topics.length === 1 ? "tagged topic" : "tagged topics"}
                  </span>
                </span>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-72">
                <ul className="space-y-0.5">
                  {topics.map((topic) => (
                    <li key={topic.id}>
                      {topic.title}
                      <span className="opacity-70">
                        {" "}
                        · {topicMonthLabel(topic.month)}
                      </span>
                    </li>
                  ))}
                </ul>
              </TooltipContent>
            </Tooltip>
          ) : null}
          {firstReel ? (
            <Tooltip delayDuration={400}>
              <TooltipTrigger asChild>
                <span className="inline-flex min-w-0 items-center gap-1 rounded bg-muted px-1.5 py-px leading-5">
                  <Clapperboard className="size-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{firstReel.title}</span>
                  {reels.length > 1 ? (
                    <span className="shrink-0 font-medium tabular-nums">
                      +{reels.length - 1}
                    </span>
                  ) : null}
                  <span className="sr-only">
                    {reels.length === 1 ? "tagged reel" : "tagged reels"}
                  </span>
                </span>
              </TooltipTrigger>
              <TooltipContent side="bottom" className="max-w-72">
                <ul className="space-y-0.5">
                  {reels.map((reel) => (
                    <li key={reel.id}>
                      {reel.title}
                      {reel.status ? (
                        <span className="opacity-70"> · {reel.status}</span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </TooltipContent>
            </Tooltip>
          ) : null}
        </div>
        {inDoneLane ? (
          <span className="inline-flex shrink-0" title="Completed">
            <CircleCheck className="size-4 opacity-70" aria-hidden />
            <span className="sr-only">Completed</span>
          </span>
        ) : null}
        <AssigneeAvatar user={task.assignee} />
      </div>
    </div>
  );
}

/** Lifted copy shown inside <DragOverlay>. */
export function TaskCardOverlay({
  task,
  inDoneLane,
  carried,
}: {
  task: UiTask;
  inDoneLane: boolean;
  carried?: boolean;
}) {
  const [lifted, setLifted] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setLifted(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <TaskCardBody
      task={task}
      inDoneLane={inDoneLane}
      carried={carried}
      className={cn(
        "cursor-grabbing border-primary/40 transition-[transform,box-shadow] duration-100 ease-out motion-reduce:scale-100 motion-reduce:transition-none",
        lifted
          ? "scale-[1.02] shadow-lg shadow-black/15"
          : "scale-100 shadow-sm",
      )}
    />
  );
}

interface SortableTaskCardProps {
  task: UiTask;
  inDoneLane: boolean;
  selected: boolean;
  carried: boolean;
  /** The whole board is view-only (a past week) */
  readOnly: boolean;
  fresh: boolean;
  leaving: boolean;
  /** Briefly ringed after the task was just created */
  highlighted: boolean;
  reduced: boolean;
  onOpen: (taskId: string) => void;
}

function SortableTaskCardImpl({
  task,
  inDoneLane,
  selected,
  carried,
  readOnly,
  fresh,
  leaving,
  highlighted,
  reduced,
  onOpen,
}: SortableTaskCardProps) {
  // Past weeks and finished locked tasks can be opened but never moved
  const frozen = readOnly || task.locked === true;
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
    active,
  } = useSortable({
    id: task.id,
    data: { type: "task" },
    disabled: task._pending || frozen,
    transition: reduced ? null : SORT_TRANSITION,
  });

  const priority = PRIORITY_META[task.priority];
  const label = [
    task.title,
    task.description
      ? truncateWords(task.description, CARD_DESCRIPTION_MAX_WORDS)
      : null,
    `${priority.label} priority`,
    task.assignee ? `assigned to ${task.assignee.name}` : "unassigned",
    task.commentCount > 0
      ? `${task.commentCount} ${task.commentCount === 1 ? "comment" : "comments"}`
      : null,
    (task.shoots ?? []).length > 0
      ? `tagged to ${(task.shoots ?? []).map((sh) => sh.title).join(", ")}`
      : null,
    (task.reels ?? []).length > 0
      ? `reels ${(task.reels ?? []).map((r) => r.title).join(", ")}`
      : null,
    (task.topics ?? []).length > 0
      ? `topics ${(task.topics ?? []).map((t) => t.title).join(", ")}`
      : null,
    carried ? "carried over from an earlier week" : null,
    inDoneLane ? "completed" : null,
  ]
    .filter(Boolean)
    .join(", ");

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!frozen) listeners?.onKeyDown?.(event);
    // Space lifts the card (dnd-kit); Enter opens it. Never while dragging.
    if (
      event.key === "Enter" &&
      !active &&
      !task._pending &&
      event.target === event.currentTarget
    ) {
      event.preventDefault();
      onOpen(task.id);
    }
  };

  return (
    <div
      ref={setNodeRef}
      data-task-id={task.id}
      style={{
        transform: CSS.Translate.toString(transform),
        transition,
      }}
      {...attributes}
      {...(frozen
        ? { "aria-roledescription": undefined, "aria-describedby": undefined }
        : listeners)}
      onKeyDown={handleKeyDown}
      onClick={() => {
        if (!isDragging && !task._pending) onOpen(task.id);
      }}
      aria-label={label}
      aria-busy={task._pending || undefined}
      className={cn(
        "group/card relative cursor-pointer rounded-[10px] outline-none select-none focus-visible:ring-[3px] focus-visible:ring-ring/60 touch-manipulation",
        task._pending && "cursor-progress",
        "transition-shadow duration-200 motion-reduce:transition-none",
        highlighted && "ring-2 ring-primary/80",
      )}
    >
      {isDragging ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 -top-[6px] z-10 h-0.5 rounded-full bg-primary"
        />
      ) : null}
      <div
        className={cn(
          fresh && "animate-in fade-in-0 slide-in-from-bottom-1 duration-150 ease-out motion-reduce:animate-none",
          leaving &&
            "translate-y-0.5 opacity-0 transition-[opacity,transform] duration-100 ease-out motion-reduce:transition-none",
        )}
      >
        <TaskCardBody
          task={task}
          inDoneLane={inDoneLane}
          carried={carried}
          className={cn(
            "transition-[border-color,background-color] duration-100 group-hover/card:border-foreground/25",
            selected && "border-primary/70",
            isDragging && "border-dashed border-primary/50 opacity-40",
          )}
        />
      </div>
    </div>
  );
}

export const SortableTaskCard = memo(SortableTaskCardImpl);
