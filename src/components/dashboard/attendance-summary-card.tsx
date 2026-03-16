"use client";

import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { CalendarCheck, CheckCircle2, XCircle, Home } from "lucide-react";

interface AttendanceSummaryCardProps {
  stats: any;
}

export function AttendanceSummaryCard({ stats }: AttendanceSummaryCardProps) {
  if (!stats) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg font-semibold">
            <CalendarCheck className="h-5 w-5 text-primary" />
            Attendance Summary
          </CardTitle>
          <CardDescription>Monthly attendance statistics</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center justify-between">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-5 w-8" />
              </div>
            ))}
          </div>
          <div className="border-t pt-4">
            <div className="flex items-center justify-between">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-6 w-16" />
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base sm:text-lg font-semibold">
            <CalendarCheck className="h-4 w-4 sm:h-5 sm:w-5 text-primary" />
            Attendance Summary
          </CardTitle>
          <CardDescription className="text-xs sm:text-sm">Monthly attendance statistics</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <CheckCircle2 className="h-3 w-3 sm:h-4 sm:w-4 text-green-500 flex-shrink-0" />
                <span className="text-xs sm:text-sm text-muted-foreground truncate">Present</span>
              </div>
              <span className="text-sm sm:text-base font-semibold flex-shrink-0">{stats.present}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <XCircle className="h-3 w-3 sm:h-4 sm:w-4 text-red-500 flex-shrink-0" />
                <span className="text-xs sm:text-sm text-muted-foreground truncate">Absent</span>
              </div>
              <span className="text-sm sm:text-base font-semibold flex-shrink-0">{stats.absent}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <CalendarCheck className="h-3 w-3 sm:h-4 sm:w-4 text-yellow-500 flex-shrink-0" />
                <span className="text-xs sm:text-sm text-muted-foreground truncate">Loss Of Pay</span>
              </div>
              <span className="text-sm sm:text-base font-semibold flex-shrink-0">{stats.leave}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                <Home className="h-3 w-3 sm:h-4 sm:w-4 text-purple-500 flex-shrink-0" />
                <span className="text-xs sm:text-sm text-muted-foreground truncate">Work From Home</span>
              </div>
              <span className="text-sm sm:text-base font-semibold flex-shrink-0">{stats.workFromHome || 0}</span>
            </div>
            {stats.halfDay > 0 && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm text-muted-foreground truncate">Half Day</span>
                <span className="text-sm sm:text-base font-semibold flex-shrink-0">{stats.halfDay}</span>
              </div>
            )}
            {stats.permission > 0 && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs sm:text-sm text-muted-foreground truncate">Permission</span>
                <span className="text-sm sm:text-base font-semibold flex-shrink-0">{stats.permission}</span>
              </div>
            )}
          </div>
          <div className="border-t pt-3 sm:pt-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-medium truncate">Attendance %</span>
              <span className="text-base sm:text-lg font-bold text-primary flex-shrink-0">
                {stats.attendancePercentage.toFixed(1)}%
              </span>
            </div>
          </div>
        </CardContent>
      </Card>
  );
}

