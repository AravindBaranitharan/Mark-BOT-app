"use client";

import { Check, Search, User, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { BoardUser } from "@/lib/board/types";
import { UnassignedAvatar, UserAvatar } from "./assignee-avatar";
import {
  EMPTY_FILTERS,
  UNASSIGNED_FILTER,
  hasActiveFilters,
  type BoardFilters,
} from "./board-types";

interface BoardFiltersProps {
  filters: BoardFilters;
  onChange: (filters: BoardFilters) => void;
  users: BoardUser[];
  visibleTasks: number;
  totalTasks: number;
}

export function BoardFiltersBar({
  filters,
  onChange,
  users,
  visibleTasks,
  totalTasks,
}: BoardFiltersProps) {
  const active = hasActiveFilters(filters);
  const selectedUser = users.find((u) => u.id === filters.assignee) ?? null;

  const assigneeLabel =
    filters.assignee === UNASSIGNED_FILTER
      ? "Unassigned"
      : (selectedUser?.name ?? "Assignee");

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <input
          type="search"
          value={filters.query}
          onChange={(event) => onChange({ ...filters, query: event.target.value })}
          placeholder="Search this board"
          aria-label="Search tasks on this board"
          className="h-9 w-48 rounded-md border border-input bg-transparent pr-7 pl-8 text-sm shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 sm:w-56 dark:bg-input/30 [&::-webkit-search-cancel-button]:appearance-none"
        />
        {filters.query ? (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => onChange({ ...filters, query: "" })}
            className="absolute top-1/2 right-1 flex size-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/60"
          >
            <X className="size-3.5" />
          </button>
        ) : null}
      </div>

      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-pressed={filters.mine}
        onClick={() => onChange({ ...filters, mine: !filters.mine })}
        className={cn(
          "h-9 gap-1.5 px-3 text-sm",
          filters.mine && "border-primary/60 bg-primary/15 hover:bg-primary/20",
        )}
      >
        <User className="size-3.5" aria-hidden />
        Assigned to me
      </Button>

      {users.length > 0 ? (
        <Popover>
          <PopoverTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Filter by assignee: ${assigneeLabel}`}
              className={cn(
                "h-9 max-w-48 gap-1.5 px-3 text-sm",
                filters.assignee &&
                  "border-primary/60 bg-primary/15 hover:bg-primary/20",
              )}
            >
              {selectedUser ? (
                <UserAvatar user={selectedUser} className="size-4" />
              ) : filters.assignee === UNASSIGNED_FILTER ? (
                <UnassignedAvatar className="size-4" />
              ) : (
                <Users className="size-3.5" aria-hidden />
              )}
              <span className="truncate">{assigneeLabel}</span>
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-60 p-1">
            <div role="group" aria-label="Filter by assignee" className="max-h-72 overflow-y-auto">
              <AssigneeOption
                selected={filters.assignee === null}
                onClick={() => onChange({ ...filters, assignee: null })}
                label="Everyone"
                icon={<Users className="size-4 text-muted-foreground" aria-hidden />}
              />
              <AssigneeOption
                selected={filters.assignee === UNASSIGNED_FILTER}
                onClick={() =>
                  onChange({ ...filters, assignee: UNASSIGNED_FILTER })
                }
                label="Unassigned"
                icon={<UnassignedAvatar />}
              />
              {users.map((user) => (
                <AssigneeOption
                  key={user.id}
                  selected={filters.assignee === user.id}
                  onClick={() => onChange({ ...filters, assignee: user.id })}
                  label={user.name}
                  icon={<UserAvatar user={user} />}
                />
              ))}
            </div>
          </PopoverContent>
        </Popover>
      ) : null}

      {active ? (
        <>
          <span className="text-xs text-muted-foreground tabular-nums" aria-live="polite">
            {visibleTasks} of {totalTasks} {totalTasks === 1 ? "task" : "tasks"}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-9 px-2.5 text-sm text-muted-foreground"
            onClick={() => onChange(EMPTY_FILTERS)}
          >
            Clear filters
          </Button>
        </>
      ) : null}
    </div>
  );
}

function AssigneeOption({
  selected,
  onClick,
  label,
  icon,
}: {
  selected: boolean;
  onClick: () => void;
  label: string;
  icon: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:bg-accent"
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {selected ? <Check className="size-4 shrink-0" aria-hidden /> : null}
    </button>
  );
}
