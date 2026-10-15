"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, MessageSquareWarning } from "lucide-react";
import { logger } from "@/lib/logger";
import {
  QC_DECISION_LABELS,
  QC_FUNCTIONS,
  QC_FUNCTION_LABELS,
  QC_STATUS_LABELS,
  isQcDecision,
  isQcFunction,
  type QcFunction,
  type QcStatus,
} from "@/lib/qc/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";

interface QcReview {
  id: string;
  reviewerFunction: string;
  decision: string;
  note: string | null;
  createdAt: string;
  reviewer: { id: string; name: string | null } | null;
}

interface QcData {
  reviews: QcReview[];
  status: QcStatus;
  latest: Record<QcFunction, QcReview | null>;
  /** Functions the signed-in user may record a decision as (decided by the API). */
  canReviewAs: QcFunction[];
}

interface ReelQcPanelProps {
  reelId: string;
  /** Called after a decision is saved, e.g. to refresh the reel list. */
  onChange?: () => void;
}

const STATUS_BADGE: Record<QcStatus, string> = {
  pending: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  changes_requested: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-200",
  passed: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-200",
};

function formatWhen(value: string): string {
  return new Date(value).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

function DecisionLine({ review }: { review: QcReview }) {
  const decision = isQcDecision(review.decision) ? QC_DECISION_LABELS[review.decision] : review.decision;
  const approved = review.decision === "approved";
  return (
    <div className="space-y-0.5">
      <p className={approved ? "text-sm font-medium text-green-700 dark:text-green-400" : "text-sm font-medium text-red-700 dark:text-red-400"}>
        {decision}
      </p>
      <p className="text-xs text-muted-foreground">
        {review.reviewer?.name || "Unknown"} · {formatWhen(review.createdAt)}
      </p>
      {review.note && <p className="whitespace-pre-wrap text-sm">{review.note}</p>}
    </div>
  );
}

/**
 * Internal QC for a reel: shows the Editing Head's and Content Head's latest decisions,
 * the history, and (only for people the API says may review) Approve / Request changes.
 * The API stays the real gate; the buttons are just hidden when it would refuse.
 */
export function ReelQcPanel({ reelId, onChange }: ReelQcPanelProps) {
  const [data, setData] = useState<QcData | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [asFunction, setAsFunction] = useState<QcFunction | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/reels/${reelId}/qc`);
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        setFailed(true);
        return;
      }
      setFailed(false);
      setData(json.data);
    } catch (error) {
      logger.error("Failed to load reel QC:", error);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [reelId]);

  useEffect(() => {
    setLoading(true);
    setData(null);
    void load();
  }, [load]);

  const reviewAs: QcFunction | null =
    data && data.canReviewAs.length > 0
      ? asFunction && data.canReviewAs.includes(asFunction)
        ? asFunction
        : data.canReviewAs[0]
      : null;

  const submit = async (decision: "approved" | "changes_requested") => {
    if (!reviewAs) return;
    if (decision === "changes_requested" && !note.trim()) {
      toast.error("Add a note saying what needs to change");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/reels/${reelId}/qc`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          as: reviewAs,
          ...(decision === "changes_requested" ? { note: note.trim() } : {}),
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.success) {
        toast.error(json?.error || "Failed to save your decision");
        return;
      }
      toast.success(decision === "approved" ? "Approved" : "Changes requested");
      setRequesting(false);
      setNote("");
      await load();
      onChange?.();
    } catch (error) {
      logger.error("Failed to save reel QC decision:", error);
      toast.error("Failed to save your decision");
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Skeleton className="h-40 w-full" />;
  if (failed || !data) {
    return <p className="text-sm text-muted-foreground">QC details could not be loaded.</p>;
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-base">Internal QC</CardTitle>
        <Badge className={STATUS_BADGE[data.status]} variant="secondary">
          {QC_STATUS_LABELS[data.status]}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          {QC_FUNCTIONS.map((fn) => {
            const review = data.latest[fn];
            return (
              <div key={fn} className="rounded-md border p-3">
                <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {QC_FUNCTION_LABELS[fn]}
                </p>
                {review ? (
                  <DecisionLine review={review} />
                ) : (
                  <p className="text-sm text-muted-foreground">Waiting for review</p>
                )}
              </div>
            );
          })}
        </div>

        {reviewAs && (
          <div className="space-y-2">
            {data.canReviewAs.length > 1 && (
              <div className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">Reviewing as</span>
                {data.canReviewAs.map((fn) => (
                  <Button
                    key={fn}
                    type="button"
                    size="sm"
                    variant={fn === reviewAs ? "default" : "outline"}
                    onClick={() => setAsFunction(fn)}
                  >
                    {QC_FUNCTION_LABELS[fn]}
                  </Button>
                ))}
              </div>
            )}
            {requesting ? (
              <div className="space-y-2">
                <Textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="What needs to change?"
                  rows={3}
                  maxLength={2000}
                />
                <div className="flex gap-2">
                  <Button size="sm" variant="destructive" disabled={saving} onClick={() => submit("changes_requested")}>
                    Send changes
                  </Button>
                  <Button size="sm" variant="ghost" disabled={saving} onClick={() => setRequesting(false)}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2">
                <Button size="sm" disabled={saving} onClick={() => submit("approved")}>
                  <Check className="mr-1 h-4 w-4" />
                  Approve as {QC_FUNCTION_LABELS[reviewAs]}
                </Button>
                <Button size="sm" variant="outline" disabled={saving} onClick={() => setRequesting(true)}>
                  <MessageSquareWarning className="mr-1 h-4 w-4" />
                  Request changes
                </Button>
              </div>
            )}
          </div>
        )}

        {data.reviews.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">History</p>
            <ul className="space-y-2">
              {data.reviews.map((review) => (
                <li key={review.id} className="border-l-2 pl-3">
                  <p className="text-xs text-muted-foreground">
                    {isQcFunction(review.reviewerFunction)
                      ? QC_FUNCTION_LABELS[review.reviewerFunction]
                      : review.reviewerFunction}
                  </p>
                  <DecisionLine review={review} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
