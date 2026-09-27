"use client";

import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, MapPin, Clock } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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

interface RescheduleRequest {
  id: string;
  originalDate: string;
  requestedDate: string;
  reason: string | null;
  status: "pending" | "accepted" | "declined";
  responseNote: string | null;
}

interface Shoot {
  id: string;
  title: string;
  date: string;
  location: string | null;
  status: string;
  shootType: string;
  duration: string;
  timeSlot: string | null;
  team: { name: string } | null;
  rescheduleRequest: RescheduleRequest | null;
  rescheduleOpen: boolean;
}

const STATUS_STYLE: Record<string, string> = {
  scheduled: "bg-blue-100 text-blue-700",
  completed: "bg-[#9FE870] text-[#163300]",
  cancelled: "bg-gray-100 text-gray-500",
  postponed: "bg-amber-100 text-amber-700",
};

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const formatDate = (d: string | Date) =>
  new Date(d).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export default function ClientCalendarPage() {
  const [shoots, setShoots] = useState<Shoot[]>([]);
  const [loading, setLoading] = useState(true);
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const [target, setTarget] = useState<Shoot | null>(null);
  const [requestedDate, setRequestedDate] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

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
  const upcoming = useMemo(
    () =>
      shoots
        .filter((s) => new Date(s.date) >= now && s.status !== "cancelled")
        .sort((a, b) => +new Date(a.date) - +new Date(b.date)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shoots],
  );
  const past = useMemo(
    () =>
      shoots
        .filter((s) => new Date(s.date) < now || s.status === "cancelled")
        .sort((a, b) => +new Date(b.date) - +new Date(a.date)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shoots],
  );

  const byDay = useMemo(() => {
    const map = new Map<string, Shoot[]>();
    shoots.forEach((s) => {
      const k = dayKey(new Date(s.date));
      map.set(k, [...(map.get(k) || []), s]);
    });
    return map;
  }, [shoots]);

  const cells = useMemo(() => {
    const first = new Date(month.getFullYear(), month.getMonth(), 1);
    const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const out: (Date | null)[] = Array(first.getDay()).fill(null);
    for (let d = 1; d <= daysInMonth; d++) {
      out.push(new Date(month.getFullYear(), month.getMonth(), d));
    }
    return out;
  }, [month]);

  const openReschedule = (shoot: Shoot) => {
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
  const todayKey = dayKey(new Date());

  const renderTable = (list: Shoot[], emptyLabel: string, upcomingTab: boolean) =>
    list.length === 0 ? (
      <div className="py-16 text-center text-sm text-[#6A6C6A]">{emptyLabel}</div>
    ) : (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Shoot</TableHead>
            <TableHead>Date</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Details</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {list.map((shoot) => {
            const canRequest =
              upcomingTab && shoot.status === "scheduled" && !shoot.rescheduleOpen;
            return (
              <TableRow key={shoot.id}>
                <TableCell className="font-medium">{shoot.title}</TableCell>
                <TableCell className="text-muted-foreground">{formatDate(shoot.date)}</TableCell>
                <TableCell>
                  <Badge className={`${STATUS_STYLE[shoot.status] || "bg-gray-100 text-gray-600"} border-0 capitalize`}>
                    {shoot.status}
                  </Badge>
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#6A6C6A]">
                    {shoot.location && (
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3 h-3" /> {shoot.location}
                      </span>
                    )}
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {shoot.duration === "half"
                        ? `Half day${shoot.timeSlot ? ` (${shoot.timeSlot})` : ""}`
                        : "Full day"}
                    </span>
                    {shoot.team && <span>{shoot.team.name}</span>}
                  </div>
                  {shoot.rescheduleOpen && shoot.rescheduleRequest && (
                    <p className="text-xs bg-amber-50 text-amber-800 rounded-lg px-2 py-1 mt-1.5 inline-block">
                      Reschedule requested for {formatDate(shoot.rescheduleRequest.requestedDate)}
                    </p>
                  )}
                  {!shoot.rescheduleOpen && shoot.rescheduleRequest?.status === "accepted" && (
                    <p className="text-xs bg-[#9FE870]/20 text-[#163300] rounded-lg px-2 py-1 mt-1.5 inline-block">
                      Moved to {formatDate(shoot.rescheduleRequest.requestedDate)}
                      {shoot.rescheduleRequest.responseNote
                        ? ` — ${shoot.rescheduleRequest.responseNote}`
                        : ""}
                    </p>
                  )}
                  {!shoot.rescheduleOpen && shoot.rescheduleRequest?.status === "declined" && (
                    <p className="text-xs bg-red-50 text-red-700 rounded-lg px-2 py-1 mt-1.5 inline-block">
                      Request declined
                      {shoot.rescheduleRequest.responseNote
                        ? `: ${shoot.rescheduleRequest.responseNote}`
                        : "."}
                    </p>
                  )}
                </TableCell>
                <TableCell className="text-right">
                  {canRequest && (
                    <Button variant="outline" size="sm" onClick={() => openReschedule(shoot)}>
                      Request reschedule
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    );

  return (
    <DashboardLayout loading={loading}>
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-[#0E0F0C]">Calendar</h1>
          <p className="text-sm text-[#6A6C6A] mt-1">
            Your upcoming and past shoots. Need a different date? Request a reschedule.
          </p>
        </div>

        {/* Month grid */}
        <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.12)] p-4">
          <div className="flex items-center justify-between mb-3">
            <button
              aria-label="Previous month"
              onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
              className="p-1.5 rounded-full hover:bg-gray-100"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <p className="font-semibold text-[#0E0F0C]">
              {month.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}
            </p>
            <button
              aria-label="Next month"
              onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
              className="p-1.5 rounded-full hover:bg-gray-100"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs text-[#6A6C6A] mb-1">
            {DAY_NAMES.map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((date, i) => {
              if (!date) return <div key={`e${i}`} />;
              const k = dayKey(date);
              const dayShoots = byDay.get(k) || [];
              return (
                <div
                  key={k}
                  className={`min-h-[3.25rem] rounded-lg p-1 text-xs border ${
                    k === todayKey
                      ? "border-[#163300]"
                      : "border-transparent bg-[rgba(22,51,0,0.03)]"
                  }`}
                >
                  <div className="text-[#6A6C6A]">{date.getDate()}</div>
                  {dayShoots.slice(0, 2).map((s) => (
                    <div
                      key={s.id}
                      title={s.title}
                      className={`truncate rounded px-1 mt-0.5 ${
                        STATUS_STYLE[s.status] || "bg-gray-100 text-gray-600"
                      }`}
                    >
                      {s.title}
                    </div>
                  ))}
                  {dayShoots.length > 2 && (
                    <div className="text-[#6A6C6A]">+{dayShoots.length - 2} more</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <Tabs defaultValue="upcoming">
          <TabsList>
            <TabsTrigger value="upcoming">Upcoming ({upcoming.length})</TabsTrigger>
            <TabsTrigger value="past">Past ({past.length})</TabsTrigger>
          </TabsList>
          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.12)] overflow-hidden mt-4">
            <TabsContent value="upcoming" className="mt-0">
              {renderTable(upcoming, "No upcoming shoots.", true)}
            </TabsContent>
            <TabsContent value="past" className="mt-0">
              {renderTable(past, "No past shoots yet.", false)}
            </TabsContent>
          </div>
        </Tabs>
      </div>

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
