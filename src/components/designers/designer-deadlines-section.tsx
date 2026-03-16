"use client";

import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { logger } from "@/lib/logger";
import { useDeadlinesStream } from "@/contexts/deadlines-stream-context";
import { useAblyChannels } from "@/contexts/ably-provider";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

type Deadline = {
  id: string;
  title: string;
  dueDate: string;
  status: string;
  type: string;
  assignedToId?: string | null;
  client?: { id: string; name: string } | null;
  shoot?: { id: string; title: string } | null;
  team?: { id: string; name: string } | null;
};

/** Normalize raw deadline from API/SSE to our Deadline type */
function normalizeDeadline(raw: any): Deadline {
  const dueDate =
    typeof raw.dueDate === "string"
      ? raw.dueDate
      : raw.dueDate instanceof Date
        ? raw.dueDate.toISOString()
        : raw.dueDate
          ? String(raw.dueDate)
          : "";
  return {
    id: raw.id,
    title: raw.title ?? "",
    dueDate,
    status: raw.status ?? "open",
    type: raw.type ?? "custom",
    assignedToId: raw.assignedToId ?? null,
    client: raw.client
      ? { id: raw.client.id, name: raw.client.name ?? "" }
      : null,
    shoot: raw.shoot
      ? { id: raw.shoot.id, title: raw.shoot.title ?? "" }
      : null,
    team: raw.team ? { id: raw.team.id, name: raw.team.name ?? "" } : null,
  };
}

function sortByDueDate(a: Deadline, b: Deadline) {
  return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
}

function formatDateShort(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function isPastDue(isoDate: string) {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return false;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  d.setHours(0, 0, 0, 0);
  return d.getTime() < today.getTime();
}

export function DesignerDeadlinesSection({
  teamId,
  additionalTeamIds = [],
  designerId,
  showAll = false,
  calendarMonth = null,
}: {
  teamId: string;
  additionalTeamIds?: string[];
  designerId: string;
  showAll?: boolean;
  /** When set (e.g. from Designing team calendar), only show deadlines due in this month */
  calendarMonth?: Date | null;
}) {
  const sharedStream = useDeadlinesStream();
  const [loading, setLoading] = useState(true);
  const [deadlines, setDeadlines] = useState<Deadline[]>([]);
  const [page, setPage] = useState(1);
  const perPage = 5;

  const teamIdsKey = useMemo(() => {
    return [teamId, ...(additionalTeamIds || [])]
      .filter(Boolean)
      .sort()
      .join(",");
  }, [teamId, additionalTeamIds]);

  useEffect(() => {
    setPage(1);
  }, [designerId, teamIdsKey, showAll, calendarMonth]);

  // Returns true if deadline should be shown in this section
  const passesFilter = useMemo(() => {
    return (d: Deadline) =>
      showAll ? true : (d.assignedToId ?? undefined) === designerId;
  }, [showAll, designerId]);

  // When using shared stream (Designing team), use its data filtered by passesFilter; otherwise use local state
  const effectiveDeadlines = useMemo(() => {
    if (!sharedStream) return deadlines;
    return sharedStream.deadlines
      .filter((d) => passesFilter(d as Deadline))
      .sort(sortByDueDate);
  }, [sharedStream, deadlines, passesFilter]);

  // When calendarMonth is set, restrict to deadlines due in that month (same year and month)
  const deadlinesForMonth = useMemo(() => {
    if (!calendarMonth) return effectiveDeadlines;
    const y = calendarMonth.getFullYear();
    const m = calendarMonth.getMonth();
    return effectiveDeadlines.filter((d) => {
      const due = new Date(d.dueDate);
      return due.getFullYear() === y && due.getMonth() === m;
    });
  }, [effectiveDeadlines, calendarMonth]);

  const effectiveLoading = sharedStream ? sharedStream.loading : loading;

  const fetchFallback = useCallback(() => {
    const teamIds = teamIdsKey.split(",").filter(Boolean);
    if (teamIds.length === 0) {
      setDeadlines([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    Promise.all(
      teamIds.map((tid) =>
        fetch(`/api/deadlines?teamId=${encodeURIComponent(tid)}`, {
          credentials: "include",
        }).then((r) => r.json()),
      ),
    )
      .then((results) => {
        const merged: Deadline[] = [];
        const seen = new Set<string>();
        for (const res of results) {
          if (!res?.success || !Array.isArray(res?.data)) continue;
          for (const d of res.data as any[]) {
            if (!d?.id || seen.has(d.id)) continue;
            seen.add(d.id);
            merged.push(normalizeDeadline(d));
          }
        }
        const filtered = merged.filter(passesFilter);
        setDeadlines(filtered.sort(sortByDueDate));
      })
      .catch((e) => {
        logger.error("[DesignerDeadlinesSection] Fetch failed:", e);
        setDeadlines([]);
      })
      .finally(() => setLoading(false));
  }, [teamIdsKey, passesFilter]);

  useEffect(() => {
    if (sharedStream) return;
    if (!designerId && !showAll) {
      setDeadlines([]);
      setLoading(false);
      return;
    }
    fetchFallback();
  }, [sharedStream, designerId, showAll, fetchFallback]);

  const deadlineChannels = useMemo(() => {
    if (sharedStream) return [];
    const ids = teamIdsKey.split(",").filter(Boolean);
    if (ids.length === 0) return [];
    return [
      "deadlines:created",
      "deadlines:updated",
      "deadlines:deleted",
      "deadlines:status-changed",
      ...ids.map((id) => `deadlines:team:${id}`),
    ];
  }, [sharedStream, teamIdsKey]);

  useAblyChannels(
    deadlineChannels,
    useCallback(() => {
      if (!sharedStream) fetchFallback();
    }, [sharedStream, fetchFallback]),
  );

  const totalPages = Math.max(1, Math.ceil(deadlinesForMonth.length / perPage));
  const startIndex = (page - 1) * perPage;
  const paginated = deadlinesForMonth.slice(startIndex, startIndex + perPage);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{showAll ? "Deadlines" : "My Deadlines"}</CardTitle>
        <CardDescription>
          {calendarMonth
            ? `${calendarMonth.toLocaleDateString("en-US", {
                month: "long",
                year: "numeric",
              })} • sorted by due date`
            : showAll
              ? "All deadlines • sorted by due date"
              : "Assigned to you • sorted by due date"}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {effectiveLoading ? (
          <div className="text-center py-8 text-muted-foreground">
            <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary mx-auto mb-3" />
            <p className="text-sm">Loading deadlines…</p>
          </div>
        ) : (
          <>
            <div className="space-y-3">
              {paginated.length > 0 ? (
                paginated.map((d) => {
                  const pastDue = isPastDue(d.dueDate);
                  const clientName = d.client?.name || "Unknown Client";
                  const isDone =
                    d.status === "submitted" || d.status === "completed";
                  return (
                    <div
                      key={d.id}
                      className="p-3 border rounded-lg hover:bg-gray-50 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <h4 className="font-medium text-sm leading-snug line-clamp-2">
                          {d.title}
                        </h4>
                        <Badge
                          variant="secondary"
                          className={
                            pastDue && !isDone
                              ? "bg-red-100 text-red-800"
                              : "bg-gray-100 text-gray-800"
                          }
                        >
                          {pastDue && !isDone ? "overdue" : d.status || "open"}
                        </Badge>
                      </div>

                      <div className="space-y-1 text-xs text-muted-foreground">
                        <div className="flex items-center gap-1">
                          <CalendarIcon className="h-3 w-3" />
                          <span>{formatDateShort(d.dueDate)}</span>
                        </div>
                        <div className="text-xs">
                          <Badge variant="outline" className="text-xs">
                            {clientName}
                          </Badge>
                        </div>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="text-center py-8 text-muted-foreground">
                  <CalendarIcon className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">
                    {calendarMonth
                      ? "No deadlines this month"
                      : "No assigned deadlines"}
                  </p>
                </div>
              )}
            </div>

            {deadlinesForMonth.length > perPage && (
              <div className="mt-4 pt-4 border-t flex items-center justify-between">
                <div className="text-xs text-muted-foreground">
                  Page {page} of {totalPages}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page === 1}
                    className="h-8 w-8 p-0"
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={page === totalPages}
                    className="h-8 w-8 p-0"
                    aria-label="Next page"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
