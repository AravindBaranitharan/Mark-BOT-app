"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  addDays,
  addMonths,
  differenceInCalendarDays,
  endOfDay,
  endOfMonth,
  format,
  getDay,
  isSameDay,
  isSameMonth,
  startOfDay,
  startOfMonth,
  subMonths,
} from "date-fns";
import {
  Ban,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Home,
  Sun,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { logger } from "@/lib/logger";
import { cn, formatDateLocal } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  CAPPED_LEAVE_TYPES,
  MONTHLY_PAID_LEAVE_LIMIT,
} from "@/lib/leave/policy";

type DayKind = "paid" | "lop" | "absent" | "wfh" | "holiday" | "pending" | "present";

interface DayInfo {
  kind: DayKind;
  /** Short text shown in the calendar cell */
  label: string;
  /** Full description for screen readers and the detail panel */
  description: string;
  leaveRequestId?: string | null;
  /** Attendance record id (absent for pending requests, which have no record yet) */
  attendanceId?: string;
}

const LEAVE_TYPE_LABELS: Record<string, string> = {
  SICK_LEAVE: "Sick Leave",
  CASUAL_LEAVE: "Casual Leave",
  EARNED_LEAVE: "Earned Leave",
  COMPENSATORY_LEAVE: "Compensatory Leave",
  LOSS_OF_PAY: "Loss of Pay",
  OTHER: "Other Leave",
};
const leaveTypeLabel = (type?: string | null) =>
  (type && LEAVE_TYPE_LABELS[type]) || "Leave";

// Every state is shown with text + icon as well as colour, so colour is never the only signal.
const KIND_STYLES: Record<
  DayKind,
  { chip: string; icon: React.ComponentType<{ className?: string }>; legend: string }
> = {
  paid: {
    chip: "bg-blue-100 text-blue-900 border-blue-300 dark:bg-blue-950 dark:text-blue-100 dark:border-blue-800",
    icon: CalendarCheck,
    legend: "Paid leave",
  },
  lop: {
    chip: "bg-amber-100 text-amber-950 border-amber-400 dark:bg-amber-950 dark:text-amber-100 dark:border-amber-700",
    icon: Ban,
    legend: "Loss of Pay",
  },
  absent: {
    chip: "bg-red-100 text-red-900 border-red-300 dark:bg-red-950 dark:text-red-100 dark:border-red-800",
    icon: XCircle,
    legend: "Absent",
  },
  wfh: {
    chip: "bg-violet-100 text-violet-900 border-violet-300 dark:bg-violet-950 dark:text-violet-100 dark:border-violet-800",
    icon: Home,
    legend: "Work from home",
  },
  holiday: {
    chip: "bg-slate-100 text-slate-900 border-slate-300 dark:bg-slate-800 dark:text-slate-100 dark:border-slate-600",
    icon: Sun,
    legend: "Holiday",
  },
  pending: {
    chip: "bg-background text-foreground border-dashed border-foreground/50",
    icon: Clock,
    legend: "Pending approval",
  },
  present: {
    chip: "",
    icon: CalendarCheck,
    legend: "Present",
  },
};

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const dayKey = (d: Date) => format(d, "yyyy-MM-dd");

interface StaffLeaveCalendarProps {
  userId: string;
  /** Whether the dialog/page showing the calendar is open; data loads only while open */
  active?: boolean;
  /** Directors / project managers can change a day between paid leave and Loss of Pay */
  canEdit?: boolean;
}

export function StaffLeaveCalendar({
  userId,
  active = true,
  canEdit = false,
}: StaffLeaveCalendarProps) {
  const [month, setMonth] = useState<Date>(() => startOfMonth(new Date()));
  const [attendances, setAttendances] = useState<any[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<any[]>([]);
  // Paid-leave allowance for the shown month: base days plus unused days carried over
  const [allowance, setAllowance] = useState({
    total: MONTHLY_PAID_LEAVE_LIMIT,
    carriedOver: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [focusDate, setFocusDate] = useState<Date>(() => new Date());
  const gridRef = useRef<HTMLDivElement>(null);
  const shouldFocusCell = useRef(false);

  // Start on the current month whenever a different staff member is opened
  useEffect(() => {
    setMonth(startOfMonth(new Date()));
    setFocusDate(new Date());
    setSelectedDate(null);
  }, [userId]);

  useEffect(() => {
    if (!active || !userId) return;
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(false);
      try {
        const params = new URLSearchParams({
          userId,
          startDate: formatDateLocal(startOfMonth(month)),
          endDate: formatDateLocal(endOfMonth(month)),
          calendarOnly: "true",
        });
        const balanceParams = new URLSearchParams({
          userId,
          year: String(month.getFullYear()),
          month: String(month.getMonth() + 1),
        });
        const [attRes, leaveRes, balanceRes] = await Promise.all([
          fetch(`/api/attendance?${params.toString()}`),
          fetch(`/api/leave-requests?${new URLSearchParams({ userId }).toString()}`),
          fetch(`/api/leave-balance?${balanceParams.toString()}`),
        ]);
        const [attJson, leaveJson, balanceJson] = await Promise.all([
          attRes.json(),
          leaveRes.json(),
          balanceRes.json(),
        ]);
        if (cancelled) return;
        if (!attJson.success || !leaveJson.success) throw new Error("load failed");
        setAttendances(attJson.data || []);
        setLeaveRequests(leaveJson.data || []);
        // If the balance can't be loaded, fall back to the base allowance rather than keeping the
        // previous month's (which would show a wrong "Available leaves" for this month)
        setAllowance(
          balanceJson.success
            ? {
                total: balanceJson.data.allowance ?? MONTHLY_PAID_LEAVE_LIMIT,
                carriedOver: balanceJson.data.carriedOver ?? 0,
              }
            : { total: MONTHLY_PAID_LEAVE_LIMIT, carriedOver: 0 },
        );
      } catch (e) {
        if (cancelled) return;
        logger.error("Failed to load staff leave calendar:", e);
        setError(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, [active, userId, month, reloadKey]);

  const requestsById = useMemo(
    () => new Map(leaveRequests.map((r) => [r.id, r])),
    [leaveRequests],
  );

  const pendingRequests = useMemo(
    () => leaveRequests.filter((r) => r.status === "PENDING"),
    [leaveRequests],
  );

  // One entry per calendar day that has something to show
  const days = useMemo(() => {
    const map = new Map<string, DayInfo>();
    for (const a of attendances) {
      const date = new Date(a.date);
      const key = dayKey(date);
      const type = a.leaveRequest?.leaveType as string | undefined;
      let info: DayInfo | null = null;
      if (a.status === "LEAVE") {
        info = {
          kind: "lop",
          label: "Loss of Pay",
          description:
            type && type !== "LOSS_OF_PAY"
              ? `Loss of Pay (beyond the paid leaves for the month, requested as ${leaveTypeLabel(type)})`
              : "Loss of Pay",
        };
      } else if (a.status === "ABSENT" && a.leaveRequest) {
        info = {
          kind: "paid",
          label: leaveTypeLabel(type),
          description: `${leaveTypeLabel(type)}, paid`,
        };
      } else if (a.status === "ABSENT") {
        info = { kind: "absent", label: "Absent", description: "Absent, no leave approved" };
      } else if (a.status === "WORK_FROM_HOME") {
        info = { kind: "wfh", label: "Work from home", description: "Working from home" };
      } else if (a.status === "HOLIDAY") {
        info = { kind: "holiday", label: "Holiday", description: "Holiday" };
      } else if (a.status === "PRESENT") {
        info = { kind: "present", label: "Present", description: "Present" };
      }
      if (info)
        map.set(key, {
          ...info,
          leaveRequestId: a.leaveRequest?.id || null,
          attendanceId: a.id,
        });
    }
    // Pending requests have no attendance row yet, so show them from the request itself
    for (const r of pendingRequests) {
      const start = startOfDay(new Date(r.startDate));
      const end = startOfDay(new Date(r.endDate));
      for (let d = start; d <= end; d = addDays(d, 1)) {
        if (!isSameMonth(d, month)) continue;
        const key = dayKey(d);
        if (map.has(key)) continue;
        map.set(key, {
          kind: "pending",
          label: `${leaveTypeLabel(r.leaveType)} (pending)`,
          description: `${leaveTypeLabel(r.leaveType)} requested, waiting for approval`,
          leaveRequestId: r.id,
        });
      }
    }
    return map;
  }, [attendances, pendingRequests, month]);

  const totals = useMemo(() => {
    let paidCapped = 0;
    let paidOther = 0;
    let lop = 0;
    let pending = 0;
    for (const a of attendances) {
      if (!isSameMonth(new Date(a.date), month)) continue;
      const type = a.leaveRequest?.leaveType;
      if (a.status === "LEAVE") lop++;
      else if (a.status === "ABSENT" && a.leaveRequest) {
        if (CAPPED_LEAVE_TYPES.includes(type)) paidCapped++;
        else paidOther++;
      }
    }
    days.forEach((d) => {
      if (d.kind === "pending") pending++;
    });
    return { paidCapped, paidOther, lop, pending, total: paidCapped + paidOther + lop };
  }, [attendances, days, month]);

  // Leave requests that touch this month, for the side list
  const monthRequests = useMemo(() => {
    const from = startOfMonth(month);
    const to = endOfDay(endOfMonth(month));
    return leaveRequests
      .filter(
        (r) =>
          r.status !== "CANCELLED" &&
          new Date(r.startDate) <= to &&
          new Date(r.endDate) >= from,
      )
      .sort(
        (a, b) =>
          new Date(a.startDate).getTime() - new Date(b.startDate).getTime(),
      )
      .map((r) => {
        const rows = attendances.filter((a) => a.leaveRequest?.id === r.id);
        return {
          ...r,
          paidDays: rows.filter((a) => a.status === "ABSENT").length,
          lopDays: rows.filter((a) => a.status === "LEAVE").length,
        };
      });
  }, [leaveRequests, attendances, month]);

  // Calendar grid: leading blanks, then every day of the month
  const monthStart = startOfMonth(month);
  const daysInMonth = endOfMonth(month).getDate();
  const leadingBlanks = getDay(monthStart);
  const cells: (Date | null)[] = [
    ...Array.from({ length: leadingBlanks }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => addDays(monthStart, i)),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const today = startOfDay(new Date());
  const tabbableDate = isSameMonth(focusDate, month) ? focusDate : monthStart;

  const moveFocus = useCallback(
    (date: Date) => {
      shouldFocusCell.current = true;
      setFocusDate(date);
      if (!isSameMonth(date, month)) setMonth(startOfMonth(date));
    },
    [month],
  );

  // Move DOM focus after the target cell has rendered (including after a month change)
  useEffect(() => {
    if (!shouldFocusCell.current || loading) return;
    shouldFocusCell.current = false;
    gridRef.current
      ?.querySelector<HTMLButtonElement>(`[data-date="${dayKey(focusDate)}"]`)
      ?.focus();
  }, [focusDate, month, loading]);

  const onCellKeyDown = (e: React.KeyboardEvent, date: Date) => {
    let next: Date | null = null;
    switch (e.key) {
      case "ArrowLeft":
        next = addDays(date, -1);
        break;
      case "ArrowRight":
        next = addDays(date, 1);
        break;
      case "ArrowUp":
        next = addDays(date, -7);
        break;
      case "ArrowDown":
        next = addDays(date, 7);
        break;
      case "Home":
        next = addDays(date, -getDay(date));
        break;
      case "End":
        next = addDays(date, 6 - getDay(date));
        break;
      case "PageUp":
        next = subMonths(date, 1);
        break;
      case "PageDown":
        next = addMonths(date, 1);
        break;
    }
    if (next) {
      e.preventDefault();
      moveFocus(next);
    }
  };

  const selectedInfo = selectedDate ? days.get(dayKey(selectedDate)) : undefined;
  const selectedRequest = selectedInfo?.leaveRequestId
    ? requestsById.get(selectedInfo.leaveRequestId)
    : undefined;

  // Admin override for one day: paid leave <-> Loss of Pay. Paid leave is stored as ABSENT
  // and Loss of Pay as LEAVE, the same as the automatic monthly-cap allocation.
  const editAction =
    canEdit && selectedInfo?.attendanceId
      ? selectedInfo.kind === "lop"
        ? {
            status: "ABSENT" as const,
            label: selectedInfo.leaveRequestId ? "Change to paid leave" : "Mark as Absent",
            overCap:
              !!selectedInfo.leaveRequestId &&
              CAPPED_LEAVE_TYPES.includes(selectedRequest?.leaveType) &&
              totals.paidCapped >= allowance.total,
          }
        : selectedInfo.kind === "paid"
          ? { status: "LEAVE" as const, label: "Change to Loss of Pay", overCap: false }
          : selectedInfo.kind === "absent"
            ? { status: "LEAVE" as const, label: "Mark as Loss of Pay", overCap: false }
            : null
      : null;

  const applyEdit = async () => {
    if (!editAction || !selectedInfo?.attendanceId || !selectedDate) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/attendance/${selectedInfo.attendanceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: editAction.status }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || "Update failed");
      toast.success(
        `${format(selectedDate, "MMM d")} is now ${
          editAction.status === "LEAVE" ? "Loss of Pay" : selectedInfo.leaveRequestId ? "paid leave" : "Absent"
        }`,
      );
      setReloadKey((k) => k + 1);
    } catch (e) {
      logger.error("Failed to update leave day:", e);
      toast.error("Couldn't update this day");
    } finally {
      setSaving(false);
    }
  };

  const statusText = (s: string) =>
    s === "APPROVED" ? "Approved" : s === "PENDING" ? "Pending" : s === "REJECTED" ? "Rejected" : s;

  const paidPercent = Math.min(
    100,
    Math.round((totals.paidCapped / allowance.total) * 100),
  );

  return (
    <div className="space-y-4">
      {/* Month navigation */}
      <div className="flex flex-wrap items-center gap-2">
        <h3
          className="text-xl font-semibold mr-auto"
          aria-live="polite"
          aria-atomic="true"
        >
          {format(month, "MMMM yyyy")}
        </h3>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setMonth(startOfMonth(new Date()))}
          disabled={isSameMonth(month, new Date())}
        >
          Today
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label={`Previous month, ${format(subMonths(month, 1), "MMMM yyyy")}`}
          onClick={() => setMonth(subMonths(month, 1))}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          aria-label={`Next month, ${format(addMonths(month, 1), "MMMM yyyy")}`}
          onClick={() => setMonth(addMonths(month, 1))}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      {/* Totals for the month */}
      <div
        className="grid grid-cols-2 lg:grid-cols-5 gap-3"
        role="group"
        aria-label={`Leave totals for ${format(month, "MMMM yyyy")}`}
      >
        <div className="rounded-lg border p-3 border-blue-300 bg-blue-50 dark:border-blue-800 dark:bg-blue-950">
          <p className="text-sm text-muted-foreground">Available leaves</p>
          <p className="text-2xl font-bold">
            {Math.max(0, allowance.total - totals.paidCapped)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {allowance.carriedOver > 0
              ? `Includes ${allowance.carriedOver} carried over`
              : "Paid sick or casual days left"}
          </p>
        </div>
        <div className="rounded-lg border p-3">
          <p className="text-sm text-muted-foreground">Paid leave used</p>
          <p className="text-2xl font-bold">
            {totals.paidCapped}
            <span className="text-base font-medium text-muted-foreground">
              {" "}
              of {allowance.total}
            </span>
          </p>
          <div
            className="mt-2 h-2 rounded-full bg-muted overflow-hidden"
            role="progressbar"
            aria-label="Paid leaves used this month"
            aria-valuemin={0}
            aria-valuemax={allowance.total}
            aria-valuenow={Math.min(totals.paidCapped, allowance.total)}
          >
            <div
              className="h-full bg-blue-600"
              style={{ width: `${paidPercent}%` }}
            />
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {allowance.carriedOver > 0
              ? `Sick and casual. Includes ${allowance.carriedOver} carried over from earlier months`
              : "Sick and casual. Unused days carry over until December"}
          </p>
        </div>
        <div className="rounded-lg border p-3">
          <p className="text-sm text-muted-foreground">Loss of Pay days</p>
          <p className="text-2xl font-bold">{totals.lop}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {totals.lop > 0 ? "Salary deduction applies" : "No deductions"}
          </p>
        </div>
        <div className="rounded-lg border p-3">
          <p className="text-sm text-muted-foreground">Total leave days</p>
          <p className="text-2xl font-bold">{totals.total}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {totals.paidCapped + totals.paidOther} paid, {totals.lop} unpaid
          </p>
        </div>
        <div className="rounded-lg border p-3">
          <p className="text-sm text-muted-foreground">Pending approval</p>
          <p className="text-2xl font-bold">{totals.pending}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {totals.pending === 1 ? "day" : "days"} requested
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_280px] gap-4">
        {/* Month grid */}
        <div className="space-y-3" aria-busy={loading}>
          {error ? (
            <div
              role="alert"
              className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:bg-red-950 dark:text-red-100"
            >
              Couldn&apos;t load this month. Use the arrows to try again.
            </div>
          ) : loading ? (
            <Skeleton className="h-[480px] w-full" />
          ) : (
            <div
              ref={gridRef}
              role="grid"
              aria-label={`Leave calendar, ${format(month, "MMMM yyyy")}`}
              className="rounded-lg border overflow-hidden"
            >
              <div role="row" className="grid grid-cols-7 border-b bg-muted/50">
                {WEEKDAYS.map((w, i) => (
                  <div
                    key={w}
                    role="columnheader"
                    aria-label={WEEKDAY_NAMES[i]}
                    className="px-2 py-2 text-center text-xs font-semibold uppercase tracking-wide text-muted-foreground"
                  >
                    {w}
                  </div>
                ))}
              </div>
              {Array.from({ length: cells.length / 7 }, (_, week) => (
                <div
                  key={week}
                  role="row"
                  className="grid grid-cols-7 border-b last:border-b-0"
                >
                  {cells.slice(week * 7, week * 7 + 7).map((date, i) => {
                    if (!date) {
                      return (
                        <div
                          key={`blank-${week}-${i}`}
                          role="gridcell"
                          aria-hidden="true"
                          className="min-h-[88px] bg-muted/20 border-r last:border-r-0"
                        />
                      );
                    }
                    const info = days.get(dayKey(date));
                    const style = info ? KIND_STYLES[info.kind] : null;
                    const Icon = style?.icon;
                    const isToday = isSameDay(date, today);
                    const isSelected = !!selectedDate && isSameDay(date, selectedDate);
                    const isWeekend = getDay(date) === 0 || getDay(date) === 6;
                    return (
                      <div
                        key={dayKey(date)}
                        role="gridcell"
                        aria-selected={isSelected}
                        className={cn(
                          "min-h-[88px] border-r last:border-r-0",
                          isWeekend && "bg-muted/30",
                        )}
                      >
                        <button
                          type="button"
                          data-date={dayKey(date)}
                          tabIndex={isSameDay(date, tabbableDate) ? 0 : -1}
                          onClick={() => {
                            setSelectedDate(date);
                            setFocusDate(date);
                          }}
                          onKeyDown={(e) => onCellKeyDown(e, date)}
                          aria-label={`${format(date, "EEEE, MMMM d, yyyy")}${
                            isToday ? ", today" : ""
                          }: ${info ? info.description : "no record"}`}
                          className={cn(
                            "flex h-full min-h-[88px] w-full flex-col items-stretch gap-1 p-1.5 text-left",
                            "hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                            isSelected && "bg-accent",
                          )}
                        >
                          <span
                            className={cn(
                              "inline-flex h-7 w-7 items-center justify-center self-start rounded-full text-sm",
                              isToday
                                ? "bg-primary text-primary-foreground font-semibold"
                                : "font-medium",
                            )}
                          >
                            {date.getDate()}
                          </span>
                          {info && info.kind !== "present" && style && Icon && (
                            <span
                              className={cn(
                                "flex items-start gap-1 rounded border px-1.5 py-1 text-xs font-medium leading-tight",
                                style.chip,
                              )}
                              title={info.description}
                            >
                              <Icon className="mt-px h-3 w-3 shrink-0" aria-hidden="true" />
                              <span className="min-w-0 break-words">{info.label}</span>
                            </span>
                          )}
                          {info?.kind === "present" && (
                            <span className="flex items-center gap-1 text-xs text-green-800 dark:text-green-300">
                              <span
                                className="h-2 w-2 rounded-full bg-green-600"
                                aria-hidden="true"
                              />
                              Present
                            </span>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          )}

          {/* Legend */}
          <ul className="flex flex-wrap gap-x-4 gap-y-2" aria-label="Legend">
            {(["paid", "lop", "absent", "wfh", "holiday", "pending"] as DayKind[]).map(
              (kind) => {
                const { chip, icon: Icon, legend } = KIND_STYLES[kind];
                return (
                  <li key={kind} className="flex items-center gap-1.5 text-xs">
                    <span
                      className={cn(
                        "flex h-5 w-5 items-center justify-center rounded border",
                        chip,
                      )}
                    >
                      <Icon className="h-3 w-3" aria-hidden="true" />
                    </span>
                    {legend}
                  </li>
                );
              },
            )}
          </ul>

          {/* Selected day */}
          <div
            className="rounded-lg border p-3 text-sm"
            aria-live="polite"
            aria-atomic="true"
          >
            {selectedDate ? (
              <div className="space-y-1">
                <p className="font-semibold">
                  {format(selectedDate, "EEEE, MMMM d, yyyy")}
                </p>
                <p>{selectedInfo ? selectedInfo.description : "No attendance record for this day."}</p>
                {selectedRequest && (
                  <p className="text-muted-foreground">
                    Request: {leaveTypeLabel(selectedRequest.leaveType)},{" "}
                    {statusText(selectedRequest.status)}. Reason: {selectedRequest.reason}
                  </p>
                )}
                {editAction && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={applyEdit}
                      disabled={saving}
                    >
                      {saving ? "Saving..." : editAction.label}
                    </Button>
                    {editAction.overCap && (
                      <span className="text-xs text-muted-foreground">
                        This goes over the {allowance.total} paid leaves for the month.
                      </span>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-muted-foreground">
                Select a day to see its details. Use the arrow keys to move between days.
              </p>
            )}
          </div>
        </div>

        {/* Leave requests this month */}
        <section aria-labelledby="month-leaves-heading" className="space-y-2">
          <h4 id="month-leaves-heading" className="text-sm font-semibold">
            Leave requests in {format(month, "MMMM")}
          </h4>
          {loading ? (
            <Skeleton className="h-40 w-full" />
          ) : monthRequests.length === 0 ? (
            <p className="rounded-lg border p-4 text-sm text-muted-foreground">
              No leave requests this month.
            </p>
          ) : (
            <ul className="space-y-2 max-h-[560px] overflow-y-auto pr-1">
              {monthRequests.map((r) => {
                const start = new Date(r.startDate);
                const end = new Date(r.endDate);
                const dayCount = differenceInCalendarDays(end, start) + 1;
                return (
                  <li key={r.id} className="rounded-lg border p-3 text-sm space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium">
                        {isSameDay(start, end)
                          ? format(start, "MMM d")
                          : `${format(start, "MMM d")} to ${format(end, "MMM d")}`}
                        <span className="ml-1 text-muted-foreground font-normal">
                          ({dayCount} {dayCount === 1 ? "day" : "days"})
                        </span>
                      </p>
                      <span className="shrink-0 rounded border px-1.5 py-0.5 text-xs font-medium">
                        {statusText(r.status)}
                      </span>
                    </div>
                    <p className="text-muted-foreground">
                      {leaveTypeLabel(r.leaveType)}
                    </p>
                    {r.status === "APPROVED" && (
                      <p className="text-xs">
                        {r.paidDays} paid, {r.lopDays} Loss of Pay
                      </p>
                    )}
                    <p className="text-xs text-muted-foreground line-clamp-2">
                      {r.reason}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
