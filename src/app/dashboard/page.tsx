"use client";

import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { useSession } from "next-auth/react";
import { usePathname, useRouter } from "next/navigation";
import { UserRole } from "@prisma/client";
import { getTodayLocalString, formatDateLocal } from "@/lib/utils";
import { devLog, logger } from "@/lib/logger";
import { fetchJson } from "@/lib/fetch-json";
import { format } from "date-fns";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import {
  DashboardSkeleton,
  TeamDashboardSkeleton,
  AccountantDashboardSkeleton,
} from "@/components/layout/skeletons";
import { ComingSoonOverlay } from "@/components/layout/coming-soon-overlay";
import { TeamDashboard } from "@/components/dashboard/team-dashboard";
import { AttendanceCard } from "@/components/dashboard/attendance-card";
import { AttendanceCalendarCard } from "@/components/dashboard/attendance-calendar-card";
import { AttendanceSummaryCard } from "@/components/dashboard/attendance-summary-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Users,
  Building2,
  UserCheck,
  DollarSign,
  Calendar,
  Video,
  Package,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Clock,
  CheckCircle2,
} from "lucide-react";
import { useAblyChannels } from "@/contexts/ably-provider";

interface StatCard {
  title: string;
  value: string | number;
  icon: React.ComponentType<{ className?: string }>;
  subtext?: string;
}

interface RawShoot {
  id: string;
  title: string;
  client?: { name?: string } | null;
  clientId?: string;
  date: string;
  time?: string;
  timeSlot?: string;
  location?: string;
  status?: string;
  team?: { name?: string | null } | null;
}

interface UpcomingShootItem {
  id: string;
  title: string;
  client: string;
  date: Date;
  timeLabel: string;
  location: string;
}

interface DashboardClient {
  id: string;
  name?: string | null;
  email?: string | null;
  company?: string | null;
  inventoryVideos?: number | null;
  team?: {
    name?: string | null;
  } | null;
}

export default function Dashboard() {
  const { data: session, status } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState<StatCard[] | null>(null);
  const [rawShoots, setRawShoots] = useState<RawShoot[]>([]);
  const [clients, setClients] = useState<DashboardClient[]>([]);
  const [clientsError, setClientsError] = useState<string | null>(null);
  const [upcomingShootsPage, setUpcomingShootsPage] = useState(1);
  const itemsPerPage = 10;
  const [todayAttendance, setTodayAttendance] = useState<any>(null);
  const [attendanceStats, setAttendanceStats] = useState<any>(null);
  const [attendanceLoading, setAttendanceLoading] = useState(true);
  const [directorAlerts, setDirectorAlerts] = useState<{
    pendingApprovals: number;
    overdueTasks: number;
    totalRevenue: number;
  } | null>(null);

  // Redirect CLIENT role to their dedicated portal
  const isClient = session?.user?.role === UserRole.CLIENT;
  useEffect(() => {
    if (status === "authenticated" && isClient) {
      router.replace("/client-portal");
    }
  }, [status, isClient, router]);

  // Determine user role for dashboard rendering
  const userRole = session?.user?.role as UserRole;
  const isTeamUser =
    userRole === UserRole.TEAM_MANAGER || userRole === UserRole.TEAM_MEMBER;

  const fetchClients = useCallback(async () => {
    const res = await fetchJson<{
      success?: boolean;
      data?: DashboardClient[];
      error?: string;
      message?: string;
    }>("/api/clients", { cache: "no-store" });
    if (res.ok && res.data?.success && Array.isArray(res.data.data)) {
      const normalizedClients = (res.data.data as DashboardClient[])
        .map((client) => ({
          id: client.id,
          name: client.name ?? "Unnamed Client",
          email: client.email ?? null,
          company: client.company ?? null,
          inventoryVideos: client.inventoryVideos ?? 0,
          team: client.team ?? null,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
      setClients(normalizedClients);
      setClientsError(null);
    } else {
      setClients([]);
      setClientsError(
        res.data?.error ??
          res.data?.message ??
          res.error ??
          "Unable to load client inventory.",
      );
    }
  }, []);

  // Reset loading when route changes
  useEffect(() => {
    setLoading(true);
  }, [pathname]);

  // Single parallel load: stats, shoots, clients, and (for Director/PM) attendance + attendance/stats
  useEffect(() => {
    if (!session?.user?.id) {
      if (session === null) setLoading(true);
      return;
    }

    const loadDashboard = async () => {
      try {
        setLoading(true);
        setAttendanceLoading(true);

        const isDirectorOrPM =
          userRole === UserRole.DIRECTOR ||
          userRole === UserRole.PROJECT_MANAGER;
        const todayString = getTodayLocalString();
        const startOfMonth = new Date();
        startOfMonth.setHours(0, 0, 0, 0);
        startOfMonth.setDate(1);
        const endOfMonth = new Date(
          startOfMonth.getFullYear(),
          startOfMonth.getMonth() + 1,
          0,
        );

        // Upcoming shoots: only fetch today through +14 days (dashboard shows next 7; small range = fast + cacheable)
        const shootsEnd = new Date();
        shootsEnd.setDate(shootsEnd.getDate() + 14);
        const shootsEndString = formatDateLocal(shootsEnd);

        const requests: ReturnType<typeof fetchJson>[] = [
          fetchJson("/api/dashboard/stats", { cache: "no-store" }),
          fetchJson<{ success?: boolean; data?: RawShoot[] }>(
            `/api/shoots?startDate=${todayString}&endDate=${shootsEndString}&light=1`,
            { cache: "no-store" },
          ),
          fetchJson<{ success?: boolean; data?: DashboardClient[] }>(
            "/api/clients",
            { cache: "no-store" },
          ),
        ];
        if (isDirectorOrPM) {
          requests.push(
            fetchJson<{ success?: boolean; data?: unknown[] }>(
              `/api/attendance?startDate=${todayString}&endDate=${todayString}&userId=${session.user.id}`,
            ),
            fetchJson<{ success?: boolean; data?: unknown }>(
              `/api/attendance/stats?userId=${session.user.id}&startDate=${startOfMonth.toISOString()}&endDate=${endOfMonth.toISOString()}`,
            ),
          );
        }

        const results = await Promise.all(requests);
        const [statsRes, shootsRes, clientsRes, ...attendanceResults] = results;

        if (
          statsRes.ok &&
          statsRes.data &&
          typeof statsRes.data === "object" &&
          "success" in statsRes.data &&
          (statsRes.data as { success?: boolean }).success
        ) {
          const overview =
            (statsRes.data as { data?: { overview?: Record<string, unknown> } })
              .data?.overview ?? {};
          setStats(
            buildStatCards(
              (overview.totalClients as number) ?? 0,
              (overview.totalTeams as number) ?? 0,
              (overview.teamMembers as number) ?? 0,
              (overview.totalRevenue as number) ?? 0,
            ),
          );
          if (userRole === UserRole.DIRECTOR) {
            setDirectorAlerts({
              pendingApprovals: (overview.pendingApprovals as number) ?? 0,
              overdueTasks: (overview.overdueTasks as number) ?? 0,
              totalRevenue: (overview.totalRevenue as number) ?? 0,
            });
          }
        } else {
          setStats(buildStatCards());
        }

        if (
          shootsRes.ok &&
          shootsRes.data &&
          (shootsRes.data as { success?: boolean }).success &&
          Array.isArray((shootsRes.data as { data?: RawShoot[] }).data)
        ) {
          setRawShoots((shootsRes.data as { data: RawShoot[] }).data);
        } else {
          setRawShoots(getMockShoots());
        }

        const clientsData = clientsRes.data as
          | { success?: boolean; data?: DashboardClient[] }
          | undefined;
        if (
          clientsRes.ok &&
          clientsData?.success &&
          Array.isArray(clientsData.data)
        ) {
          const normalizedClients = (clientsData.data as DashboardClient[])
            .map((client) => ({
              id: client.id,
              name: client.name ?? "Unnamed Client",
              email: client.email ?? null,
              company: client.company ?? null,
              inventoryVideos: client.inventoryVideos ?? 0,
              team: client.team ?? null,
            }))
            .sort((a, b) => a.name.localeCompare(b.name));
          setClients(normalizedClients);
          setClientsError(null);
        } else {
          setClients([]);
          setClientsError(
            (clientsData as { error?: string; message?: string })?.error ??
              (clientsData as { message?: string })?.message ??
              clientsRes.error ??
              "Unable to load client inventory.",
          );
        }

        if (isDirectorOrPM && attendanceResults.length >= 2) {
          const [todayRes, attendanceStatsRes] = attendanceResults;
          const todayData = todayRes.data as
            | { success?: boolean; data?: unknown[] }
            | undefined;
          if (
            todayData?.success &&
            Array.isArray(todayData.data) &&
            todayData.data.length > 0
          ) {
            setTodayAttendance(todayData.data[0]);
          } else {
            setTodayAttendance(null);
          }
          const statsDataRes = attendanceStatsRes.data as
            | { success?: boolean; data?: unknown }
            | undefined;
          if (
            statsDataRes?.success &&
            "data" in (attendanceStatsRes.data as object)
          ) {
            setAttendanceStats(
              (attendanceStatsRes.data as { data?: unknown }).data,
            );
          }
        }
      } catch (error) {
        logger.error("Failed to load dashboard", error);
        setStats(buildStatCards());
        setRawShoots(getMockShoots());
        setClients([]);
        setClientsError("Unable to load client inventory.");
      } finally {
        setLoading(false);
        setAttendanceLoading(false);
      }
    };

    loadDashboard();
  }, [session, session?.user?.id, userRole, pathname]);

  useEffect(() => {
    const handleInventoryUpdated = () => {
      fetchClients();
    };

    window.addEventListener("client-inventory-updated", handleInventoryUpdated);

    return () => {
      window.removeEventListener(
        "client-inventory-updated",
        handleInventoryUpdated,
      );
    };
  }, [fetchClients]);

  // Real-time client updates via Ably (no SSE = no serverless timeout; no fallback polling)
  const handleClientRealtime = useCallback(
    (data: {
      client?: DashboardClient;
      clientId?: string;
      action?: string;
    }) => {
      if (data.action === "deleted" && data.clientId) {
        setClients((prev) => prev.filter((c) => c.id !== data.clientId));
        return;
      }
      const updatedClient = data.client;
      if (!updatedClient?.id) return;
      setClients((prev) => {
        const exists = prev.find((c) => c.id === updatedClient.id);
        const normalized = {
          id: updatedClient.id,
          name: updatedClient.name ?? (exists?.name ?? "Unnamed Client"),
          email: updatedClient.email ?? exists?.email ?? null,
          company: updatedClient.company ?? exists?.company ?? null,
          inventoryVideos:
            updatedClient.inventoryVideos ?? exists?.inventoryVideos ?? 0,
          team: updatedClient.team ?? exists?.team ?? null,
        };
        if (exists) {
          return prev
            .map((c) => (c.id === updatedClient.id ? normalized : c))
            .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? ""));
        }
        return [...prev, normalized].sort((a, b) =>
          (a.name ?? "").localeCompare(b.name ?? ""),
        );
      });
    },
    [],
  );

  useAblyChannels(
    pathname === "/dashboard"
      ? ["clients:created", "clients:updated", "clients:deleted"]
      : [],
    handleClientRealtime,
  );

  const allUpcomingShoots = useMemo<UpcomingShootItem[]>(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const weekFromNow = new Date(today);
    weekFromNow.setDate(today.getDate() + 7);

    return rawShoots
      .filter((shoot) => {
        if (!shoot?.date) return false;
        const status = shoot.status?.toLowerCase();
        if (status === "cancelled" || status === "postponed") return false;
        const shootDate = new Date(shoot.date);
        if (Number.isNaN(shootDate.getTime())) return false;
        return shootDate >= today && shootDate <= weekFromNow;
      })
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .map((shoot) => {
        const shootDate = new Date(shoot.date);
        const timeLabel = getShootTimeLabel(shoot, shootDate);
        return {
          id: shoot.id,
          title: shoot.title || "Untitled Shoot",
          client: shoot.client?.name || "Unassigned Client",
          date: shootDate,
          timeLabel,
          location: shoot.location || "TBD",
        };
      });
  }, [rawShoots]);

  // Calculate pagination
  const totalUpcomingShoots = allUpcomingShoots.length;
  const totalPages = Math.ceil(totalUpcomingShoots / itemsPerPage);
  const paginatedUpcomingShoots = useMemo(() => {
    const startIndex = (upcomingShootsPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    return allUpcomingShoots.slice(startIndex, endIndex);
  }, [allUpcomingShoots, upcomingShootsPage, itemsPerPage]);

  // Reset to page 1 when shoots change
  useEffect(() => {
    setUpcomingShootsPage(1);
  }, [totalUpcomingShoots]);

  const pendingInvoices = useMemo(
    () => ({ total: 0, description: "No pending payments" }),
    [],
  );

  // Render team dashboard for team managers and members
  if (isTeamUser && session?.user) {
    return (
      <DashboardLayout loading={loading} skeleton={<TeamDashboardSkeleton />}>
        <TeamDashboard
          userId={session.user.id}
          userName={session.user.name}
          userEmail={session.user.email}
          userPhone={null}
          userPosition={null}
          userRole={userRole}
        />
      </DashboardLayout>
    );
  }

  // Select appropriate skeleton based on role
  const getSkeleton = () => {
    if (userRole === UserRole.ACCOUNTANT) {
      return <AccountantDashboardSkeleton />;
    }
    // DIRECTOR and PROJECT_MANAGER get DashboardSkeleton with attendance section
    return <DashboardSkeleton />;
  };

  return (
    <DashboardLayout loading={loading} skeleton={getSkeleton()}>
      <ComingSoonOverlay
        message="Client Dashboard Coming Soon"
        description="Your personalized client portal is under development and will be available soon."
        show={isClient}
      >
        <div className="space-y-10">
          <header className="flex flex-col gap-2">
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-foreground">
              Dashboard
            </h1>
            <p className="text-sm sm:text-base text-muted-foreground">
              Quick snapshot of your client health, team capacity, staffing, and
              finances.
            </p>
          </header>

          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {stats?.map((card) => (
              <Card
                key={card.title}
                className="border border-border/80 bg-card p-3"
              >
                <CardContent className="flex items-center gap-3 sm:gap-4 p-3">
                  <div className="flex h-10 w-10 sm:h-12 sm:w-12 items-center justify-center rounded-full bg-primary/10 text-primary flex-shrink-0">
                    <card.icon className="h-4 w-4 sm:h-5 sm:w-5" />
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="text-xs sm:text-sm font-medium text-muted-foreground">
                      {card.title}
                    </span>
                    <span className="text-xl sm:text-2xl lg:text-3xl font-semibold text-foreground">
                      {card.value}
                    </span>
                    {card.subtext ? (
                      <span className="mt-1 text-xs sm:text-sm text-muted-foreground">
                        {card.subtext}
                      </span>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
            ))}
          </section>

          {/* Director Alerts — pending approvals, overdue tasks, live revenue */}
          {userRole === UserRole.DIRECTOR && directorAlerts !== null && (
            <section>
              <h2 className="text-lg font-semibold text-foreground mb-3">Action Required</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Card className={`border ${directorAlerts.pendingApprovals > 0 ? "border-amber-300 bg-amber-50/40" : "border-border/80"}`}>
                  <CardContent className="flex items-center gap-3 p-4">
                    <div className={`flex h-10 w-10 items-center justify-center rounded-full flex-shrink-0 ${directorAlerts.pendingApprovals > 0 ? "bg-amber-100 text-amber-700" : "bg-muted text-muted-foreground"}`}>
                      <Clock className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Pending Approvals</p>
                      <p className={`text-2xl font-bold ${directorAlerts.pendingApprovals > 0 ? "text-amber-700" : "text-foreground"}`}>
                        {directorAlerts.pendingApprovals}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {directorAlerts.pendingApprovals === 0 ? "All clear" : "Needs your review"}
                      </p>
                    </div>
                  </CardContent>
                </Card>

                <Card className={`border ${directorAlerts.overdueTasks > 0 ? "border-red-300 bg-red-50/40" : "border-border/80"}`}>
                  <CardContent className="flex items-center gap-3 p-4">
                    <div className={`flex h-10 w-10 items-center justify-center rounded-full flex-shrink-0 ${directorAlerts.overdueTasks > 0 ? "bg-red-100 text-red-700" : "bg-muted text-muted-foreground"}`}>
                      <AlertTriangle className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Overdue Tasks</p>
                      <p className={`text-2xl font-bold ${directorAlerts.overdueTasks > 0 ? "text-red-700" : "text-foreground"}`}>
                        {directorAlerts.overdueTasks}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {directorAlerts.overdueTasks === 0 ? "All on track" : "Past due date"}
                      </p>
                    </div>
                  </CardContent>
                </Card>

                <Card className="border border-green-200 bg-green-50/30">
                  <CardContent className="flex items-center gap-3 p-4">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full flex-shrink-0 bg-green-100 text-green-700">
                      <CheckCircle2 className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Total Revenue</p>
                      <p className="text-2xl font-bold text-green-700">
                        ₹{directorAlerts.totalRevenue.toLocaleString("en-IN")}
                      </p>
                      <p className="text-xs text-muted-foreground">From paid invoices</p>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </section>
          )}

          {/* Attendance Section - Only for Directors and Project Managers */}
          {session?.user?.id &&
            (userRole === UserRole.DIRECTOR ||
              userRole === UserRole.PROJECT_MANAGER) && (
              <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
                {/* Today's Attendance Card */}
                <AttendanceCard
                  userId={session?.user?.id ?? ""}
                  todayAttendance={todayAttendance}
                  onAttendanceUpdate={(attendance) => {
                    setTodayAttendance(attendance);
                    // Refresh stats after attendance update
                    if (session?.user?.id) {
                      const today = new Date();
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
                      fetch(
                        `/api/attendance/stats?userId=${
                          session?.user?.id ?? ""
                        }&startDate=${formatDateLocal(
                          startOfMonth,
                        )}&endDate=${formatDateLocal(endOfMonth)}`,
                      )
                        .then((res) => res.json())
                        .then((json) => {
                          if (json.success) {
                            setAttendanceStats(json.data);
                          }
                        })
                        .catch(logger.error);
                    }
                  }}
                  onRequestLeave={() => {
                    // Could open leave request dialog if needed
                    devLog.log("Request leave");
                  }}
                  userRole={userRole}
                />

                {/* Attendance Calendar */}
                <AttendanceCalendarCard userId={session?.user?.id ?? ""} />

                {/* Attendance Summary Card */}
                <AttendanceSummaryCard stats={attendanceStats} />
              </section>
            )}

          <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2 border border-border/80">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base sm:text-lg font-semibold">
                  <Calendar className="h-4 w-4 sm:h-5 sm:w-5 text-primary" />
                  Upcoming Shoots (Next 7 Days)
                </CardTitle>
              </CardHeader>
              <CardContent>
                {totalUpcomingShoots === 0 ? (
                  <div className="flex h-48 flex-col items-center justify-center text-muted-foreground">
                    <Calendar className="h-8 w-8 sm:h-10 sm:w-10 opacity-40" />
                    <p className="mt-3 text-xs sm:text-sm">
                      No shoots scheduled in the next week.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="space-y-4">
                      {paginatedUpcomingShoots.map((shoot) => (
                        <div
                          key={shoot.id}
                          className="flex flex-col gap-2 rounded-lg border border-border/80 bg-muted/30 p-3 sm:p-4 md:flex-row md:items-center md:justify-between"
                        >
                          <div className="min-w-0 flex-1">
                            <h3 className="text-sm sm:text-base font-semibold text-foreground">
                              {shoot.title}
                            </h3>
                            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
                              {shoot.client}
                            </p>
                          </div>
                          <div className="flex flex-col gap-1 text-xs sm:text-sm text-muted-foreground md:text-right">
                            <span>
                              {shoot.date.toLocaleDateString(undefined, {
                                weekday: "short",
                                month: "short",
                                day: "numeric",
                              })}
                              {" • "}
                              {shoot.timeLabel}
                            </span>
                            <span>{shoot.location}</span>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Pagination */}
                    {totalPages > 1 && (
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-0 mt-4 sm:mt-6 pt-4 border-t">
                        <div className="text-xs sm:text-sm text-muted-foreground text-center sm:text-left">
                          Showing {(upcomingShootsPage - 1) * itemsPerPage + 1}{" "}
                          to{" "}
                          {Math.min(
                            upcomingShootsPage * itemsPerPage,
                            totalUpcomingShoots,
                          )}{" "}
                          of {totalUpcomingShoots} shoots
                        </div>
                        <div className="flex items-center justify-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setUpcomingShootsPage((prev) =>
                                Math.max(prev - 1, 1),
                              )
                            }
                            disabled={upcomingShootsPage === 1}
                            className="text-xs sm:text-sm"
                          >
                            <ChevronLeft className="h-3 w-3 sm:h-4 sm:w-4" />
                            <span className="hidden sm:inline">Previous</span>
                            <span className="sm:hidden">Prev</span>
                          </Button>
                          <span className="text-xs sm:text-sm text-muted-foreground whitespace-nowrap">
                            Page {upcomingShootsPage} of {totalPages}
                          </span>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setUpcomingShootsPage((prev) =>
                                Math.min(prev + 1, totalPages),
                              )
                            }
                            disabled={upcomingShootsPage === totalPages}
                            className="text-xs sm:text-sm"
                          >
                            <span className="hidden sm:inline">Next</span>
                            <span className="sm:hidden">Next</span>
                            <ChevronRight className="h-3 w-3 sm:h-4 sm:w-4" />
                          </Button>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </CardContent>
            </Card>

            <Card className="border border-border/80">
              <CardHeader>
                <CardTitle className="text-base sm:text-lg font-semibold">
                  Pending Invoices
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="flex h-full flex-col items-center justify-center gap-3 sm:gap-4 rounded-lg border border-dashed border-muted-foreground/40 bg-muted/20 p-6 sm:p-8 text-center text-muted-foreground">
                  <DollarSign className="h-8 w-8 sm:h-10 sm:w-10 opacity-40" />
                  <div>
                    <p className="text-xs sm:text-sm font-medium text-foreground">
                      {pendingInvoices.description}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Keep an eye on this space for outstanding invoices and
                      reminders.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </section>

          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold text-foreground">
                Client Inventory
              </h2>
            </div>
            {clients.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {clients.map((client) => (
                  <Card
                    key={client.id}
                    className="border border-border/80 bg-card hover:shadow-lg transition-shadow"
                  >
                    <CardHeader className="pb-3">
                      <div className="flex items-start gap-2 sm:gap-3">
                        <Avatar className="h-8 w-8 sm:h-10 sm:w-10 flex-shrink-0">
                          <AvatarFallback className="bg-primary text-primary-foreground text-xs sm:text-sm">
                            {(client.name || client.email || "?")
                              .substring(0, 1)
                              .toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <CardTitle className="text-sm sm:text-base font-semibold break-words leading-tight">
                            {client.name}
                          </CardTitle>
                          {client.company ? (
                            <p className="text-xs text-muted-foreground break-words leading-tight mt-0.5">
                              {client.company}
                            </p>
                          ) : null}
                          {client.team?.name ? (
                            <p className="text-xs text-muted-foreground break-words leading-tight mt-0.5">
                              Team: {client.team.name}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="flex items-center justify-between gap-2 sm:gap-3">
                        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                          <Video className="h-4 w-4 sm:h-5 sm:w-5 text-primary flex-shrink-0" />
                          <span className="text-xs sm:text-sm font-medium text-muted-foreground truncate">
                            Inventory Reels
                          </span>
                        </div>
                        <Badge
                          variant="secondary"
                          className="text-base sm:text-lg font-semibold text-foreground bg-neutral-200/80 px-2 sm:px-3 py-0.5 sm:py-1 flex-shrink-0"
                        >
                          {client.inventoryVideos ?? 0}
                        </Badge>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <Card className="border border-dashed border-border/60 bg-muted/20">
                <CardContent className="flex h-32 sm:h-40 flex-col items-center justify-center gap-2 sm:gap-3 text-center text-muted-foreground p-4 sm:p-6">
                  <Package className="h-8 w-8 sm:h-10 sm:w-10 opacity-40" />
                  <div>
                    <p className="text-xs sm:text-sm font-medium text-foreground">
                      {clientsError ?? "No active clients found."}
                    </p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Client reels will appear here once data is available.
                    </p>
                  </div>
                </CardContent>
              </Card>
            )}
          </section>
        </div>
      </ComingSoonOverlay>
    </DashboardLayout>
  );
}

function buildStatCards(
  clients: number = 0,
  teams: number = 0,
  staff: number = 0,
  revenue: number = 0,
): StatCard[] {
  return [
    {
      title: "Clients",
      value: clients,
      icon: Users,
      subtext: "Active partnerships",
    },
    {
      title: "Teams",
      value: teams,
      icon: Building2,
      subtext: "Across departments",
    },
    {
      title: "Staff",
      value: staff,
      icon: UserCheck,
      subtext: "Across all teams",
    },
    {
      title: "Total Revenue",
      value: `₹${revenue.toLocaleString()}`,
      icon: DollarSign,
      subtext: "Year to date",
    },
  ];
}

function getShootTimeLabel(shoot: RawShoot, shootDate: Date): string {
  if (shoot.time) {
    return shoot.time;
  }
  if (shoot.timeSlot) {
    return shoot.timeSlot
      .replace(/_/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }
  // Format time in 12-hour format with AM/PM using local timezone (IST)
  return format(shootDate, "h:mm a");
}

function getMockShoots(): RawShoot[] {
  return [
    {
      id: "mock-1",
      title: "Product Launch Video",
      client: { name: "TechCorp" },
      date: addDaysToDate(1),
      time: "09:00 AM",
      location: "Studio A",
      status: "scheduled",
    },
    {
      id: "mock-2",
      title: "Corporate Training Series",
      client: { name: "EduSoft" },
      date: addDaysToDate(2),
      time: "02:30 PM",
      location: "Conference Room B",
      status: "scheduled",
    },
    {
      id: "mock-3",
      title: "Brand Documentary",
      client: { name: "Heritage Co." },
      date: addDaysToDate(5),
      time: "08:00 AM",
      location: "On Site",
      status: "scheduled",
    },
  ];
}

function addDaysToDate(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString();
}
