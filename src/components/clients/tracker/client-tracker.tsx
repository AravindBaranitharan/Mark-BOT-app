"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { logger } from "@/lib/logger";
import { Button } from "@/components/ui/button";
import { formatMonthKey } from "@/lib/client-topics/constants";
import { ProgressCard } from "./progress-card";
import { StageFunnel } from "./stage-funnel";
import { TopicTable } from "./topic-table";
import type { TrackerData } from "./types";

const toMonthKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

const shiftMonth = (key: string, delta: number) => {
  const [y, m] = key.split("-").map(Number);
  return toMonthKey(new Date(y, m - 1 + delta, 1));
};

export function ClientTracker({ clientId }: { clientId: string }) {
  const [month, setMonth] = useState(() => toMonthKey(new Date()));
  const [data, setData] = useState<TrackerData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/clients/${clientId}/tracker?month=${month}`);
      const json = await res.json().catch(() => ({}));
      if (id !== requestId.current) return; // a newer month was requested
      if (!res.ok || !json.success) throw new Error(json.error || "Couldn't load the tracker");
      setData(json.data);
    } catch (err) {
      if (id !== requestId.current) return;
      logger.error("Failed to load client tracker:", err);
      setError(err instanceof Error ? err.message : "Couldn't load the tracker");
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [clientId, month]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <Button variant="ghost" size="sm" asChild className="text-xs sm:text-sm">
          <Link href={`/clients/${clientId}`}>
            <ArrowLeft className="mr-1 h-3 w-3 sm:mr-2 sm:h-4 sm:w-4" />
            Back to client
          </Link>
        </Button>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold text-gray-900 sm:text-3xl dark:text-white">
              {data ? `${data.client.name} · Tracker` : "Client Tracker"}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Monthly video progress for {formatMonthKey(month)}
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
      </div>

      {error ? (
        <div className="py-16 text-center text-muted-foreground">
          <p>{error}</p>
          <Button variant="outline" size="sm" className="mt-4" onClick={load}>
            Retry
          </Button>
        </div>
      ) : !data ? (
        <p className="py-16 text-center text-muted-foreground">Loading tracker…</p>
      ) : (
        <div className={loading ? "space-y-6 opacity-60 transition-opacity" : "space-y-6"}>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <ProgressCard data={data} />
            <StageFunnel data={data} />
          </div>
          <TopicTable clientId={clientId} data={data} />
        </div>
      )}
    </div>
  );
}
