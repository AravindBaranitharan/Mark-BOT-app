"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { REEL_STAGES, REEL_STAGE_LABELS } from "@/lib/tracker/progress";
import type { TrackerData } from "./types";

/** How many reels have reached each production stage (a posted reel counts at every stage). */
export function StageFunnel({ data }: { data: TrackerData }) {
  const { reached, current, total } = data.reels;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Reel pipeline</CardTitle>
      </CardHeader>
      <CardContent>
        {total === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            No reels for this month&apos;s topics yet.
          </p>
        ) : (
          <ul className="space-y-3">
            {REEL_STAGES.map((stage) => {
              const pct = Math.round((reached[stage] / total) * 100);
              return (
                <li key={stage} className="space-y-1">
                  <div className="flex items-baseline justify-between gap-4 text-sm">
                    <span className="font-medium">{REEL_STAGE_LABELS[stage]}</span>
                    <span className="text-muted-foreground">
                      {reached[stage]} of {total}
                      {current[stage] > 0 && ` · ${current[stage]} here now`}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
