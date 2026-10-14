"use client";

import { useState } from "react";
import { format } from "date-fns";
import { CalendarDays, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { BoardPriority, BoardUser } from "@/lib/board/types";
import { UnassignedAvatar, UserAvatar } from "./assignee-avatar";
import type { UiBoard } from "./board-types";
import { columnColor } from "./column-colors";
import { dateToDueIso, getDueInfo } from "./dates";
import { PRIORITY_META, PRIORITY_ORDER } from "./priority";

const TRIGGER =
  "h-9 data-[size=sm]:h-9 w-full border-transparent bg-transparent px-2 text-sm shadow-none hover:bg-muted/70 data-[state=open]:bg-muted/70 dark:bg-transparent dark:hover:bg-muted/70";

export function FieldRow({
  label,
  htmlFor,
  top,
  children,
}: {
  label: string;
  htmlFor?: string;
  /** Align the label to the top (for controls that wrap onto several lines) */
  top?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "grid min-h-9 grid-cols-[96px_minmax(0,1fr)] gap-2",
        top ? "items-start" : "items-center",
      )}
    >
      <label
        htmlFor={htmlFor}
        className={cn("text-xs font-medium text-muted-foreground", top && "pt-2.5")}
      >
        {label}
      </label>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function StatusField({
  board,
  value,
  onChange,
  disabled,
}: {
  board: UiBoard;
  value: string;
  onChange: (columnId: string) => void;
  disabled?: boolean;
}) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id="task-status" size="sm" className={TRIGGER}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {board.columns.map((column) => (
          <SelectItem key={column.id} value={column.id}>
            <span
              aria-hidden
              className="size-2 rounded-full"
              style={{ backgroundColor: columnColor(column.color) }}
            />
            {column.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function PriorityField({
  value,
  onChange,
  disabled,
}: {
  value: BoardPriority;
  onChange: (priority: BoardPriority) => void;
  disabled?: boolean;
}) {
  return (
    <Select
      value={value}
      onValueChange={(v) => onChange(v as BoardPriority)}
      disabled={disabled}
    >
      <SelectTrigger id="task-priority" size="sm" className={TRIGGER}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {PRIORITY_ORDER.map((priority) => {
          const meta = PRIORITY_META[priority];
          return (
            <SelectItem key={priority} value={priority}>
              <meta.Icon className={cn("size-4", meta.text)} aria-hidden />
              {meta.label}
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}

const NONE = "__none__";

/**
 * Leads can pick anyone assignable. Everyone else sees only "Unassigned" and
 * "Me", and a task held by a colleague is shown read-only (the API would
 * refuse the change anyway).
 */
export function AssigneeField({
  board,
  current,
  me,
  onChange,
  disabled,
}: {
  board: UiBoard;
  /** Who holds the task now (null = unassigned) */
  current: BoardUser | null;
  me: BoardUser | null;
  onChange: (assigneeId: string | null) => void;
  /** View-only (past weeks, finished locked tasks) */
  disabled?: boolean;
}) {
  const { canReassign } = board.permissions;

  if (disabled) {
    return (
      <div className="flex h-9 items-center gap-2 px-2 text-sm">
        {current ? (
          <>
            <UserAvatar user={current} className="size-5" />
            <span className="truncate">{current.name}</span>
          </>
        ) : (
          <>
            <UnassignedAvatar className="size-5" />
            <span className="text-muted-foreground">Unassigned</span>
          </>
        )}
      </div>
    );
  }

  if (!canReassign && current && current.id !== board.currentUserId) {
    return (
      <div
        className="flex h-9 items-center gap-2 px-2 text-sm"
        title="Only a Team Lead can reassign this task"
      >
        <UserAvatar user={current} className="size-5" />
        <span className="truncate">{current.name}</span>
      </div>
    );
  }

  let options: BoardUser[];
  if (canReassign) {
    options = [...board.assignableUsers];
    if (current && !options.some((u) => u.id === current.id)) {
      options.unshift(current);
    }
  } else {
    const self =
      board.assignableUsers.find((u) => u.id === board.currentUserId) ?? me;
    options = self ? [self] : [];
  }

  return (
    <Select
      value={current?.id ?? NONE}
      onValueChange={(v) => onChange(v === NONE ? null : v)}
    >
      <SelectTrigger id="task-assignee" size="sm" className={TRIGGER}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>
          <UnassignedAvatar className="size-5" />
          Unassigned
        </SelectItem>
        {options.map((user) => (
          <SelectItem key={user.id} value={user.id}>
            <UserAvatar user={user} className="size-5" />
            {canReassign ? user.name : "Me"}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function DueDateField({
  value,
  inDoneLane,
  onChange,
  disabled,
}: {
  value: string | null;
  inDoneLane: boolean;
  onChange: (dueDate: string | null) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const date = value ? new Date(value) : undefined;
  const info = value ? getDueInfo(value, inDoneLane) : null;

  return (
    <div className="flex items-center gap-1">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id="task-due"
            variant="ghost"
            size="sm"
            disabled={disabled}
            className={cn(
              "h-9 min-w-0 flex-1 justify-start gap-2 px-2 text-sm font-normal hover:bg-muted/70",
              !date && "text-muted-foreground",
              info?.tone === "overdue" && "text-red-700 dark:text-red-300",
              info?.tone === "soon" && "text-amber-700 dark:text-amber-300",
            )}
          >
            <CalendarDays className="size-4 shrink-0" aria-hidden />
            <span className="truncate">
              {date ? format(date, "PPP") : "No due date"}
            </span>
            {info && info.tone !== "normal" ? (
              <span className="text-xs">
                {info.tone === "overdue" ? "(overdue)" : "(soon)"}
              </span>
            ) : null}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-0">
          <Calendar
            mode="single"
            selected={date}
            defaultMonth={date}
            onSelect={(next) => {
              if (next) {
                setOpen(false);
                onChange(dateToDueIso(next));
              }
            }}
          />
        </PopoverContent>
      </Popover>
      {date && !disabled ? (
        <Button
          variant="ghost"
          size="icon-sm"
          className="text-muted-foreground"
          aria-label="Clear due date"
          onClick={() => onChange(null)}
        >
          <X className="size-4" />
        </Button>
      ) : null}
    </div>
  );
}
