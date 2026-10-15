"use client";

import Link from "next/link";
import {
  AlertTriangle,
  CalendarDays,
  KanbanSquare,
  RefreshCw,
  SearchX,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

/** Placeholder lanes shown on first load and while switching client. */
export function BoardSkeleton() {
  const lanes = [3, 2, 3, 1];
  return (
    <div
      className="flex h-full min-h-0 gap-2 overflow-hidden"
      role="status"
      aria-label="Loading board"
    >
      {lanes.map((cards, lane) => (
        <div
          key={lane}
          className="hidden h-full w-80 min-w-[300px] max-w-[340px] shrink-0 basis-80 flex-col overflow-hidden rounded-[14px] border border-border/70 bg-muted/40 first:flex sm:flex"
        >
          <div className="flex h-12 items-center gap-2 px-3.5">
            <Skeleton className="size-2 rounded-full motion-reduce:animate-none" />
            <Skeleton className="h-4 w-24 motion-reduce:animate-none" />
            <Skeleton className="h-4 w-6 rounded-full motion-reduce:animate-none" />
          </div>
          <div className="flex flex-col gap-2.5 px-2.5 pt-2.5">
            {Array.from({ length: cards }, (_, i) => (
              <div
                key={i}
                className="rounded-[10px] border border-border bg-card py-3 pr-3 pl-3.5"
              >
                <Skeleton className="h-4 w-11/12 motion-reduce:animate-none" />
                <Skeleton className="mt-2 h-4 w-2/3 motion-reduce:animate-none" />
                <div className="mt-2.5 flex items-center justify-between">
                  <Skeleton className="h-3.5 w-16 motion-reduce:animate-none" />
                  <Skeleton className="size-7 rounded-full motion-reduce:animate-none" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

interface ErrorStateProps {
  title: string;
  message: string;
  onRetry: () => void;
}

export function ErrorState({ title, message, onRetry }: ErrorStateProps) {
  return (
    <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-3 rounded-[14px] border border-dashed border-border px-6 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <AlertTriangle className="size-5" aria-hidden />
      </span>
      <div className="max-w-sm space-y-1">
        <h2 className="text-sm font-semibold">{title}</h2>
        <p role="alert" className="text-sm text-muted-foreground">
          {message}
        </p>
      </div>
      <Button variant="outline" size="sm" onClick={onRetry}>
        <RefreshCw /> Retry
      </Button>
    </div>
  );
}

export function NoClientsState({ teamNames }: { teamNames: string[] }) {
  const hasTeams = teamNames.length > 0;
  return (
    <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-3 rounded-[14px] border border-dashed border-border px-6 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <KanbanSquare className="size-5" aria-hidden />
      </span>
      <div className="max-w-sm space-y-1">
        <h2 className="text-sm font-semibold">
          {hasTeams
            ? `${teamNames.join(" and ")} ${teamNames.length === 1 ? "doesn’t" : "don’t"} have any clients yet`
            : "You’re not assigned to any client yet"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {hasTeams
            ? "Clients assigned to your team appear here as boards."
            : "Task boards are organised per client. A Director or Project Manager can add you to a team, and its clients’ boards will show up here."}
        </p>
      </div>
      {hasTeams ? (
        <Button asChild variant="outline" size="sm">
          <Link href="/teams">Open Teams</Link>
        </Button>
      ) : null}
    </div>
  );
}

/** Calm notice above a past week's board. */
export function PastWeekBanner({
  range,
  onBack,
}: {
  range: string;
  onBack: () => void;
}) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-[10px] border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground"
    >
      <CalendarDays className="size-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1">
        <span className="font-medium text-foreground">Viewing {range}.</span>{" "}
        This week’s finished work is shown; unfinished tasks carry over to the
        current week.
      </p>
      <Button variant="outline" size="sm" className="h-8" onClick={onBack}>
        Back to this week
      </Button>
    </div>
  );
}

export function EmptyWeekState() {
  return (
    <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2 rounded-[14px] border border-dashed border-border px-6 text-center">
      <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <CalendarDays className="size-5" aria-hidden />
      </span>
      <p className="text-sm font-semibold">Nothing was finished this week.</p>
      <p className="max-w-sm text-sm text-muted-foreground">
        Tasks that weren’t finished carried over to the current week.
      </p>
    </div>
  );
}

export function NoResultsNotice({ onClear }: { onClear: () => void }) {
  return (
    <div className="flex items-center gap-2 rounded-[10px] border border-dashed border-border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
      <SearchX className="size-4 shrink-0" aria-hidden />
      <span>No tasks match your filters.</span>
      <Button
        variant="link"
        size="sm"
        className="h-auto p-0 text-sm text-foreground"
        onClick={onClear}
      >
        Clear filters
      </Button>
    </div>
  );
}
