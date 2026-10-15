"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { getTopicStatus } from "@/lib/client-topics/constants";
import { formatShootDate, type FlowTopic } from "./types";

interface Props {
  topic: FlowTopic;
  backHref: string;
  backLabel?: string;
  onReview: () => void;
}

export function DoneStep({ topic, backHref, backLabel, onReview }: Props) {
  const reelCount = topic.reels.filter((r) => r.videoAsset).length;
  const script = getTopicStatus(topic.scriptStatus);

  const rows = [
    { label: "Script", value: script.label },
    { label: "Shoot", value: topic.shoot ? formatShootDate(topic.shoot.date) : "—" },
    { label: "Reels", value: `${reelCount} uploaded` },
  ];

  return (
    <div className="flex flex-col items-center gap-6 rounded-xl border bg-card px-6 py-14 text-center shadow-sm">
      <div className="tf-done-badge">
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </div>

      <div className="tf-rise" style={{ ["--i" as string]: 1 }}>
        <h2 className="text-xl font-semibold">Everything&apos;s in place</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          &ldquo;{topic.name}&rdquo; has a script, a shoot and its reels.
        </p>
      </div>

      <dl className="grid w-full max-w-md gap-2">
        {rows.map((row, i) => (
          <div
            key={row.label}
            className="tf-rise flex items-center justify-between rounded-lg border bg-card px-4 py-3 text-sm"
            style={{ ["--i" as string]: i + 2 }}
          >
            <dt className="text-muted-foreground">{row.label}</dt>
            <dd className="font-medium">{row.value}</dd>
          </div>
        ))}
      </dl>

      <div className="tf-rise flex flex-wrap justify-center gap-2" style={{ ["--i" as string]: 5 }}>
        <Button type="button" variant="outline" className="tf-press" onClick={onReview}>
          Review steps
        </Button>
        <Button asChild className="tf-press">
          <Link href={backHref}>{backLabel ?? "Back to topics"}</Link>
        </Button>
      </div>
    </div>
  );
}
