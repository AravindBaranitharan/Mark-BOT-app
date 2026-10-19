"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlarmClock, ChevronRight } from "lucide-react";
import { logger } from "@/lib/logger";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { SEVERITY_RANK, type PipelineDelaysResponse, type PipelineItem } from "@/lib/pipeline/types";

const PREVIEW_COUNT = 5;

const SEVERITY_META: Record<string, { label: string; className: string }> = {
  due_soon: { label: "Due soon", className: "bg-amber-100 text-amber-800" },
  overdue: { label: "Overdue", className: "bg-red-100 text-red-800" },
  escalate: { label: "Escalated", className: "bg-red-600 text-white" },
};

/**
 * "Waiting on you": pipeline items you hold that are due soon or overdue (scripts to write
 * or approve, reels to edit or QC, posts to publish). Renders nothing when there are none.
 * Data comes from /api/pipeline/delays?mine=1.
 */
export function PipelineWaiting() {
  const [items, setItems] = useState<PipelineItem[]>([]);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/pipeline/delays?mine=1", { cache: "no-store" });
        if (!res.ok) return;
        const json = (await res.json()) as PipelineDelaysResponse;
        if (!cancelled && json.success) {
          setItems(json.data.items.filter((i) => SEVERITY_RANK[i.severity] >= SEVERITY_RANK.due_soon));
        }
      } catch (err) {
        // A supporting section: stay quiet if it can't load
        logger.error("Failed to load pipeline delays:", err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (items.length === 0) return null;
  const visible = showAll ? items : items.slice(0, PREVIEW_COUNT);

  return (
    <section className="space-y-2" aria-label="Waiting on you">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <AlarmClock className="h-4 w-4 text-muted-foreground" />
        Waiting on you
        <Badge variant="secondary">{items.length}</Badge>
      </div>
      <div className="space-y-2">
        {visible.map((item) => {
          const meta = SEVERITY_META[item.severity];
          return (
            <Link
              key={item.key}
              href={item.link}
              className="group flex items-center gap-3 rounded-lg border bg-card p-3 transition-colors hover:border-primary/40 hover:bg-primary/5"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{item.title}</p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {item.clientName} · {item.stageLabel} · {Math.floor(item.waitingDays)}d
                </p>
              </div>
              {meta && (
                <Badge variant="secondary" className={cn("shrink-0", meta.className)}>
                  {meta.label}
                </Badge>
              )}
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
            </Link>
          );
        })}
      </div>
      {items.length > PREVIEW_COUNT && (
        <button
          type="button"
          className="w-full text-center text-xs text-muted-foreground underline"
          onClick={() => setShowAll((v) => !v)}
        >
          {showAll ? "Show fewer" : `Show all ${items.length}`}
        </button>
      )}
    </section>
  );
}
