"use client";

import { useState, useEffect } from "react";
import { AttendanceCalendar } from "@/components/attendance/attendance-calendar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  format,
  isSameDay,
  startOfDay,
  addMonths,
  subMonths,
  isSameMonth,
  isAfter,
} from "date-fns";
import {
  CheckCircle2,
  XCircle,
  CalendarCheck,
  AlertCircle,
  Clock,
  Home,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

interface AttendanceCalendarViewProps {
  attendances: any[];
  selectedUserId?: string;
  onDateSelect?: (date: Date | null) => void;
  month?: Date;
  defaultSelectedDate?: Date | null;
}

export function AttendanceCalendarView({
  attendances,
  selectedUserId,
  onDateSelect,
  month,
  defaultSelectedDate = null,
}: AttendanceCalendarViewProps) {
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(
    defaultSelectedDate || undefined
  );
  const [currentMonth, setCurrentMonth] = useState<Date>(month || new Date());

  useEffect(() => {
    if (month) {
      setCurrentMonth(month);
    }
  }, [month]);

  // Sync selectedDate with defaultSelectedDate prop when it changes
  // Only update internal state, don't call onDateSelect to avoid loops
  useEffect(() => {
    if (defaultSelectedDate) {
      // Use local date format for comparison (IST)
      const defaultDateStr = format(defaultSelectedDate, "yyyy-MM-dd");
      const currentDateStr = selectedDate ? format(selectedDate, "yyyy-MM-dd") : null;
      if (defaultDateStr !== currentDateStr) {
        setSelectedDate(defaultSelectedDate);
      }
    } else if (defaultSelectedDate === null && selectedDate) {
      // If explicitly set to null, clear selection
      setSelectedDate(undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaultSelectedDate]);

  const handleDateSelect = (date: Date | undefined) => {
    setSelectedDate(date);
    onDateSelect?.(date || null);
  };

  const handleMonthChange = (newMonth: Date) => {
    setCurrentMonth(newMonth);
  };

  const getAttendanceForDate = (date: Date) => {
    return attendances.find((attendance) => {
      const attendanceDate = startOfDay(new Date(attendance.date));
      const compareDate = startOfDay(date);
      return isSameDay(attendanceDate, compareDate);
    });
  };

  const modifiers = {
    present: (date: Date) => {
      const attendance = getAttendanceForDate(date);
      return attendance?.status === "PRESENT";
    },
    absent: (date: Date) => {
      const attendance = getAttendanceForDate(date);
      return attendance?.status === "ABSENT";
    },
    leave: (date: Date) => {
      const attendance = getAttendanceForDate(date);
      return attendance?.status === "LEAVE";
    },
    workFromHome: (date: Date) => {
      const attendance = getAttendanceForDate(date);
      return (
        attendance?.status === "WORK_FROM_HOME" ||
        (attendance?.status === "PRESENT" &&
          attendance?.notes?.toLowerCase().includes("work from home"))
      );
    },
    hasAttendance: (date: Date) => {
      return !!getAttendanceForDate(date);
    },
  };

  const modifiersClassNames = {
    present: "bg-green-500/30 border-green-500/50 rounded-md",
    absent: "bg-red-500/30 border-red-500/50 rounded-md",
    leave: "bg-yellow-500/30 border-yellow-500/50 rounded-md",
    workFromHome: "bg-purple-500/30 border-purple-500/50 rounded-md",
    hasAttendance: "font-semibold rounded-md",
  };

  // Disable future dates - only allow selection up to today
  const today = startOfDay(new Date());
  const disabled = (date: Date) => {
    const dateToCheck = startOfDay(date);
    return isAfter(dateToCheck, today);
  };

  const selectedAttendance = selectedDate
    ? getAttendanceForDate(selectedDate)
    : null;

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
      case "WORK_FROM_HOME":
        return (
          <Badge className="bg-purple-500/30 text-purple-700 dark:text-purple-400 border-purple-500/50">
            <Home className="h-3 w-3 mr-1" />
            Work From Home
          </Badge>
        );
      default:
        return null;
    }
  };

  return (
    <div className="flex flex-col h-full space-y-3">
      {/* Month Name */}
      <div className="text-center flex-shrink-0">
        <span className="text-sm font-medium">
          {format(currentMonth, "MMMM yyyy")}
        </span>
      </div>
      <div className="flex-1 flex flex-col min-h-0 [&_.rdp-nav]:hidden [&_.rdp-button_previous]:hidden [&_.rdp-button_next]:hidden [&_.rdp-dropdowns]:hidden [&_.rdp-caption_label]:hidden [&_.rdp-month_caption]:hidden [&_.rdp]:w-full">
        <AttendanceCalendar
          mode="single"
          selected={selectedDate}
          onSelect={handleDateSelect}
          month={currentMonth}
          onMonthChange={handleMonthChange}
          modifiers={modifiers}
          modifiersClassNames={modifiersClassNames}
          disabled={disabled}
          className="rounded-md border w-full [--cell-size:2.5rem] flex-1"
          captionLayout="dropdown"
          showOutsideDays={false}
        />
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-2 pt-2 border-t flex-shrink-0">
        <Badge variant="outline" className="text-xs">
          <CheckCircle2 className="h-3 w-3 mr-1 text-green-600" />
          Present
        </Badge>
        <Badge variant="outline" className="text-xs">
          <XCircle className="h-3 w-3 mr-1 text-red-600" />
          Absent
        </Badge>
        <Badge variant="outline" className="text-xs">
          <CalendarCheck className="h-3 w-3 mr-1 text-yellow-600" />
          Loss Of Pay
        </Badge>
        <Badge variant="outline" className="text-xs">
          <Home className="h-3 w-3 mr-1 text-purple-600" />
          Work From Home
        </Badge>
      </div>

      {/* Selected Date Info */}
      {selectedDate && selectedAttendance && (
        <div className="pt-2 border-t space-y-2 flex-shrink-0">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium">
              {format(selectedDate, "MMMM d, yyyy")}
            </span>
            {getStatusBadge(selectedAttendance.status)}
          </div>
          {selectedAttendance.checkInTime && (
            <p className="text-xs text-muted-foreground">
              Check-in:{" "}
              {format(new Date(selectedAttendance.checkInTime), "h:mm a")}
            </p>
          )}
          {selectedAttendance.checkOutTime && (
            <p className="text-xs text-muted-foreground">
              Check-out:{" "}
              {format(new Date(selectedAttendance.checkOutTime), "h:mm a")}
            </p>
          )}
          {selectedAttendance.notes && (
            <p className="text-xs text-muted-foreground">
              Notes: {selectedAttendance.notes}
            </p>
          )}
        </div>
      )}
      {selectedDate && !selectedAttendance && (
        <div className="pt-2 border-t flex-shrink-0">
          <p className="text-xs text-muted-foreground text-center py-2">
            No attendance record for {format(selectedDate, "MMMM d, yyyy")}
          </p>
        </div>
      )}
    </div>
  );
}
