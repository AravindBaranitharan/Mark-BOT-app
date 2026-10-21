"use client";

import { Bell, CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { SCRIPT_STATUSES } from "@/lib/client-topics/constants";
import type { TrackerData } from "./types";

/** Live videos against the monthly target, plus the topic and script roll-up. */
export function ProgressCard({ data }: { data: TrackerData }) {
  const { live, target, remaining, percentLive, topics, shootPrompt } = data;
  const statusBadges = SCRIPT_STATUSES.map((s) => ({
    ...s,
    count: topics.byScriptStatus[s.value] ?? 0,
  })).filter((s) => s.count > 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Videos live this month</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-4">
            <p className="text-3xl font-bold">
              {live}
              <span className="text-lg font-normal text-muted-foreground"> / {target}</span>
            </p>
            <p className="text-sm text-muted-foreground">
              {remaining === 0 ? "Target reached" : `${remaining} remaining`}
            </p>
          </div>
          <Progress
            value={percentLive}
            aria-label={`${live} of ${target} videos live`}
            className="h-3"
          />
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Topics" value={topics.total} />
          <Stat label="Scripted" value={topics.scripted} of={topics.total} />
          <Stat label="Scripts approved" value={topics.scriptApproved} of={topics.total} />
          <Stat label="Topics approved" value={topics.approved} of={topics.total} />
        </div>

        {statusBadges.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">Script status</span>
            {statusBadges.map((s) => (
              <Badge key={s.value} variant="secondary" className={s.badge}>
                {s.label}: {s.count}
              </Badge>
            ))}
          </div>
        )}

        <div className="flex items-start gap-2 rounded-lg border p-3 text-sm">
          {shootPrompt.sent ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-600" />
          ) : (
            <Bell className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          )}
          <p className="text-muted-foreground">
            {shootPrompt.sent
              ? `Shoot availability was requested${
                  shootPrompt.sentAt ? ` on ${new Date(shootPrompt.sentAt).toLocaleDateString()}` : ""
                }.`
              : shootPrompt.reached
                ? "Shoot availability prompt is due: enough videos are live."
                : `Shoot availability is requested once ${shootPrompt.threshold} videos are live (${Math.max(
                    0,
                    shootPrompt.threshold - live,
                  )} to go).`}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

function Stat({ label, value, of }: { label: string; value: number; of?: number }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold">
        {value}
        {of !== undefined && <span className="text-sm font-normal text-muted-foreground"> / {of}</span>}
      </p>
    </div>
  );
}
