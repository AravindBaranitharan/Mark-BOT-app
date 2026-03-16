"use client";

import { useSession } from "next-auth/react";
import { logger } from "@/lib/logger";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState, useMemo, useRef, useCallback } from "react";
import { UserRole } from "@prisma/client";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Calendar as CalendarIcon,
  Camera,
  Clock,
  AlertTriangle,
  TrendingUp,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { CalendarView } from "@/components/calendar/calendar-view";
import type { CalendarEvent } from "@/components/calendar/calendar-view";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { CalendarSkeleton } from "@/components/layout/skeletons";
import { DayShootSheet } from "@/components/calendar/day-shoot-sheet";
import { BookShootDialog } from "@/components/calendar/book-shoot-dialog";
import { getTeamDisplayColor } from "@/lib/utils/team-colors";
import { useSafeSSEUpdates } from "@/hooks/use-safe-sse-updates";
import { useAblyChannels, useAblyChannel } from "@/contexts/ably-provider";

/** Calendar cache key for a given date (YYYY-M, month 0–11). */
function getMonthKey(d: Date) {
  return `${d.getFullYear()}-${d.getMonth()}`;
}

/** Keep last occurrence per id to avoid duplicates from optimistic + Ably race. */
function dedupeShootsById(shoots: any[]): any[] {
  if (!shoots?.length) return shoots;
  const byId = new Map<string, any>();
  for (const s of shoots) {
    if (s?.id != null) byId.set(String(s.id), s);
  }
  return Array.from(byId.values());
}

/** Convert raw shoots to calendar events (pure, for display). */
function shootsToEvents(shootsData: any[]): CalendarEvent[] {
  const active = shootsData.filter((shoot: any) => {
    if (shoot.status === "completed") return true;
    if (shoot.status === "cancelled" || shoot.status === "postponed")
      return false;
    if (shoot.status === "scheduled" || !shoot.status) return true;
    return false;
  });
  return active.map((shoot: any) => ({
    id: shoot.id,
    title: shoot.title,
    description: shoot.notes,
    startDate: shoot.date,
    endDate: shoot.date,
    type: "shoot" as const,
    location: shoot.location,
    isAllDay: shoot.duration === "full",
    teamColor: getTeamDisplayColor(shoot.team),
    teamName: shoot.team?.name || "Unassigned",
    shootType: shoot.shootType,
    status: shoot.status,
    project: {
      id: shoot.clientId,
      name: shoot.client?.name || "Unknown Client",
      client: { name: shoot.client?.name || "Unknown Client" },
    },
  }));
}

/** Map API calendar events (from GET /api/calendar) to view CalendarEvent. */
const CALENDAR_VIEW_TYPES = [
  "shoot",
  "edit",
  "deadline",
  "meeting",
  "script_deadline",
  "topic_deadline",
  "client_topics_approval",
  "client_scripts_approval",
  "approval_deadline",
  "shoot_deadline",
  "delivery_deadline",
] as const;
function apiCalendarEventsToView(apiEvents: any[]): CalendarEvent[] {
  if (!Array.isArray(apiEvents)) return [];
  return apiEvents.map((e: any) => ({
    id: e.id,
    title: e.title,
    description: e.description,
    startDate:
      typeof e.startDate === "string"
        ? e.startDate
        : e.startDate instanceof Date
          ? e.startDate.toISOString()
          : "",
    endDate:
      typeof e.endDate === "string"
        ? e.endDate
        : e.endDate instanceof Date
          ? e.endDate.toISOString()
          : "",
    type: CALENDAR_VIEW_TYPES.includes(e.type) ? e.type : "meeting",
    location: e.location,
    isAllDay: !!e.isAllDay,
    project: e.project
      ? {
          id: e.project.id,
          name: e.project.name,
          client: e.project.client ? { name: e.project.client.name } : undefined,
        }
      : undefined,
  }));
}

/** Number of months to prefetch: current + 1 ahead + 2 behind. */
const PREFETCH_MONTHS_BACK = 2;
const PREFETCH_MONTHS_AHEAD = 1;

export default function CalendarPage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  const pathname = usePathname();

  // Client-side guard: Redirect team members to /teams (team managers have access)
  useEffect(() => {
    if (status === "authenticated" && session?.user?.role) {
      const userRole = session.user.role as UserRole;
      if (userRole === UserRole.TEAM_MEMBER) {
        router.replace("/teams");
      }
    }
  }, [status, session, router]);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [postponedShoot, setPostponedShoot] = useState<any | null>(null); // Track shoot being postponed
  const [showBookDialog, setShowBookDialog] = useState(false);

  // Client-side cache: month key (YYYY-M) -> shoots[]. Enables instant month switching and prefetch.
  const [shootsCache, setShootsCache] = useState<Record<string, any[]>>({});
  const shootsCacheRef = useRef<Record<string, any[]>>({});
  useEffect(() => {
    shootsCacheRef.current = shootsCache;
  }, [shootsCache]);

  const [currentMonth, setCurrentMonth] = useState<Date>(new Date()); // Track current month being viewed
  const currentMonthKey = getMonthKey(currentMonth);
  const currentMonthKeyRef = useRef(currentMonthKey);
  useEffect(() => {
    currentMonthKeyRef.current = currentMonthKey;
  }, [currentMonthKey]);

  // Calendar events from GET /api/calendar (project events), refetched on calendar:events.
  const [apiCalendarEvents, setApiCalendarEvents] = useState<any[]>([]);

  // Derive current month's shoots and events from cache (no "move then populate" when cache hit).
  const shoots = useMemo(
    () => shootsCache[currentMonthKey] ?? [],
    [shootsCache, currentMonthKey],
  );
  const events = useMemo(
    () => [
      ...shootsToEvents(shoots),
      ...apiCalendarEventsToView(apiCalendarEvents),
    ],
    [shoots, apiCalendarEvents],
  );
  const shootsRef = useRef<any[]>([]);
  useEffect(() => {
    shootsRef.current = shoots;
  }, [shoots]);

  const [upcomingEventsPage, setUpcomingEventsPage] = useState(1);
  const upcomingEventsPerPage = 5;

  // Only show full-page skeleton on initial load.
  const hasInitiallyLoadedRef = useRef(false);
  // Track which month keys we've loaded so we don't re-fetch when shootsCache updates (avoids loop).
  const loadedMonthKeysRef = useRef<Set<string>>(new Set());

  // Track if user is actively interacting (dialog open, etc.)
  // Use state so effect re-runs when it changes (enables SSE/polling switch)
  const [isUserInteracting, setIsUserInteracting] = useState(false);
  const isUserInteractingRef = useRef(false);

  // Reset pagination when events change
  useEffect(() => {
    setUpcomingEventsPage(1);
  }, [events]);

  // Reset loading only when navigating TO calendar (pathname becomes /calendar)
  const prevPathnameRef = useRef(pathname);
  useEffect(() => {
    if (pathname === "/calendar" && prevPathnameRef.current !== "/calendar") {
      setLoading(true);
      hasInitiallyLoadedRef.current = false; // show skeleton again on re-entry
      prevPathnameRef.current = pathname;
    } else if (pathname !== "/calendar") {
      prevPathnameRef.current = pathname;
    }
  }, [pathname]);

  // Ably: apply realtime updates into cache by month (debounced). Dedupe by id to avoid duplicates with optimistic replace.
  const onShootsUpdate = useCallback(
    (data: { shoots?: any[]; monthKey?: string }) => {
      if (data.shoots != null && data.monthKey != null)
        setShootsCache((prev) => ({
          ...prev,
          [data.monthKey!]: dedupeShootsById(data.shoots!),
        }));
    },
    [],
  );
  const isUserInteractingFn = useCallback(
    () => isUserInteractingRef.current,
    [],
  );
  const { safeUpdate } = useSafeSSEUpdates<{
    shoots: any[];
    monthKey?: string;
  }>(onShootsUpdate, {
    isUserInteracting: isUserInteractingFn,
    debounceMs: 500,
    maxQueueSize: 10,
    enabled: true,
  });

  // Real-time shoots: merge into cache for the shoot's month. Upsert by id; when adding a server shoot, drop any temp placeholder for the same day to avoid duplicates.
  const handleShootRealtime = useCallback(
    (data: { shoot?: any; action?: string }) => {
      const shoot = data.shoot;
      if (!shoot?.id) return;
      const monthKey = getMonthKey(new Date(shoot.date));
      const prev = shootsCacheRef.current[monthKey] ?? [];
      const merged =
        data.action === "deleted"
          ? prev.filter((s: any) => s.id !== shoot.id)
          : (() => {
              const exists = prev.some((s: any) => s.id === shoot.id);
              if (exists) {
                return prev.map((s: any) => (s.id === shoot.id ? shoot : s));
              }
              const shootDay = new Date(shoot.date);
              const sameDay = (s: any) => {
                if (!s?.date) return false;
                const d = new Date(s.date);
                return (
                  d.getFullYear() === shootDay.getFullYear() &&
                  d.getMonth() === shootDay.getMonth() &&
                  d.getDate() === shootDay.getDate()
                );
              };
              const dropTempForSameDay = prev.filter(
                (s: any) =>
                  !(
                    String(s.id || "").startsWith("temp-") &&
                    sameDay(s)
                  ),
              );
              return [...dropTempForSameDay, shoot];
            })();
      safeUpdate({ shoots: dedupeShootsById(merged), monthKey });
    },
    [safeUpdate],
  );

  useAblyChannels(
    [
      "shoots:created",
      "shoots:updated",
      "shoots:deleted",
      "shoots:status-changed",
    ],
    handleShootRealtime,
  );

  // Fetch one month from API (each request can hit Redis cache server-side).
  const fetchMonth = useCallback(
    async (year: number, month: number): Promise<any[]> => {
      const startDate = new Date(year, month, 1);
      const monthEnd = new Date(year, month + 1, 0);
      monthEnd.setHours(23, 59, 59, 999);
      const todayForRange = new Date();
      todayForRange.setHours(0, 0, 0, 0);
      const weekFromNow = new Date(todayForRange);
      weekFromNow.setDate(todayForRange.getDate() + 7);
      weekFromNow.setHours(23, 59, 59, 999);
      const endDate =
        weekFromNow.getTime() > monthEnd.getTime() ? weekFromNow : monthEnd;
      const params = new URLSearchParams({
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
      });
      const res = await fetch(`/api/shoots?${params.toString()}`, {
        credentials: "include",
      });
      const data = await res.json();
      if (data.success && Array.isArray(data.data)) return data.data;
      return [];
    },
    [],
  );

  // Prefetch 4 months: current, +1 ahead, 2 back (and 1 back = 4 total). Merge into cache.
  // onLoaded(keys) is called after cache is updated so callers can track loaded keys without depending on shootsCache.
  const fetchMonthRange = useCallback(
    async (
      center: Date,
      onLoaded?: (keys: string[]) => void,
    ): Promise<void> => {
      const monthsToFetch: { year: number; month: number; key: string }[] = [];
      for (let i = -PREFETCH_MONTHS_BACK; i <= PREFETCH_MONTHS_AHEAD; i++) {
        const d = new Date(center.getFullYear(), center.getMonth() + i, 1);
        monthsToFetch.push({
          year: d.getFullYear(),
          month: d.getMonth(),
          key: getMonthKey(d),
        });
      }
      const results = await Promise.all(
        monthsToFetch.map(({ year, month, key }) =>
          fetchMonth(year, month).then((data) => ({ key, data })),
        ),
      );
      const keys = monthsToFetch.map((m) => m.key);
      setShootsCache((prev) => {
        const next = { ...prev };
        for (const { key, data } of results) next[key] = data;
        return next;
      });
      onLoaded?.(keys);
    },
    [fetchMonth],
  );

  // Fetch calendar events (GET /api/calendar) for the same 4-month window; used for merge and calendar:events refetch.
  const fetchCalendarEvents = useCallback(async (center: Date) => {
    const start = new Date(center.getFullYear(), center.getMonth() - PREFETCH_MONTHS_BACK, 1);
    const end = new Date(center.getFullYear(), center.getMonth() + PREFETCH_MONTHS_AHEAD + 1, 0);
    end.setHours(23, 59, 59, 999);
    const params = new URLSearchParams({
      start: start.toISOString(),
      end: end.toISOString(),
    });
    try {
      const res = await fetch(`/api/calendar?${params.toString()}`, {
        credentials: "include",
      });
      const data = await res.json();
      if (data?.success && Array.isArray(data.data)) setApiCalendarEvents(data.data);
    } catch (err) {
      logger.error("Calendar events fetch error:", err);
    }
  }, []);

  // Refetch calendar events (GET /api/calendar) when server publishes calendar:events.
  const refetchCalendarEventsOnRealtime = useCallback(() => {
    fetchCalendarEvents(currentMonth);
  }, [currentMonth, fetchCalendarEvents]);
  useAblyChannel("calendar:events", refetchCalendarEventsOnRealtime);

  // Initial load: prefetch 4 months. When currentMonth changes: only fetch if that month isn't loaded yet.
  // Do NOT depend on shootsCache here: updating the cache would re-run this effect, cleanup would cancel
  // the in-flight .then(), so hasInitiallyLoadedRef would never be set and we'd refetch in a loop.
  useEffect(() => {
    if (!session?.user?.id) {
      if (session === null) setLoading(true);
      return;
    }
    if (loadedMonthKeysRef.current.has(currentMonthKey)) {
      // Already loaded this month (or a prefetch that includes it); no request.
      setLoading(false);
      return;
    }
    const isInitial = !hasInitiallyLoadedRef.current;
    if (isInitial) setLoading(true);
    let cancelled = false;
    fetchMonthRange(currentMonth, (keys) => {
      if (cancelled) return;
      keys.forEach((k) => loadedMonthKeysRef.current.add(k));
      if (isInitial) hasInitiallyLoadedRef.current = true;
      setLoading(false);
    })
      .catch((err) => {
        if (!cancelled) {
          logger.error("Calendar fetchMonthRange error:", err);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    session?.user?.id,
    session,
    currentMonth,
    currentMonthKey,
    fetchMonthRange,
  ]);

  // Load calendar events (GET /api/calendar) for the visible 4-month window.
  useEffect(() => {
    if (!session?.user?.id) return;
    fetchCalendarEvents(currentMonth);
  }, [session?.user?.id, currentMonth, fetchCalendarEvents]);

  // Refresh 4-month window (e.g. after closing dialog so we have latest from other users).
  const refreshCalendarData = useCallback(async () => {
    try {
      await fetchMonthRange(currentMonth);
      await fetchCalendarEvents(currentMonth);
    } catch (error) {
      logger.error("Failed to refresh calendar:", error);
    }
  }, [currentMonth, fetchMonthRange, fetchCalendarEvents]);

  // Update interaction state when dialog opens/closes; when dialog closes, refresh 4-month window.
  useEffect(() => {
    const wasInteracting = isUserInteractingRef.current;
    const nowInteracting = showBookDialog || sheetOpen || !!postponedShoot;

    isUserInteractingRef.current = nowInteracting;
    setIsUserInteracting(nowInteracting);

    if (wasInteracting && !nowInteracting) {
      refreshCalendarData();
    }
  }, [showBookDialog, sheetOpen, postponedShoot, refreshCalendarData]);

  const handleEventClick = (event: CalendarEvent) => {
    const eventDate = new Date(event.startDate);
    eventDate.setHours(0, 0, 0, 0);
    if (postponedShoot) {
      setSelectedDate(eventDate);
      setShowBookDialog(true);
      setSheetOpen(false);
      return;
    }
    setSelectedDate(eventDate);
    setSheetOpen(true);
  };

  const handleDateClick = (date: Date) => {
    // If there's a postponed shoot waiting, open book dialog instead
    if (postponedShoot) {
      setSelectedDate(date);
      setShowBookDialog(true);
      setSheetOpen(false);
      return;
    }
    setSelectedDate(date);
    setSheetOpen(true);
  };

  const handleShootBooked = () => {
    refreshCalendarData();
  };

  // Optimistic UI: add shoot to cache immediately so calendar/sheet update before API responds.
  const addOptimisticShoot = useCallback((shoot: any) => {
    const monthKey = getMonthKey(new Date(shoot.date));
    setShootsCache((prev) => {
      const list = [...(prev[monthKey] ?? []), shoot];
      return { ...prev, [monthKey]: dedupeShootsById(list) };
    });
  }, []);
  const removeOptimisticShoot = useCallback((tempId: string) => {
    setShootsCache((prev) => {
      const next = { ...prev };
      for (const k of Object.keys(next)) {
        next[k] = next[k].filter((s: any) => s.id !== tempId);
      }
      return next;
    });
  }, []);
  const replaceOptimisticWithServer = useCallback(
    (tempId: string, serverShoot: any) => {
      if (!serverShoot?.id) return;
      setShootsCache((prev) => {
        const next = { ...prev };
        for (const k of Object.keys(next)) {
          const mapped = next[k].map((s: any) =>
            s.id === tempId ? serverShoot : s,
          );
          next[k] = dedupeShootsById(mapped);
        }
        return next;
      });
    },
    [],
  );

  // Calculate stats based on current month being viewed
  const currentMonthStart = new Date(
    currentMonth.getFullYear(),
    currentMonth.getMonth(),
    1,
  );
  const currentMonthEnd = new Date(
    currentMonth.getFullYear(),
    currentMonth.getMonth() + 1,
    0,
  );
  currentMonthEnd.setHours(23, 59, 59, 999); // End of the last day of the month
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Filter events for current month
  const currentMonthEvents = events.filter((e) => {
    const eventDate = new Date(e.startDate);
    return eventDate >= currentMonthStart && eventDate <= currentMonthEnd;
  });

  const totalEvents = currentMonthEvents.length;

  // Scheduled shoots: all scheduled shoots in the current month (not just upcoming)
  const scheduledShoots = shoots.filter((shoot) => {
    const shootDate = new Date(shoot.date);
    shootDate.setHours(0, 0, 0, 0);
    return (
      shoot.status === "scheduled" &&
      shootDate >= currentMonthStart &&
      shootDate <= currentMonthEnd
    );
  });
  const shootEvents = scheduledShoots.length;

  const upcomingEvents = currentMonthEvents.filter(
    (e) => new Date(e.startDate) > new Date(),
  ).length;
  const todayEvents = events.filter(
    (e) => new Date(e.startDate).toDateString() === new Date().toDateString(),
  ).length;

  // Memoize existingShoots for postponement dialog to prevent re-renders from SSE updates
  const memoizedPostponementShoots = useMemo(() => {
    if (!selectedDate || !postponedShoot) return [];
    return shoots.filter((shoot) => {
      const shootDate = new Date(shoot.date);
      return (
        shootDate.getDate() === selectedDate.getDate() &&
        shootDate.getMonth() === selectedDate.getMonth() &&
        shootDate.getFullYear() === selectedDate.getFullYear()
      );
    });
  }, [shoots, selectedDate, postponedShoot]);

  return (
    <DashboardLayout loading={loading} skeleton={<CalendarSkeleton />}>
      {/* Header */}
      <div className="mb-6 sm:mb-8">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-900 dark:text-white flex items-center space-x-2">
              <CalendarIcon className="h-6 w-6 sm:h-8 sm:w-8" />
              <span>Content Calendar</span>
            </h1>
            <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300 mt-2">
              Schedule shoots, deadlines, and production milestones
            </p>
          </div>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-6 sm:mb-8">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">
              Total Events
            </CardTitle>
            <CalendarIcon className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl lg:text-3xl font-bold">
              {totalEvents}
            </div>
            <p className="text-xs text-muted-foreground mt-1">This month</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">
              Scheduled Shoots
            </CardTitle>
            <Camera className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl lg:text-3xl font-bold">
              {shootEvents}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Production days
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">
              Upcoming Events
            </CardTitle>
            <TrendingUp className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl lg:text-3xl font-bold">
              {upcomingEvents}
            </div>
            <p className="text-xs text-muted-foreground mt-1">In the future</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">
              Today
            </CardTitle>
            <Clock className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl lg:text-3xl font-bold">
              {todayEvents}
            </div>
            <p className="text-xs text-muted-foreground mt-1">Events today</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Calendar */}
        <div className="lg:col-span-3">
          <CalendarView
            events={events}
            onEventClick={handleEventClick}
            onDateClick={handleDateClick}
            onEditEvent={(event) => {
              console.log("Edit event:", event);
            }}
            onDeleteEvent={(event) => {
              console.log("Delete event:", event);
            }}
            onMonthChange={(month) => {
              setCurrentMonth(month);
            }}
          />
        </div>

        {/* Upcoming Events Sidebar */}
        <div>
          <Card>
            <CardHeader>
              <CardTitle>Upcoming Events</CardTitle>
              <CardDescription>Next 7 days</CardDescription>
            </CardHeader>
            <CardContent>
              {(() => {
                const today = new Date();
                today.setHours(0, 0, 0, 0);
                const weekFromNow = new Date();
                weekFromNow.setDate(today.getDate() + 7);
                weekFromNow.setHours(23, 59, 59, 999);

                const upcomingEvents = events.filter((e) => {
                  const eventDate = new Date(e.startDate);
                  eventDate.setHours(0, 0, 0, 0);
                  return eventDate >= today && eventDate <= weekFromNow;
                });

                // Sort by date (earliest first)
                upcomingEvents.sort((a, b) => {
                  const dateA = new Date(a.startDate).getTime();
                  const dateB = new Date(b.startDate).getTime();
                  return dateA - dateB;
                });

                const totalPages = Math.ceil(
                  upcomingEvents.length / upcomingEventsPerPage,
                );
                const startIndex =
                  (upcomingEventsPage - 1) * upcomingEventsPerPage;
                const endIndex = startIndex + upcomingEventsPerPage;
                const paginatedEvents = upcomingEvents.slice(
                  startIndex,
                  endIndex,
                );

                return (
                  <>
                    <div className="space-y-3">
                      {paginatedEvents.length > 0 ? (
                        paginatedEvents.map((event) => (
                          <div
                            key={event.id}
                            className="p-3 border rounded-lg hover:bg-gray-50 transition-colors cursor-pointer"
                            onClick={() => handleEventClick(event)}
                          >
                            <div className="flex items-start justify-between mb-2">
                              <h4 className="font-medium text-sm">
                                {event.title}
                              </h4>
                              {event.type === "shoot" && event.teamName ? (
                                <Badge
                                  variant="secondary"
                                  style={{
                                    backgroundColor:
                                      event.teamColor || "#3b82f6",
                                    color: "#ffffff",
                                  }}
                                >
                                  {event.teamName}
                                </Badge>
                              ) : (
                                <Badge
                                  variant="secondary"
                                  className={
                                    event.type === "deadline"
                                      ? "bg-red-100 text-red-800"
                                      : "bg-gray-100 text-gray-800"
                                  }
                                >
                                  {event.type}
                                </Badge>
                              )}
                            </div>
                            <div className="space-y-1 text-xs text-muted-foreground">
                              <div className="flex items-center space-x-1">
                                <CalendarIcon className="h-3 w-3" />
                                <span>
                                  {new Date(
                                    event.startDate,
                                  ).toLocaleDateString()}
                                </span>
                              </div>
                              {event.location && (
                                <div className="flex items-center space-x-1">
                                  <Camera className="h-3 w-3" />
                                  <span>{event.location}</span>
                                </div>
                              )}
                              {event.project && (
                                <div className="text-xs">
                                  <Badge variant="outline" className="text-xs">
                                    {event.project.name}
                                  </Badge>
                                </div>
                              )}
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="text-center py-8 text-muted-foreground">
                          <CalendarIcon className="h-8 w-8 mx-auto mb-2 opacity-50" />
                          <p className="text-sm">No upcoming events</p>
                        </div>
                      )}
                    </div>

                    {/* Pagination Controls */}
                    {totalPages > 1 && (
                      <div className="mt-4 pt-4 border-t flex items-center justify-between">
                        <div className="text-xs text-muted-foreground">
                          Page {upcomingEventsPage} of {totalPages}
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setUpcomingEventsPage((p) => Math.max(1, p - 1))
                            }
                            disabled={upcomingEventsPage === 1}
                            className="h-8 w-8 p-0"
                          >
                            <ChevronLeft className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setUpcomingEventsPage((p) =>
                                Math.min(totalPages, p + 1),
                              )
                            }
                            disabled={upcomingEventsPage === totalPages}
                            className="h-8 w-8 p-0"
                          >
                            <ChevronRight className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Day Shoot Sheet */}
      <DayShootSheet
        open={sheetOpen}
        onOpenChange={setSheetOpen}
        selectedDate={selectedDate}
        shoots={shoots.filter((shoot) => {
          if (!selectedDate) return false;
          const shootDate = new Date(shoot.date);
          return (
            shootDate.getDate() === selectedDate.getDate() &&
            shootDate.getMonth() === selectedDate.getMonth() &&
            shootDate.getFullYear() === selectedDate.getFullYear()
          );
        })}
        onShootBooked={handleShootBooked}
        onOptimisticShootAdd={addOptimisticShoot}
        onOptimisticShootRemove={removeOptimisticShoot}
        onShootBookedSuccess={replaceOptimisticWithServer}
        userRole={session?.user?.role || "TEAM_MEMBER"}
        onPostponeShoot={(shoot) => {
          setPostponedShoot(shoot);
          setSheetOpen(false);
        }}
      />

      {/* Book Shoot Dialog for Postponement */}
      {postponedShoot && selectedDate && (
        <BookShootDialog
          open={showBookDialog}
          onOpenChange={(open) => {
            setShowBookDialog(open);
            if (!open) {
              setPostponedShoot(null);
              setSelectedDate(null);
            }
          }}
          selectedDate={selectedDate}
          existingShoots={memoizedPostponementShoots}
          onShootBooked={() => {
            setPostponedShoot(null);
            setShowBookDialog(false);
            handleShootBooked();
          }}
          userRole={session?.user?.role || "TEAM_MEMBER"}
          existingShoot={postponedShoot}
        />
      )}
    </DashboardLayout>
  );
}
// Mock data for testing
function getMockEvents(): CalendarEvent[] {
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  const nextWeek = new Date(today);
  nextWeek.setDate(today.getDate() + 7);

  return [
    {
      id: "1",
      title: "Product Launch Shoot",
      description: "Main product video shoot at Studio A",
      startDate: tomorrow.toISOString(),
      endDate: tomorrow.toISOString(),
      type: "shoot",
      location: "Studio A, San Francisco",
      isAllDay: false,
      project: {
        id: "proj-1",
        name: "Product Launch Video",
        client: { name: "Tech Startup Inc" },
      },
    },
    {
      id: "2",
      title: "Script Deadline",
      description: "Final script approval deadline",
      startDate: new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate() + 3,
      ).toISOString(),
      endDate: new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate() + 3,
      ).toISOString(),
      type: "deadline",
      isAllDay: true,
      project: {
        id: "proj-2",
        name: "Brand Campaign",
      },
    },
    {
      id: "3",
      title: "Client Review Meeting",
      description: "Present rough cut to client",
      startDate: new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate() + 5,
      ).toISOString(),
      endDate: new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate() + 5,
      ).toISOString(),
      type: "meeting",
      location: "Zoom",
      isAllDay: false,
      project: {
        id: "proj-3",
        name: "Corporate Video",
      },
    },
    {
      id: "4",
      title: "Edit Session",
      description: "Color grading and sound design",
      startDate: nextWeek.toISOString(),
      endDate: nextWeek.toISOString(),
      type: "edit",
      location: "Post-Production Studio",
      isAllDay: false,
      project: {
        id: "proj-1",
        name: "Product Launch Video",
      },
    },
  ];
}
