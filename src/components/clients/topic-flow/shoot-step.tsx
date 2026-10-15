"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, CalendarDays, MapPin } from "lucide-react";
import { logger } from "@/lib/logger";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  formatShootDate,
  shootStatusLabel,
  toDateKey,
  type FlowPermissions,
  type FlowShoot,
  type FlowTopic,
  type PatchTopic,
} from "./types";
import { StepLayout } from "./step-layout";

interface Props {
  topic: FlowTopic;
  perms: FlowPermissions;
  onPatch: PatchTopic;
  onBack: () => void;
  onNext: () => void;
}

const PREVIEW_COUNT = 5;

const pad = (n: number) => String(n).padStart(2, "0");

/** First day, last day and next month's first day for a "YYYY-MM" key. */
const monthBounds = (key: string) => {
  const [y, m] = key.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  const next = new Date(y, m, 1);
  return {
    first: `${key}-01`,
    last: `${key}-${pad(last)}`,
    nextFirst: `${next.getFullYear()}-${pad(next.getMonth() + 1)}-01`,
    label: new Date(y, m - 1, 1).toLocaleDateString("en-US", { month: "long", year: "numeric" }),
  };
};

const describeShoot = (s: FlowShoot) => {
  const parts: string[] = [];
  if (s.location) parts.push(s.location);
  if (s.duration === "full") parts.push("Full day");
  else if (s.duration === "half") {
    parts.push(
      s.timeSlot === "forenoon" ? "Forenoon" : s.timeSlot === "afternoon" ? "Afternoon" : "Half day",
    );
  }
  return parts.join(" · ") || "No location set";
};

export function ShootStep({ topic, perms, onPatch, onBack, onNext }: Props) {
  const [shoots, setShoots] = useState<FlowShoot[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAll, setShowAll] = useState(false);
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  // Bumped to refetch the month's shoots (e.g. after booking one whose link then failed)
  const [reloadKey, setReloadKey] = useState(0);

  const linked = topic.shoot;
  const teamId = topic.client.teamId;
  const hasReels = topic.reels.some((r) => r.videoAsset);

  useEffect(() => {
    if (linked) return; // the picker isn't shown while a shoot is linked
    let cancelled = false;
    setLoading(true);
    const { first, nextFirst } = monthBounds(topic.month);
    fetch(`/api/shoots?clientId=${topic.clientId}&light=1&startDate=${first}&endDate=${nextFirst}`)
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        if (!json.success) throw new Error(json.error);
        setShoots(json.data);
      })
      .catch((err) => {
        if (cancelled) return;
        logger.error("Failed to load client shoots:", err);
        toast.error("Couldn't load this client's shoots");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [topic.clientId, topic.month, linked, reloadKey]);

  // Only scheduled shoots that fall in the topic's month, soonest first
  const bounds = useMemo(() => monthBounds(topic.month), [topic.month]);
  const options = useMemo(
    () =>
      shoots
        .filter(
          (s) =>
            s.status?.toLowerCase() === "scheduled" &&
            toDateKey(s.date).startsWith(topic.month),
        )
        .sort((a, b) => +new Date(a.date) - +new Date(b.date)),
    [shoots, topic.month],
  );

  const onSelectedDate = useMemo(
    () => (date ? options.find((s) => toDateKey(s.date) === date) : undefined),
    [options, date],
  );

  // A completed / in-progress / postponed shoot on the picked day isn't offered for linking, and
  // booking another with the same generated title would be refused, so say so instead.
  const otherOnDate = useMemo(
    () =>
      date
        ? shoots.find((s) => {
            const status = s.status?.toLowerCase();
            return toDateKey(s.date) === date && status !== "scheduled" && status !== "cancelled";
          })
        : undefined,
    [shoots, date],
  );

  const visible = showAll ? options : options.slice(0, PREVIEW_COUNT);

  const link = async (shootId: string | null) => {
    setBusy(true);
    const ok = await onPatch({ shootId });
    setBusy(false);
    return ok;
  };

  // The date box accepts typed dates outside its min/max, so check the month here too
  const dateInMonth = date.startsWith(topic.month);

  const bookNew = async () => {
    if (!date || !teamId) return;
    if (!dateInMonth) {
      toast.error(`Pick a date in ${bounds.label}`);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/shoots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date,
          title: `${topic.client.name} shoot · ${formatShootDate(`${date}T00:00:00`)}`,
          clientId: topic.clientId,
          teamId,
          duration: "full",
          shootType: "indoor",
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        toast.error(json.error || "Couldn't book that shoot");
        return;
      }
      toast.success("Shoot booked");
      const linkedOk = await onPatch({ shootId: json.data.id });
      // Booked but not linked: refresh so the new shoot is offered, rather than booking a second one
      if (!linkedOk) setReloadKey((k) => k + 1);
    } catch (err) {
      logger.error("Failed to book shoot:", err);
      toast.error("Couldn't book that shoot");
    } finally {
      setBusy(false);
    }
  };

  return (
    <StepLayout
      title="Shoot"
      description={
        linked
          ? "This topic will be shot on the date below."
          : `Pick a shoot date in ${bounds.label}. If there's already a scheduled shoot that day we'll use it, otherwise you can book one.`
      }
      image={{ src: "/topic-flow/shoot-step.jpg", alt: "Illustration of an interview being filmed in a studio" }}
      tips={[
        "If a shoot already exists on the date you pick, it's reused instead of booking a duplicate.",
        "Booking creates a full-day shoot and emails the client's team.",
        "Once reels are uploaded the shoot can't be changed. Remove the reels first.",
      ]}
      footer={
        <>
          <Button type="button" variant="outline" className="tf-press" onClick={onBack}>
            <ArrowLeft className="h-4 w-4" />
            Previous
          </Button>
          <Button type="button" className="tf-press" onClick={onNext} disabled={!linked || busy}>
            Next
            <ArrowRight className="h-4 w-4" />
          </Button>
        </>
      }
    >
      {linked ? (
        <div className="tf-rise rounded-xl border bg-card p-4" style={{ ["--i" as string]: 1 }}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="font-medium">{linked.title}</p>
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <CalendarDays className="h-4 w-4" />
                {formatShootDate(linked.date)}
              </p>
              <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                <MapPin className="h-4 w-4" />
                {describeShoot(linked)}
              </p>
            </div>
            <Badge variant="secondary">{shootStatusLabel(linked)}</Badge>
          </div>

          {perms.edit && (
            <div className="mt-3 border-t pt-3 text-sm">
              {hasReels ? (
                <span className="text-muted-foreground">
                  Remove this topic&apos;s reels to change the shoot.
                </span>
              ) : (
                <button
                  type="button"
                  className="underline underline-offset-2 hover:text-foreground text-muted-foreground disabled:opacity-50"
                  onClick={() => link(null)}
                  disabled={busy}
                >
                  Change shoot
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="tf-rise space-y-2" style={{ ["--i" as string]: 1 }}>
            <Label htmlFor="shoot-date">Shoot date</Label>
            <Input
              id="shoot-date"
              type="date"
              min={bounds.first}
              max={bounds.last}
              className="max-w-xs"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              disabled={busy}
            />
          </div>

          {date && !dateInMonth && (
            <p className="tf-rise text-sm text-red-600" style={{ ["--i" as string]: 0 }} role="alert">
              Pick a date in {bounds.label}. This topic is planned for that month.
            </p>
          )}

          {date && dateInMonth && !loading && (
            <div
              key={onSelectedDate ? onSelectedDate.id : "none"}
              className="tf-rise rounded-xl border bg-card p-4"
              style={{ ["--i" as string]: 0 }}
            >
              {onSelectedDate ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm text-muted-foreground">Already scheduled on this date</p>
                    <p className="font-medium">{onSelectedDate.title}</p>
                    <p className="text-sm text-muted-foreground">
                      {describeShoot(onSelectedDate)} · {shootStatusLabel(onSelectedDate)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    className="tf-press"
                    onClick={() => link(onSelectedDate.id)}
                    disabled={!perms.edit || busy}
                  >
                    {busy ? "Linking…" : "Use this shoot"}
                  </Button>
                </div>
              ) : otherOnDate ? (
                <div>
                  <p className="font-medium">
                    A {shootStatusLabel(otherOnDate).toLowerCase()} shoot is already on{" "}
                    {formatShootDate(`${date}T00:00:00`)}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    &ldquo;{otherOnDate.title}&rdquo; can&apos;t be used here, and a second shoot
                    can&apos;t be booked for the same day. Pick another date.
                  </p>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-medium">No shoot on {formatShootDate(`${date}T00:00:00`)}</p>
                    <p className="text-sm text-muted-foreground">
                      {!perms.bookShoot
                        ? "You don't have permission to book shoots."
                        : !teamId
                          ? "Assign a team to this client before booking a shoot."
                          : "Booking creates a full-day shoot and notifies the client's team."}
                    </p>
                  </div>
                  <Button
                    type="button"
                    className="tf-press"
                    onClick={bookNew}
                    disabled={!perms.bookShoot || !perms.edit || !teamId || busy}
                  >
                    {busy ? "Booking…" : "Book shoot"}
                  </Button>
                </div>
              )}
            </div>
          )}

          <div className="space-y-3">
            <p
              className="tf-rise text-xs font-medium uppercase tracking-wide text-muted-foreground"
              style={{ ["--i" as string]: 2 }}
            >
              Scheduled shoots in {bounds.label}
            </p>
            {loading ? (
              <p className="text-sm text-muted-foreground">Loading shoots…</p>
            ) : options.length === 0 ? (
              <p className="text-sm text-muted-foreground">No scheduled shoots in {bounds.label}. Pick a date above to book one.</p>
            ) : (
              <>
                <div className="grid gap-2">
                  {visible.map((s, i) => (
                    <button
                      key={s.id}
                      type="button"
                      className="tf-option tf-rise"
                      style={{ ["--i" as string]: Math.min(i, 5) + 3 }}
                      disabled={!perms.edit || busy}
                      onClick={() => link(s.id)}
                    >
                      <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{s.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {describeShoot(s)}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {formatShootDate(s.date)} · {shootStatusLabel(s)}
                      </span>
                    </button>
                  ))}
                </div>
                {options.length > PREVIEW_COUNT && (
                  <button
                    type="button"
                    className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground"
                    onClick={() => setShowAll((v) => !v)}
                  >
                    {showAll ? "Show fewer" : `Show all ${options.length} shoots`}
                  </button>
                )}
              </>
            )}
          </div>
        </>
      )}

    </StepLayout>
  );
}
