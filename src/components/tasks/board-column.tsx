"use client";

import { memo, useEffect, useRef, useState } from "react";
import { useDroppable } from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CircleCheck, GripVertical, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { ColumnMenu } from "./column-menu";
import { columnColor } from "./column-colors";
import type { UiColumn, UiTask } from "./board-types";
import { SortableTaskCard } from "./task-card";

const SORT_TRANSITION = {
  duration: 150,
  easing: "cubic-bezier(0.2, 0, 0, 1)",
};

/** DnD id of a column's own sortable, distinct from its task lane id */
export const columnSortId = (columnId: string) => `col:${columnId}`;

interface BoardColumnProps {
  column: UiColumn;
  /** Cards to render, already filtered and in drag-preview order */
  tasks: UiTask[];
  /** Cards matching the filters (independent of any drag preview) */
  visibleCount: number;
  totalCount: number;
  canManage: boolean;
  /** A past week: no adding, moving or column changes */
  readOnly: boolean;
  /** Monday of the week on screen; older creation weeks show "Carried over" */
  weekStart: string;
  canDelete: boolean;
  isFirst: boolean;
  isDropTarget: boolean;
  selectedTaskId: string | null;
  highlightId: string | null;
  freshKeys: ReadonlySet<string>;
  leavingIds: ReadonlySet<string>;
  reduced: boolean;
  /** Open the create panel with this column pre-selected */
  onAddTask: (columnId: string) => void;
  onOpenTask: (taskId: string) => void;
  onRename: (columnId: string, name: string) => Promise<boolean>;
  onRecolor: (columnId: string, color: string) => void;
  onToggleDone: (columnId: string, isDone: boolean) => void;
  onRequestDelete: (columnId: string) => void;
}

function BoardColumnImpl({
  column,
  tasks,
  visibleCount,
  totalCount,
  canManage,
  readOnly,
  weekStart,
  canDelete,
  isFirst,
  isDropTarget,
  selectedTaskId,
  highlightId,
  freshKeys,
  leavingIds,
  reduced,
  onAddTask,
  onOpenTask,
  onRename,
  onRecolor,
  onToggleDone,
  onRequestDelete,
}: BoardColumnProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: columnSortId(column.id),
    data: { type: "column" },
    disabled: !canManage,
    transition: reduced ? null : SORT_TRANSITION,
  });
  const { setNodeRef: setLaneRef } = useDroppable({
    id: column.id,
    data: { type: "lane" },
  });

  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState(column.name);
  const renameRef = useRef<HTMLInputElement>(null);
  const color = columnColor(column.color);
  const filtered = visibleCount !== totalCount;

  useEffect(() => {
    if (renaming) {
      renameRef.current?.focus();
      renameRef.current?.select();
    }
  }, [renaming]);

  const startRename = () => {
    setDraftName(column.name);
    setRenaming(true);
  };

  const commitRename = async () => {
    const next = draftName.trim();
    setRenaming(false);
    if (next && next !== column.name) await onRename(column.id, next);
  };

  const fresh = freshKeys.has(column.id);
  const count = filtered ? `${visibleCount}/${totalCount}` : `${totalCount}`;

  return (
    <section
      ref={setNodeRef}
      data-column-id={column.id}
      aria-label={`${column.name}, ${totalCount} ${totalCount === 1 ? "task" : "tasks"}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "h-full w-80 min-w-[300px] max-w-[340px] shrink-0 basis-80",
        isDragging && "relative z-20",
      )}
    >
      <div
        className={cn(
          "relative flex h-full flex-col overflow-hidden rounded-[14px] border border-border/70 bg-muted/40 transition-[background-color,box-shadow] duration-100 ease-out",
          isDropTarget && "bg-primary/5",
          isDragging && "bg-muted shadow-lg shadow-black/10",
          fresh &&
            "animate-in fade-in-0 slide-in-from-bottom-1 duration-150 ease-out motion-reduce:animate-none",
        )}
      >
        <span
          aria-hidden
          className="absolute inset-x-0 top-0 h-0.5"
          style={{ backgroundColor: color }}
        />
        <header className="flex h-12 shrink-0 items-center gap-1 pt-0.5 pr-1 pl-1">
          {canManage ? (
            <button
              type="button"
              ref={setActivatorNodeRef}
              {...attributes}
              {...listeners}
              aria-label={`Reorder ${column.name} column`}
              className="flex h-8 w-5 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground/60 outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/60 active:cursor-grabbing"
            >
              <GripVertical className="size-4" aria-hidden />
            </button>
          ) : (
            <span className="w-1.5" aria-hidden />
          )}
          <span
            aria-hidden
            className="size-2.5 shrink-0 rounded-full"
            style={{ backgroundColor: color }}
          />
          {renaming ? (
            <Input
              ref={renameRef}
              value={draftName}
              maxLength={40}
              aria-label={`Rename ${column.name} column`}
              className="h-8 min-w-0 flex-1 bg-card px-1.5 text-sm font-semibold md:text-sm dark:bg-card"
              onChange={(event) => setDraftName(event.target.value)}
              onBlur={() => void commitRename()}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === "Enter") {
                  event.preventDefault();
                  event.currentTarget.blur();
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  setDraftName(column.name);
                  setRenaming(false);
                }
              }}
            />
          ) : (
            <h3 className="min-w-0 truncate pl-0.5 text-sm font-semibold text-foreground">
              {column.name}
            </h3>
          )}
          {column.isDone && !renaming ? (
            <CircleCheck
              className="size-3.5 shrink-0"
              style={{ color }}
              aria-label="Completed lane"
            />
          ) : null}
          {!renaming ? (
            <span
              className={cn(
                "shrink-0 rounded-full bg-muted px-1.5 text-xs leading-5 font-medium text-muted-foreground tabular-nums",
                filtered && "bg-primary/15 text-foreground",
              )}
              aria-hidden
            >
              {count}
            </span>
          ) : null}
          <span className="flex-1" />
          {readOnly ? null : (
            <Button
              variant="ghost"
              size="icon-sm"
              className="text-muted-foreground"
              aria-label={`Add task to ${column.name}`}
              onClick={() => onAddTask(column.id)}
            >
              <Plus className="size-4" />
            </Button>
          )}
          {canManage ? (
            <ColumnMenu
              column={column}
              canDelete={canDelete}
              onRename={startRename}
              onColor={(next) => onRecolor(column.id, next)}
              onToggleDone={(isDone) => onToggleDone(column.id, isDone)}
              onDelete={() => onRequestDelete(column.id)}
            />
          ) : null}
        </header>

        <div
          ref={setLaneRef}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2.5 pt-2.5 pb-2.5"
        >
          <SortableContext
            items={tasks.map((t) => t.id)}
            strategy={verticalListSortingStrategy}
          >
            <div className="flex flex-col gap-2.5">
              {tasks.map((task) => (
                <SortableTaskCard
                  key={task._key ?? task.id}
                  task={task}
                  inDoneLane={column.isDone}
                  selected={task.id === selectedTaskId}
                  carried={task.createdWeekStart < weekStart}
                  readOnly={readOnly}
                  fresh={freshKeys.has(task._key ?? task.id)}
                  leaving={leavingIds.has(task.id)}
                  highlighted={task.id === highlightId}
                  reduced={reduced}
                  onOpen={onOpenTask}
                />
              ))}
            </div>
          </SortableContext>
          {tasks.length === 0 ? (
            <div className="flex h-[4.5rem] items-center justify-center rounded-[10px] border border-dashed border-border text-sm text-muted-foreground">
              {totalCount > 0 ? (
                "No matching tasks"
              ) : isFirst && canManage && !readOnly ? (
                <button
                  type="button"
                  className="rounded px-1 underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60"
                  onClick={() => onAddTask(column.id)}
                >
                  Add a task
                </button>
              ) : (
                "No tasks"
              )}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

export const BoardColumn = memo(BoardColumnImpl);
