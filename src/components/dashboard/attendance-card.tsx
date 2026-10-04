"use client";

import { useState } from "react";
import { logger } from "@/lib/logger";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Clock,
  CheckCircle2,
  XCircle,
  Calendar,
  CalendarCheck,
  AlertCircle,
  Plus,
  Timer,
} from "lucide-react";
import { format, differenceInHours, differenceInMinutes } from "date-fns";
import { AttendanceStatus, UserRole } from "@prisma/client";
import { toast } from "sonner";
import { getTodayLocal, formatDateLocal, isSameDayLocal } from "@/lib/utils";

interface AttendanceCardProps {
  userId: string;
  todayAttendance: any;
  onAttendanceUpdate: (attendance: any) => void;
  onRequestLeave: () => void;
  userRole?: UserRole;
}

export function AttendanceCard({
  userId,
  todayAttendance,
  onAttendanceUpdate,
  onRequestLeave,
  userRole,
}: AttendanceCardProps) {
  const [loading, setLoading] = useState(false);
  const today = getTodayLocal();

  // Only team managers and team members cannot mark themselves as absent
  // They can only check in, check out, and request leave
  // Project managers and directors can mark people as absent
  const restrictedRoles = [
    UserRole.TEAM_MANAGER,
    UserRole.TEAM_MEMBER,
  ] as const;
  const canMarkAbsent =
    !userRole ||
    !restrictedRoles.includes(userRole as (typeof restrictedRoles)[number]);

  // Calculate working hours
  const calculateWorkingHours = () => {
    if (!todayAttendance?.checkInTime || !todayAttendance?.checkOutTime) {
      return null;
    }
    const checkIn = new Date(todayAttendance.checkInTime);
    const checkOut = new Date(todayAttendance.checkOutTime);
    const totalMinutes = differenceInMinutes(checkOut, checkIn);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return { hours, minutes, totalMinutes };
  };

  const workingHours = calculateWorkingHours();

  const handleCheckIn = async () => {
    // Store previous state for rollback
    const previousAttendance = todayAttendance ? { ...todayAttendance } : null;
    
    // Get current date and time
    const now = new Date();
    const todayDate = getTodayLocal();
    const todayDateString = formatDateLocal(todayDate);

    // Optimistic update - update UI immediately
    const optimisticAttendance = {
      id: todayAttendance?.id || `temp-${Date.now()}`,
      userId,
      date: todayDateString,
      status: "PRESENT" as AttendanceStatus,
      checkInTime: now.toISOString(),
      checkOutTime: todayAttendance?.checkOutTime || null,
      notes: todayAttendance?.notes || null,
      leaveRequestId: todayAttendance?.leaveRequestId || null,
    };
    onAttendanceUpdate(optimisticAttendance);

    setLoading(true);

    try {
      const response = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: todayDateString, // Today's date as YYYY-MM-DD in local timezone
          status: "PRESENT",
          checkInTime: now.toISOString(), // Current date and time
        }),
      });

      const json = await response.json();
      if (json.success) {
        // Update with actual server data
        onAttendanceUpdate(json.data);
        toast.success(`Logged in at ${format(now, "h:mm a")}`);
      } else {
        // Rollback on error
        if (previousAttendance) {
          onAttendanceUpdate(previousAttendance);
        }
        toast.error(json.error || "Failed to log in");
      }
    } catch (error) {
      // Rollback on network error
      if (previousAttendance) {
        onAttendanceUpdate(previousAttendance);
      }
      logger.error("Check-in error:", error);
      toast.error("Failed to log in");
    } finally {
      setLoading(false);
    }
  };

  const handleCheckOut = async () => {
    if (!todayAttendance) return;

    // Store previous state for rollback
    const previousAttendance = { ...todayAttendance };
    
    const now = new Date();

    // Optimistic update - update UI immediately
    const optimisticAttendance = {
      ...todayAttendance,
      checkOutTime: now.toISOString(),
    };
    onAttendanceUpdate(optimisticAttendance);

    setLoading(true);

    try {
      const response = await fetch(`/api/attendance/${todayAttendance.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkOutTime: now.toISOString(),
        }),
      });

      const json = await response.json();
      if (json.success) {
        // Update with actual server data
        onAttendanceUpdate(json.data);
        toast.success("Logged out successfully");
      } else {
        // Rollback on error
        onAttendanceUpdate(previousAttendance);
        toast.error(json.error || "Failed to log out");
      }
    } catch (error) {
      // Rollback on network error
      onAttendanceUpdate(previousAttendance);
      logger.error("Check-out error:", error);
      toast.error("Failed to log out");
    } finally {
      setLoading(false);
    }
  };

  const handleMarkAbsent = async () => {
    // Store previous state for rollback
    const previousAttendance = todayAttendance ? { ...todayAttendance } : null;
    
    const todayDateString = formatDateLocal(today);

    // Optimistic update - update UI immediately
    const optimisticAttendance = {
      id: todayAttendance?.id || `temp-${Date.now()}`,
      userId,
      date: todayDateString,
      status: "ABSENT" as AttendanceStatus,
      checkInTime: null,
      checkOutTime: null,
      notes: todayAttendance?.notes || null,
      leaveRequestId: todayAttendance?.leaveRequestId || null,
    };
    onAttendanceUpdate(optimisticAttendance);

    setLoading(true);

    try {
      const response = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: todayDateString, // Today's date as YYYY-MM-DD in local timezone
          status: "ABSENT",
        }),
      });

      const json = await response.json();
      if (json.success) {
        // Update with actual server data
        onAttendanceUpdate(json.data);
        toast.success("Marked as absent");
      } else {
        // Rollback on error
        if (previousAttendance) {
          onAttendanceUpdate(previousAttendance);
        }
        toast.error(json.error || "Failed to mark absent");
      }
    } catch (error) {
      // Rollback on network error
      if (previousAttendance) {
        onAttendanceUpdate(previousAttendance);
      }
      logger.error("Mark absent error:", error);
      toast.error("Failed to mark absent");
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "PRESENT":
        return (
          <Badge className="bg-green-500/30 text-green-700 dark:text-green-400 border-green-500/50">
            <CheckCircle2 className="h-3 w-3 mr-1" />
            Present
          </Badge>
        );
      case "ABSENT":
        return (
          <Badge className="bg-red-500/30 text-red-700 dark:text-red-400 border-red-500/50">
            <XCircle className="h-3 w-3 mr-1" />
            Absent
          </Badge>
        );
      case "LEAVE":
        // LEAVE status always means Loss of Pay - use purple color for consistency
        return (
          <Badge className="bg-purple-500/30 text-purple-700 dark:text-purple-400 border-purple-500/50">
            <CalendarCheck className="h-3 w-3 mr-1" />
            Loss Of Pay
          </Badge>
        );
      default:
        return null;
    }
  };

  // Check if the attendance record is for today (in local timezone)
  const isTodayAttendance = todayAttendance
    ? isSameDayLocal(new Date(todayAttendance.date), today)
    : false;

  const canCheckIn = !isTodayAttendance || !todayAttendance?.checkInTime;
  const canCheckOut =
    isTodayAttendance &&
    todayAttendance?.checkInTime &&
    !todayAttendance?.checkOutTime;

  // Determine if "Mark Absent" button should be shown
  // It should only be shown when:
  // 1. User has permission (canMarkAbsent is true)
  // 2. There's no attendance record OR attendance exists but has no check-in/check-out
  // 3. Never show if user has checked in or checked out
  const shouldShowMarkAbsent =
    canMarkAbsent &&
    (!todayAttendance ||
      (!todayAttendance.checkInTime && !todayAttendance.checkOutTime));

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base sm:text-lg font-semibold">
          <Calendar className="h-4 w-4 sm:h-5 sm:w-5 text-primary" />
          Today's Login / Logout
        </CardTitle>
        <CardDescription className="text-xs sm:text-sm">
          Mark your attendance and manage your daily login/logout
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isTodayAttendance && todayAttendance ? (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="flex flex-col gap-1 min-w-0">
                <span className="text-xs sm:text-sm text-muted-foreground">Status</span>
                <div className="flex-shrink-0">{getStatusBadge(todayAttendance.status)}</div>
              </div>
              <div className="text-right flex-shrink-0">
                <span className="text-xs sm:text-sm text-muted-foreground block">Date</span>
                <p className="text-sm sm:text-base font-semibold">{format(today, "MMM d, yyyy")}</p>
              </div>
            </div>

            {todayAttendance.checkInTime && (
              <div className="flex items-center gap-2 text-xs sm:text-sm">
                <Clock className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground flex-shrink-0" />
                <span className="text-muted-foreground">Login:</span>
                <span className="font-medium">
                  {format(new Date(todayAttendance.checkInTime), "h:mm a")}
                </span>
              </div>
            )}

            {todayAttendance.checkOutTime && (
              <div className="flex items-center gap-2 text-xs sm:text-sm">
                <Clock className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground flex-shrink-0" />
                <span className="text-muted-foreground">Logout:</span>
                <span className="font-medium">
                  {format(new Date(todayAttendance.checkOutTime), "h:mm a")}
                </span>
              </div>
            )}

            {workingHours && (
              <div className="flex items-center gap-2 text-xs sm:text-sm p-2 rounded-lg bg-muted/50">
                <Timer className="h-3 w-3 sm:h-4 sm:w-4 text-primary flex-shrink-0" />
                <span className="text-muted-foreground">Working Hours:</span>
                <span className="font-semibold text-primary">
                  {workingHours.hours}h {workingHours.minutes}m
                </span>
              </div>
            )}

            {todayAttendance.notes && (
              <div className="p-2 rounded-lg bg-muted/30 border border-dashed">
                <p className="text-xs font-medium text-muted-foreground mb-1">
                  Notes:
                </p>
                <p className="text-xs sm:text-sm break-words">{todayAttendance.notes}</p>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2 pt-2">
              {canCheckIn && (
                <Button
                  onClick={handleCheckIn}
                  disabled={loading}
                  className="flex-1 text-xs sm:text-sm"
                  size="sm"
                >
                  <CheckCircle2 className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
                  Login
                </Button>
              )}
              {canCheckOut && (
                <Button
                  onClick={handleCheckOut}
                  disabled={loading}
                  variant="outline"
                  className="flex-1 text-xs sm:text-sm"
                  size="sm"
                >
                  <Clock className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
                  Logout
                </Button>
              )}
              {/* Mark Absent button is never shown after check-in or check-out */}
            </div>
          </>
        ) : (
          <>
            <div className="text-center py-3 sm:py-4">
              <p className="text-xs sm:text-sm text-muted-foreground mb-2">
                {format(today, "MMM d, yyyy")}
              </p>
              <p className="text-xs sm:text-sm text-muted-foreground mb-3 sm:mb-4">
                No attendance marked for today
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <Button
                  onClick={handleCheckIn}
                  disabled={loading}
                  className="flex-1 text-xs sm:text-sm"
                  size="sm"
                >
                  <CheckCircle2 className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
                  Login
                </Button>
                {shouldShowMarkAbsent && (
                  <Button
                    onClick={handleMarkAbsent}
                    disabled={loading}
                    variant="outline"
                    className="flex-1 text-xs sm:text-sm"
                    size="sm"
                  >
                    <XCircle className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
                    Mark Absent
                  </Button>
                )}
              </div>
            </div>
          </>
        )}

        {/* Directors approve leave; they don't request it */}
        {userRole !== UserRole.DIRECTOR && (
          <div className="border-t pt-3 sm:pt-4 space-y-2">
            <Button
              onClick={onRequestLeave}
              variant="outline"
              className="w-full text-xs sm:text-sm"
              size="sm"
            >
              <Plus className="h-3 w-3 sm:h-4 sm:w-4 mr-1 sm:mr-2" />
              Request Leave
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
