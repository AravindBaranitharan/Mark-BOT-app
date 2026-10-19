"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ChevronLeft, ChevronRight } from "lucide-react";
import { logger } from "@/lib/logger";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatMonthKey, TOPIC_STATUSES } from "@/lib/client-topics/constants";
import { REEL_STAGES, REEL_STAGE_LABELS } from "@/lib/tracker/progress";
import type { ContentDashboardData } from "./types";

const toMonthKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

const shiftMonth = (key: string, delta: number) => {
  const [y, m] = key.split("-").map(Number);
  return toMonthKey(new Date(y, m - 1 + delta, 1));
};

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function ContentDashboard() {
  const [month, setMonth] = useState(() => toMonthKey(new Date()));
  const [data, setData] = useState<ContentDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/content-dashboard?month=${month}`);
      const json = await res.json().catch(() => ({}));
      if (id !== requestId.current) return; // a newer month was requested
      if (!res.ok || !json.success) throw new Error(json.error || "Couldn't load the dashboard");
      setData(json.data);
    } catch (err) {
      if (id !== requestId.current) return;
      logger.error("Failed to load content dashboard:", err);
      setError(err instanceof Error ? err.message : "Couldn't load the dashboard");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [month]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl dark:text-white">
            Content Dashboard
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Video progress across clients and editor workload for {formatMonthKey(month)}
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <Button
            variant="outline"
            size="sm"
            aria-label="Previous month"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-[130px] text-center text-sm font-medium">
            {formatMonthKey(month)}
          </span>
          <Button
            variant="outline"
            size="sm"
            aria-label="Next month"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {error ? (
        <div className="py-16 text-center text-muted-foreground">
          <p>{error}</p>
          <Button variant="outline" size="sm" className="mt-4" onClick={load}>
            Retry
          </Button>
        </div>
      ) : !data ? (
        <p className="py-16 text-center text-muted-foreground">Loading dashboard…</p>
      ) : (
        <div className={loading ? "space-y-6 opacity-60 transition-opacity" : "space-y-6"}>
          <BelowPace data={data} />
          <ClientProgress data={data} />
          <EditorWorkload data={data} />
        </div>
      )}
    </div>
  );
}

function BelowPace({ data }: { data: ContentDashboardData }) {
  const { belowPace, pace, totals } = data;
  const when =
    pace.state === "current"
      ? `day ${pace.dayOfMonth} of ${pace.daysInMonth}`
      : pace.state === "past"
        ? "the end of the month"
        : "";
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-500" />
          Clients below pace
          <Badge variant="secondary">{belowPace.length}</Badge>
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          {totals.live} of {totals.target} videos live across {plural(totals.clients, "client")}.
          {when && ` Expected by ${when}.`}
        </p>
      </CardHeader>
      <CardContent>
        {belowPace.length === 0 ? (
          <p className="py-2 text-sm text-muted-foreground">
            {pace.state === "future"
              ? "This month hasn't started."
              : "Every client is on or ahead of pace."}
          </p>
        ) : (
          <ul className="divide-y">
            {belowPace.map((c) => (
              <li key={c.clientId} className="flex items-center justify-between gap-4 py-2 text-sm">
                <Link
                  href={`/clients/${c.clientId}/tracker`}
                  className="min-w-0 truncate font-medium hover:underline"
                >
                  {c.name}
                </Link>
                <span className="shrink-0 text-muted-foreground">
                  {c.live} live, expected {c.expected}{" "}
                  <span className="font-medium text-amber-600">({c.shortfall} behind)</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function ClientProgress({ data }: { data: ContentDashboardData }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Client progress</CardTitle>
      </CardHeader>
      <CardContent>
        {data.clients.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">No clients to show.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Client</TableHead>
                <TableHead className="min-w-[160px]">Live / target</TableHead>
                <TableHead className="min-w-[180px]">Topics</TableHead>
                {REEL_STAGES.map((stage) => (
                  <TableHead key={stage} className="text-right">
                    {REEL_STAGE_LABELS[stage]}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.clients.map((c) => (
                <TableRow key={c.clientId}>
                  <TableCell>
                    <Link
                      href={`/clients/${c.clientId}/tracker`}
                      className="font-medium hover:underline"
                    >
                      {c.name}
                    </Link>
                    {c.teamName && <p className="text-xs text-muted-foreground">{c.teamName}</p>}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span className="whitespace-nowrap text-sm">
                        {c.live} / {c.target}
                      </span>
                      {c.belowPace && (
                        <Badge variant="outline" className="border-amber-500 text-amber-600">
                          Behind
                        </Badge>
                      )}
                    </div>
                    <Progress
                      value={c.percentLive}
                      aria-label={`${c.live} of ${c.target} videos live`}
                      className="mt-1 h-1.5"
                    />
                  </TableCell>
                  <TableCell>
                    {c.topics.total === 0 ? (
                      <span className="text-muted-foreground">0</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {TOPIC_STATUSES.filter((s) => c.topics.byStatus[s.value]).map((s) => (
                          <Badge key={s.value} variant="secondary" className={s.badge}>
                            {s.label} {c.topics.byStatus[s.value]}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </TableCell>
                  {REEL_STAGES.map((stage) => (
                    <TableCell key={stage} className="text-right tabular-nums">
                      {c.stages[stage] || <span className="text-muted-foreground">0</span>}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function EditorWorkload({ data }: { data: ContentDashboardData }) {
  const { editors, unassignedReels } = data;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Editor workload</CardTitle>
        <p className="text-sm text-muted-foreground">
          What each editor has on their plate right now, whatever the month.
          {unassignedReels > 0 &&
            ` ${plural(unassignedReels, "unfinished reel")} ${unassignedReels === 1 ? "has" : "have"} no editor yet.`}
        </p>
      </CardHeader>
      <CardContent>
        {editors.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">No editors found.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Editor</TableHead>
                <TableHead className="text-right">Reels open</TableHead>
                <TableHead className="text-right">Edit tasks</TableHead>
                <TableHead className="text-right">All open tasks</TableHead>
                <TableHead className="text-right">Due this week</TableHead>
                <TableHead className="text-right">Overdue</TableHead>
                <TableHead>Oldest open item</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {editors.map((e) => (
                <TableRow key={e.editorId}>
                  <TableCell className="font-medium">{e.name}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {e.reelsOpen}
                    {e.reelsOpen > 0 && (
                      <span className="block text-xs text-muted-foreground">
                        {e.reelsByStatus.in_editing} editing, {e.reelsByStatus.in_qc} in QC
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{e.editTasksOpen}</TableCell>
                  <TableCell className="text-right tabular-nums">{e.tasksOpen}</TableCell>
                  <TableCell className="text-right tabular-nums">{e.tasksDueThisWeek}</TableCell>
                  <TableCell
                    className={
                      e.tasksOverdue > 0
                        ? "text-right font-medium tabular-nums text-red-600"
                        : "text-right tabular-nums"
                    }
                  >
                    {e.tasksOverdue}
                  </TableCell>
                  <TableCell className="max-w-[260px]">
                    {e.oldestOpen ? (
                      <>
                        <p className="truncate text-sm">{e.oldestOpen.label}</p>
                        <p className="text-xs text-muted-foreground">
                          {e.oldestOpen.clientName ? `${e.oldestOpen.clientName} · ` : ""}
                          {e.oldestOpen.ageDays === 0
                            ? "today"
                            : plural(e.oldestOpen.ageDays, "day")}
                        </p>
                      </>
                    ) : (
                      <span className="text-muted-foreground">Nothing open</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
