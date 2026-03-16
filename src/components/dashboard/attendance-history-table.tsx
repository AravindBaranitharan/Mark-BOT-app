"use client";

import { useState, useEffect, useRef } from "react";
import { logger } from "@/lib/logger";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { CalendarCheck, Clock, FileText } from "lucide-react";
import { format, differenceInHours, differenceInMinutes } from "date-fns";

interface AttendanceHistoryTableProps {
  userId: string;
  days?: number;
  // Layout variant: full card (default) or bare content for embedding inside another card
  variant?: "card" | "bare";
  // Optional: per-slot check-in times for today, keyed by slot index (1..n) or hour key
  hourlyCheckInsForToday?: string[]; // e.g. ["2026-03-04T11:05:00Z", ...] length <= 5
}

export function AttendanceHistoryTable({
  userId,
  days = 14,
  variant = "card",
  hourlyCheckInsForToday,
}: AttendanceHistoryTableProps) {
  const [attendances, setAttendances] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const fetchingRef = useRef<boolean>(false);
  const lastParamsRef = useRef<{ userId: string | null; days: number }>({
    userId: null,
    days: 14,
  });

  useEffect(() => {
    if (!userId) return;

    // Reset if userId or days changed
    if (
      lastParamsRef.current.userId !== userId ||
      lastParamsRef.current.days !== days
    ) {
      lastParamsRef.current = { userId, days };
      fetchingRef.current = false;
    }

    // Skip if currently fetching
    if (fetchingRef.current) {
      return;
    }

    fetchingRef.current = true;
    let isMounted = true;
    const fetchAttendances = async () => {
      try {
        setLoading(true);
        const endDate = new Date();
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - days);

        const response = await fetch(
          `/api/attendance?startDate=${startDate.toISOString()}&endDate=${endDate.toISOString()}&userId=${userId}`
        );
        const json = await response.json();
        if (isMounted && json.success) {
          // Sort by date descending (most recent first)
          const sorted = (json.data || []).sort((a: any, b: any) => {
            return new Date(b.date).getTime() - new Date(a.date).getTime();
          });
          setAttendances(sorted);
        }
      } catch (error) {
        logger.error("Failed to fetch attendance history:", error);
      } finally {
        fetchingRef.current = false;
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    fetchAttendances();

    return () => {
      isMounted = false;
      fetchingRef.current = false;
    };
  }, [userId, days]);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "PRESENT":
        return (
          <Badge className="bg-green-500/30 text-green-700 dark:text-green-400 border-green-500/50">
            Present
          </Badge>
        );
      case "ABSENT":
        return (
          <Badge className="bg-red-500/30 text-red-700 dark:text-red-400 border-red-500/50">
            Absent
          </Badge>
        );
      case "LEAVE":
        // LEAVE status always means Loss of Pay - use purple color for consistency
        return (
          <Badge className="bg-purple-500/30 text-purple-700 dark:text-purple-400 border-purple-500/50">
            Loss Of Pay
          </Badge>
        );
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  const calculateHours = (checkIn: string, checkOut: string) => {
    if (!checkIn || !checkOut) return "-";
    const checkInTime = new Date(checkIn);
    const checkOutTime = new Date(checkOut);
    const totalMinutes = differenceInMinutes(checkOutTime, checkInTime);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return `${hours}h ${minutes}m`;
  };

  const content = loading ? (
    <div className="space-y-4">
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>
                <Skeleton className="h-4 w-20" />
              </TableHead>
              <TableHead>
                <Skeleton className="h-4 w-16" />
              </TableHead>
              <TableHead>
                <Skeleton className="h-4 w-20" />
              </TableHead>
              <TableHead>
                <Skeleton className="h-4 w-20" />
              </TableHead>
              <TableHead>
                <Skeleton className="h-4 w-16" />
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {[1, 2, 3, 4, 5].map((i) => (
              <TableRow key={i}>
                <TableCell>
                  <Skeleton className="h-4 w-24" />
                </TableCell>
                <TableCell>
                  <Skeleton className="h-5 w-20" />
                </TableCell>
                <TableCell>
                  <Skeleton className="h-4 w-16" />
                </TableCell>
                <TableCell>
                  <Skeleton className="h-4 w-16" />
                </TableCell>
                <TableCell>
                  <Skeleton className="h-4 w-16" />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  ) : attendances.length === 0 ? (
    <div className="flex flex-col items-center justify-center py-8 text-center">
      <CalendarCheck className="h-12 w-12 text-muted-foreground opacity-50 mb-4" />
      <h3 className="text-sm font-semibold mb-1">No attendance records</h3>
      <p className="text-xs text-muted-foreground">
        No attendance records found for the last {days} days
      </p>
    </div>
  ) : (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="font-semibold">Date</TableHead>
            <TableHead className="font-semibold">Status</TableHead>
            <TableHead className="font-semibold">Login</TableHead>
            <TableHead className="font-semibold">Logout</TableHead>
            <TableHead className="font-semibold">Hours</TableHead>
            {hourlyCheckInsForToday &&
              hourlyCheckInsForToday.map((_, index) => (
                <TableHead key={index} className="font-semibold">
                  Check-in {index + 1}
                </TableHead>
              ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {attendances.map((attendance) => {
            const isToday =
              new Date(attendance.date).toDateString() ===
              new Date().toDateString();
            return (
              <TableRow key={attendance.id} className="hover:bg-muted/50">
                <TableCell>
                  <div className="flex items-center gap-2">
                    <CalendarCheck className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm">
                      {format(new Date(attendance.date), "MMM d, yyyy")}
                    </span>
                  </div>
                </TableCell>
                <TableCell>{getStatusBadge(attendance.status)}</TableCell>
                <TableCell>
                  {attendance.checkInTime ? (
                    <div className="flex items-center gap-2">
                      <Clock className="h-3 w-3 text-muted-foreground" />
                      <span className="text-sm">
                        {format(new Date(attendance.checkInTime), "h:mm a")}
                      </span>
                    </div>
                  ) : (
                    <span className="text-muted-foreground text-sm">-</span>
                  )}
                </TableCell>
                <TableCell>
                  {attendance.checkOutTime ? (
                    <div className="flex items-center gap-2">
                      <Clock className="h-3 w-3 text-muted-foreground" />
                      <span className="text-sm">
                        {format(new Date(attendance.checkOutTime), "h:mm a")}
                      </span>
                    </div>
                  ) : (
                    <span className="text-muted-foreground text-sm">-</span>
                  )}
                </TableCell>
                <TableCell>
                  <span className="text-sm font-medium">
                    {calculateHours(
                      attendance.checkInTime,
                      attendance.checkOutTime
                    )}
                  </span>
                </TableCell>
                {hourlyCheckInsForToday &&
                  hourlyCheckInsForToday.map((ts, index) => (
                    <TableCell key={index}>
                      {isToday && ts ? (
                        <span className="text-sm">
                          {format(new Date(ts), "h:mm a")}
                        </span>
                      ) : (
                        <span className="text-muted-foreground text-sm">-</span>
                      )}
                    </TableCell>
                  ))}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );

  if (variant === "bare") {
    return content;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <CalendarCheck className="h-5 w-5 text-primary" />
          Recent Attendance
        </CardTitle>
        <CardDescription>
          Your attendance history for the last {days} days
        </CardDescription>
      </CardHeader>
      <CardContent>{content}</CardContent>
    </Card>
  );
}
