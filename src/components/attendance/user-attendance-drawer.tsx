"use client";

import { useState, useEffect, useMemo } from "react";
import { logger } from "@/lib/logger";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
} from "@/components/ui/drawer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { AttendanceCalendarView } from "@/components/attendance/attendance-calendar-view";
import {
  CheckCircle2,
  XCircle,
  Clock,
  CalendarCheck,
  AlertCircle,
  User,
} from "lucide-react";
import { format, startOfMonth, endOfMonth, isSameDay } from "date-fns";
import { formatDateLocal } from "@/lib/utils";

interface UserAttendanceDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: any;
  userId?: string;
  userName?: string;
}

export function UserAttendanceDrawer({
  open,
  onOpenChange,
  user,
  userId,
  userName,
}: UserAttendanceDrawerProps) {
  const displayUser = useMemo(
    () => user || { id: userId, name: userName, email: userName },
    [user, userId, userName]
  );
  const [loading, setLoading] = useState(true);
  const [attendances, setAttendances] = useState<any[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [leaveBalance, setLeaveBalance] = useState<any>(null);

  useEffect(() => {
    if (!open || !displayUser?.id) return;

    const fetchUserData = async () => {
      try {
        setLoading(true);
        const start = startOfMonth(new Date());
        const end = endOfMonth(new Date());

        // Fetch attendance - use local date format (IST)
        const attendanceParams = new URLSearchParams({
          startDate: formatDateLocal(start),
          endDate: formatDateLocal(end),
          userId: displayUser.id,
        });
        const attendanceRes = await fetch(
          `/api/attendance?${attendanceParams.toString()}`
        );
        const attendanceJson = await attendanceRes.json();
        if (attendanceJson.success) {
          setAttendances(attendanceJson.data || []);
        }

        // Fetch stats - use local date format (IST)
        const statsParams = new URLSearchParams({
          userId: displayUser.id,
          startDate: formatDateLocal(start),
          endDate: formatDateLocal(end),
        });
        const statsRes = await fetch(
          `/api/attendance/stats?${statsParams.toString()}`
        );
        const statsJson = await statsRes.json();
        if (statsJson.success) {
          setStats(statsJson.data);
        }

        // Fetch leave requests
        const leaveParams = new URLSearchParams({
          userId: displayUser.id,
        });
        const leaveRes = await fetch(
          `/api/leave-requests?${leaveParams.toString()}`
        );
        const leaveJson = await leaveRes.json();
        if (leaveJson.success) {
          setLeaveRequests(leaveJson.data || []);
        }

        // Fetch monthly leave balance
        const now = new Date();
        const balanceParams = new URLSearchParams({
          userId: displayUser.id,
          year: now.getFullYear().toString(),
          month: (now.getMonth() + 1).toString(),
        });
        const balanceRes = await fetch(
          `/api/leave-balance?${balanceParams.toString()}`
        );
        const balanceJson = await balanceRes.json();
        if (balanceJson.success) {
          setLeaveBalance(balanceJson.data);
        }
      } catch (error) {
        logger.error("Failed to fetch user data:", error);
      } finally {
        setLoading(false);
      }
    };

    fetchUserData();
  }, [open, displayUser]);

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
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="max-h-[90vh]">
        <DrawerHeader>
          <DrawerTitle className="flex items-center gap-2">
            <User className="h-5 w-5" />
            {displayUser?.name || displayUser?.email}'s Attendance
          </DrawerTitle>
          <DrawerDescription>
            View attendance details, calendar, and requests for this staff
            member
          </DrawerDescription>
        </DrawerHeader>
        <div className="p-4 overflow-y-auto space-y-6">
          {loading ? (
            <div className="space-y-4">
              <Skeleton className="h-32 w-full" />
              <Skeleton className="h-64 w-full" />
            </div>
          ) : (
            <>
              {/* Statistics */}
              {stats && (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                  <Card>
                    <CardContent className="pt-6">
                      <div className="text-center">
                        <p className="text-sm font-medium text-muted-foreground">
                          Total
                        </p>
                        <p className="text-2xl font-bold">{stats.totalDays}</p>
                      </div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="pt-6">
                      <div className="text-center">
                        <p className="text-sm font-medium text-muted-foreground">
                          Present
                        </p>
                        <p className="text-2xl font-bold text-green-600">
                          {stats.present}
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="pt-6">
                      <div className="text-center">
                        <p className="text-sm font-medium text-muted-foreground">
                          Absent
                        </p>
                        <p className="text-2xl font-bold text-red-600">
                          {stats.absent}
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="pt-6">
                      <div className="text-center">
                        <p className="text-sm font-medium text-muted-foreground">
                          Leave
                        </p>
                        <p className="text-2xl font-bold text-yellow-600">
                          {stats.leave}
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="pt-6">
                      <div className="text-center">
                        <p className="text-sm font-medium text-muted-foreground">
                          Permission
                        </p>
                        <p className="text-2xl font-bold text-blue-600">
                          {stats.permission}
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                  <Card>
                    <CardContent className="pt-6">
                      <div className="text-center">
                        <p className="text-sm font-medium text-muted-foreground">
                          Half Day
                        </p>
                        <p className="text-2xl font-bold text-orange-600">
                          {stats.halfDay}
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              )}

              {/* Monthly Leave Balance */}
              {leaveBalance && (
                <Card>
                  <CardHeader>
                    <CardTitle>Monthly Leave Balance</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      <div className="text-center p-4 border rounded-lg bg-green-50 dark:bg-green-950/20">
                        <p className="text-sm font-medium text-muted-foreground">
                          Paid Leaves Used
                        </p>
                        <p className="text-2xl font-bold text-green-600">
                          {leaveBalance.paidLeavesUsed}/2
                        </p>
                      </div>
                      <div className="text-center p-4 border rounded-lg bg-blue-50 dark:bg-blue-950/20">
                        <p className="text-sm font-medium text-muted-foreground">
                          Remaining Paid Leaves
                        </p>
                        <p className="text-2xl font-bold text-blue-600">
                          {leaveBalance.remainingPaidLeaves}
                        </p>
                      </div>
                      <div className="text-center p-4 border rounded-lg bg-orange-50 dark:bg-orange-950/20">
                        <p className="text-sm font-medium text-muted-foreground">
                          Unpaid Leaves
                        </p>
                        <p className="text-2xl font-bold text-orange-600">
                          {leaveBalance.unpaidLeavesUsed}
                        </p>
                        {leaveBalance.unpaidLeavesUsed > 0 && (
                          <p className="text-xs text-muted-foreground mt-1">
                            Salary cut applies
                          </p>
                        )}
                      </div>
                      <div className="text-center p-4 border rounded-lg">
                        <p className="text-sm font-medium text-muted-foreground">
                          Total Leaves
                        </p>
                        <p className="text-2xl font-bold">
                          {leaveBalance.totalLeavesUsed}
                        </p>
                      </div>
                    </div>
                    {leaveBalance.paidLeavesUsed >= 2 && (
                      <div className="mt-4 p-3 bg-yellow-50 dark:bg-yellow-950/20 border border-yellow-200 dark:border-yellow-800 rounded-lg">
                        <p className="text-sm text-yellow-800 dark:text-yellow-200">
                          <AlertCircle className="h-4 w-4 inline mr-1" />
                          Warning: You have used all 2 paid leaves for this
                          month. Any additional leaves will be unpaid and result
                          in salary deduction.
                        </p>
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* Calendar and Leave Requests - Side by Side (1/2 each) */}
              <div className="grid grid-cols-2 gap-4">
                {/* Calendar - 1/2 width */}
                <Card className="col-span-1">
                  <CardHeader>
                    <CardTitle className="text-base">Calendar</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <AttendanceCalendarView
                      attendances={attendances}
                      selectedUserId={displayUser?.id}
                    />
                  </CardContent>
                </Card>

                {/* Leave Requests - 1/2 width */}
                <Card className="col-span-1">
                  <CardHeader>
                    <CardTitle className="text-base">Leave Requests</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {leaveRequests.length === 0 ? (
                      <p className="text-center text-muted-foreground py-4 text-sm">
                        No leave requests
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-[400px] overflow-y-auto">
                        {leaveRequests.map((request) => (
                          <div
                            key={request.id}
                            className="flex flex-col gap-2 p-3 border rounded-lg"
                          >
                            <div className="flex items-center gap-2">
                              <p className="font-medium text-xs">
                                {isSameDay(
                                  new Date(request.startDate),
                                  new Date(request.endDate)
                                ) ? (
                                  format(new Date(request.startDate), "MMM d")
                                ) : (
                                  <>
                                    {format(new Date(request.startDate), "MMM d")} -{" "}
                                    {format(new Date(request.endDate), "MMM d")}
                                  </>
                                )}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              {(() => {
                                const status = request.status;
                                const attendanceStatus = request.attendanceStatus;
                                
                                // If approved and attendanceStatus is LEAVE, show Loss of Pay
                                if (status === "APPROVED" && attendanceStatus === "LEAVE") {
                                  return (
                                    <Badge className="bg-purple-500/30 text-purple-700 dark:text-purple-400 border-purple-500/50 text-xs">
                                      <CalendarCheck className="h-3 w-3 mr-1" />
                                      Loss of Pay
                                    </Badge>
                                  );
                                }
                                
                                switch (status) {
                                  case "PENDING":
                                    return (
                                      <Badge className="bg-yellow-500/30 text-yellow-700 dark:text-yellow-400 border-yellow-500/50 text-xs">
                                        <Clock className="h-3 w-3 mr-1" />
                                        Pending
                                      </Badge>
                                    );
                                  case "APPROVED":
                                    return (
                                      <Badge className="bg-green-500/30 text-green-700 dark:text-green-400 border-green-500/50 text-xs">
                                        <CheckCircle2 className="h-3 w-3 mr-1" />
                                        Approved
                                      </Badge>
                                    );
                                  case "REJECTED":
                                    return (
                                      <Badge className="bg-red-500/30 text-red-700 dark:text-red-400 border-red-500/50 text-xs">
                                        <XCircle className="h-3 w-3 mr-1" />
                                        Rejected
                                      </Badge>
                                    );
                                  case "CANCELLED":
                                    return (
                                      <Badge variant="outline" className="border-muted-foreground/50 text-xs">
                                        Cancelled
                                      </Badge>
                                    );
                                  default:
                                    return (
                                      <Badge variant="secondary" className="text-xs">
                                        {status}
                                      </Badge>
                                    );
                                }
                              })()}
                            </div>
                            <p className="text-xs text-muted-foreground line-clamp-2">
                              {request.leaveType.replace(/_/g, " ")}:{" "}
                              {request.reason}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
