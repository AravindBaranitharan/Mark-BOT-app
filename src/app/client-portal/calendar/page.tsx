"use client";

import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CalendarView, type CalendarEvent } from "@/components/calendar/calendar-view";
import { ClientDaySheet } from "@/components/client-portal/client-day-sheet";
import { ClientUpcomingShoots } from "@/components/client-portal/client-upcoming-shoots";
import {
  ClientShoot,
  LEGEND_ITEMS,
  STATUS_COLOR,
  canRequestReschedule,
  formatDate,
  isUpcomingShoot,
  shootToEvent,
} from "@/components/client-portal/client-shoot-shared";

const sameDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() &&
  a.getMonth() === b.getMonth() &&
  a.getDate() === b.getDate();

export default function ClientCalendarPage() {
  const [shoots, setShoots] = useState<ClientShoot[]>([]);
  const [loading, setLoading] = useState(true);

  const [target, setTarget] = useState<ClientShoot | null>(null);
  const [requestedDate, setRequestedDate] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);

  const load = useCallback(() => {
    return fetch("/api/client-portal/shoots")
      .then((r) => r.json())
      .then((d) => setShoots(d.shoots || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const now = new Date();
  const nowMs = now.getTime();
  const upcoming = useMemo(
    () =>
      shoots
        .filter((s) => isUpcomingShoot(s, nowMs))
        .sort((a, b) => +new Date(a.date) - +new Date(b.date)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shoots],
  );
  const past = useMemo(
    () =>
      shoots
        .filter((s) => !isUpcomingShoot(s, nowMs))
        .sort((a, b) => +new Date(b.date) - +new Date(a.date)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shoots],
  );

  const events = useMemo<CalendarEvent[]>(() => shoots.map(shootToEvent), [shoots]);

  const dayShoots = useMemo(
    () =>
      selectedDate
        ? shoots
            .filter((s) => sameDay(new Date(s.date), selectedDate))
            .sort((a, b) => +new Date(a.date) - +new Date(b.date))
        : [],
    [shoots, selectedDate],
  );

  const canRequest = (shoot: ClientShoot) => canRequestReschedule(shoot, nowMs);

  const openDay = useCallback((date: Date) => {
    setSelectedDate(date);
    setSheetOpen(true);
  }, []);

  // Read-only: clicking a day or an event only opens the day panel.
  const handleDateClick = useCallback((date: Date) => openDay(date), [openDay]);
  const handleEventClick = useCallback(
    (event: CalendarEvent) => openDay(new Date(event.startDate)),
    [openDay],
  );

  const openReschedule = (shoot: ClientShoot) => {
    setSheetOpen(false);
    setTarget(shoot);
    setRequestedDate("");
    setReason("");
  };

  const submitReschedule = async () => {
    if (!target || !requestedDate) {
      toast.error("Please pick your preferred date");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/client-portal/shoots/${target.id}/reschedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestedDate, reason }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Could not send your request");
        return;
      }
      toast.success("Reschedule request sent to your team");
      setTarget(null);
      await load();
    } catch {
      toast.error("Could not send your request");
    } finally {
      setSubmitting(false);
    }
  };

  const minDate = new Date(Date.now() + 86400000).toISOString().slice(0, 10);

  return (
    <DashboardLayout loading={loading}>
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-6">
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Calendar</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Your upcoming and past shoots. Need a different date? Request a reschedule.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Calendar */}
          <div className="lg:col-span-3 min-w-0">
            <CalendarView
              events={events}
              onEventClick={handleEventClick}
              onDateClick={handleDateClick}
              accessible
            />
            <ul
              aria-label="Status legend"
              className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground"
            >
              {LEGEND_ITEMS.map((item) => (
                <li key={item.status} className="flex items-center gap-1.5">
                  <span
                    aria-hidden
                    className="inline-block h-2.5 w-2.5 rounded-sm"
                    style={{ backgroundColor: STATUS_COLOR[item.status] }}
                  />
                  {item.label}
                </li>
              ))}
            </ul>
          </div>

          {/* Upcoming shoots sidebar */}
          <div className="min-w-0">
            <ClientUpcomingShoots
              upcoming={upcoming}
              past={past}
              onSelect={(shoot) => openDay(new Date(shoot.date))}
              canRequest={canRequest}
              onRequestReschedule={openReschedule}
            />
          </div>
        </div>
      </div>

      {/* Day panel (read-only) */}
      <ClientDaySheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        date={selectedDate}
        shoots={dayShoots}
        canRequest={canRequest}
        onRequestReschedule={openReschedule}
      />

      {/* Reschedule dialog */}
      <Dialog open={!!target} onOpenChange={(open) => !open && !submitting && setTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Request reschedule</DialogTitle>
            <DialogDescription>
              {target ? `${target.title}, currently ${formatDate(target.date)}` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="preferred-date">Preferred date</Label>
              <Input
                id="preferred-date"
                type="date"
                min={minDate}
                value={requestedDate}
                onChange={(e) => setRequestedDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="reschedule-reason">Reason (optional)</Label>
              <Textarea
                id="reschedule-reason"
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" disabled={submitting} onClick={() => setTarget(null)}>
              Cancel
            </Button>
            <Button
              disabled={submitting || !requestedDate}
              onClick={submitReschedule}
              className="bg-[#9FE870] hover:bg-[#8DD860] text-[#163300]"
            >
              {submitting ? "Sending…" : "Send request"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}
