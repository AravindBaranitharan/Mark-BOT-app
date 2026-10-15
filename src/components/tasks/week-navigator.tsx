"use client";

import { Check, ChevronLeft, ChevronRight, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { BoardPastWeek, BoardWeekDTO } from "@/lib/board/types";

function parseDay(key: string): Date {
  return new Date(`${key}T00:00:00.000Z`);
}

const dayMonth = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const dayMonthYear = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

/** "12 Oct – 18 Oct" (the year appears when the week isn't in this year) */
export function formatWeekRange(start: string, end: string): string {
  const s = parseDay(start);
  const e = parseDay(end);
  const thisYear = new Date().getFullYear();
  const withYear = s.getUTCFullYear() !== thisYear || e.getUTCFullYear() !== thisYear;
  const fmt = withYear ? dayMonthYear : dayMonth;
  return `${fmt.format(s)} – ${fmt.format(e)}`;
}

/** A week's Sunday from its Monday key */
function endOf(start: string): string {
  const d = parseDay(start);
  d.setUTCDate(d.getUTCDate() + 6);
  return d.toISOString().slice(0, 10);
}

interface WeekNavigatorProps {
  week: BoardWeekDTO;
  /** Earlier weeks that have tasks, newest first */
  pastWeeks: BoardPastWeek[];
  busy: boolean;
  /** A past week's Monday, or null for the current week */
  onSelect: (start: string | null) => void;
}

export function WeekNavigator({
  week,
  pastWeeks,
  busy,
  onSelect,
}: WeekNavigatorProps) {
  // Nearest older week that has tasks
  const older = pastWeeks.find((w) => w.start < week.start) ?? null;
  // Nearest newer week with tasks, else the current week (null target)
  const newerPast = [...pastWeeks].reverse().find((w) => w.start > week.start);
  const hasNewer = !week.isCurrent;
  const range = formatWeekRange(week.start, week.end);

  return (
    <div className="flex shrink-0 items-center gap-1" role="group" aria-label="Week">
      <Button
        variant="outline"
        size="icon"
        aria-label="Previous week with tasks"
        disabled={!older || busy}
        onClick={() => older && onSelect(older.start)}
      >
        <ChevronLeft />
      </Button>

      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" className="h-9 gap-1.5 px-3" aria-label={`Week ${range}. Choose a week`}>
            <span className="font-medium tabular-nums">{range}</span>
            {week.isCurrent ? (
              <span className="hidden text-xs font-normal text-muted-foreground sm:inline">
                · This week
              </span>
            ) : null}
            <ChevronDown className="size-4 opacity-50" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-80 w-64">
          <DropdownMenuItem
            onSelect={() => onSelect(null)}
            className={cn(week.isCurrent && "font-medium")}
          >
            <Check className={cn(week.isCurrent ? "opacity-100" : "opacity-0")} />
            This week
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">
            Earlier weeks
          </DropdownMenuLabel>
          {pastWeeks.length === 0 ? (
            <DropdownMenuItem disabled>No earlier weeks yet</DropdownMenuItem>
          ) : (
            pastWeeks.map((past) => {
              const selected = !week.isCurrent && past.start === week.start;
              return (
                <DropdownMenuItem
                  key={past.start}
                  onSelect={() => onSelect(past.start)}
                >
                  <Check className={cn(selected ? "opacity-100" : "opacity-0")} />
                  <span className="min-w-0 flex-1 truncate tabular-nums">
                    {formatWeekRange(past.start, endOf(past.start))}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {past.taskCount} {past.taskCount === 1 ? "task" : "tasks"}
                  </span>
                </DropdownMenuItem>
              );
            })
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      <Button
        variant="outline"
        size="icon"
        aria-label={newerPast ? "Next week with tasks" : "This week"}
        disabled={!hasNewer || busy}
        onClick={() => onSelect(newerPast ? newerPast.start : null)}
      >
        <ChevronRight />
      </Button>

      {week.isCurrent ? null : (
        <Button
          variant="ghost"
          className="h-9 px-3"
          disabled={busy}
          onClick={() => onSelect(null)}
        >
          This week
        </Button>
      )}
    </div>
  );
}
