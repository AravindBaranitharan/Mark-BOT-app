"use client";

import { useState, useEffect, useRef } from "react";
import { logger } from "@/lib/logger";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { CalendarCheck, Clock, TrendingUp, Calendar } from "lucide-react";
import {
  format,
  startOfWeek,
  endOfWeek,
  differenceInHours,
  differenceInMinutes,
  isSameDay,
} from "date-fns";

interface AttendanceQuickStatsProps {
  userId: string;
}

export function AttendanceQuickStats({ userId }: AttendanceQuickStatsProps) {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const fetchingRef = useRef<boolean>(false);
  const lastUserIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!userId) return;

    // Reset if userId changed
    if (lastUserIdRef.current !== userId) {
      lastUserIdRef.current = userId;
      fetchingRef.current = false;
    }

    // Skip if currently fetching
    if (fetchingRef.current) {
      return;
    }

    fetchingRef.current = true;
    let isMounted = true;
    const fetchStats = async () => {
      try {
        setLoading(true);
        const now = new Date();
        const startOfWeekDate = startOfWeek(now, { weekStartsOn: 1 }); // Monday
        const endOfWeekDate = endOfWeek(now, { weekStartsOn: 1 }); // Sunday

        const response = await fetch(
          `/api/attendance?startDate=${startOfWeekDate.toISOString()}&endDate=${endOfWeekDate.toISOString()}&userId=${userId}`
        );
        const json = await response.json();

        if (isMounted && json.success) {
          const attendances = json.data || [];
          const presentDays = attendances.filter(
            (a: any) => a.status === "PRESENT"
          ).length;

          // Calculate total working hours
          let totalMinutes = 0;
          attendances.forEach((attendance: any) => {
            if (attendance.checkInTime && attendance.checkOutTime) {
              const checkIn = new Date(attendance.checkInTime);
              const checkOut = new Date(attendance.checkOutTime);
              totalMinutes += differenceInMinutes(checkOut, checkIn);
            }
          });

          const totalHours = Math.floor(totalMinutes / 60);
          const hoursMinutes = totalMinutes % 60;

          // Calculate attendance streak
          let streak = 0;
          const today = new Date();
          today.setHours(0, 0, 0, 0);

          for (let i = 0; i < 30; i++) {
            const checkDate = new Date(today);
            checkDate.setDate(checkDate.getDate() - i);
            const attendance = attendances.find((a: any) =>
              isSameDay(new Date(a.date), checkDate)
            );
            if (attendance && attendance.status === "PRESENT") {
              streak++;
            } else if (i === 0) {
              // If today is not present, break
              break;
            } else {
              // If any past day is not present, break
              break;
            }
          }

          setStats({
            presentDays,
            totalDays: attendances.length,
            totalHours,
            hoursMinutes,
            streak,
          });
        }
      } catch (error) {
        logger.error("Failed to fetch quick stats:", error);
      } finally {
        fetchingRef.current = false;
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    fetchStats();

    return () => {
      isMounted = false;
      fetchingRef.current = false;
    };
  }, [userId]);

  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <Card key={i}>
            <CardContent className="pt-0">
              <Skeleton className="h-16 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (!stats) return null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      {/* This Week - Present Days */}
      <Card>
        <CardContent className="pt-0">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-xs sm:text-sm font-medium text-muted-foreground truncate">
                This Week
              </p>
              <p className="text-xl sm:text-2xl lg:text-3xl font-bold mt-1">
                {stats.presentDays}/{stats.totalDays}
              </p>
              <p className="text-xs text-muted-foreground mt-1 truncate">Days Present</p>
            </div>
            <div className="flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-full bg-green-500/10 flex-shrink-0">
              <CalendarCheck className="h-5 w-5 sm:h-6 sm:w-6 text-green-600" />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Working Hours */}
      <Card>
        <CardContent className="pt-0">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-xs sm:text-sm font-medium text-muted-foreground truncate">
                Working Hours
              </p>
              <p className="text-xl sm:text-2xl lg:text-3xl font-bold mt-1">
                {stats.totalHours}h {stats.hoursMinutes}m
              </p>
              <p className="text-xs text-muted-foreground mt-1 truncate">This Week</p>
            </div>
            <div className="flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-full bg-blue-500/10 flex-shrink-0">
              <Clock className="h-5 w-5 sm:h-6 sm:w-6 text-blue-600" />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Attendance Streak */}
      <Card>
        <CardContent className="pt-0">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-xs sm:text-sm font-medium text-muted-foreground truncate">
                Streak
              </p>
              <p className="text-xl sm:text-2xl lg:text-3xl font-bold mt-1">{stats.streak}</p>
              <p className="text-xs text-muted-foreground mt-1 truncate">
                Days in a row
              </p>
            </div>
            <div className="flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-full bg-orange-500/10 flex-shrink-0">
              <TrendingUp className="h-5 w-5 sm:h-6 sm:w-6 text-orange-600" />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Today's Status */}
      <Card>
        <CardContent className="pt-0">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex-1">
              <p className="text-xs sm:text-sm font-medium text-muted-foreground truncate">Today</p>
              <p className="text-xl sm:text-2xl lg:text-3xl font-bold mt-1">
                {format(new Date(), "MMM d")}
              </p>
              <p className="text-xs text-muted-foreground mt-1 truncate">
                {format(new Date(), "EEEE")}
              </p>
            </div>
            <div className="flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-full bg-primary/10 flex-shrink-0">
              <Calendar className="h-5 w-5 sm:h-6 sm:w-6 text-primary" />
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
