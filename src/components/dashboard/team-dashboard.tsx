"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { logger } from "@/lib/logger";
import Link from "next/link";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { User, Mail, Phone, UserCheck } from "lucide-react";
import { format } from "date-fns";
import { useAblyChannel } from "@/contexts/ably-provider";
import { TodayTodosCard } from "./today-todos-card";
import { MyWorkCard } from "./my-work-card";
import { PendingRequestsCard } from "./pending-requests-card";
import { AttendanceQuickStats } from "./attendance-quick-stats";
import { AttendanceCard } from "./attendance-card";
import { AttendanceSummaryCard } from "./attendance-summary-card";
import { AttendanceHistoryTable } from "./attendance-history-table";
import { AttendanceCalendarCard } from "./attendance-calendar-card";
import { LeaveRequestDialog } from "@/components/attendance/leave-request-dialog";
import { UserRole } from "@prisma/client";

interface TeamDashboardProps {
  userId: string;
  userName?: string | null;
  userEmail?: string | null;
  userPhone?: string | null;
  userPosition?: string | null;
  userRole?: UserRole;
}

export function TeamDashboard({
  userId,
  userName,
  userEmail,
  userPhone,
  userPosition,
  userRole,
}: TeamDashboardProps) {
  const [todayAttendance, setTodayAttendance] = useState<any>(null);
  const [attendanceStats, setAttendanceStats] = useState<any>(null);
  const [pendingLeaves, setPendingLeaves] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showLeaveDialog, setShowLeaveDialog] = useState(false);
  const [attendanceLoading, setAttendanceLoading] = useState(true);
  const [statsLoading, setStatsLoading] = useState(true);
  const [requestsLoading, setRequestsLoading] = useState(true);

  // Fetch today's attendance
  const todayAttendanceFetchingRef = useRef<boolean>(false);
  const lastUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!userId) return;

    // Reset if userId changed
    if (lastUserIdRef.current !== userId) {
      lastUserIdRef.current = userId;
      todayAttendanceFetchingRef.current = false;
    }

    // Skip if currently fetching
    if (todayAttendanceFetchingRef.current) {
      return;
    }

    todayAttendanceFetchingRef.current = true;
    let isMounted = true;
    const fetchTodayAttendance = async () => {
      try {
        setAttendanceLoading(true);
        const { getTodayLocalString } = await import("@/lib/utils");
        const todayString = getTodayLocalString();
        const response = await fetch(
          `/api/attendance?startDate=${todayString}&endDate=${todayString}&userId=${userId}`
        );
        const json = await response.json();
        if (isMounted && json.success && json.data && json.data.length > 0) {
          setTodayAttendance(json.data[0]);
        } else if (isMounted) {
          setTodayAttendance(null);
        }
      } catch (error) {
        logger.error("Failed to fetch today's attendance:", error);
      } finally {
        todayAttendanceFetchingRef.current = false;
        if (isMounted) {
          setAttendanceLoading(false);
        }
      }
    };

    fetchTodayAttendance();

    return () => {
      isMounted = false;
      todayAttendanceFetchingRef.current = false;
    };
  }, [userId]);

  // Fetch attendance stats for current month
  const statsFetchingRef = useRef<boolean>(false);
  const lastStatsUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!userId) return;

    // Reset if userId changed
    if (lastStatsUserIdRef.current !== userId) {
      lastStatsUserIdRef.current = userId;
      statsFetchingRef.current = false;
    }

    // Skip if currently fetching
    if (statsFetchingRef.current) {
      return;
    }

    statsFetchingRef.current = true;
    let isMounted = true;
    const fetchStats = async () => {
      try {
        setStatsLoading(true);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
        const endOfMonth = new Date(
          today.getFullYear(),
          today.getMonth() + 1,
          0
        );
        const response = await fetch(
          `/api/attendance/stats?userId=${userId}&startDate=${startOfMonth.toISOString()}&endDate=${endOfMonth.toISOString()}`
        );
        const json = await response.json();
        if (isMounted && json.success) {
          setAttendanceStats(json.data);
        }
      } catch (error) {
        logger.error("Failed to fetch attendance stats:", error);
      } finally {
        statsFetchingRef.current = false;
        if (isMounted) {
          setStatsLoading(false);
        }
      }
    };

    fetchStats();

    return () => {
      isMounted = false;
      statsFetchingRef.current = false;
    };
  }, [userId]);

  const fetchLeaveRequests = useCallback(async () => {
    if (!userId) return;
    try {
      setRequestsLoading(true);
      const leavesResponse = await fetch(`/api/leave-requests?userId=${userId}`);
      const leavesJson = await leavesResponse.json();
      if (leavesJson.success) setPendingLeaves(leavesJson.data || []);
    } catch (error) {
      logger.error("Failed to fetch leave requests:", error);
    } finally {
      setRequestsLoading(false);
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    fetchLeaveRequests();
  }, [fetchLeaveRequests]);

  useAblyChannel(
    userId ? `leave-requests:user:${userId}` : "",
    useCallback(() => {
      fetchLeaveRequests();
    }, [fetchLeaveRequests]),
  );

  const handleRequestLeave = useCallback(() => {
    setShowLeaveDialog(true);
  }, []);

  const handleAttendanceUpdate = useCallback((attendance: any) => {
    setTodayAttendance(attendance);
  }, []);

  const userInitials = useMemo(() => {
    if (!userName) return "U";
    const parts = userName.split(" ");
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return userName[0].toUpperCase();
  }, [userName]);

  return (
    <div className="space-y-6">
      {/* Header Section */}
      <header className="flex flex-col gap-2">
        <div className="flex items-center gap-2 sm:gap-3">
          <div className="flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-lg bg-primary/10 flex-shrink-0">
            <User className="h-4 w-4 sm:h-5 sm:w-5 text-primary" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-xl sm:text-2xl lg:text-3xl font-bold text-foreground truncate">
              Welcome back, {userName || "User"}!
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              {format(new Date(), "EEEE, MMMM d, yyyy")}
            </p>
          </div>
        </div>
        {attendanceStats && (
          <div className="flex gap-2 sm:gap-4 mt-2 flex-wrap">
            <Badge variant="secondary" className="text-xs">
              This month: <strong>{attendanceStats.present} present</strong>,{" "}
              <strong>{attendanceStats.leave} on leave</strong>
            </Badge>
          </div>
        )}
      </header>

      {/* Quick Stats */}
      <AttendanceQuickStats userId={userId} />

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left Column - Attendance and Calendar */}
        <div className="lg:col-span-2 space-y-6">
          {/* Today's Attendance and Calendar - Side by Side */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* First Column - Today's Attendance and Summary */}
            <div className="lg:col-span-1 space-y-6">
              {/* Today's Attendance Card */}
              <AttendanceCard
                userId={userId}
                todayAttendance={todayAttendance}
                onAttendanceUpdate={handleAttendanceUpdate}
                onRequestLeave={handleRequestLeave}
                userRole={userRole}
              />

              {/* Attendance Summary Card - Below Today's Attendance */}
              <AttendanceSummaryCard stats={attendanceStats} />
            </div>

            {/* Second Column - Attendance Calendar */}
            <div className="lg:col-span-1">
              <AttendanceCalendarCard userId={userId} />
            </div>
          </div>
        </div>

        {/* Right Column - Info and Summary */}
        <div className="space-y-6">
          {/* My Info Card - Moved to top */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base sm:text-lg font-semibold">
                <User className="h-4 w-4 sm:h-5 sm:w-5 text-primary" />
                My Info
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-3 sm:gap-4">
                <Avatar className="h-10 w-10 sm:h-12 sm:w-12 flex-shrink-0">
                  <AvatarFallback className="text-sm sm:text-base">{userInitials}</AvatarFallback>
                </Avatar>
                <div className="flex flex-col min-w-0 flex-1">
                  <span className="text-sm sm:text-base font-semibold truncate">{userName || "User"}</span>
                  {userPosition && (
                    <span className="text-xs sm:text-sm text-muted-foreground truncate">
                      {userPosition}
                    </span>
                  )}
                </div>
              </div>
              {userEmail && (
                <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
                  <Mail className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground flex-shrink-0" />
                  <span className="text-muted-foreground truncate">{userEmail}</span>
                </div>
              )}
              {userPhone && (
                <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
                  <Phone className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground flex-shrink-0" />
                  <span className="text-muted-foreground truncate">{userPhone}</span>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Pending Requests Card - Moved to bottom */}
          <PendingRequestsCard
            pendingLeaves={pendingLeaves}
            onRequestLeave={handleRequestLeave}
          />
        </div>
      </div>

      {/* Separate Grid for My Todos and Attendance History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* My Work (board tasks + scripts to write) and today's assigned todos - Half Width */}
        <div className="space-y-6 lg:col-span-1">
          <MyWorkCard />
          <TodayTodosCard userId={userId} hideWhenEmpty />
        </div>

        {/* Attendance History - Half Width */}
        <div className="lg:col-span-1">
          <AttendanceHistoryTable userId={userId} days={14} />
        </div>
      </div>

      {/* Dialogs */}
      <LeaveRequestDialog
        open={showLeaveDialog}
        onOpenChange={setShowLeaveDialog}
        onSuccess={() => {
          setShowLeaveDialog(false);
          fetchLeaveRequests();
        }}
      />
    </div>
  );
}
