"use client";

import React, {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
} from "react";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { AttendanceCalendar } from "@/components/attendance/attendance-calendar";
import { logger } from "@/lib/logger";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { cn, formatDateLocal } from "@/lib/utils";
import { useAblyChannel } from "@/contexts/ably-provider";
import {
  format,
  startOfMonth,
  endOfMonth,
  isSameDay,
  startOfDay,
  endOfDay,
  addMonths,
  subMonths,
  differenceInHours,
  differenceInMinutes,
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
  Timer,
  FileText,
} from "lucide-react";

interface AttendanceCalendarCardProps {
  userId: string;
  onDateClick?: (date: Date) => void;
}

export function AttendanceCalendarCard({
  userId,
  onDateClick,
}: AttendanceCalendarCardProps): React.ReactElement {
  const [attendances, setAttendances] = useState<any[]>([]);
  const [loading, setLoading] = useState(true); // Start with true to show spinner on page load
  const [calendarKey, setCalendarKey] = useState(0); // Force calendar re-render when data changes
  const [dataVersion, setDataVersion] = useState(0); // Track data changes for calendar updates
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(
    new Date(),
  );
  const [currentMonth, setCurrentMonth] = useState<Date>(new Date());
  const [showDateDetails, setShowDateDetails] = useState(false);
  const [selectedDateAttendance, setSelectedDateAttendance] =
    useState<any>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);

  // Track if user is actively interacting (date details dialog open)
  const isUserInteractingRef = useRef(false);
  const currentMonthRef = useRef<Date>(currentMonth); // Track currentMonth in ref to avoid dependency issues

  // Update ref when currentMonth changes
  useEffect(() => {
    currentMonthRef.current = currentMonth;
  }, [currentMonth]);

  // Fetch full attendance details when dialog opens
  useEffect(() => {
    if (showDateDetails && selectedDate) {
      // Fetch full details for the selected date (including checkInTime, checkOutTime)
      const fetchDateDetails = async () => {
        setLoadingDetails(true);
        try {
          const dateStr = format(startOfDay(selectedDate), "yyyy-MM-dd");
          const startDate = startOfDay(selectedDate);
          const endDate = endOfDay(selectedDate);

          // Use formatDateLocal to ensure proper local timezone handling
          const startDateStr = formatDateLocal(startDate);
          const endDateStr = formatDateLocal(endDate);

          const url = `/api/attendance?startDate=${startDateStr}&endDate=${endDateStr}&userId=${userId}`;

          const response = await fetch(url, { cache: "no-store" });
          let json: { success?: boolean; data?: unknown[] };
          try {
            json = await response.json();
          } catch {
            json = {};
          }

          if (json.success && json.data && json.data.length > 0) {
            // Find the attendance record for the selected date
            const attendance = json.data.find((a: any) => {
              const attendanceDateStr = format(
                startOfDay(new Date(a.date)),
                "yyyy-MM-dd",
              );
              return attendanceDateStr === dateStr;
            });

            if (attendance) {
              setSelectedDateAttendance(attendance);
            }
          }
        } catch (error) {
          logger.error("Failed to fetch date details:", error);
        } finally {
          setLoadingDetails(false);
        }
      };

      fetchDateDetails();
    }
  }, [showDateDetails, selectedDate, userId]);

  // Update interaction state when dialog opens/closes
  useEffect(() => {
    const wasInteracting = isUserInteractingRef.current;
    isUserInteractingRef.current = showDateDetails;

    // When dialog closes, refresh data to get latest state from other users
    if (wasInteracting && !showDateDetails) {
      // Date details dialog just closed - refresh to get any updates that were deferred
      // The SSE connection will automatically send updates, but we can also trigger a refresh
      // by resetting the last fetched month, which will cause a re-fetch
      lastFetchedMonthRef.current = "";
    }
  }, [showDateDetails]);

  // Extract year and month for stable dependencies
  const currentYear = currentMonth.getFullYear();
  const currentMonthIndex = currentMonth.getMonth();

  // Use ref to track the last fetched month to prevent duplicate API calls
  const lastFetchedMonthRef = useRef<string>("");
  const fetchingRef = useRef<boolean>(false);
  const lastUserIdRef = useRef<string | null>(null);
  const lastAttendancesLengthRef = useRef<number>(0);
  const hasInitialFetchRef = useRef<boolean>(false); // Track if initial fetch has happened

  // Create stable month identifier using useMemo
  const monthIdentifier = useMemo(() => {
    return `${currentYear}-${currentMonthIndex}`;
  }, [currentYear, currentMonthIndex]);

  const monthKey = useMemo(() => {
    // SSE stream expects YYYY-MM
    return format(new Date(currentYear, currentMonthIndex, 1), "yyyy-MM");
  }, [currentYear, currentMonthIndex]);

  const mergeAttendanceUpdate = useCallback((incoming: any) => {
    if (!incoming) return;
    setAttendances((prev) => {
      // Attendance is unique per user+date; prefer id match, fallback to day match
      const incomingDateStr = incoming.date
        ? format(startOfDay(new Date(incoming.date)), "yyyy-MM-dd")
        : null;

      let replaced = false;
      const next = prev.map((a) => {
        if (incoming.id && a.id === incoming.id) {
          replaced = true;
          return { ...a, ...incoming };
        }
        if (
          !incoming.id &&
          incomingDateStr &&
          a.date &&
          format(startOfDay(new Date(a.date)), "yyyy-MM-dd") === incomingDateStr
        ) {
          replaced = true;
          return { ...a, ...incoming };
        }
        return a;
      });

      if (!replaced) {
        return [incoming, ...next];
      }
      return next;
    });

    // Nudge calendar to re-render modifiers
    setCalendarKey((prev) => prev + 1);
    setDataVersion((prev) => prev + 1);
  }, []);

  // Real-time attendance updates via Ably (initial data from fetch effect below)
  useAblyChannel(
    userId ? `attendance:user:${userId}` : "",
    useCallback(
      (data: { attendance?: any }) => {
        const att = data?.attendance ?? data;
        if (att) mergeAttendanceUpdate(att);
      },
      [mergeAttendanceUpdate],
    ),
  );

  // Optimized fetch - only fetch when month changes, with caching
  useEffect(() => {
    if (!userId) {
      // Keep loading true - spinner will show until userId is available
      return;
    }

    // Reset if userId changed
    if (lastUserIdRef.current !== userId) {
      lastUserIdRef.current = userId;
      lastFetchedMonthRef.current = "";
      fetchingRef.current = false;
      hasInitialFetchRef.current = false; // Reset initial fetch flag when userId changes
    }

    // Skip if we've already fetched for this month or are currently fetching
    // BUT: Always fetch on initial mount (hasInitialFetchRef is false)
    const isInitialFetch = !hasInitialFetchRef.current;
    const shouldSkip =
      !isInitialFetch &&
      (lastFetchedMonthRef.current === monthIdentifier || fetchingRef.current);

    if (shouldSkip) {
      // If we already fetched for this month, ensure loading is false
      if (lastFetchedMonthRef.current === monthIdentifier) {
        setLoading(false);
      }
      return;
    }

    // Show loading spinner immediately when starting a new fetch
    setLoading(true);

    if (isInitialFetch) {
      // Mark initial fetch as started (but not completed yet)
      hasInitialFetchRef.current = true;
    }

    // Mark this month as being fetched BEFORE starting fetch
    // But don't mark as "fetched" until the fetch actually completes
    fetchingRef.current = true;

    let isMounted = true;
    const abortController = new AbortController();

    // Optimized fetch - only fetch what's needed for calendar
    const fetchAttendances = async () => {
      const fetchStartTime = Date.now();
      try {
        // Loading is already set to true before fetch starts

        // Use ref to avoid dependency on currentMonth
        const monthToFetch = currentMonthRef.current;
        const startOfCurrentMonth = startOfMonth(monthToFetch);
        const endOfCurrentMonth = endOfMonth(monthToFetch);

        // Use formatDateLocal to ensure proper local timezone handling
        const startDateStr = formatDateLocal(startOfCurrentMonth);
        const endDateStr = formatDateLocal(endOfCurrentMonth);

        const url = `/api/attendance?startDate=${startDateStr}&endDate=${endDateStr}&userId=${userId}&calendarOnly=true`;

        // Timeout after 20s so slow/cold-start APIs can still complete
        const TIMEOUT_MS = 20000;
        const timeoutPromise = new Promise<never>((_, reject) => {
          setTimeout(() => {
            abortController.abort();
            reject(new Error(`Request timeout after ${TIMEOUT_MS / 1000} seconds`));
          }, TIMEOUT_MS);
        });

        const fetchPromise = fetch(url, {
          signal: abortController.signal,
          cache: "no-store",
        });

        const response = await Promise.race([fetchPromise, timeoutPromise]);

        if (!response.ok) {
          const errorText = await response.text().catch(() => "Unknown error");
          logger.error(`API error ${response.status}:`, errorText);
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const json = await response.json();
        const fetchTime = Date.now() - fetchStartTime;

        if (fetchTime > 1000) {
          console.warn(`⚠️ Slow attendance fetch: ${fetchTime}ms`);
        }

        if (isMounted && !abortController.signal.aborted) {
          if (json.success) {
            const data = json.data || [];
            // CRITICAL: Mark this month as fetched BEFORE setting data
            // This prevents re-fetching if component re-renders
            lastFetchedMonthRef.current = monthIdentifier;

            // Set attendances - this will trigger modifiers recalculation
            setAttendances(data);

            // Update calendar key and data version to force re-render
            setCalendarKey((prev) => prev + 1);
            setDataVersion((prev) => prev + 1);

            // CRITICAL: Remove loading overlay AFTER a brief delay to ensure calendar renders
            // This gives React time to process the state updates and apply modifiers
            setTimeout(() => {
              setLoading(false);
            }, 200);

            if (data.length === 0) {
              console.warn(
                `⚠️ No attendance records found for user ${userId} in ${format(
                  currentMonth,
                  "MMMM yyyy",
                )}`,
              );
            }
          } else {
            logger.error("❌ API returned success: false", json);
            setAttendances([]);
            setLoading(false); // Remove loading on error
          }
        }
      } catch (error: any) {
        if (error.name === "AbortError") {
          // Request was aborted, ignore
          return;
        }
        logger.error("Failed to fetch attendances:", error);
        if (isMounted && !abortController.signal.aborted) {
          setAttendances([]);
          setLoading(false);
        }
      } finally {
        if (isMounted) {
          fetchingRef.current = false;
          // CRITICAL: Always set loading to false when fetch completes (success or error)
          setLoading(false);
        }
      }
    };

    // Fetch immediately
    fetchAttendances();

    // Safety timeout: ensure loading is set to false after 20s if fetch hangs
    const SAFETY_TIMEOUT_MS = 20000;
    const safetyTimeout = setTimeout(() => {
      if (isMounted && fetchingRef.current) {
        setLoading(false);
        fetchingRef.current = false;
      }
    }, SAFETY_TIMEOUT_MS);

    return () => {
      isMounted = false;
      abortController.abort();
      if (safetyTimeout) {
        clearTimeout(safetyTimeout);
      }
      fetchingRef.current = false;
    };
    // currentMonth omitted; monthIdentifier is derived from it and prevents infinite loops
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, monthIdentifier]);

  const handlePreviousMonth = () => {
    const newMonth = subMonths(currentMonth, 1);
    setCurrentMonth(newMonth);
  };

  const handleNextMonth = () => {
    const newMonth = addMonths(currentMonth, 1);
    setCurrentMonth(newMonth);
  };

  const handleToday = () => {
    setCurrentMonth(new Date());
    setSelectedDate(new Date());
  };

  // Force calendar re-render when attendances change
  // This ensures the calendar updates immediately when data is loaded
  // NOTE: Removed currentMonth from dependencies to prevent infinite loops
  useEffect(() => {
    if (attendances.length !== lastAttendancesLengthRef.current) {
      lastAttendancesLengthRef.current = attendances.length;

      if (attendances.length > 0) {
        // Update calendar key to force complete re-render
        // This will unmount and remount the calendar with new modifiers
        setCalendarKey((prev) => prev + 1);
      }
    }
  }, [attendances.length]);

  // Helper function to find attendance for a date
  const getAttendanceForDate = useCallback(
    (date: Date) => {
      return attendances.find((attendance) => {
        const attendanceDate = startOfDay(new Date(attendance.date));
        const compareDate = startOfDay(date);
        return isSameDay(attendanceDate, compareDate);
      });
    },
    [attendances],
  );

  const getStatusColor = (attendance: any) => {
    if (!attendance) return "";

    switch (attendance.status) {
      case "PRESENT":
        return "bg-green-500/20 text-green-700 dark:text-green-400 border-green-500/30";
      case "ABSENT":
        return "bg-red-500/20 text-red-700 dark:text-red-400 border-red-500/30";
      case "LEAVE":
        // LEAVE status means Loss of Pay - use purple color for consistency
        return "bg-purple-500/20 text-purple-700 dark:text-purple-400 border-purple-500/30";
      case "WORK_FROM_HOME":
        return "bg-purple-500/20 text-purple-700 dark:text-purple-400 border-purple-500/30";
      default:
        return "";
    }
  };

  const getStatusIcon = (attendance: any) => {
    if (!attendance) return null;

    switch (attendance.status) {
      case "PRESENT":
        return <CheckCircle2 className="h-3 w-3" />;
      case "ABSENT":
        return <XCircle className="h-3 w-3" />;
      case "LEAVE":
        // LEAVE status means Loss of Pay
        return <CalendarCheck className="h-3 w-3" />;
      case "WORK_FROM_HOME":
        return <Home className="h-3 w-3" />;
      default:
        return null;
    }
  };

  const getStatusLabel = (attendance: any) => {
    if (!attendance) return "";

    // LEAVE status always means Loss of Pay
    if (attendance.status === "LEAVE") {
      return "Loss Of Pay";
    }

    return attendance.status.replace("_", " ");
  };

  // Memoize modifiers to prevent unnecessary recalculations
  // Directly use attendances array for better performance and reliability
  const modifiers = useMemo(() => {
    return {
      present: (date: Date) => {
        const dateStr = format(startOfDay(date), "yyyy-MM-dd");
        return attendances.some((a) => {
          const attendanceDateStr = format(
            startOfDay(new Date(a.date)),
            "yyyy-MM-dd",
          );
          return attendanceDateStr === dateStr && a.status === "PRESENT";
        });
      },
      absent: (date: Date) => {
        const dateStr = format(startOfDay(date), "yyyy-MM-dd");
        return attendances.some((a) => {
          const attendanceDateStr = format(
            startOfDay(new Date(a.date)),
            "yyyy-MM-dd",
          );
          return attendanceDateStr === dateStr && a.status === "ABSENT";
        });
      },
      leave: (date: Date) => {
        const dateStr = format(startOfDay(date), "yyyy-MM-dd");
        return attendances.some((a) => {
          const attendanceDateStr = format(
            startOfDay(new Date(a.date)),
            "yyyy-MM-dd",
          );
          return attendanceDateStr === dateStr && a.status === "LEAVE";
        });
      },
      lossOfPay: (date: Date) => {
        const dateStr = format(startOfDay(date), "yyyy-MM-dd");
        return attendances.some((a) => {
          const attendanceDateStr = format(
            startOfDay(new Date(a.date)),
            "yyyy-MM-dd",
          );
          // LEAVE status always means Loss of Pay
          return attendanceDateStr === dateStr && a.status === "LEAVE";
        });
      },
      workFromHome: (date: Date) => {
        const dateStr = format(startOfDay(date), "yyyy-MM-dd");
        return attendances.some((a) => {
          const attendanceDateStr = format(
            startOfDay(new Date(a.date)),
            "yyyy-MM-dd",
          );
          return (
            attendanceDateStr === dateStr &&
            (a.status === "WORK_FROM_HOME" ||
              (a.status === "PRESENT" &&
                a.notes?.toLowerCase().includes("work from home")))
          );
        });
      },
      hasAttendance: (date: Date) => {
        const dateStr = format(startOfDay(date), "yyyy-MM-dd");
        return attendances.some((a) => {
          const attendanceDateStr = format(
            startOfDay(new Date(a.date)),
            "yyyy-MM-dd",
          );
          return attendanceDateStr === dateStr;
        });
      },
    };
  }, [attendances]);

  const modifiersClassNames = {
    present:
      "bg-green-500/30 border-green-500/50 text-green-900 dark:text-green-100 font-semibold hover:bg-green-500/40 rounded-md",
    absent:
      "bg-red-500/30 border-red-500/50 text-red-900 dark:text-red-100 font-semibold hover:bg-red-500/40 rounded-md",
    leave:
      "bg-yellow-500/30 border-yellow-500/50 text-yellow-900 dark:text-yellow-100 font-semibold hover:bg-yellow-500/40 rounded-md",
    lossOfPay:
      "bg-orange-500/30 border-orange-500/50 text-orange-900 dark:text-orange-100 font-semibold hover:bg-orange-500/40 rounded-md",
    workFromHome:
      "bg-purple-500/30 border-purple-500/50 text-purple-900 dark:text-purple-100 font-semibold hover:bg-purple-500/40 rounded-md",
    hasAttendance: "font-semibold rounded-md",
  };

  const selectedAttendance = selectedDate
    ? getAttendanceForDate(selectedDate)
    : null;

  // Always show calendar structure, show skeleton only during initial load
  // This ensures the calendar is always visible even if data is loading

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base sm:text-lg font-semibold">
          <CalendarCheck className="h-4 w-4 sm:h-5 sm:w-5 text-primary" />
          Attendance Calendar
        </CardTitle>
        <CardDescription className="text-xs sm:text-sm">
          Monthly attendance overview
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Month Navigation */}
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handlePreviousMonth}
            disabled={loading}
            className="h-8 sm:h-9"
          >
            <ChevronLeft className="h-3 w-3 sm:h-4 sm:w-4" />
          </Button>
          <div className="flex items-center gap-1 sm:gap-2 min-w-0 flex-1 justify-center">
            <h3 className="font-semibold text-xs sm:text-sm truncate">
              {format(currentMonth, "MMMM yyyy")}
            </h3>
            {!isSameDay(currentMonth, new Date()) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={handleToday}
                className="h-7 text-xs flex-shrink-0"
              >
                Today
              </Button>
            )}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleNextMonth}
            disabled={loading}
            className="h-8 sm:h-9"
          >
            <ChevronRight className="h-3 w-3 sm:h-4 sm:w-4" />
          </Button>
        </div>

        <div className="w-full min-h-[300px] relative [&_.rdp-nav]:hidden [&_.rdp-button_previous]:hidden [&_.rdp-button_next]:hidden [&_.rdp-dropdowns]:hidden [&_.rdp-caption]:hidden [&_.rdp-caption_label]:hidden [&_.rdp-month_caption]:hidden [&_.rdp-caption_start]:hidden [&_.rdp-caption_end]:hidden [&_.rdp-caption_dropdowns]:hidden [&_thead]:hidden [&_thead_th]:hidden [&_.rdp-head_cell]:hidden">
          {loading && (
            <div className="absolute inset-0 bg-background/80 backdrop-blur-sm z-20 flex items-center justify-center rounded-md">
              <div className="flex flex-col items-center gap-2">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
                <div className="text-sm font-medium text-muted-foreground">
                  Loading attendance data...
                </div>
              </div>
            </div>
          )}
          <AttendanceCalendar
            key={`calendar-${monthIdentifier}-${calendarKey}-${dataVersion}-${attendances.length}`}
            mode="single"
            selected={selectedDate}
            onSelect={(date) => {
              if (date) {
                setSelectedDate(date);
                const attendance = getAttendanceForDate(date);
                setSelectedDateAttendance(attendance);
                // Dialog only opens via "View Full Details" button
                if (onDateClick) {
                  onDateClick(date);
                }
              }
            }}
            month={currentMonth}
            onMonthChange={(date) => {
              // Only update if the month actually changed to prevent infinite loops
              if (
                date &&
                (date.getMonth() !== currentMonth.getMonth() ||
                  date.getFullYear() !== currentMonth.getFullYear())
              ) {
                setCurrentMonth(date);
              }
            }}
            modifiers={modifiers}
            modifiersClassNames={modifiersClassNames}
            className="rounded-md border w-full"
            showOutsideDays={false}
            captionLayout="label"
            classNames={{
              caption: "hidden",
              caption_label: "hidden",
              month_caption: "hidden",
            }}
            // Force calendar to recognize changes by providing defaultMonth
            // This helps react-day-picker detect when modifiers have changed
            defaultMonth={currentMonth}
          />
          {/* Debug: Show attendance count and test a date */}
          {/* {process.env.NODE_ENV === "development" && (
            <div className="text-xs text-muted-foreground mt-2 space-y-1">
              <div>Debug: {attendances.length} attendance records loaded</div>
              {attendances.length > 0 && (
                <div className="text-xs">
                  Sample: {format(new Date(attendances[0].date), "MMM d")} ={" "}
                  {attendances[0].status}
                  {attendances[0].leaveRequest?.leaveType &&
                    ` (${attendances[0].leaveRequest.leaveType})`}
                </div>
              )}
              {selectedDate && (
                <div className="text-xs">
                  Selected: {format(selectedDate, "MMM d")} -{" "}
                  {getAttendanceForDate(selectedDate)?.status || "No record"}
                </div>
              )}
            </div>
          )} */}
        </div>

        {/* Legend */}
        <div className="flex flex-wrap gap-2 pt-2 border-t">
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

        {/* Selected Date Info - Quick Preview */}
        {selectedDate && selectedAttendance && (
          <div className="pt-2 border-t">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium">
                {format(selectedDate, "MMMM d, yyyy")}
              </span>
              <Badge
                className={cn("text-xs", getStatusColor(selectedAttendance))}
              >
                {getStatusIcon(selectedAttendance)}
                <span className="ml-1">
                  {getStatusLabel(selectedAttendance)}
                </span>
              </Badge>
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
            <Button
              variant="outline"
              size="sm"
              className="w-full mt-2"
              onClick={() => setShowDateDetails(true)}
            >
              View Full Details
            </Button>
          </div>
        )}
        {selectedDate && !selectedAttendance && (
          <div className="pt-2 border-t">
            <p className="text-xs text-muted-foreground text-center py-2">
              No attendance record for {format(selectedDate, "MMMM d, yyyy")}
            </p>
          </div>
        )}
      </CardContent>

      {/* Date Details Dialog */}
      <Dialog open={showDateDetails} onOpenChange={setShowDateDetails}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CalendarCheck className="h-5 w-5 text-primary" />
              Attendance Details
            </DialogTitle>
            <DialogDescription>
              {selectedDate && format(selectedDate, "EEEE, MMMM d, yyyy")}
            </DialogDescription>
          </DialogHeader>
          {loadingDetails ? (
            <div className="py-8 text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
              <p className="text-sm text-muted-foreground">
                Loading details...
              </p>
            </div>
          ) : selectedDateAttendance ? (
            <div className="space-y-4 py-4">
              {/* Status */}
              <div className="flex items-center justify-between p-3 rounded-lg border bg-card">
                <span className="text-sm font-medium text-muted-foreground">
                  Status
                </span>
                <Badge
                  className={cn(
                    "text-sm",
                    getStatusColor(selectedDateAttendance),
                  )}
                >
                  {getStatusIcon(selectedDateAttendance)}
                  <span className="ml-2">
                    {getStatusLabel(selectedDateAttendance)}
                  </span>
                </Badge>
              </div>

              {/* Check-in Time */}
              {selectedDateAttendance.checkInTime && (
                <div className="flex items-center justify-between p-3 rounded-lg border bg-card">
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-medium text-muted-foreground">
                      Check-in
                    </span>
                  </div>
                  <span className="text-sm font-semibold">
                    {format(
                      new Date(selectedDateAttendance.checkInTime),
                      "h:mm a",
                    )}
                  </span>
                </div>
              )}

              {/* Check-out Time */}
              {selectedDateAttendance.checkOutTime && (
                <div className="flex items-center justify-between p-3 rounded-lg border bg-card">
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-medium text-muted-foreground">
                      Check-out
                    </span>
                  </div>
                  <span className="text-sm font-semibold">
                    {format(
                      new Date(selectedDateAttendance.checkOutTime),
                      "h:mm a",
                    )}
                  </span>
                </div>
              )}

              {/* Working Hours */}
              {selectedDateAttendance.checkInTime &&
                selectedDateAttendance.checkOutTime && (
                  <div className="flex items-center justify-between p-3 rounded-lg border bg-card">
                    <div className="flex items-center gap-2">
                      <Timer className="h-4 w-4 text-primary" />
                      <span className="text-sm font-medium text-muted-foreground">
                        Working Hours
                      </span>
                    </div>
                    <span className="text-sm font-semibold text-primary">
                      {(() => {
                        const checkIn = new Date(
                          selectedDateAttendance.checkInTime,
                        );
                        const checkOut = new Date(
                          selectedDateAttendance.checkOutTime,
                        );
                        const totalMinutes = differenceInMinutes(
                          checkOut,
                          checkIn,
                        );
                        const hours = Math.floor(totalMinutes / 60);
                        const minutes = totalMinutes % 60;
                        return `${hours}h ${minutes}m`;
                      })()}
                    </span>
                  </div>
                )}

              {/* Notes */}
              {selectedDateAttendance.notes && (
                <div className="p-3 rounded-lg border bg-card">
                  <div className="flex items-center gap-2 mb-2">
                    <FileText className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-medium text-muted-foreground">
                      Notes
                    </span>
                  </div>
                  <p className="text-sm">{selectedDateAttendance.notes}</p>
                </div>
              )}

              {!selectedDateAttendance.checkInTime &&
                !selectedDateAttendance.checkOutTime &&
                !selectedDateAttendance.notes && (
                  <p className="text-sm text-muted-foreground text-center py-4">
                    No additional details available for this date
                  </p>
                )}
            </div>
          ) : (
            <div className="py-8 text-center">
              <CalendarCheck className="h-12 w-12 text-muted-foreground opacity-50 mx-auto mb-4" />
              <h3 className="text-sm font-semibold mb-1">
                No Attendance Record
              </h3>
              <p className="text-xs text-muted-foreground">
                No attendance has been marked for{" "}
                {selectedDate && format(selectedDate, "MMMM d, yyyy")}
              </p>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
