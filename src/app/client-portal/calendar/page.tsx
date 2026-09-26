"use client";

import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, MapPin, Clock } from "lucide-react";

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

type Tab = "upcoming" | "past";

const STATUS_STYLE: Record<string, string> = {
  scheduled: "bg-blue-100 text-blue-700",
  completed: "bg-[#9FE870] text-[#163300]",
  cancelled: "bg-gray-100 text-gray-500",
  postponed: "bg-amber-100 text-amber-700",
};

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const formatDate = (d: string | Date) =>
  new Date(d).toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

export default function ClientCalendarPage() {
  const [shoots, setShoots] = useState<Shoot[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>("upcoming");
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

  const list = tab === "upcoming" ? upcoming : past;
  const minDate = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const todayKey = dayKey(new Date());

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

        {/* Tabs */}
        <div className="flex gap-2">
          {(["upcoming", "past"] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`text-sm font-semibold px-4 py-1.5 rounded-full transition-colors ${
                tab === t
                  ? "bg-[#163300] text-white"
                  : "bg-white border border-[rgba(14,15,12,0.15)] text-[#0E0F0C] hover:bg-gray-50"
              }`}
            >
              {t === "upcoming" ? `Upcoming (${upcoming.length})` : `Past (${past.length})`}
            </button>
          ))}
        </div>

        {list.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[rgba(14,15,12,0.12)] p-10 text-center text-sm text-[#6A6C6A]">
            {tab === "upcoming" ? "No upcoming shoots." : "No past shoots yet."}
          </div>
        ) : (
          <div className="space-y-3">
            {list.map((shoot) => {
              const canRequest =
                tab === "upcoming" && shoot.status === "scheduled" && !shoot.rescheduleOpen;
              return (
                <div
                  key={shoot.id}
                  className="bg-white rounded-2xl border border-[rgba(14,15,12,0.12)] p-4 space-y-2"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#0E0F0C]">{shoot.title}</p>
                      <p className="text-sm text-[#6A6C6A]">{formatDate(shoot.date)}</p>
                    </div>
                    <span
                      className={`text-xs font-medium px-2.5 py-1 rounded-full capitalize ${
                        STATUS_STYLE[shoot.status] || "bg-gray-100 text-gray-600"
                      }`}
                    >
                      {shoot.status}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#6A6C6A]">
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
                      {" · "}
                      {shoot.shootType}
                    </span>
                    {shoot.team && <span>Team: {shoot.team.name}</span>}
                  </div>

                  {shoot.rescheduleOpen && shoot.rescheduleRequest && (
                    <p className="text-sm bg-amber-50 text-amber-800 rounded-xl px-3 py-2">
                      Reschedule requested for {formatDate(shoot.rescheduleRequest.requestedDate)}.
                      Your team will confirm the new date.
                    </p>
                  )}

                  {!shoot.rescheduleOpen && shoot.rescheduleRequest?.status === "accepted" && (
                    <p className="text-sm bg-[#9FE870]/20 text-[#163300] rounded-xl px-3 py-2">
                      Request accepted. Your team moved this shoot to{" "}
                      {formatDate(shoot.rescheduleRequest.requestedDate)}.
                      {shoot.rescheduleRequest.responseNote
                        ? ` ${shoot.rescheduleRequest.responseNote}`
                        : ""}
                    </p>
                  )}
                  {!shoot.rescheduleOpen && shoot.rescheduleRequest?.status === "declined" && (
                    <p className="text-sm bg-red-50 text-red-700 rounded-xl px-3 py-2">
                      Request declined
                      {shoot.rescheduleRequest.responseNote
                        ? `: ${shoot.rescheduleRequest.responseNote}`
                        : "."}
                    </p>
                  )}

                  {canRequest && (
                    <button
                      onClick={() => openReschedule(shoot)}
                      className="text-sm font-semibold px-4 py-1.5 rounded-full border border-[rgba(14,15,12,0.15)] hover:bg-gray-50 transition-colors"
                    >
                      Request reschedule
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Reschedule dialog */}
      {target && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4"
          onClick={() => !submitting && setTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            className="bg-white rounded-2xl p-6 w-full max-w-md space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h2 className="text-lg font-bold text-[#0E0F0C]">Request reschedule</h2>
              <p className="text-sm text-[#6A6C6A]">
                {target.title}, currently {formatDate(target.date)}
              </p>
            </div>
            <div className="space-y-1">
              <label htmlFor="preferred-date" className="text-sm font-medium text-[#0E0F0C]">
                Preferred date
              </label>
              <input
                id="preferred-date"
                type="date"
                min={minDate}
                value={requestedDate}
                onChange={(e) => setRequestedDate(e.target.value)}
                className="w-full text-sm rounded-xl border border-[rgba(14,15,12,0.15)] p-2.5 focus:outline-none focus:ring-2 focus:ring-[#9FE870]"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="reschedule-reason" className="text-sm font-medium text-[#0E0F0C]">
                Reason (optional)
              </label>
              <textarea
                id="reschedule-reason"
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full text-sm rounded-xl border border-[rgba(14,15,12,0.15)] p-2.5 focus:outline-none focus:ring-2 focus:ring-[#9FE870]"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                disabled={submitting}
                onClick={() => setTarget(null)}
                className="text-sm font-semibold px-4 py-1.5 rounded-full border border-[rgba(14,15,12,0.15)] hover:bg-gray-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                disabled={submitting || !requestedDate}
                onClick={submitReschedule}
                className="text-sm font-semibold px-4 py-1.5 rounded-full bg-[#9FE870] text-[#163300] hover:bg-[#8DD860] disabled:opacity-50"
              >
                {submitting ? "Sending…" : "Send request"}
              </button>
            </div>
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
