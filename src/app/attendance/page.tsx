"use client";

import { useState, useEffect, useMemo, useRef, memo, useCallback } from "react";
import { devLog, logger } from "@/lib/logger";
import { fetchJson } from "@/lib/fetch-json";
import { safeParseJson } from "@/lib/safe-parse-json";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { UserRole, AttendanceStatus, LeaveRequestStatus } from "@prisma/client";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { AttendanceSkeleton } from "@/components/layout/skeletons";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { DateRangePicker } from "@/components/ui/date-picker";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Drawer,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
  DrawerDescription,
} from "@/components/ui/drawer";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { AttendanceCalendarView } from "@/components/attendance/attendance-calendar-view";
import { Calendar } from "@/components/ui/calendar";
import { LeaveRequestDialog } from "@/components/attendance/leave-request-dialog";
import { LeaveRequestDetailDialog } from "@/components/attendance/leave-request-detail-dialog";
import { useAblyChannels } from "@/contexts/ably-provider";
import {
  UserCheck,
  CheckCircle2,
  XCircle,
  Clock,
  CalendarCheck,
  AlertCircle,
  Download,
  Home,
  User,
  Plus,
  TrendingUp,
  Search,
  ChevronLeft,
  ChevronRight,
  MoreVertical,
  Timer,
  FileText,
  Trash2,
  Loader2,
} from "lucide-react";
import {
  format,
  startOfDay,
  endOfDay,
  isSameDay,
  startOfMonth,
  endOfMonth,
  getMonth,
  getYear,
  addMonths,
  subMonths,
  isAfter,
  isSameMonth,
  differenceInMinutes,
  isValid,
} from "date-fns";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { formatDateLocal, isSameDayLocal, parseDateLocal } from "@/lib/utils";

import { MarkAttendanceDialog } from "@/components/attendance/mark-attendance-dialog";
import { UserAttendanceDrawer } from "@/components/attendance/user-attendance-drawer";
import { RequestStatusSection } from "@/components/attendance/request-status-section";
import { AttendanceCard } from "@/components/dashboard/attendance-card";
import { AttendanceSummaryCard } from "@/components/dashboard/attendance-summary-card";

export default function AttendancePage() {
  const { data: session, status } = useSession();
  const [loading, setLoading] = useState(true);
  const [recordsLoading, setRecordsLoading] = useState(false);
  const [attendances, setAttendances] = useState<any[]>([]);
  const [todayAttendances, setTodayAttendances] = useState<any[]>([]);
  const [myTodayAttendance, setMyTodayAttendance] = useState<any>(null);
  const [attendanceStats, setAttendanceStats] = useState<any>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string>("all");
  const [selectedDate, setSelectedDate] = useState<Date | null>(new Date()); // Initialize to today
  const [selectedUserForDrawer, setSelectedUserForDrawer] = useState<any>(null);
  const [dateRange, setDateRange] = useState<{
    from: Date | undefined;
    to: Date | undefined;
  }>({
    from: startOfMonth(new Date()),
    to: endOfMonth(new Date()),
  });
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [activeTab, setActiveTab] = useState<string>("my-attendance");
  const [adminTab, setAdminTab] = useState<string>("overview"); // For admin tabs: overview or leave-requests
  const [selectedMonth, setSelectedMonth] = useState<Date>(new Date());
  const [monthAttendances, setMonthAttendances] = useState<any[]>([]);
  const [monthLeaveRequests, setMonthLeaveRequests] = useState<any[]>([]);
  const [allLeaveRequests, setAllLeaveRequests] = useState<any[]>([]);
  const [leaveRequestsLoading, setLeaveRequestsLoading] = useState(false);
  const [selectedDateAttendances, setSelectedDateAttendances] = useState<any[]>(
    [],
  );
  const [attendanceSearchQuery, setAttendanceSearchQuery] =
    useState<string>("");
  const [defaultersList, setDefaultersList] = useState<
    {
      date: string;
      dateDisplay: string;
      userId: string;
      userName: string;
      userEmail: string | null;
      login: string | null;
      logout: string | null;
      hours: string | null;
      checkIn1: string | null;
      checkIn2: string | null;
      checkIn3: string | null;
      checkIn4: string | null;
      checkIn5: string | null;
    }[]
  >([]);
  const [defaultersLoading, setDefaultersLoading] = useState(false);
  const [defaultersMonth, setDefaultersMonth] = useState<Date>(() => startOfMonth(new Date()));
  const [excusingRowKey, setExcusingRowKey] = useState<string | null>(null);

  // Dialog states
  const [leaveDialogOpen, setLeaveDialogOpen] = useState(false);
  const [markAttendanceDialogOpen, setMarkAttendanceDialogOpen] =
    useState(false);
  const [bulkMarkOpen, setBulkMarkOpen] = useState(false);
  const [bulkMarkDate, setBulkMarkDate] = useState<string>(() => format(new Date(), "yyyy-MM-dd"));
  const [bulkMarkStatus, setBulkMarkStatus] = useState<string>("PRESENT");
  const [bulkMarking, setBulkMarking] = useState(false);
  const [userDrawerOpen, setUserDrawerOpen] = useState(false);
  const [leaveRequestDetailDialogOpen, setLeaveRequestDetailDialogOpen] =
    useState(false);
  const [selectedLeaveRequest, setSelectedLeaveRequest] = useState<any>(null);

  // Track if user is actively interacting (dialogs open, marking attendance, etc.)
  const isUserInteractingRef = useRef(false);
  // Dedupe rapid refetches for records (same params within 1.5s = skip)
  const recordsFetchKeyRef = useRef<string>("");
  const recordsFetchTimeRef = useRef<number>(0);
  const RECORDS_DEDUPE_MS = 1500;

  // Track current day to detect day changes and reset stats
  const [currentDay, setCurrentDay] = useState<string>(() => {
    const today = new Date();
    return format(today, "yyyy-MM-dd");
  });

  const userRole = session?.user?.role as UserRole;
  const userId = session?.user?.id;
  const isAdmin =
    userRole === UserRole.DIRECTOR || userRole === UserRole.PROJECT_MANAGER;

  // Update interaction state when any dialog opens/closes
  useEffect(() => {
    const wasInteracting = isUserInteractingRef.current;
    isUserInteractingRef.current =
      leaveDialogOpen ||
      markAttendanceDialogOpen ||
      bulkMarkOpen ||
      userDrawerOpen ||
      leaveRequestDetailDialogOpen;

    // When dialog closes, refresh data to get latest state from other users
    if (wasInteracting && !isUserInteractingRef.current) {
      // Dialog just closed - refresh to get any updates that were deferred
      // Refresh today's attendance
      const fetchTodayAttendance = async () => {
        if (status !== "authenticated") return;
        try {
          const today = new Date();
          const todayStr = format(today, "yyyy-MM-dd");
          const start = startOfDay(today);
          const end = endOfDay(today);
          const params = new URLSearchParams({
            startDate: start.toISOString(),
            endDate: end.toISOString(),
          });
          if (isAdmin) {
            params.append("allUsers", "true");
            const response = await fetch(
              `/api/attendance?${params.toString()}`,
            );
            const json = await safeParseJson<{
              success?: boolean;
              data?: unknown;
            }>(response);
            if (json.success && json.data) {
              // Filter to ensure only today's data
              const raw = Array.isArray(json.data) ? json.data : [];
              const filtered = raw.filter((a: any) => {
                const d = new Date(a.date);
                const attendanceDate = isValid(d)
                  ? format(d, "yyyy-MM-dd")
                  : "";
                return attendanceDate === todayStr;
              });
              setTodayAttendances(filtered);
            }
          } else {
            params.append("userId", userId || "");
            const response = await fetch(
              `/api/attendance?${params.toString()}`,
            );
            const json = await safeParseJson<{
              success?: boolean;
              data?: unknown;
            }>(response);
            if (json.success && json.data) {
              // Filter to ensure only today's data
              const todayData = Array.isArray(json.data)
                ? json.data.filter((a: any) => {
                    const attendanceDate = format(
                      new Date(a.date),
                      "yyyy-MM-dd",
                    );
                    return attendanceDate === todayStr;
                  })
                : [];
              const myAttendance = todayData.find(
                (a: any) => a.userId === userId || a.user?.id === userId,
              );
              setMyTodayAttendance(myAttendance || null);
              setTodayAttendances(myAttendance ? [myAttendance] : []);
            }
          }
        } catch (error) {
          logger.error("Failed to refresh attendance:", error);
        }
      };

      if (status === "authenticated") {
        fetchTodayAttendance();
        // Also refresh month and selected date attendance if admin
        if (isAdmin) {
          const monthStart = startOfMonth(selectedMonth);
          const monthEnd = endOfMonth(selectedMonth);
          const params = new URLSearchParams({
            startDate: monthStart.toISOString(),
            endDate: monthEnd.toISOString(),
          });
          if (selectedUserId && selectedUserId !== "all") {
            params.append("userId", selectedUserId);
          } else {
            params.append("allUsers", "true");
          }
          fetch(`/api/attendance?${params.toString()}`)
            .then(async (res) =>
              safeParseJson<{ success?: boolean; data?: unknown }>(res),
            )
            .then((json) => {
              if (json.success) {
                setMonthAttendances((json as { data?: unknown[] }).data || []);
              }
            })
            .catch((error) => {
              logger.error("Failed to refresh month attendance:", error);
            });

          if (selectedDate) {
            const dateStr = formatDateLocal(selectedDate);
            const dateParams = new URLSearchParams({
              startDate: dateStr,
              endDate: dateStr,
              allUsers: "true",
            });
            fetch(`/api/attendance?${dateParams.toString()}`)
              .then(async (res) =>
                safeParseJson<{ success?: boolean; data?: unknown[] }>(res),
              )
              .then((json) => {
                if (json?.success && Array.isArray(json.data)) {
                  setSelectedDateAttendances(json.data);
                }
              })
              .catch((error) => {
                logger.error("Failed to refresh date attendance:", error);
              });
          }
        }
      }
    }
  }, [
    leaveDialogOpen,
    markAttendanceDialogOpen,
    bulkMarkOpen,
    userDrawerOpen,
    leaveRequestDetailDialogOpen,
    status,
    isAdmin,
    userId,
    selectedMonth,
    selectedDate,
    selectedUserId,
  ]);
  const isTeamManager = userRole === UserRole.TEAM_MANAGER;
  const isTeamMember = userRole === UserRole.TEAM_MEMBER;

  // Redirect team managers and members to check-in page (attendance is directors/PMs only)
  const router = useRouter();
  useEffect(() => {
    if (status === "authenticated" && (isTeamManager || isTeamMember)) {
      router.replace("/check-in");
    }
  }, [status, isTeamManager, isTeamMember, router]);

  // Fetch users for admin view
  useEffect(() => {
    if (isAdmin && status === "authenticated") {
      const fetchUsers = async () => {
        try {
          const response = await fetch("/api/staff").catch(() => null);
          if (response) {
            const json = await safeParseJson<{
              success?: boolean;
              data?: unknown;
            }>(response);
            if (json.success && Array.isArray(json.data)) {
              setUsers(json.data || []);
            }
          }
        } catch (error) {
          logger.error("Failed to fetch users:", error);
        }
      };
      fetchUsers();
    }
  }, [isAdmin, status]);

  // Ref to clear post-midnight interval on unmount (setTimeout callback return is ignored)
  const dailyIntervalRef = useRef<NodeJS.Timeout | null>(null);

  // Detect day changes and reset stats
  useEffect(() => {
    const checkDayChange = () => {
      const today = new Date();
      const todayStr = format(today, "yyyy-MM-dd");

      if (todayStr !== currentDay) {
        // Day has changed - reset today's attendance data
        devLog.log("Day changed, resetting attendance stats");
        setCurrentDay(todayStr);
        setTodayAttendances([]);
        setMyTodayAttendance(null);
        setLoading(true);
      }
    };

    // Check immediately
    checkDayChange();

    // Check every minute to detect day changes
    const interval = setInterval(checkDayChange, 60000);

    // Also set up a timeout to check at midnight
    const now = new Date();
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(0, 0, 0, 0);
    const msUntilMidnight = tomorrow.getTime() - now.getTime();

    const midnightTimeout = setTimeout(() => {
      checkDayChange();
      // After midnight, check every minute (store so cleanup can clear it)
      dailyIntervalRef.current = setInterval(checkDayChange, 60000);
    }, msUntilMidnight);

    return () => {
      clearInterval(interval);
      clearTimeout(midnightTimeout);
      if (dailyIntervalRef.current) {
        clearInterval(dailyIntervalRef.current);
        dailyIntervalRef.current = null;
      }
    };
  }, [currentDay]);

  // Real-time today's attendance via Ably (admin only; no SSE)
  const todayDateStr = format(currentDay, "yyyy-MM-dd");
  const handleAttendanceRealtime = useCallback(
    (data: { attendance?: any; bulk?: boolean; date?: string }) => {
      if (data.bulk) {
        // Bulk attendance event: refresh selected date & month
        if (selectedDate && (!data.date || formatDateLocal(selectedDate) === data.date)) {
          const dateStr = formatDateLocal(selectedDate);
          fetch(`/api/attendance?startDate=${dateStr}&endDate=${dateStr}&allUsers=true`)
            .then(async (r) => safeParseJson<{ success?: boolean; data?: unknown[] }>(r))
            .then((j) => {
              if (j?.success && Array.isArray(j.data)) setSelectedDateAttendances(j.data);
            })
            .catch(() => {});
        }
        // Refresh today's if bulk date is today
        if (!data.date || data.date === todayDateStr) {
          const today = new Date();
          const start = startOfDay(today);
          const end = endOfDay(today);
          fetch(`/api/attendance?startDate=${start.toISOString()}&endDate=${end.toISOString()}&allUsers=true`)
            .then(async (r) => safeParseJson<{ success?: boolean; data?: unknown[] }>(r))
            .then((j) => {
              if (j?.success && Array.isArray(j.data)) {
                const filtered = j.data.filter((a: any) => {
                  const d = format(new Date(a.date), "yyyy-MM-dd");
                  return d === todayDateStr;
                });
                setTodayAttendances(filtered);
              }
            })
            .catch(() => {});
        }
        // Refresh month
        const monthStart = startOfMonth(selectedMonth);
        const monthEnd = endOfMonth(selectedMonth);
        fetch(`/api/attendance?startDate=${monthStart.toISOString()}&endDate=${monthEnd.toISOString()}&allUsers=true`)
          .then(async (r) => safeParseJson<{ success?: boolean; data?: unknown[] }>(r))
          .then((j) => {
            if (j?.success && Array.isArray(j.data)) setMonthAttendances(j.data);
          })
          .catch(() => {});
        return;
      }
      const attendance = data.attendance;
      if (!attendance?.id) return;
      const attDateStr = format(new Date(attendance.date), "yyyy-MM-dd");
      if (attDateStr !== todayDateStr) return;
      setTodayAttendances((prev) => {
        const existing = prev.find((a: any) => a.id === attendance.id);
        if (existing) {
          return prev.map((a: any) => (a.id === attendance.id ? attendance : a));
        }
        return [...prev, attendance];
      });
    },
    [todayDateStr, selectedDate, selectedMonth],
  );

  useAblyChannels(
    status === "authenticated" && isAdmin
      ? ["attendance:all", `attendance:date:${todayDateStr}`]
      : [],
    handleAttendanceRealtime,
  );

  // Initial fetch for today's attendance (admin)
  useEffect(() => {
    if (status !== "authenticated" || !isAdmin) return;
    const start = startOfDay(currentDay);
    const end = endOfDay(currentDay);
    const params = new URLSearchParams({
      startDate: start.toISOString(),
      endDate: end.toISOString(),
      allUsers: "true",
    });
    let cancelled = false;
    setLoading(true);
    fetch(`/api/attendance?${params.toString()}`, { credentials: "include" })
      .then(async (res) => safeParseJson<{ success?: boolean; data?: unknown[] }>(res))
      .then((json) => {
        if (cancelled) return;
        if (json?.success && Array.isArray(json.data)) {
          const todayStr = format(currentDay, "yyyy-MM-dd");
          const filtered = json.data.filter((a: any) => {
            const d = format(new Date(a.date), "yyyy-MM-dd");
            return d === todayStr;
          });
          setTodayAttendances(filtered);
        }
      })
      .catch((err) => {
        if (!cancelled) logger.error("Failed to fetch today's attendance:", err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, status, currentDay]);

  // Fetch today's attendance for non-admin users (team members)
  useEffect(() => {
    if (status !== "authenticated" || isAdmin || !userId) return;

    const fetchTodayAttendance = async () => {
      try {
        setLoading(true);
        const { getTodayLocalString, formatDateLocal, isSameDayLocal } =
          await import("@/lib/utils");
        const todayString = getTodayLocalString();

        // Use local date string to ensure correct timezone handling
        const response = await fetch(
          `/api/attendance?startDate=${todayString}&endDate=${todayString}&userId=${userId}`,
        );
        const json = await safeParseJson<{ success?: boolean; data?: unknown }>(
          response,
        );
        if (json.success && json.data) {
          // The API should return only today's attendance for this user
          // But we'll also filter to ensure we only get today's date
          const todayData = Array.isArray(json.data)
            ? json.data.filter((a: any) => {
                // Ensure the attendance date matches today in local timezone
                const attendanceDate = new Date(a.date);
                return isSameDayLocal(attendanceDate, new Date());
              })
            : [];

          // Since we're filtering by userId in the API, we should get only one record
          const myAttendance = todayData.length > 0 ? todayData[0] : null;
          setMyTodayAttendance(myAttendance || null);
          setTodayAttendances(myAttendance ? [myAttendance] : []);
        } else {
          setMyTodayAttendance(null);
          setTodayAttendances([]);
        }
      } catch (error) {
        logger.error("Failed to fetch today's attendance:", error);
        setMyTodayAttendance(null);
        setTodayAttendances([]);
      } finally {
        setLoading(false);
      }
    };

    fetchTodayAttendance();
  }, [isAdmin, status, userId, currentDay]); // Refetch when day changes

  // Fetch attendance stats for current month (for team members/managers)
  useEffect(() => {
    if (status !== "authenticated" || isAdmin || !userId) return;

    const fetchStats = async () => {
      try {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
        const endOfMonth = new Date(
          today.getFullYear(),
          today.getMonth() + 1,
          0,
        );
        const response = await fetch(
          `/api/attendance/stats?userId=${userId}&startDate=${startOfMonth.toISOString()}&endDate=${endOfMonth.toISOString()}`,
        );
        const json = await safeParseJson<{ success?: boolean; data?: unknown }>(
          response,
        );
        if (json.success) {
          setAttendanceStats(json.data);
        }
      } catch (error) {
        logger.error("Failed to fetch attendance stats:", error);
      }
    };

    fetchStats();
  }, [isAdmin, status, userId]);

  // Fetch month-wise attendance for Overview tab
  useEffect(() => {
    const fetchMonthAttendance = async () => {
      if (status !== "authenticated" || !isAdmin) return;

      try {
        const monthStart = startOfMonth(selectedMonth);
        const monthEnd = endOfMonth(selectedMonth);

        const params = new URLSearchParams({
          startDate: monthStart.toISOString(),
          endDate: monthEnd.toISOString(),
        });
        if (selectedUserId && selectedUserId !== "all") {
          params.append("userId", selectedUserId);
        } else {
          params.append("allUsers", "true");
        }

        const result = await fetchJson<{ success?: boolean; data?: unknown[] }>(
          `/api/attendance?${params.toString()}`,
        );
        if (result.ok && result.data?.success) {
          setMonthAttendances(result.data.data || []);
        }
      } catch (error) {
        logger.error("Failed to fetch month attendance:", error);
      }
    };

    if (status === "authenticated" && isAdmin) {
      fetchMonthAttendance();
    }
  }, [selectedMonth, selectedUserId, isAdmin, status]);

  // Fetch month-wise leave requests
  useEffect(() => {
    const fetchMonthRequests = async () => {
      if (status !== "authenticated" || !isAdmin) return;

      try {
        const monthStart = startOfMonth(selectedMonth);
        const monthEnd = endOfMonth(selectedMonth);

        // Fetch leave requests
        const leaveParams = new URLSearchParams({
          startDate: monthStart.toISOString(),
          endDate: monthEnd.toISOString(),
        });
        const leaveResponse = await fetch(
          `/api/leave-requests?${leaveParams.toString()}`,
        );
        const leaveJson = await safeParseJson<{
          success?: boolean;
          data?: unknown[];
        }>(leaveResponse);
        if (leaveJson.success) {
          setMonthLeaveRequests(leaveJson.data || []);
        }
      } catch (error) {
        logger.error("Failed to fetch month requests:", error);
      }
    };

    if (status === "authenticated" && isAdmin) {
      fetchMonthRequests();
    }
  }, [selectedMonth, isAdmin, status]);

  // Fetch check-in defaulters for the chosen month (Directors/PMs only)
  const fetchDefaulters = useCallback(async () => {
    if (status !== "authenticated" || !isAdmin) return;
    setDefaultersLoading(true);
    try {
      const monthKey = format(defaultersMonth, "yyyy-MM");
      const res = await fetch(`/api/attendance/defaulters?month=${monthKey}`);
      const json = await safeParseJson<{
        success?: boolean;
        data?: {
          date: string;
          dateDisplay: string;
          userId: string;
          userName: string;
          userEmail: string | null;
          login: string | null;
          logout: string | null;
          hours: string | null;
          checkIn1: string | null;
          checkIn2: string | null;
          checkIn3: string | null;
          checkIn4: string | null;
          checkIn5: string | null;
        }[];
      }>(res);
      if (json?.success && Array.isArray(json.data)) {
        setDefaultersList(json.data);
      } else {
        setDefaultersList([]);
      }
    } catch (error) {
      logger.error("Failed to fetch defaulters:", error);
      setDefaultersList([]);
    } finally {
      setDefaultersLoading(false);
    }
  }, [defaultersMonth, isAdmin, status]);

  useEffect(() => {
    if (status === "authenticated" && isAdmin) {
      fetchDefaulters();
    }
  }, [fetchDefaulters, isAdmin, status]);

  const handleExcuseDefaulter = useCallback(
    async (userId: string, date: string) => {
      const rowKey = `${userId}-${date}`;
      setExcusingRowKey(rowKey);
      try {
        const res = await fetch("/api/attendance/defaulters/excuse", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ userId, date }),
        });
        const json = await safeParseJson<{ success?: boolean; error?: string }>(res);
        if (json?.success) {
          toast.success("Removed from defaulters list (excused).");
          fetchDefaulters();
        } else {
          toast.error(json?.error ?? "Failed to excuse");
        }
      } catch (error) {
        logger.error("Excuse defaulter error:", error);
        toast.error("Failed to excuse");
      } finally {
        setExcusingRowKey(null);
      }
    },
    [fetchDefaulters],
  );

  // Fetch leave requests for the selected month (Leave Requests tab); also used by Ably refetch
  const fetchMonthLeaveRequests = useCallback(async () => {
    if (status !== "authenticated" || !isAdmin || adminTab !== "leave-requests") return;
    try {
      setLeaveRequestsLoading(true);
      const monthStart = startOfMonth(selectedMonth);
      const monthEnd = endOfMonth(selectedMonth);
      const leaveParams = new URLSearchParams({
        startDate: monthStart.toISOString(),
        endDate: monthEnd.toISOString(),
      });
      const response = await fetch(`/api/leave-requests?${leaveParams.toString()}`);
      const json = await safeParseJson<{ success?: boolean; data?: unknown[] }>(response);
      if (json?.success) setAllLeaveRequests(json.data || []);
    } catch (error) {
      logger.error("Failed to fetch leave requests:", error);
      toast.error("Failed to fetch leave requests");
    } finally {
      setLeaveRequestsLoading(false);
    }
  }, [adminTab, isAdmin, status, selectedMonth]);

  useEffect(() => {
    if (status === "authenticated" && isAdmin && adminTab === "leave-requests") {
      fetchMonthLeaveRequests();
    }
  }, [adminTab, isAdmin, status, selectedMonth, fetchMonthLeaveRequests]);

  // Real-time: refetch leave requests when one is approved/rejected (admin Leave Requests tab)
  useAblyChannels(
    status === "authenticated" && isAdmin && adminTab === "leave-requests"
      ? ["leave-requests:updated"]
      : [],
    useCallback(() => {
      fetchMonthLeaveRequests();
    }, [fetchMonthLeaveRequests]),
  );

  // Fetch attendance records for selected date (all users) - OPTIMIZED
  useEffect(() => {
    const fetchDateAttendance = async () => {
      if (status !== "authenticated" || !isAdmin || !selectedDate) {
        setSelectedDateAttendances([]);
        return;
      }

      try {
        // Use local date format (YYYY-MM-DD) to avoid timezone issues
        // The API will parse this correctly in local timezone
        const dateStr = formatDateLocal(selectedDate);

        // OPTIMIZED: Single API call to fetch all users' attendance for the date
        // Using YYYY-MM-DD format ensures the API parses it in local timezone
        const params = new URLSearchParams({
          startDate: dateStr,
          endDate: dateStr,
          allUsers: "true", // Fetch all users in one query
        });

        const response = await fetch(`/api/attendance?${params.toString()}`);
        const json = await safeParseJson<{
          success?: boolean;
          data?: unknown[];
        }>(response);

        if (json.success && json.data) {
          // API already returns only the selected date's data, so use it directly
          const list = Array.isArray(json.data) ? json.data : [];
          setSelectedDateAttendances(list);
        } else {
          setSelectedDateAttendances([]);
        }
      } catch (error) {
        logger.error("Failed to fetch date attendance:", error);
        setSelectedDateAttendances([]);
      }
    };

    // Fetch attendance for selected date when:
    // 1. User is authenticated
    // 2. User is admin
    // 3. Selected date is set
    // 4. Users are loaded (for admin) OR immediately if selectedDate is set
    if (status === "authenticated" && isAdmin && selectedDate) {
      // Don't wait for users.length > 0, fetch immediately
      // The users check was causing delay in loading today's attendance
      fetchDateAttendance();
    } else if (!selectedDate) {
      setSelectedDateAttendances([]);
    }
  }, [selectedDate, isAdmin, status]);

  // Stable primitive values for date range so effect only re-runs when range actually changes
  const dateRangeFromTs = dateRange.from?.getTime();
  const dateRangeToTs = dateRange.to?.getTime();

  // Fetch attendance records (for tabs - independent of today's stats)
  useEffect(() => {
    const fetchAttendances = async () => {
      const targetUserId =
        isAdmin && selectedUserId && selectedUserId !== "all"
          ? selectedUserId
          : userId;
      if (!targetUserId || !dateRange.from || !dateRange.to) {
        setRecordsLoading(false);
        return;
      }

      const key = [
        dateRange.from.toISOString(),
        dateRange.to.toISOString(),
        targetUserId,
        statusFilter,
      ].join("|");
      const now = Date.now();
      if (
        recordsFetchKeyRef.current === key &&
        now - recordsFetchTimeRef.current < RECORDS_DEDUPE_MS
      ) {
        return;
      }
      recordsFetchKeyRef.current = key;
      recordsFetchTimeRef.current = now;

      try {
        setRecordsLoading(true);
        const params = new URLSearchParams({
          startDate: dateRange.from.toISOString(),
          endDate: dateRange.to.toISOString(),
        });
        if (isAdmin && selectedUserId && selectedUserId !== "all") {
          params.append("userId", selectedUserId);
        }

        const response = await fetch(`/api/attendance?${params.toString()}`);
        const json = await safeParseJson<{
          success?: boolean;
          data?: unknown[];
        }>(response);
        if (json.success) {
          let filtered = json.data || [];
          if (statusFilter !== "all") {
            filtered = filtered.filter((a: any) => a.status === statusFilter);
          }
          setAttendances(filtered);
        }
      } catch (error) {
        logger.error("Failed to fetch attendances:", error);
      } finally {
        setRecordsLoading(false);
      }
    };

    if (status === "authenticated") {
      fetchAttendances();
    }
  }, [
    dateRangeFromTs,
    dateRangeToTs,
    selectedUserId,
    statusFilter,
    isAdmin,
    userId,
    status,
  ]);

  // Calculate today's statistics (for all users - always shows current day's stats)
  // Memoized to only recalculate when attendance data actually changes
  const todayStats = useMemo(() => {
    // Filter to ensure we only count today's attendance
    const today = new Date();
    const todayStr = format(today, "yyyy-MM-dd");
    const todayData = todayAttendances.filter((a: any) => {
      const d = new Date(a.date);
      const attendanceDate = isValid(d) ? format(d, "yyyy-MM-dd") : "";
      return attendanceDate === todayStr;
    });

    if (!todayData.length) {
      return {
        present: 0,
        absent: 0,
        leave: 0,
        wfh: 0,
        total: 0,
        notMarked: isAdmin ? users.length || 0 : 1, // For admin: total users, for others: 1 if not marked
      };
    }

    if (isAdmin) {
      // PRESENT: status is PRESENT and NOT work from home (either by status or notes)
      const present = todayData.filter((a) => {
        const isWFH =
          a.status === "WORK_FROM_HOME" ||
          (a.status === "PRESENT" &&
            a.notes?.toLowerCase().includes("work from home"));
        return a.status === "PRESENT" && !isWFH;
      }).length;

      // ABSENT: status is ABSENT
      const absent = todayData.filter((a) => a.status === "ABSENT").length;

      // LEAVE (Loss of Pay): status is LEAVE
      const leave = todayData.filter((a) => a.status === "LEAVE").length;

      // WORK FROM HOME: status is WORK_FROM_HOME OR status is PRESENT with WFH in notes
      const wfh = todayData.filter(
        (a) =>
          a.status === "WORK_FROM_HOME" ||
          (a.status === "PRESENT" &&
            a.notes?.toLowerCase().includes("work from home")),
      ).length;

      // TOTAL: all attendance records for today
      const total = todayData.length;

      // NOT MARKED: active users who don't have an attendance record for today
      // Note: Only count active users since attendance API filters out deactivated users
      const activeUsersCount = users.filter((u) => u.isActive !== false).length;
      const notMarked = Math.max(0, activeUsersCount - total);

      return {
        present,
        absent,
        leave,
        wfh,
        total,
        notMarked,
      };
    } else {
      const myAttendance = todayData[0];
      if (!myAttendance) {
        return {
          present: 0,
          absent: 0,
          leave: 0,
          wfh: 0,
          total: 0,
          notMarked: 1,
        };
      }

      const isWFH =
        myAttendance.status === "WORK_FROM_HOME" ||
        (myAttendance.status === "PRESENT" &&
          myAttendance.notes?.toLowerCase().includes("work from home"));

      return {
        present: myAttendance.status === "PRESENT" && !isWFH ? 1 : 0,
        absent: myAttendance.status === "ABSENT" ? 1 : 0,
        leave: myAttendance.status === "LEAVE" ? 1 : 0,
        wfh: isWFH ? 1 : 0,
        total: 1,
        notMarked: 0,
      };
    }
  }, [todayAttendances, isAdmin, users]); // Recalculate when attendance data changes

  // Calculate month-wise statistics (for Overview tab)
  const monthStats = useMemo(() => {
    if (!monthAttendances.length) {
      return {
        absent: 0,
        leave: 0,
        wfh: 0,
      };
    }

    return {
      absent: monthAttendances.filter((a) => a.status === "ABSENT").length,
      leave: monthAttendances.filter((a) => a.status === "LEAVE").length,
      wfh: monthAttendances.filter(
        (a) =>
          a.status === "WORK_FROM_HOME" ||
          (a.status === "PRESENT" &&
            a.notes?.toLowerCase().includes("work from home")),
      ).length,
    };
  }, [monthAttendances]);

  // Calculate date range statistics
  const dateRangeStats = useMemo(() => {
    if (!attendances.length || !dateRange.from || !dateRange.to) {
      return {
        present: 0,
        absent: 0,
        leave: 0,
        wfh: 0,
        total: 0,
      };
    }

    return {
      present: attendances.filter(
        (a) =>
          a.status === "PRESENT" &&
          !(
            a.status === "WORK_FROM_HOME" ||
            a.notes?.toLowerCase().includes("work from home")
          ),
      ).length,
      absent: attendances.filter((a) => a.status === "ABSENT").length,
      leave: attendances.filter((a) => a.status === "LEAVE").length,
      wfh: attendances.filter(
        (a) =>
          a.status === "WORK_FROM_HOME" ||
          (a.status === "PRESENT" &&
            a.notes?.toLowerCase().includes("work from home")),
      ).length,
      total: attendances.length,
    };
  }, [attendances, dateRange]);

  // Calculate selected date statistics
  const selectedDateStats = useMemo(() => {
    if (!selectedDate) return null;

    const dateAttendances = attendances.filter((a) =>
      isSameDay(new Date(a.date), selectedDate),
    );

    return {
      present: dateAttendances.filter((a) => a.status === "PRESENT").length,
      absent: dateAttendances.filter((a) => a.status === "ABSENT").length,
      leave: dateAttendances.filter((a) => a.status === "LEAVE").length,
      total: dateAttendances.length,
      records: dateAttendances,
    };
  }, [selectedDate, attendances]);

  // Calculate stats for the selected date (for admin stat cards)
  // Uses selectedDateAttendances which is fetched when a date is selected
  // The API already returns only the selected date's data, so we use it directly
  const selectedDateDisplayStats = useMemo(() => {
    if (!isAdmin || !selectedDate) {
      return null;
    }

    // API already filters by date, but double-check with isSameDayLocal for safety
    // This ensures we only count records for the exact selected date
    const dateData = selectedDateAttendances.filter((a: any) => {
      const attendanceDate = new Date(a.date);
      return isSameDayLocal(attendanceDate, selectedDate);
    });

    // Calculate statistics for the selected date
    // PRESENT: status is PRESENT and NOT work from home (either by status or notes)
    const present = dateData.filter((a) => {
      const isWFH =
        a.status === "WORK_FROM_HOME" ||
        (a.status === "PRESENT" &&
          a.notes?.toLowerCase().includes("work from home"));
      return a.status === "PRESENT" && !isWFH;
    }).length;

    // ABSENT: status is ABSENT
    const absent = dateData.filter((a) => a.status === "ABSENT").length;

    // LEAVE (Loss of Pay): status is LEAVE
    const leave = dateData.filter((a) => a.status === "LEAVE").length;

    // WORK FROM HOME: status is WORK_FROM_HOME OR status is PRESENT with WFH in notes
    const wfh = dateData.filter(
      (a) =>
        a.status === "WORK_FROM_HOME" ||
        (a.status === "PRESENT" &&
          a.notes?.toLowerCase().includes("work from home")),
    ).length;

    // TOTAL: all attendance records for the date
    const total = dateData.length;

    // NOT MARKED: active users who don't have an attendance record for this date
    // Note: Only count active users since attendance API filters out deactivated users
    const activeUsersCount = users.filter((u) => u.isActive !== false).length;
    const notMarked = Math.max(0, activeUsersCount - total);

    return {
      present,
      absent,
      leave,
      wfh,
      total,
      notMarked,
    };
  }, [selectedDateAttendances, selectedDate, isAdmin, users]);

  // Get status badge - accepts either attendance object or status string
  const getStatusBadge = (attendanceOrStatus: any) => {
    // Handle string status (for leave requests, etc.)
    if (typeof attendanceOrStatus === "string") {
      const status = attendanceOrStatus;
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
        case "PENDING":
          return (
            <Badge className="bg-yellow-500/30 text-yellow-700 dark:text-yellow-400 border-yellow-500/50">
              <Clock className="h-3 w-3 mr-1" />
              Pending
            </Badge>
          );
        case "APPROVED":
          return (
            <Badge className="bg-green-500/30 text-green-700 dark:text-green-400 border-green-500/50">
              <CheckCircle2 className="h-3 w-3 mr-1" />
              Approved
            </Badge>
          );
        case "LOSS_OF_PAY":
          return (
            <Badge className="bg-purple-500/30 text-purple-700 dark:text-purple-400 border-purple-500/50">
              <CalendarCheck className="h-3 w-3 mr-1" />
              Loss of Pay
            </Badge>
          );
        case "REJECTED":
          return (
            <Badge className="bg-red-500/30 text-red-700 dark:text-red-400 border-red-500/50">
              <XCircle className="h-3 w-3 mr-1" />
              Rejected
            </Badge>
          );
        default:
          return <Badge variant="secondary">{status}</Badge>;
      }
    }

    // Handle attendance object
    if (!attendanceOrStatus) return null;

    const attendance = attendanceOrStatus;
    const status = attendance.status;
    const notes = attendance.notes?.toLowerCase() || "";
    const leaveType = attendance.leaveRequest?.leaveType;

    // Check for Work From Home (either WORK_FROM_HOME status or legacy PRESENT with "work from home" in notes)
    if (
      status === "WORK_FROM_HOME" ||
      (status === "PRESENT" && notes.includes("work from home"))
    ) {
      return (
        <Badge className="bg-purple-500/30 text-purple-700 dark:text-purple-400 border-purple-500/20">
          <Home className="h-3 w-3 mr-1" />
          Work From Home
        </Badge>
      );
    }

    // Regular status badges
    switch (status) {
      case "PRESENT":
        return (
          <Badge className="bg-green-500/30 text-green-700 dark:text-green-400 border-green-500/20">
            <CheckCircle2 className="h-3 w-3 mr-1" />
            Present
          </Badge>
        );
      case "ABSENT":
        return (
          <Badge className="bg-red-500/30 text-red-700 dark:text-red-400 border-red-500/20">
            <XCircle className="h-3 w-3 mr-1" />
            Absent
          </Badge>
        );
      case "LEAVE":
        // LEAVE status always means Loss of Pay - use purple color for consistency
        return (
          <Badge className="bg-purple-500/30 text-purple-700 dark:text-purple-400 border-purple-500/20">
            <CalendarCheck className="h-3 w-3 mr-1" />
            Loss Of Pay
          </Badge>
        );
      case "WORK_FROM_HOME":
        return (
          <Badge className="bg-purple-500/30 text-purple-700 dark:text-purple-400 border-purple-500/20">
            <Home className="h-3 w-3 mr-1" />
            Work From Home
          </Badge>
        );
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  const handleUserSelect = (userId: string) => {
    if (userId === "all") {
      setSelectedUserForDrawer(null);
      setUserDrawerOpen(false);
      return;
    }
    const user = users.find((u) => u.id === userId);
    if (user) {
      setSelectedUserForDrawer(user);
      setUserDrawerOpen(true);
    }
  };

  const handleBulkMark = async () => {
    if (!bulkMarkDate || !bulkMarkStatus) return;
    setBulkMarking(true);
    try {
      const res = await fetch("/api/attendance/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: bulkMarkDate, status: bulkMarkStatus }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        toast.success(
          `Marked ${json.updated} of ${json.total} staff as ${bulkMarkStatus.replace("_", " ")}`,
        );
        setBulkMarkOpen(false);

        // Parse marked date
        const markedDate = parseDateLocal(bulkMarkDate);

        // Update selectedDate to the marked date so the view reflects the change
        setSelectedDate(markedDate);

        // 1. Refresh selected date attendance (all users for the bulk-marked date)
        const dateParams = new URLSearchParams({
          startDate: bulkMarkDate,
          endDate: bulkMarkDate,
          allUsers: "true",
        });
        const dateRes = await fetch(`/api/attendance?${dateParams.toString()}`);
        const dateJson = await safeParseJson<{ success?: boolean; data?: unknown[] }>(dateRes);
        if (dateJson?.success && Array.isArray(dateJson.data)) {
          setSelectedDateAttendances(dateJson.data);
        }

        // 2. Refresh month attendance (for calendar view dots & monthly stats)
        const monthStart = startOfMonth(selectedMonth);
        const monthEnd = endOfMonth(selectedMonth);
        const monthParams = new URLSearchParams({
          startDate: monthStart.toISOString(),
          endDate: monthEnd.toISOString(),
        });
        if (selectedUserId && selectedUserId !== "all") {
          monthParams.append("userId", selectedUserId);
        } else {
          monthParams.append("allUsers", "true");
        }
        const monthRes = await fetch(`/api/attendance?${monthParams.toString()}`);
        const monthJson = await safeParseJson<{ success?: boolean; data?: unknown[] }>(monthRes);
        if (monthJson?.success && Array.isArray(monthJson.data)) {
          setMonthAttendances(monthJson.data);
        }

        // 3. Refresh today's attendance (for today's stat calculations)
        const today = new Date();
        const todayStr = format(today, "yyyy-MM-dd");
        const todayParams = new URLSearchParams({
          startDate: startOfDay(today).toISOString(),
          endDate: endOfDay(today).toISOString(),
          allUsers: "true",
        });
        const todayRes = await fetch(`/api/attendance?${todayParams.toString()}`);
        const todayJson = await safeParseJson<{ success?: boolean; data?: unknown[] }>(todayRes);
        if (todayJson?.success && Array.isArray(todayJson.data)) {
          const filtered = todayJson.data.filter((a: any) => {
            const d = new Date(a.date);
            const attendanceDate = isValid(d) ? format(d, "yyyy-MM-dd") : "";
            return attendanceDate === todayStr;
          });
          setTodayAttendances(filtered);
        }

        // 4. Refresh records list for the active date range if configured
        if (dateRange.from && dateRange.to) {
          const rangeParams = new URLSearchParams({
            startDate: dateRange.from.toISOString(),
            endDate: dateRange.to.toISOString(),
          });
          if (isAdmin && selectedUserId && selectedUserId !== "all") {
            rangeParams.append("userId", selectedUserId);
          } else if (isAdmin) {
            rangeParams.append("allUsers", "true");
          }
          const rangeRes = await fetch(`/api/attendance?${rangeParams.toString()}`);
          const rangeJson = await safeParseJson<{ success?: boolean; data?: unknown[] }>(rangeRes);
          if (rangeJson?.success && Array.isArray(rangeJson.data)) {
            let filtered = rangeJson.data;
            if (statusFilter !== "all") {
              filtered = filtered.filter((a: any) => a.status === statusFilter);
            }
            setAttendances(filtered);
          }
        }

        // 5. Refresh defaulters list
        fetchDefaulters();
      } else {
        toast.error(json.error || "Bulk mark failed");
      }
    } catch {
      toast.error("Bulk mark failed");
    } finally {
      setBulkMarking(false);
    }
  };

  const handleExport = () => {
    if (attendances.length === 0) {
      toast.error("No attendance records to export");
      return;
    }

    const headers = isAdmin
      ? ["Staff Name", "Date", "Status", "Check-in", "Check-out", "Notes"]
      : ["Date", "Status", "Check-in", "Check-out", "Notes"];

    const safeFormatDate = (date: unknown) => {
      const d = new Date(date as string | number);
      return isValid(d) ? format(d, "yyyy-MM-dd") : "";
    };
    const safeFormatTime = (date: unknown, fmt: string) => {
      const d = new Date(date as string | number);
      return isValid(d) ? format(d, fmt) : "-";
    };
    const rows = (Array.isArray(attendances) ? attendances : []).map(
      (attendance) => {
        const row = isAdmin
          ? [
              attendance.user?.name || attendance.user?.email || "Unknown",
              safeFormatDate(attendance.date),
              attendance.status,
              attendance.checkInTime
                ? safeFormatTime(attendance.checkInTime, "HH:mm")
                : "-",
              attendance.checkOutTime
                ? safeFormatTime(attendance.checkOutTime, "h:mm a")
                : "-",
              attendance.notes || "-",
            ]
          : [
              safeFormatDate(attendance.date),
              attendance.status,
              attendance.checkInTime
                ? safeFormatTime(attendance.checkInTime, "HH:mm")
                : "-",
              attendance.checkOutTime
                ? safeFormatTime(attendance.checkOutTime, "h:mm a")
                : "-",
              attendance.notes || "-",
            ];
        return row.join(",");
      },
    );

    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-${format(new Date(), "yyyy-MM-dd")}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
    toast.success("Attendance records exported successfully");
  };

  const handleMarkAttendanceSuccess = () => {
    // Refresh today's attendance
    const today = new Date();
    const start = startOfDay(today);
    const end = endOfDay(today);

    const params = new URLSearchParams({
      startDate: start.toISOString(),
      endDate: end.toISOString(),
    });

    void fetchJson<{ success?: boolean; data?: unknown[] }>(
      `/api/attendance?${params.toString()}`,
    ).then((result) => {
      if (result.ok && result.data?.success && result.data.data) {
        const myAttendance = Array.isArray(result.data.data)
          ? result.data.data.find(
              (a: any) => a.userId === userId || a.user?.id === userId,
            )
          : null;
        setMyTodayAttendance(myAttendance || null);
        setTodayAttendances(myAttendance ? [myAttendance] : []);
      }
    });

    // Refresh records
    if (dateRange.from && dateRange.to) {
      const recordsParams = new URLSearchParams({
        startDate: dateRange.from.toISOString(),
        endDate: dateRange.to.toISOString(),
      });
      fetch(`/api/attendance?${recordsParams.toString()}`)
        .then(async (res) =>
          safeParseJson<{ success?: boolean; data?: unknown[] }>(res),
        )
        .then((json) => {
          if (json.success) {
            setAttendances((json as { data?: unknown[] }).data || []);
          }
        });
    }
  };

  const handleAttendanceUpdate = useCallback(
    async (attendance: any) => {
      // Verify the attendance is for today before setting it
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayStr = format(today, "yyyy-MM-dd");

      if (attendance && attendance.date) {
        const attendanceDate = new Date(attendance.date);
        attendanceDate.setHours(0, 0, 0, 0);
        const attendanceDateStr = format(attendanceDate, "yyyy-MM-dd");

        // Only update if it's for today
        if (attendanceDateStr === todayStr) {
          setMyTodayAttendance(attendance);
        } else {
          // If not for today, fetch today's attendance
          try {
            const response = await fetch(
              `/api/attendance?startDate=${today.toISOString()}&endDate=${today.toISOString()}&userId=${userId}`,
            );
            const json = await safeParseJson<{
              success?: boolean;
              data?: unknown[];
            }>(response);
            if (json.success && json.data && json.data.length > 0) {
              const todayData = json.data.filter((a: any) => {
                const aDate = new Date(a.date);
                aDate.setHours(0, 0, 0, 0);
                return format(aDate, "yyyy-MM-dd") === todayStr;
              });
              if (todayData.length > 0) {
                setMyTodayAttendance(todayData[0]);
              }
            }
          } catch (error) {
            logger.error("Failed to refresh today's attendance:", error);
          }
        }
      } else {
        setMyTodayAttendance(attendance);
      }

      // Refresh attendance stats to reflect the updated attendance
      if (userId) {
        try {
          const startOfMonth = new Date(
            today.getFullYear(),
            today.getMonth(),
            1,
          );
          const endOfMonth = new Date(
            today.getFullYear(),
            today.getMonth() + 1,
            0,
          );
          const response = await fetch(
            `/api/attendance/stats?userId=${userId}&startDate=${startOfMonth.toISOString()}&endDate=${endOfMonth.toISOString()}`,
          );
          const json = await safeParseJson<{
            success?: boolean;
            data?: unknown;
          }>(response);
          if (json.success) {
            setAttendanceStats((json as { data?: unknown }).data);
          }
        } catch (error) {
          logger.error("Failed to refresh attendance stats:", error);
        }
      }
    },
    [userId],
  );

  const handleLeaveRequestSuccess = () => {
    // Refresh today's attendance and stats
    if (userId && !isAdmin) {
      // Refresh today's attendance
      const today = new Date();
      const todayStr = format(today, "yyyy-MM-dd");
      const start = startOfDay(today);
      const end = endOfDay(today);

      const params = new URLSearchParams({
        startDate: start.toISOString(),
        endDate: end.toISOString(),
      });

      fetch(`/api/attendance?${params.toString()}`)
        .then(async (res) =>
          safeParseJson<{ success?: boolean; data?: unknown[] }>(res),
        )
        .then((json) => {
          if (json.success && json.data) {
            const todayData = Array.isArray(json.data)
              ? json.data.filter((a: any) => {
                  const attendanceDate = format(new Date(a.date), "yyyy-MM-dd");
                  return attendanceDate === todayStr;
                })
              : [];

            const myAttendance = todayData.find(
              (a: any) => a.userId === userId || a.user?.id === userId,
            );
            setMyTodayAttendance(myAttendance || null);
          }
        })
        .catch((error) => {
          logger.error("Failed to refresh today's attendance:", error);
        });

      // Refresh stats
      const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
      const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      fetch(
        `/api/attendance/stats?userId=${userId}&startDate=${startOfMonth.toISOString()}&endDate=${endOfMonth.toISOString()}`,
      )
        .then(async (res) =>
          safeParseJson<{ success?: boolean; data?: unknown }>(res),
        )
        .then((json) => {
          if (json.success) {
            setAttendanceStats((json as { data?: unknown }).data);
          }
        })
        .catch((error) => {
          logger.error("Failed to refresh attendance stats:", error);
        });
    }
  };

  // Handle marking attendance for a user
  const handleMarkAttendance = async (
    targetUserId: string,
    status: AttendanceStatus,
  ) => {
    if (!selectedDate || !isAdmin) return;

    // Optimistic update - update UI immediately
    const dateStart = startOfDay(selectedDate);
    const dateEnd = endOfDay(selectedDate);

    // Store previous state for rollback
    const previousAttendances = [...selectedDateAttendances];

    // Find if attendance already exists
    const existingAttendanceIndex = selectedDateAttendances.findIndex(
      (a) => a.userId === targetUserId || a.user?.id === targetUserId,
    );

    const user = users.find((u) => u.id === targetUserId);
    const newAttendance = {
      id:
        existingAttendanceIndex >= 0
          ? selectedDateAttendances[existingAttendanceIndex].id
          : `temp-${Date.now()}`,
      userId: targetUserId,
      user: user || { id: targetUserId, name: "", email: "" },
      date: selectedDate.toISOString(),
      status,
      checkInTime: null,
      checkOutTime: null,
      notes: null,
      leaveRequestId: null,
    };

    // Update state optimistically
    if (existingAttendanceIndex >= 0) {
      const updated = [...selectedDateAttendances];
      updated[existingAttendanceIndex] = newAttendance;
      setSelectedDateAttendances(updated);
    } else {
      setSelectedDateAttendances([...selectedDateAttendances, newAttendance]);
    }

    try {
      const dateStr = format(selectedDate, "yyyy-MM-dd");

      // First, try to find existing attendance
      const params = new URLSearchParams({
        startDate: dateStart.toISOString(),
        endDate: dateEnd.toISOString(),
        userId: targetUserId,
      });

      const checkResponse = await fetch(`/api/attendance?${params.toString()}`);
      const checkJson = await safeParseJson<{
        success?: boolean;
        data?: unknown[];
      }>(checkResponse);

      let response;
      if (checkJson.success && checkJson.data && checkJson.data.length > 0) {
        // Update existing attendance
        const existingAttendance = checkJson.data[0] as { id: string };
        response = await fetch(`/api/attendance/${existingAttendance.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        });
      } else {
        // Create new attendance
        response = await fetch("/api/attendance", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            date: dateStr,
            status,
            targetUserId, // Admin can specify target user
          }),
        });
      }

      const json = await safeParseJson<{ success?: boolean; data?: unknown[] }>(
        response,
      );
      if (json.success) {
        toast.success(`Attendance marked as ${status.replace(/_/g, " ")}`);
        // Refresh attendance data with actual server response
        const allAttendances: any[] = [];
        for (const user of users) {
          const userParams = new URLSearchParams({
            startDate: dateStart.toISOString(),
            endDate: dateEnd.toISOString(),
            userId: user.id,
          });
          const userResponse = await fetch(
            `/api/attendance?${userParams.toString()}`,
          );
          const userJson = await safeParseJson<{
            success?: boolean;
            data?: unknown[];
          }>(userResponse);
          if (userJson.success && userJson.data && userJson.data.length > 0) {
            allAttendances.push(...userJson.data);
          }
        }
        setSelectedDateAttendances(allAttendances);
      } else {
        // Rollback on error
        setSelectedDateAttendances(previousAttendances);
        toast.error(
          (json as { error?: string }).error || "Failed to mark attendance",
        );
      }
    } catch (error) {
      // Rollback on error
      setSelectedDateAttendances(previousAttendances);
      logger.error("Failed to mark attendance:", error);
      toast.error("Failed to mark attendance");
    }
  };

  // Get all staff with their attendance status for the selected date
  const staffWithAttendance = useMemo(() => {
    if (!selectedDate || !users.length) return [];

    // Helper function to get sort priority for attendance status
    const getStatusPriority = (attendance: any): number => {
      if (!attendance) return 0; // Not marked - highest priority
      switch (attendance.status) {
        case "ABSENT":
          return 1;
        case "LEAVE": // Loss of Pay
          return 2;
        case "WORK_FROM_HOME":
          return 3;
        case "PRESENT":
          return 4;
        default:
          return 5; // Unknown status - lowest priority
      }
    };

    return users
      .filter((user) => {
        // Filter out deactivated users
        if (user.isActive === false) return false;

        // Filter by search query if provided
        if (!attendanceSearchQuery) return true;
        const searchLower = attendanceSearchQuery.toLowerCase();
        const userName = (user.name || user.email || "").toLowerCase();
        return userName.includes(searchLower);
      })
      .map((user) => {
        const attendance = selectedDateAttendances.find(
          (a) => a.userId === user.id || a.user?.id === user.id,
        );
        return {
          user,
          attendance,
        };
      })
      .sort((a, b) => {
        // First sort by status priority
        const priorityA = getStatusPriority(a.attendance);
        const priorityB = getStatusPriority(b.attendance);
        if (priorityA !== priorityB) {
          return priorityA - priorityB;
        }
        // If same priority, sort by name
        const nameA = (a.user.name || a.user.email || "").toLowerCase();
        const nameB = (b.user.name || b.user.email || "").toLowerCase();
        return nameA.localeCompare(nameB);
      });
  }, [users, selectedDateAttendances, selectedDate, attendanceSearchQuery]);

  // Stat card component for reusability - memoized to prevent unnecessary re-renders
  const StatCard = memo(
    ({
      label,
      value,
      icon: Icon,
      color = "text-foreground",
      bgColor = "bg-muted/50",
    }: {
      label: string;
      value: number | string;
      icon: any;
      color?: string;
      bgColor?: string;
    }) => (
      <Card className="border-0 shadow-sm hover:shadow-md transition-shadow">
        <CardContent className="p-4 py-0">
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                {label}
              </p>
              <p className="text-2xl font-bold text-foreground">{value}</p>
            </div>
            <div className={`p-3 rounded-lg ${bgColor}`}>
              <Icon className={`h-5 w-5 ${color}`} />
            </div>
          </div>
        </CardContent>
      </Card>
    ),
    (prevProps, nextProps) => {
      // Only re-render if value, label, or styling props change
      return (
        prevProps.value === nextProps.value &&
        prevProps.label === nextProps.label &&
        prevProps.color === nextProps.color &&
        prevProps.bgColor === nextProps.bgColor
      );
    },
  );

  StatCard.displayName = "StatCard";

  return (
    <DashboardLayout
      loading={loading || status === "loading"}
      skeleton={<AttendanceSkeleton />}
    >
      <div className="space-y-6">
        {/* Modern Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight">
              {isAdmin ? "Attendance Management" : "My Attendance"}
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground mt-1">
              {isAdmin
                ? "Monitor and manage staff attendance records"
                : "Track your attendance and manage leave requests"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isAdmin && (
              <>
                <Button variant="outline" size="sm" onClick={handleExport} className="gap-2">
                  <Download className="h-4 w-4" />
                  Export CSV
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    if (selectedDate) {
                      setBulkMarkDate(formatDateLocal(selectedDate));
                    } else {
                      setBulkMarkDate(formatDateLocal(new Date()));
                    }
                    setBulkMarkOpen(true);
                  }}
                  className="gap-2"
                >
                  <UserCheck className="h-4 w-4" />
                  Bulk Mark
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Main Content - For Directors/Project Managers, show content directly without tabs */}
        {/* For Team Members and Team Managers, show tabs */}
        {isAdmin ? (
          <div className="space-y-6">
            {/* Filters Card - Always Visible */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Filters</CardTitle>
                <CardDescription>
                  Filter attendance records by staff member, date range, and
                  status
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-2">
                    <Label>Staff Member</Label>
                    <Select
                      value={selectedUserId}
                      onValueChange={(value) => {
                        setSelectedUserId(value);
                        handleUserSelect(value);
                      }}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="All staff" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Staff</SelectItem>
                        {users.map((user) => (
                          <SelectItem key={user.id} value={user.id}>
                            {user.name || user.email}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2 md:col-span-2">
                    <Label>Date Range</Label>
                    <DateRangePicker
                      dateRange={dateRange}
                      onDateRangeChange={setDateRange}
                      placeholder="Select date range"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Month-wise Statistics */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-muted-foreground" />
                  <div>
                    <h3 className="text-lg font-semibold">
                      Monthly Statistics
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      Statistics for {format(selectedMonth, "MMMM yyyy")}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setSelectedMonth(subMonths(selectedMonth, 1))
                    }
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const now = new Date();
                      setSelectedMonth(
                        new Date(now.getFullYear(), now.getMonth(), 1),
                      );
                    }}
                    disabled={isSameMonth(selectedMonth, new Date())}
                  >
                    Current Month
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setSelectedMonth(addMonths(selectedMonth, 1))
                    }
                    disabled={
                      isSameMonth(selectedMonth, new Date()) ||
                      isAfter(selectedMonth, new Date())
                    }
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>

            {/* Statistics for Selected Date - Above Tabs for Admin View */}
            {selectedDateDisplayStats && (
              <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                <StatCard
                  label="Not Marked"
                  value={selectedDateDisplayStats.notMarked}
                  icon={AlertCircle}
                  color="text-orange-600 dark:text-orange-400"
                  bgColor="bg-orange-500/30"
                />
                <StatCard
                  label="Present"
                  value={selectedDateDisplayStats.present}
                  icon={CheckCircle2}
                  color="text-green-600 dark:text-green-400"
                  bgColor="bg-green-500/30"
                />
                <StatCard
                  label="Absent"
                  value={selectedDateDisplayStats.absent}
                  icon={XCircle}
                  color="text-red-600 dark:text-red-400"
                  bgColor="bg-red-500/30"
                />
                <StatCard
                  label="Loss Of Pay"
                  value={selectedDateDisplayStats.leave}
                  icon={CalendarCheck}
                  color="text-yellow-600 dark:text-yellow-400"
                  bgColor="bg-yellow-500/30"
                />
                <StatCard
                  label="Work From Home"
                  value={selectedDateDisplayStats.wfh}
                  icon={Home}
                  color="text-purple-600 dark:text-purple-400"
                  bgColor="bg-purple-500/30"
                />
                <StatCard
                  label="Total Marked"
                  value={selectedDateDisplayStats.total}
                  icon={UserCheck}
                  color="text-foreground"
                  bgColor="bg-primary/10"
                />
              </div>
            )}

            {/* Tab Navigation for Admin View */}
            <Tabs
              value={adminTab}
              onValueChange={setAdminTab}
              className="w-full"
            >
              <TabsList className="mb-4">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="leave-requests">Leave Requests</TabsTrigger>
              </TabsList>

              {/* Overview Tab - Calendar, Leave Requests, and Attendance Records */}
              <TabsContent value="overview" className="space-y-0 mt-4">
                <div className="grid grid-cols-3 gap-4">
                  {/* Calendar - 1/3 width */}
                  <Card className="col-span-1 flex flex-col">
                    <CardHeader className="flex-shrink-0">
                      <CardTitle className="text-base">Calendar</CardTitle>
                      <CardDescription>
                        {format(selectedMonth, "MMMM yyyy")}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex-1 overflow-hidden flex flex-col">
                      <div className="flex-1 flex flex-col">
                        <AttendanceCalendarView
                          attendances={monthAttendances}
                          selectedUserId={
                            selectedUserId !== "all"
                              ? selectedUserId
                              : undefined
                          }
                          onDateSelect={(date) => {
                            setSelectedDate(date);
                            // Clear previous attendance records immediately when date changes
                            setSelectedDateAttendances([]);
                          }}
                          month={selectedMonth}
                          defaultSelectedDate={selectedDate || new Date()}
                        />
                      </div>
                    </CardContent>
                  </Card>

                  {/* Leave Requests - 1/3 width */}
                  <Card className="col-span-1 flex flex-col">
                    <CardHeader className="flex-shrink-0">
                      <CardTitle className="text-base">
                        Leave Requests
                      </CardTitle>
                      <CardDescription>
                        Requests for {format(selectedMonth, "MMMM yyyy")}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col">
                      {/* Leave Requests List - Compact scrollable area */}
                      <div className="space-y-2 max-h-[550px] overflow-y-auto pr-2 -mr-2">
                        {monthLeaveRequests.length === 0 ? (
                          <p className="text-center text-muted-foreground py-4 text-sm">
                            No requests for this month
                          </p>
                        ) : (
                          <>
                            {monthLeaveRequests.map((request) => (
                              <div
                                key={request.id}
                                className={`flex items-center justify-between p-3 border rounded-lg transition-colors ${
                                  isAdmin
                                    ? "cursor-pointer hover:bg-accent"
                                    : "cursor-default"
                                }`}
                                onClick={() => {
                                  if (isAdmin) {
                                    setSelectedLeaveRequest(request);
                                    setLeaveRequestDetailDialogOpen(true);
                                  }
                                }}
                              >
                                <div className="flex items-center gap-2 flex-1 min-w-0">
                                  <div className="flex items-center justify-center w-8 h-8 rounded-full bg-primary/10 flex-shrink-0">
                                    <User className="h-4 w-4 text-primary" />
                                  </div>
                                  <p className="font-medium text-sm truncate">
                                    {request.user?.name ||
                                      request.user?.email ||
                                      "Unknown"}
                                  </p>
                                </div>
                                <div className="flex-shrink-0 ml-2">
                                  {getStatusBadge(
                                    request.attendanceStatus === "LEAVE"
                                      ? "LOSS_OF_PAY"
                                      : request.status,
                                  )}
                                </div>
                              </div>
                            ))}
                          </>
                        )}
                      </div>
                    </CardContent>
                  </Card>

                  {/* Attendance Records - 1/3 width */}
                  <Card className="col-span-1 flex flex-col">
                    <CardHeader className="flex-shrink-0">
                      <CardTitle className="text-base">
                        Attendance Records
                      </CardTitle>
                      <CardDescription>
                        {selectedDate
                          ? format(selectedDate, "MMMM d, yyyy")
                          : "Select a date from calendar"}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col">
                      {selectedDate ? (
                        <div className="space-y-3 flex flex-col">
                          {/* Search Bar */}
                          <div className="relative flex-shrink-0">
                            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                            <Input
                              placeholder="Search by name..."
                              value={attendanceSearchQuery}
                              onChange={(e) =>
                                setAttendanceSearchQuery(e.target.value)
                              }
                              className="pl-9"
                            />
                          </div>
                          {/* Attendance List - Compact scrollable area */}
                          <div className="space-y-2 max-h-[500px] overflow-y-auto pr-2 -mr-2">
                            {staffWithAttendance.map(({ user, attendance }) => (
                              <div
                                key={user.id}
                                className="flex items-center justify-between p-3 border rounded-lg"
                              >
                                <div className="flex-1 min-w-0 flex flex-col justify-center">
                                  <div className="flex items-center gap-2">
                                    <User className="h-4 w-4 text-muted-foreground flex-shrink-0" />
                                    <p className="font-medium text-sm truncate">
                                      {user.name || user.email || "Unknown"}
                                    </p>
                                  </div>
                                  {attendance && (
                                    <div className="space-y-1.5 mt-2">
                                      {attendance.checkInTime && (
                                        <div className="flex items-center gap-2">
                                          <Clock className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                                          <span className="text-xs text-muted-foreground">
                                            Check-in:{" "}
                                            <span className="font-medium text-foreground">
                                              {format(
                                                new Date(
                                                  attendance.checkInTime,
                                                ),
                                                "h:mm a",
                                              )}
                                            </span>
                                          </span>
                                        </div>
                                      )}
                                      {attendance.checkOutTime && (
                                        <div className="flex items-center gap-2">
                                          <Clock className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                                          <span className="text-xs text-muted-foreground">
                                            Check-out:{" "}
                                            <span className="font-medium text-foreground">
                                              {format(
                                                new Date(
                                                  attendance.checkOutTime,
                                                ),
                                                "h:mm a",
                                              )}
                                            </span>
                                          </span>
                                        </div>
                                      )}
                                      {attendance.checkInTime &&
                                        attendance.checkOutTime && (
                                          <div className="flex items-center gap-2">
                                            <Timer className="h-3.5 w-3.5 text-primary flex-shrink-0" />
                                            <span className="text-xs text-muted-foreground">
                                              Working Hours:{" "}
                                              <span className="font-medium text-primary">
                                                {(() => {
                                                  const checkIn = new Date(
                                                    attendance.checkInTime,
                                                  );
                                                  const checkOut = new Date(
                                                    attendance.checkOutTime,
                                                  );
                                                  const totalMinutes =
                                                    differenceInMinutes(
                                                      checkOut,
                                                      checkIn,
                                                    );
                                                  const hours = Math.floor(
                                                    totalMinutes / 60,
                                                  );
                                                  const minutes =
                                                    totalMinutes % 60;
                                                  return `${hours}h ${minutes}m`;
                                                })()}
                                              </span>
                                            </span>
                                          </div>
                                        )}
                                      {attendance.notes && (
                                        <div className="flex items-start gap-2 mt-1">
                                          <FileText className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0 mt-0.5" />
                                          <span className="text-xs text-muted-foreground line-clamp-2">
                                            {attendance.notes}
                                          </span>
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                                <div className="ml-2 flex-shrink-0 flex items-center gap-2">
                                  {/* Show badge only if user is marked (has attendance record) */}
                                  {attendance && getStatusBadge(attendance) && (
                                    <div className="flex items-center">
                                      {getStatusBadge(attendance)}
                                    </div>
                                  )}
                                  {/* Always show 3 dots menu for marking attendance */}
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-8 w-8 p-0"
                                      >
                                        <MoreVertical className="h-4 w-4" />
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end">
                                      <DropdownMenuItem
                                        onClick={() =>
                                          handleMarkAttendance(
                                            user.id,
                                            "PRESENT",
                                          )
                                        }
                                      >
                                        <CheckCircle2 className="h-4 w-4 mr-2 text-green-600" />
                                        Present
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onClick={() =>
                                          handleMarkAttendance(
                                            user.id,
                                            "ABSENT",
                                          )
                                        }
                                      >
                                        <XCircle className="h-4 w-4 mr-2 text-red-600" />
                                        Absent
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onClick={() =>
                                          handleMarkAttendance(user.id, "LEAVE")
                                        }
                                      >
                                        <CalendarCheck className="h-4 w-4 mr-2 text-yellow-600" />
                                        Loss Of Pay
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onClick={() =>
                                          handleMarkAttendance(
                                            user.id,
                                            "WORK_FROM_HOME",
                                          )
                                        }
                                      >
                                        <Home className="h-4 w-4 mr-2 text-purple-600" />
                                        Work From Home
                                      </DropdownMenuItem>
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </div>
                              </div>
                            ))}
                            {staffWithAttendance.length === 0 && (
                              <div className="flex items-center justify-center py-8">
                                <p className="text-center text-muted-foreground text-sm">
                                  {attendanceSearchQuery
                                    ? "No results found"
                                    : "No staff members"}
                                </p>
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-center justify-center py-8">
                          <p className="text-center text-muted-foreground text-sm">
                            Click on a date in the calendar to view attendance
                            records
                          </p>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              </TabsContent>

              {/* Leave Requests Tab */}
              <TabsContent value="leave-requests" className="mt-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Leave Requests</CardTitle>
                    <CardDescription>
                      Leave requests for {format(selectedMonth, "MMMM yyyy")}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {leaveRequestsLoading ? (
                      <div className="flex items-center justify-center py-8">
                        <Skeleton className="h-8 w-full" />
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead>Staff Member</TableHead>
                              <TableHead>Leave Type</TableHead>
                              <TableHead>Start Date</TableHead>
                              <TableHead>End Date</TableHead>
                              <TableHead>Status</TableHead>
                              <TableHead className="text-right">
                                Action
                              </TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {allLeaveRequests.length === 0 ? (
                              <TableRow>
                                <TableCell
                                  colSpan={6}
                                  className="text-center py-8"
                                >
                                  <p className="text-muted-foreground">
                                    No leave requests found
                                  </p>
                                </TableCell>
                              </TableRow>
                            ) : (
                              allLeaveRequests.map((request) => (
                                <TableRow
                                  key={request.id}
                                  className="cursor-pointer hover:bg-accent/50"
                                  onClick={() => {
                                    setSelectedLeaveRequest(request);
                                    setLeaveRequestDetailDialogOpen(true);
                                  }}
                                >
                                  <TableCell className="font-medium">
                                    {request.user?.name ||
                                      request.user?.email ||
                                      "Unknown"}
                                  </TableCell>
                                  <TableCell>
                                    {request.leaveType?.replace(/_/g, " ") ||
                                      "-"}
                                  </TableCell>
                                  <TableCell>
                                    {format(
                                      new Date(request.startDate),
                                      "MMM d, yyyy",
                                    )}
                                  </TableCell>
                                  <TableCell>
                                    {format(
                                      new Date(request.endDate),
                                      "MMM d, yyyy",
                                    )}
                                  </TableCell>
                                  <TableCell>
                                    {getStatusBadge(
                                      request.attendanceStatus === "LEAVE"
                                        ? "LOSS_OF_PAY"
                                        : request.status,
                                    )}
                                  </TableCell>
                                  <TableCell
                                    className="text-right"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <div className="flex items-center justify-end gap-2">
                                      {request.status === "PENDING" ? (
                                        <>
                                          <Button
                                            size="sm"
                                            variant="default"
                                            onClick={async (e) => {
                                              e.stopPropagation();
                                              try {
                                                const response = await fetch(
                                                  `/api/leave-requests/${request.id}/approve`,
                                                  {
                                                    method: "PATCH",
                                                    headers: {
                                                      "Content-Type":
                                                        "application/json",
                                                    },
                                                    body: JSON.stringify({
                                                      approved: true,
                                                      attendanceStatus:
                                                        "ABSENT",
                                                    }),
                                                  },
                                                );
                                                const json =
                                                  await safeParseJson<{
                                                    success?: boolean;
                                                    data?: unknown;
                                                  }>(response);
                                                if (json.success) {
                                                  // Update the local state
                                                  setAllLeaveRequests((prev) =>
                                                    prev.map((req) =>
                                                      req.id === request.id
                                                        ? {
                                                            ...req,
                                                            status: "APPROVED",
                                                            attendanceStatus:
                                                              "ABSENT",
                                                          }
                                                        : req,
                                                    ),
                                                  );
                                                  // Also update month leave requests if it exists there
                                                  setMonthLeaveRequests(
                                                    (prev) =>
                                                      prev.map((req) =>
                                                        req.id === request.id
                                                          ? {
                                                              ...req,
                                                              status:
                                                                "APPROVED",
                                                              attendanceStatus:
                                                                "ABSENT",
                                                            }
                                                          : req,
                                                      ),
                                                  );
                                                  toast.success(
                                                    "Leave request approved successfully",
                                                  );
                                                  // Refresh month attendance to reflect the changes
                                                  const monthStart =
                                                    startOfMonth(selectedMonth);
                                                  const monthEnd =
                                                    endOfMonth(selectedMonth);
                                                  const params =
                                                    new URLSearchParams({
                                                      startDate:
                                                        monthStart.toISOString(),
                                                      endDate:
                                                        monthEnd.toISOString(),
                                                    });
                                                  fetch(
                                                    `/api/attendance?${params.toString()}`,
                                                  )
                                                    .then(async (res) =>
                                                      safeParseJson<{
                                                        success?: boolean;
                                                        data?: unknown[];
                                                      }>(res),
                                                    )
                                                    .then((json) => {
                                                      if (json.success) {
                                                        setMonthAttendances(
                                                          json.data || [],
                                                        );
                                                      }
                                                    });
                                                } else {
                                                  toast.error(
                                                    (json as { error?: string })
                                                      .error ||
                                                      "Failed to approve leave request",
                                                  );
                                                }
                                              } catch (error) {
                                                logger.error(
                                                  "Failed to approve leave request:",
                                                  error,
                                                );
                                                toast.error(
                                                  "Failed to approve leave request",
                                                );
                                              }
                                            }}
                                          >
                                            Approve Leave
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="default"
                                            onClick={async (e) => {
                                              e.stopPropagation();
                                              try {
                                                const response = await fetch(
                                                  `/api/leave-requests/${request.id}/approve`,
                                                  {
                                                    method: "PATCH",
                                                    headers: {
                                                      "Content-Type":
                                                        "application/json",
                                                    },
                                                    body: JSON.stringify({
                                                      approved: true,
                                                      attendanceStatus: "LEAVE",
                                                    }),
                                                  },
                                                );
                                                const json =
                                                  await safeParseJson<{
                                                    success?: boolean;
                                                    data?: unknown;
                                                  }>(response);
                                                if (json.success) {
                                                  // Update the local state
                                                  setAllLeaveRequests((prev) =>
                                                    prev.map((req) =>
                                                      req.id === request.id
                                                        ? {
                                                            ...req,
                                                            status: "APPROVED",
                                                            attendanceStatus:
                                                              "LEAVE",
                                                          }
                                                        : req,
                                                    ),
                                                  );
                                                  // Also update month leave requests if it exists there
                                                  setMonthLeaveRequests(
                                                    (prev) =>
                                                      prev.map((req) =>
                                                        req.id === request.id
                                                          ? {
                                                              ...req,
                                                              status:
                                                                "APPROVED",
                                                              attendanceStatus:
                                                                "LEAVE",
                                                            }
                                                          : req,
                                                      ),
                                                  );
                                                  toast.success(
                                                    "Leave marked as Loss of Pay",
                                                  );
                                                  // Refresh month attendance to reflect the changes
                                                  const monthStart =
                                                    startOfMonth(selectedMonth);
                                                  const monthEnd =
                                                    endOfMonth(selectedMonth);
                                                  const params =
                                                    new URLSearchParams({
                                                      startDate:
                                                        monthStart.toISOString(),
                                                      endDate:
                                                        monthEnd.toISOString(),
                                                    });
                                                  fetch(
                                                    `/api/attendance?${params.toString()}`,
                                                  )
                                                    .then(async (res) =>
                                                      safeParseJson<{
                                                        success?: boolean;
                                                        data?: unknown[];
                                                      }>(res),
                                                    )
                                                    .then((json) => {
                                                      if (json.success) {
                                                        setMonthAttendances(
                                                          json.data || [],
                                                        );
                                                      }
                                                    });
                                                } else {
                                                  toast.error(
                                                    (json as { error?: string })
                                                      .error ||
                                                      "Failed to mark leave as Loss of Pay",
                                                  );
                                                }
                                              } catch (error) {
                                                logger.error(
                                                  "Failed to mark leave as Loss of Pay:",
                                                  error,
                                                );
                                                toast.error(
                                                  "Failed to mark leave as Loss of Pay",
                                                );
                                              }
                                            }}
                                          >
                                            Loss of Pay
                                          </Button>
                                          <Button
                                            size="sm"
                                            variant="destructive"
                                            onClick={async (e) => {
                                              e.stopPropagation();
                                              try {
                                                const response = await fetch(
                                                  `/api/leave-requests/${request.id}/approve`,
                                                  {
                                                    method: "PATCH",
                                                    headers: {
                                                      "Content-Type":
                                                        "application/json",
                                                    },
                                                    body: JSON.stringify({
                                                      approved: false,
                                                    }),
                                                  },
                                                );
                                                const json =
                                                  await safeParseJson<{
                                                    success?: boolean;
                                                    data?: unknown;
                                                  }>(response);
                                                if (json.success) {
                                                  // Update the local state
                                                  setAllLeaveRequests((prev) =>
                                                    prev.map((req) =>
                                                      req.id === request.id
                                                        ? {
                                                            ...req,
                                                            status: "REJECTED",
                                                          }
                                                        : req,
                                                    ),
                                                  );
                                                  // Also update month leave requests if it exists there
                                                  setMonthLeaveRequests(
                                                    (prev) =>
                                                      prev.map((req) =>
                                                        req.id === request.id
                                                          ? {
                                                              ...req,
                                                              status:
                                                                "REJECTED",
                                                            }
                                                          : req,
                                                      ),
                                                  );
                                                  toast.success(
                                                    "Leave request rejected successfully",
                                                  );
                                                  // Refresh month attendance to reflect the changes
                                                  const monthStart =
                                                    startOfMonth(selectedMonth);
                                                  const monthEnd =
                                                    endOfMonth(selectedMonth);
                                                  const params =
                                                    new URLSearchParams({
                                                      startDate:
                                                        monthStart.toISOString(),
                                                      endDate:
                                                        monthEnd.toISOString(),
                                                    });
                                                  fetch(
                                                    `/api/attendance?${params.toString()}`,
                                                  )
                                                    .then(async (res) =>
                                                      safeParseJson<{
                                                        success?: boolean;
                                                        data?: unknown[];
                                                      }>(res),
                                                    )
                                                    .then((json) => {
                                                      if (json.success) {
                                                        setMonthAttendances(
                                                          json.data || [],
                                                        );
                                                      }
                                                    });
                                                } else {
                                                  toast.error(
                                                    (json as { error?: string })
                                                      .error ||
                                                      "Failed to reject leave request",
                                                  );
                                                }
                                              } catch (error) {
                                                logger.error(
                                                  "Failed to reject leave request:",
                                                  error,
                                                );
                                                toast.error(
                                                  "Failed to reject leave request",
                                                );
                                              }
                                            }}
                                          >
                                            Reject
                                          </Button>
                                        </>
                                      ) : request.status === "APPROVED" ? (
                                        // Show action buttons based on attendanceStatus
                                        request.attendanceStatus === "LEAVE" ? (
                                          // If Loss of Pay, show "Approve Leave" button
                                          <Button
                                            size="sm"
                                            variant="default"
                                            onClick={async (e) => {
                                              e.stopPropagation();
                                              try {
                                                const response = await fetch(
                                                  `/api/leave-requests/${request.id}/approve`,
                                                  {
                                                    method: "PATCH",
                                                    headers: {
                                                      "Content-Type":
                                                        "application/json",
                                                    },
                                                    body: JSON.stringify({
                                                      approved: true,
                                                      attendanceStatus:
                                                        "ABSENT",
                                                    }),
                                                  },
                                                );
                                                const json =
                                                  await safeParseJson<{
                                                    success?: boolean;
                                                    data?: unknown;
                                                  }>(response);
                                                if (json.success) {
                                                  // Update the local state
                                                  setAllLeaveRequests((prev) =>
                                                    prev.map((req) =>
                                                      req.id === request.id
                                                        ? {
                                                            ...req,
                                                            attendanceStatus:
                                                              "ABSENT",
                                                          }
                                                        : req,
                                                    ),
                                                  );
                                                  setMonthLeaveRequests(
                                                    (prev) =>
                                                      prev.map((req) =>
                                                        req.id === request.id
                                                          ? {
                                                              ...req,
                                                              attendanceStatus:
                                                                "ABSENT",
                                                            }
                                                          : req,
                                                      ),
                                                  );
                                                  toast.success(
                                                    "Leave status updated to Approved",
                                                  );
                                                  // Refresh month attendance
                                                  const monthStart =
                                                    startOfMonth(selectedMonth);
                                                  const monthEnd =
                                                    endOfMonth(selectedMonth);
                                                  const params =
                                                    new URLSearchParams({
                                                      startDate:
                                                        monthStart.toISOString(),
                                                      endDate:
                                                        monthEnd.toISOString(),
                                                    });
                                                  fetch(
                                                    `/api/attendance?${params.toString()}`,
                                                  )
                                                    .then(async (res) =>
                                                      safeParseJson<{
                                                        success?: boolean;
                                                        data?: unknown[];
                                                      }>(res),
                                                    )
                                                    .then((json) => {
                                                      if (json.success) {
                                                        setMonthAttendances(
                                                          json.data || [],
                                                        );
                                                      }
                                                    });
                                                } else {
                                                  toast.error(
                                                    (json as { error?: string })
                                                      .error ||
                                                      "Failed to update leave request",
                                                  );
                                                }
                                              } catch (error) {
                                                logger.error(
                                                  "Failed to update leave request:",
                                                  error,
                                                );
                                                toast.error(
                                                  "Failed to update leave request",
                                                );
                                              }
                                            }}
                                          >
                                            Approve Leave
                                          </Button>
                                        ) : (
                                          // If not Loss of Pay (ABSENT or null), show "Loss of Pay" button
                                          <Button
                                            size="sm"
                                            variant="default"
                                            onClick={async (e) => {
                                              e.stopPropagation();
                                              try {
                                                const response = await fetch(
                                                  `/api/leave-requests/${request.id}/approve`,
                                                  {
                                                    method: "PATCH",
                                                    headers: {
                                                      "Content-Type":
                                                        "application/json",
                                                    },
                                                    body: JSON.stringify({
                                                      approved: true,
                                                      attendanceStatus: "LEAVE",
                                                    }),
                                                  },
                                                );
                                                const json =
                                                  await safeParseJson<{
                                                    success?: boolean;
                                                    data?: unknown;
                                                  }>(response);
                                                if (json.success) {
                                                  // Update the local state
                                                  setAllLeaveRequests((prev) =>
                                                    prev.map((req) =>
                                                      req.id === request.id
                                                        ? {
                                                            ...req,
                                                            attendanceStatus:
                                                              "LEAVE",
                                                          }
                                                        : req,
                                                    ),
                                                  );
                                                  setMonthLeaveRequests(
                                                    (prev) =>
                                                      prev.map((req) =>
                                                        req.id === request.id
                                                          ? {
                                                              ...req,
                                                              attendanceStatus:
                                                                "LEAVE",
                                                            }
                                                          : req,
                                                      ),
                                                  );
                                                  toast.success(
                                                    "Leave marked as Loss of Pay",
                                                  );
                                                  // Refresh month attendance
                                                  const monthStart =
                                                    startOfMonth(selectedMonth);
                                                  const monthEnd =
                                                    endOfMonth(selectedMonth);
                                                  const params =
                                                    new URLSearchParams({
                                                      startDate:
                                                        monthStart.toISOString(),
                                                      endDate:
                                                        monthEnd.toISOString(),
                                                    });
                                                  fetch(
                                                    `/api/attendance?${params.toString()}`,
                                                  )
                                                    .then(async (res) =>
                                                      safeParseJson<{
                                                        success?: boolean;
                                                        data?: unknown[];
                                                      }>(res),
                                                    )
                                                    .then((json) => {
                                                      if (json.success) {
                                                        setMonthAttendances(
                                                          json.data || [],
                                                        );
                                                      }
                                                    });
                                                } else {
                                                  toast.error(
                                                    (json as { error?: string })
                                                      .error ||
                                                      "Failed to update leave request",
                                                  );
                                                }
                                              } catch (error) {
                                                logger.error(
                                                  "Failed to update leave request:",
                                                  error,
                                                );
                                                toast.error(
                                                  "Failed to update leave request",
                                                );
                                              }
                                            }}
                                          >
                                            Loss of Pay
                                          </Button>
                                        )
                                      ) : (
                                        <span className="text-sm text-muted-foreground">
                                          {request.status === "APPROVED"
                                            ? "Approved"
                                            : "Rejected"}
                                        </span>
                                      )}
                                    </div>
                                  </TableCell>
                                </TableRow>
                              ))
                            )}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>

            {/* Check-in defaulters – month-wise list; excuse = prior permission so they are removed from list */}
            <Card className="mt-6">
              <CardHeader>
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <AlertCircle className="h-4 w-4 text-primary" />
                      Check-in defaulters
                    </CardTitle>
                    <CardDescription>
                      Staff who missed login, logout, or check-ins. Only dates
                      from tomorrow onward are shown (no past dates). Excludes
                      anyone on approved leave or marked absent / loss of pay.
                      Use &quot;Excuse&quot; for prior permission.
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setDefaultersMonth((d) => subMonths(d, 1))
                      }
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <span className="text-sm font-medium min-w-[8rem] text-center">
                      {format(defaultersMonth, "MMMM yyyy")}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setDefaultersMonth((d) => addMonths(d, 1))
                      }
                      disabled={
                        isSameMonth(defaultersMonth, new Date()) ||
                        isAfter(defaultersMonth, new Date())
                      }
                    >
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {defaultersLoading ? (
                  <div className="flex justify-center py-8">
                    <Skeleton className="h-8 w-full max-w-4xl" />
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-md border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="font-semibold">Date</TableHead>
                          <TableHead className="font-semibold">Staff</TableHead>
                          <TableHead className="font-semibold">Login</TableHead>
                          <TableHead className="font-semibold">Logout</TableHead>
                          <TableHead className="font-semibold">Hours</TableHead>
                          <TableHead className="font-semibold">
                            Check-in 1
                          </TableHead>
                          <TableHead className="font-semibold">
                            Check-in 2
                          </TableHead>
                          <TableHead className="font-semibold">
                            Check-in 3
                          </TableHead>
                          <TableHead className="font-semibold">
                            Check-in 4
                          </TableHead>
                          <TableHead className="font-semibold">
                            Check-in 5
                          </TableHead>
                          <TableHead className="font-semibold text-right w-[100px]">
                            Action
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {defaultersList.length === 0 ? (
                          <TableRow>
                            <TableCell
                              colSpan={11}
                              className="text-center py-8 text-muted-foreground"
                            >
                              No defaulters for this month.
                            </TableCell>
                          </TableRow>
                        ) : (
                          defaultersList.map((row, idx) => (
                            <TableRow
                              key={`${row.date}-${row.userId}-${idx}`}
                              className="hover:bg-muted/50"
                            >
                              <TableCell>
                                <div className="flex items-center gap-2">
                                  <CalendarCheck className="h-4 w-4 text-muted-foreground" />
                                  <span className="text-sm">
                                    {row.dateDisplay}
                                  </span>
                                </div>
                              </TableCell>
                              <TableCell>
                                <div className="flex items-center gap-2">
                                  <User className="h-4 w-4 text-muted-foreground" />
                                  <span className="text-sm font-medium">
                                    {row.userName}
                                  </span>
                                </div>
                              </TableCell>
                              <TableCell>
                                {row.login ? (
                                  <div className="flex items-center gap-2">
                                    <Clock className="h-3 w-3 text-muted-foreground" />
                                    <span className="text-sm">
                                      {row.login}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-muted-foreground text-sm">
                                    -
                                  </span>
                                )}
                              </TableCell>
                              <TableCell>
                                {row.logout ? (
                                  <div className="flex items-center gap-2">
                                    <Clock className="h-3 w-3 text-muted-foreground" />
                                    <span className="text-sm">
                                      {row.logout}
                                    </span>
                                  </div>
                                ) : (
                                  <span className="text-muted-foreground text-sm">
                                    -
                                  </span>
                                )}
                              </TableCell>
                              <TableCell>
                                <span className="text-sm">
                                  {row.hours ?? "-"}
                                </span>
                              </TableCell>
                              {[
                                row.checkIn1,
                                row.checkIn2,
                                row.checkIn3,
                                row.checkIn4,
                                row.checkIn5,
                              ].map((t, i) => (
                                <TableCell key={i}>
                                  <span className="text-sm">
                                    {t ?? "-"}
                                  </span>
                                </TableCell>
                              ))}
                              <TableCell className="text-right">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  title="Excuse (prior permission) – remove from list"
                                  className="text-destructive hover:text-destructive hover:bg-destructive/10"
                                  disabled={
                                    excusingRowKey === `${row.userId}-${row.date}`
                                  }
                                  onClick={() =>
                                    handleExcuseDefaulter(row.userId, row.date)
                                  }
                                >
                                  {excusingRowKey === `${row.userId}-${row.date}` ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                  ) : (
                                    <Trash2 className="h-4 w-4" />
                                  )}
                                </Button>
                              </TableCell>
                            </TableRow>
                          ))
                        )}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        ) : null}

        {/* Dialogs */}
        {/* MarkAttendanceDialog removed for Team Managers and Team Members - they can only mark attendance from dashboard */}
        {!isTeamManager && !isTeamMember && (
          <MarkAttendanceDialog
            open={markAttendanceDialogOpen}
            onOpenChange={setMarkAttendanceDialogOpen}
            onSuccess={handleMarkAttendanceSuccess}
          />
        )}
        <LeaveRequestDialog
          open={leaveDialogOpen}
          onOpenChange={setLeaveDialogOpen}
          onSuccess={handleLeaveRequestSuccess}
        />
        <LeaveRequestDetailDialog
          open={leaveRequestDetailDialogOpen}
          onOpenChange={setLeaveRequestDetailDialogOpen}
          leaveRequest={selectedLeaveRequest}
          onApproved={async () => {
            // Refresh leave requests
            const monthStart = startOfMonth(selectedMonth);
            const monthEnd = endOfMonth(selectedMonth);
            const leaveParams = new URLSearchParams({
              startDate: monthStart.toISOString(),
              endDate: monthEnd.toISOString(),
            });
            const leaveResponse = await fetch(
              `/api/leave-requests?${leaveParams.toString()}`,
            );
            const leaveJson = await safeParseJson<{
              success?: boolean;
              data?: unknown[];
            }>(leaveResponse);
            if (leaveJson.success) {
              setMonthLeaveRequests(leaveJson.data || []);
            }
            // Refresh month attendance
            const params = new URLSearchParams({
              startDate: monthStart.toISOString(),
              endDate: monthEnd.toISOString(),
            });
            const attendanceResponse = await fetch(
              `/api/attendance?${params.toString()}`,
            );
            const attendanceJson = await safeParseJson<{
              success?: boolean;
              data?: unknown[];
            }>(attendanceResponse);
            if (attendanceJson.success) {
              setMonthAttendances(attendanceJson.data || []);
            }
            // Clear selected leave request
            setSelectedLeaveRequest(null);
            // Refresh defaulters list (leave status affects who appears)
            fetchDefaulters();
          }}
        />
        {selectedUserForDrawer && (
          <UserAttendanceDrawer
            open={userDrawerOpen}
            onOpenChange={setUserDrawerOpen}
            user={selectedUserForDrawer}
          />
        )}

        {/* Bulk Mark Attendance Dialog */}
        <Dialog open={bulkMarkOpen} onOpenChange={setBulkMarkOpen}>
          <DialogContent className="max-w-sm">
            <DialogHeader>
              <DialogTitle>Bulk Mark Attendance</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <p className="text-sm text-muted-foreground">
                Mark attendance for all active staff on a selected date.
              </p>
              <div className="space-y-2">
                <label className="text-sm font-medium">Date</label>
                <input
                  type="date"
                  value={bulkMarkDate}
                  onChange={(e) => setBulkMarkDate(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Status</label>
                <Select value={bulkMarkStatus} onValueChange={setBulkMarkStatus}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PRESENT">Present</SelectItem>
                    <SelectItem value="ABSENT">Absent</SelectItem>
                    <SelectItem value="WORK_FROM_HOME">Work From Home</SelectItem>
                    <SelectItem value="HOLIDAY">Holiday</SelectItem>
                    <SelectItem value="LEAVE">Leave</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setBulkMarkOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleBulkMark} disabled={bulkMarking}>
                {bulkMarking ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Marking…
                  </>
                ) : (
                  "Mark All Staff"
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
}
