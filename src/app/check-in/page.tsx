"use client";

import { useState, useEffect, useCallback } from "react";
import { useSession } from "next-auth/react";
import { UserRole } from "@prisma/client";
import { format } from "date-fns";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Clock,
  CheckCircle2,
  Timer,
  CalendarCheck,
  UserCheck,
  Calendar,
} from "lucide-react";
import { AttendanceCard } from "@/components/dashboard/attendance-card";
import { AttendanceSummaryCard } from "@/components/dashboard/attendance-summary-card";
import { AttendanceCalendarCard } from "@/components/dashboard/attendance-calendar-card";
import { AttendanceHistoryTable } from "@/components/dashboard/attendance-history-table";
import { RequestStatusSection } from "@/components/attendance/request-status-section";
import { LeaveRequestDialog } from "@/components/attendance/leave-request-dialog";
import { toast } from "sonner";
import { useAblyChannel } from "@/contexts/ably-provider";

// Hour-wise check-in slots: 11 AM, 1 PM, 3 PM, 5 PM, 7 PM
const CHECK_IN_SLOTS = [
  { hour: 11, label: "11:00 AM" },
  { hour: 13, label: "1:00 PM" },
  { hour: 15, label: "3:00 PM" },
  { hour: 17, label: "5:00 PM" },
  { hour: 19, label: "7:00 PM" },
];

export default function CheckInPage() {
  const { data: session, status } = useSession();
  const userId = session?.user?.id;
  const userRole = session?.user?.role as UserRole;

  const [loading, setLoading] = useState(true);
  const [todayAttendance, setTodayAttendance] = useState<any>(null);
  const [attendanceStats, setAttendanceStats] = useState<any>(null);
  const [showLeaveDialog, setShowLeaveDialog] = useState(false);
  const [hourlyCheckIns, setHourlyCheckIns] = useState<
    Record<string, string | null>
  >({});
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);

  // Determine whether the current time is within a slot's 2-hour window,
  // and whether that slot has already been checked in.
  const getSlotStatus = (hour: number) => {
    const now = new Date();
    const currentHour = now.getHours();
    const currentMinute = now.getMinutes();
    const nowMinutes = currentHour * 60 + currentMinute;
    const slotStart = hour * 60;
    const slotEnd = slotStart + 120; // 2-hour window
    return {
      isWithinWindow: nowMinutes >= slotStart && nowMinutes < slotEnd,
      isPastWindow: nowMinutes >= slotEnd,
      isChecked: !!hourlyCheckIns[`${hour}`],
    };
  };

  const handleHourlyCheckIn = async (hour: number) => {
    const now = new Date();
    // Optimistic update
    setHourlyCheckIns((prev) => ({ ...prev, [hour]: now.toISOString() }));
    try {
      const res = await fetch("/api/attendance/hourly", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slotHour: hour }),
      });
      const json = await res.json();
      if (!json.success) {
        throw new Error(json.error || "Failed to save hourly check-in");
      }
      const ts = json.data?.checkInAt ?? now.toISOString();
      setHourlyCheckIns((prev) => ({ ...prev, [hour]: ts }));
      toast.success(
        `Checked in at ${format(
          new Date(ts),
          "h:mm a",
        )} for ${
          CHECK_IN_SLOTS.find((s) => s.hour === hour)?.label ?? "slot"
        }`,
      );
    } catch {
      // Roll back optimistic update on failure
      setHourlyCheckIns((prev) => {
        const next = { ...prev };
        next[hour] = prev[hour] ?? null;
        return next;
      });
      toast.error("Failed to record hourly check-in");
    }
  };

  const fetchTodayAttendance = useCallback(async () => {
    if (!userId) return;
    try {
      const today = new Date();
      const todayStr = format(today, "yyyy-MM-dd");
      const res = await fetch(
        `/api/attendance?startDate=${todayStr}&endDate=${todayStr}&userId=${userId}`,
      );
      const json = await res.json();
      if (json.success && json.data?.length > 0) {
        setTodayAttendance(json.data[0]);
      } else {
        setTodayAttendance(null);
      }
    } catch {
      setTodayAttendance(null);
    }
  }, [userId]);

  const fetchStats = useCallback(async () => {
    if (!userId) return;
    try {
      const today = new Date();
      const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
      const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      const res = await fetch(
        `/api/attendance/stats?userId=${userId}&startDate=${startOfMonth.toISOString()}&endDate=${endOfMonth.toISOString()}`,
      );
      const json = await res.json();
      if (json.success) setAttendanceStats(json.data);
    } catch {
      setAttendanceStats(null);
    }
  }, [userId]);

  const fetchHourlyCheckIns = useCallback(async () => {
    if (!userId) return;
    try {
      const today = new Date();
      const todayStr = format(today, "yyyy-MM-dd");
      const res = await fetch(`/api/attendance/hourly?date=${todayStr}`);
      const json = await res.json();
      if (json.success && json.data) {
        const map: Record<string, string | null> = {};
        CHECK_IN_SLOTS.forEach((slot) => {
          const ts = json.data[slot.hour];
          map[`${slot.hour}`] = ts ?? null;
        });
        setHourlyCheckIns(map);
      }
    } catch {
      // Ignore errors; keep local state
    }
  }, [userId]);

  useEffect(() => {
    if (status === "loading") return;
    setLoading(false);
  }, [status]);

  useEffect(() => {
    fetchTodayAttendance();
    fetchStats();
    fetchHourlyCheckIns();
  }, [fetchTodayAttendance, fetchStats, fetchHourlyCheckIns]);

  // Real-time updates: attendance changes
  useAblyChannel(
    userId ? `attendance:user:${userId}` : "",
    useCallback(
      () => {
        // Refresh today's attendance, stats, and history table
        fetchTodayAttendance();
        fetchStats();
        setHistoryRefreshKey((prev) => prev + 1);
      },
      [fetchTodayAttendance, fetchStats],
    ),
  );

  // Real-time updates: hourly check-ins
  useAblyChannel(
    userId ? `attendance:hourly:user:${userId}` : "",
    useCallback(
      (data: { slotHour?: number; checkInAt?: string }) => {
        if (!data?.slotHour || !data?.checkInAt) return;
        setHourlyCheckIns((prev) => ({
          ...prev,
          [data.slotHour as number]: data.checkInAt as string,
        }));
      },
      [],
    ),
  );

  const handleAttendanceUpdate = useCallback(
    async (attendance: any) => {
      setTodayAttendance(attendance);
      await fetchStats();
    },
    [fetchStats],
  );

  if (status === "loading" || loading || !userId) {
    return (
      <DashboardLayout loading>
        <div className="h-64 animate-pulse rounded-lg bg-muted" />
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-6">
        {/* Header */}
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Check-in
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Hourly check-ins from 11 AM to 7 PM, plus your attendance and leave
          </p>
        </div>

        {/* Hour-wise Check-in Section */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Timer className="h-5 w-5" />
              Hour-wise Check-in
            </CardTitle>
            <CardDescription>
              Check in at each 2-hour interval. Slots: 11 AM, 1 PM, 3 PM, 5 PM,
              7 PM.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-4">
              {CHECK_IN_SLOTS.map((slot) => {
                const { isWithinWindow, isPastWindow, isChecked } =
                  getSlotStatus(slot.hour);
                return (
                  <Button
                    key={slot.hour}
                    variant={isChecked ? "secondary" : "outline"}
                    className="h-24 flex flex-col gap-2"
                    onClick={() => !isChecked && handleHourlyCheckIn(slot.hour)}
                    disabled={!isWithinWindow || isChecked}
                  >
                    <span className="text-lg font-semibold">{slot.label}</span>
                    {isChecked ? (
                      <CheckCircle2 className="h-5 w-5 text-green-600" />
                    ) : isWithinWindow ? (
                      <span className="text-xs text-muted-foreground">
                        Check in
                      </span>
                    ) : isPastWindow ? (
                      <span className="text-xs text-muted-foreground">
                        Window closed
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        Upcoming
                      </span>
                    )}
                  </Button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* Today's Stats */}
        {attendanceStats && (
          <div className="flex gap-2 flex-wrap">
            <Badge variant="secondary" className="text-xs">
              This month: <strong>{attendanceStats.present} present</strong>,{" "}
              <strong>{attendanceStats.leave} on leave</strong>
            </Badge>
          </div>
        )}

        {/* Main Grid: Morning Login + Calendar + Records */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-6">
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <AttendanceCard
                userId={userId}
                todayAttendance={todayAttendance}
                onAttendanceUpdate={handleAttendanceUpdate}
                onRequestLeave={() => setShowLeaveDialog(true)}
                userRole={userRole}
              />
              <AttendanceSummaryCard stats={attendanceStats} />
            </div>
          </div>
          <div className="space-y-6">
            <AttendanceCalendarCard userId={userId} />
          </div>
        </div>

        {/* Attendance Records + Leave Requests (stacked) */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UserCheck className="h-5 w-5" />
                Attendance Records
              </CardTitle>
              <CardDescription>Your recent attendance history</CardDescription>
            </CardHeader>
            <CardContent>
              <AttendanceHistoryTable
                userId={userId}
                days={14}
                variant="bare"
                hourlyCheckInsForToday={CHECK_IN_SLOTS.map(
                  (slot, index) => hourlyCheckIns[`${slot.hour}`] ?? null
                )}
                key={historyRefreshKey}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <CalendarCheck className="h-5 w-5" />
                  Leave Requests
                </CardTitle>
                <CardDescription>
                  Your permission and leave request status
                </CardDescription>
              </div>
              {/* Directors approve leave; they don't request it */}
              {userRole !== UserRole.DIRECTOR && (
                <Button
                  size="sm"
                  className="w-full sm:w-auto"
                  onClick={() => setShowLeaveDialog(true)}
                >
                  Request Leave
                </Button>
              )}
            </CardHeader>
            <CardContent>
              <RequestStatusSection variant="bare" />
            </CardContent>
          </Card>
        </div>
      </div>

      <LeaveRequestDialog
        open={showLeaveDialog}
        onOpenChange={setShowLeaveDialog}
        onSuccess={() => {
          setShowLeaveDialog(false);
        }}
      />
    </DashboardLayout>
  );
}
