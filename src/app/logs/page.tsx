"use client";

import {
  useEffect,
  useMemo,
  useState,
  useCallback,
  useRef,
  type KeyboardEvent,
} from "react";
import { useSession } from "next-auth/react";
import { logger } from "@/lib/logger";
import { usePathname, useRouter } from "next/navigation";
import { UserRole } from "@prisma/client";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { LogsSkeleton } from "@/components/layout/skeletons";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import {
  CalendarIcon,
  Camera,
  CheckCircle,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Filter,
  Key,
  Lock,
  Plus,
  Trash2,
  Unlock,
  User,
  UserMinus,
  UserPlus,
  Users,
  Video,
  X,
} from "lucide-react";
import { format, startOfMonth, endOfMonth } from "date-fns";
import { useAblyChannels } from "@/contexts/ably-provider";

interface ActivityLog {
  id: string;
  action: string;
  entityType: string;
  entityId?: string;
  description: string;
  metadata?: Record<string, any>;
  createdAt: string;
  user: {
    id: string;
    name: string | null;
    email: string;
    avatar?: string | null;
  };
  team?: {
    id: string;
    name: string;
    color?: string | null;
  } | null;
}

interface Team {
  id: string;
  name: string;
  color?: string | null;
}

interface StaffMember {
  id: string;
  name: string | null;
  email: string;
  teams: {
    teamId: string;
  }[];
}

const LOG_FIELD_LABELS: Record<string, string> = {
  topics: "Topic",
  writersName: "Writer",
  videoEditor: "Video Editor",
  videoStatus: "Video Status",
  completedDate: "Completed Date",
  qc: "QC",
  deliveredDate: "Delivered Date",
  postedBy: "Posted By",
  postedDate: "Posted Date",
  link: "Link",
  shootDate: "Shoot Date",
};

const prettifyFieldName = (field: string) =>
  field
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());

const getLogFieldLabel = (field: string) =>
  LOG_FIELD_LABELS[field] || prettifyFieldName(field);

const isLikelyDateField = (field: string) => {
  const lower = field.toLowerCase();
  return (
    lower.includes("date") ||
    lower.includes("time") ||
    lower.endsWith("at") ||
    lower.endsWith("on")
  );
};

const formatLogValueForDialog = (field: string, value: any): string => {
  if (value === null || value === undefined || value === "") {
    return "Not set";
  }

  if (value instanceof Date) {
    return format(value, "MMM dd, yyyy");
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  if (typeof value === "number") {
    return value.toString();
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return "Not set";

    const lowerField = field.toLowerCase();
    const looksLikeDate =
      isLikelyDateField(lowerField) ||
      /^\d{4}-\d{2}-\d{2}/.test(trimmed) ||
      trimmed.includes("T");

    if (looksLikeDate) {
      const parsed = new Date(trimmed);
      if (!Number.isNaN(parsed.getTime())) {
        const formatString =
          trimmed.includes("T") || lowerField.includes("time")
            ? "MMM dd, yyyy h:mm a"
            : "MMM dd, yyyy";
        return format(parsed, formatString);
      }
    }

    return trimmed;
  }

  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
};

const entityTypes = [
  { value: "all", label: "All Types" },
  { value: "shoot", label: "Shoots" },
  { value: "deadline", label: "Deadlines" },
  { value: "reel", label: "Reels" },
  { value: "todo", label: "Todos" },
  { value: "topic", label: "Topics" },
  { value: "team", label: "Teams" },
];

export default function LogsPage() {
  const { data: session, status } = useSession();
  const router = useRouter();

  const pathname = usePathname();
  const userRole = session?.user?.role as UserRole;
  const isTeamManager = userRole === UserRole.TEAM_MANAGER;
  const isTeamMember = userRole === UserRole.TEAM_MEMBER;

  // Client-side guard: Redirect team members to /teams (team managers have access)
  useEffect(() => {
    if (status === "authenticated" && session?.user?.role) {
      const userRole = session.user.role as UserRole;
      if (userRole === UserRole.TEAM_MEMBER) {
        router.replace("/teams");
      }
    }
  }, [status, session, router]);

  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTeam, setSelectedTeam] = useState<string>("all");
  const [selectedEntityType, setSelectedEntityType] = useState<string>("all");
  const [selectedStaffUser, setSelectedStaffUser] = useState<string>("all");
  const [dateRange, setDateRange] = useState<{
    from: Date | undefined;
    to: Date | undefined;
  }>({
    from: startOfMonth(new Date()),
    to: endOfMonth(new Date()),
  });
  const [pagination, setPagination] = useState({
    total: 0,
    limit: 100,
    offset: 0,
    hasMore: false,
  });
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedLog, setSelectedLog] = useState<ActivityLog | null>(null);
  const [logDialogOpen, setLogDialogOpen] = useState(false);
  const logsFetchingRef = useRef<boolean>(false);

  const fetchTeams = useCallback(async () => {
    // Team managers and team members should fetch their teams for the dropdown
    // The API will filter logs to only their teams, but they can still filter by specific team
    try {
      const response = await fetch("/api/teams");
      if (response.status === 403) {
        // User might not have permission to view all teams; ignore silently
        return;
      }
      const data = await response.json();
      if (data.success) {
        // For team managers and members, filter to only their teams
        if (isTeamManager || isTeamMember) {
          // The API already filters teams, but we need to ensure only their teams show in dropdown
          setTeams(data.data || []);
        } else {
          setTeams(data.data || []);
        }
      }
    } catch (error) {
      logger.error("Failed to fetch teams:", error);
    }
  }, [isTeamManager, isTeamMember]);

  const fetchStaff = useCallback(async () => {
    // Team managers and team members can filter by staff, but only within their teams
    // The API will verify the staff user is in their teams
    try {
      const response = await fetch("/api/staff");
      if (!response.ok) {
        return;
      }
      const data = await response.json();
      if (data.success && Array.isArray(data.data)) {
        setStaff(
          data.data.map((member: any) => ({
            id: member.id,
            name: member.name,
            email: member.email,
            teams:
              member.teamMemberships?.map((m: { teamId: string }) => ({
                teamId: m.teamId,
              })) ?? [],
          })),
        );
      }
    } catch (error) {
      logger.error("Failed to fetch staff:", error);
    }
  }, []);

  const fetchLogs = useCallback(
    async (page: number = 1, silent = false) => {
      try {
        if (!silent) {
          setLoading(true);
        }

        const limit = 100;
        const offset = (page - 1) * limit;

        const params = new URLSearchParams({
          limit: limit.toString(),
          offset: offset.toString(),
        });

        // Team managers and team members can filter by team, but only within their allowed teams
        // The API will verify the teamId is in their managed/member teams
        if (selectedTeam && selectedTeam !== "all") {
          params.append("teamId", selectedTeam);
        }

        if (selectedStaffUser && selectedStaffUser !== "all") {
          params.append("staffUserId", selectedStaffUser);
        }

        if (dateRange.from) {
          params.append("startDate", dateRange.from.toISOString());
        }

        if (dateRange.to) {
          params.append("endDate", dateRange.to.toISOString());
        }

        if (selectedEntityType && selectedEntityType !== "all") {
          params.append("entityType", selectedEntityType);
        }

        const response = await fetch(`/api/activity-logs?${params.toString()}`);
        const data = await response.json();

        console.log("📋 Logs fetch result:", {
          success: data.success,
          count: data.data?.length || 0,
          total: data.pagination?.total || 0,
          params: params.toString(),
          isTeamManager,
        });

        if (data.success) {
          setLogs(data.data);
          setPagination(data.pagination);
          setCurrentPage(page);
        } else {
          logger.error("❌ Failed to fetch logs:", data.error);
        }
      } catch (error) {
        logger.error("Failed to fetch logs:", error);
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    // isTeamManager omitted to avoid refetch when role context updates mid-session
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      selectedTeam,
      selectedStaffUser,
      dateRange.from,
      dateRange.to,
      selectedEntityType,
    ],
  );

  // Reset loading when route changes
  useEffect(() => {
    setLoading(true);
  }, [pathname]);

  useEffect(() => {
    fetchTeams();
    fetchStaff();
  }, [fetchTeams, fetchStaff]);

  const totalPages =
    pagination.total > 0 ? Math.ceil(pagination.total / pagination.limit) : 0;
  const currentPageRef = useRef(currentPage);

  // Keep ref in sync with state
  useEffect(() => {
    currentPageRef.current = currentPage;
  }, [currentPage]);

  // Initial fetch + Ably real-time for logs page
  useEffect(() => {
    if (pathname !== "/logs") return;
    setCurrentPage(1);
    fetchLogs(1, false);
  }, [pathname, selectedTeam, selectedEntityType, fetchLogs]);

  const activityLogChannels = useMemo(() => {
    if (pathname !== "/logs") return [];
    const ch: string[] = ["activity-logs:new"];
    if (selectedTeam && selectedTeam !== "all") {
      ch.push(`activity-logs:team:${selectedTeam}`);
    }
    return ch;
  }, [pathname, selectedTeam]);

  const handleNewActivityLog = useCallback(
    (log: ActivityLog) => {
      if (!log?.id) return;
      if (
        selectedEntityType &&
        selectedEntityType !== "all" &&
        log.entityType !== selectedEntityType
      ) {
        return;
      }
      setLogs((prev) => {
        if (prev.some((l) => l.id === log.id)) return prev;
        return [log, ...prev];
      });
      setPagination((prev) => ({ ...prev, total: prev.total + 1 }));
    },
    [selectedEntityType],
  );

  useAblyChannels(activityLogChannels, handleNewActivityLog);

  const handlePageChange = (newPage: number) => {
    if (newPage >= 1 && newPage <= totalPages && !loading) {
      fetchLogs(newPage, false);
    }
  };

  const openLogDialog = (log: ActivityLog) => {
    setSelectedLog(log);
    setLogDialogOpen(true);
  };

  const handleLogRowKeyDown = (
    event: KeyboardEvent<HTMLTableRowElement>,
    log: ActivityLog,
  ) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openLogDialog(log);
    }
  };

  const renderValueList = (title: string, values?: Record<string, any>) => {
    if (!values || Object.keys(values).length === 0) {
      return null;
    }

    return (
      <div>
        <h4 className="text-sm font-semibold text-foreground">{title}</h4>
        <div className="mt-2 space-y-2">
          {Object.entries(values).map(([field, value]) => (
            <div
              key={`${title}-${field}`}
              className="flex items-center justify-between text-sm"
            >
              <span className="text-muted-foreground">
                {getLogFieldLabel(field)}
              </span>
              <span className="font-medium text-foreground">
                {formatLogValueForDialog(field, value)}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const clearFilters = () => {
    setSelectedTeam("all");
    setSelectedEntityType("all");
    setSelectedStaffUser("all");
    setDateRange({
      from: startOfMonth(new Date()),
      to: endOfMonth(new Date()),
    });
  };

  const getActionColor = (action: string) => {
    switch (action.toLowerCase()) {
      case "created":
        return "bg-green-100 text-green-800 border-green-200";
      case "updated":
        return "bg-blue-100 text-blue-800 border-blue-200";
      case "deleted":
        return "bg-red-100 text-red-800 border-red-200";
      case "status_changed":
        return "bg-purple-100 text-purple-800 border-purple-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  const getActionIcon = (action: string) => {
    const actionLower = action.toLowerCase();

    switch (actionLower) {
      case "created":
        return <Plus className="h-4 w-4 text-green-600" />;
      case "updated":
      case "edited":
        return <CheckCircle className="h-4 w-4 text-blue-600" />;
      case "deleted":
        return <Trash2 className="h-4 w-4 text-red-600" />;
      case "status_changed":
        return <CheckCircle className="h-4 w-4 text-purple-600" />;
      case "assigned":
      case "member_added":
        return <UserPlus className="h-4 w-4 text-blue-600" />;
      case "reassigned":
        return <Users className="h-4 w-4 text-orange-600" />;
      case "closed":
        return <Lock className="h-4 w-4 text-gray-600" />;
      case "reopened":
        return <Unlock className="h-4 w-4 text-green-600" />;
      case "deactivated":
        return <UserMinus className="h-4 w-4 text-red-600" />;
      case "reactivated":
        return <UserPlus className="h-4 w-4 text-green-600" />;
      case "password_reset":
      case "account_created":
        return <Key className="h-4 w-4 text-yellow-600" />;
      case "team_assigned":
        return <Users className="h-4 w-4 text-indigo-600" />;
      default:
        return <FileText className="h-4 w-4 text-gray-600" />;
    }
  };

  const getEntityIcon = (entityType: string) => {
    switch (entityType.toLowerCase()) {
      case "shoot":
        return <Camera className="h-4 w-4 text-blue-500" />;
      case "deadline":
        return <CalendarIcon className="h-4 w-4 text-orange-500" />;
      case "reel":
        return <Video className="h-4 w-4 text-purple-500" />;
      case "todo":
      case "task":
        return <CheckSquare className="h-4 w-4 text-green-500" />;
      case "topic":
        return <FileText className="h-4 w-4 text-indigo-500" />;
      case "team":
        return <Users className="h-4 w-4 text-indigo-500" />;
      case "client":
        return <User className="h-4 w-4 text-cyan-500" />;
      case "staff":
        return <User className="h-4 w-4 text-pink-500" />;
      case "client_account":
        return <Key className="h-4 w-4 text-yellow-500" />;
      default:
        return <FileText className="h-4 w-4 text-gray-500" />;
    }
  };

  const hasActiveFilters =
    selectedTeam !== "all" ||
    selectedEntityType !== "all" ||
    selectedStaffUser !== "all" ||
    dateRange.from?.toDateString() !==
      startOfMonth(new Date()).toDateString() ||
    dateRange.to?.toDateString() !== endOfMonth(new Date()).toDateString();

  const staffOptions = useMemo(() => {
    if (selectedTeam === "all") {
      return staff;
    }
    return staff.filter((member) =>
      member.teams.some((membership) => membership.teamId === selectedTeam),
    );
  }, [staff, selectedTeam]);

  useEffect(() => {
    if (
      selectedStaffUser !== "all" &&
      !staffOptions.some((member) => member.id === selectedStaffUser)
    ) {
      setSelectedStaffUser("all");
    }
  }, [staffOptions, selectedStaffUser]);

  return (
    <DashboardLayout loading={loading} skeleton={<LogsSkeleton />}>
      <div className="space-y-6">
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-900 dark:text-white">
            Activity Logs
          </h1>
          <p className="text-sm sm:text-base text-muted-foreground">
            Review every change happening across the platform in real time.
          </p>
        </div>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
                <Filter className="h-4 w-4 sm:h-5 sm:w-5" />
                Filters
              </CardTitle>
              {hasActiveFilters && (
                <Button variant="ghost" size="sm" onClick={clearFilters}>
                  <X className="h-4 w-4 mr-2" />
                  Clear Filters
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent>
            <div
              className={`grid grid-cols-1 gap-4 ${
                isTeamManager ? "md:grid-cols-2" : "md:grid-cols-4"
              }`}
            >
              {!isTeamManager && (
                <div className="space-y-2">
                  <label className="text-sm font-medium">Team</label>
                  <Select value={selectedTeam} onValueChange={setSelectedTeam}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select team" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Teams</SelectItem>
                      {teams.map((team) => (
                        <SelectItem key={team.id} value={team.id}>
                          {team.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-2">
                <label className="text-sm font-medium">Entity Type</label>
                <Select
                  value={selectedEntityType}
                  onValueChange={setSelectedEntityType}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select type" />
                  </SelectTrigger>
                  <SelectContent>
                    {entityTypes.map((type) => (
                      <SelectItem key={type.value} value={type.value}>
                        {type.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {!isTeamManager && (
                <div className="space-y-2">
                  <label className="text-sm font-medium">Staff Member</label>
                  <Select
                    value={selectedStaffUser}
                    onValueChange={setSelectedStaffUser}
                    disabled={staffOptions.length === 0}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select staff member" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Staff</SelectItem>
                      {staffOptions.map((member) => (
                        <SelectItem key={member.id} value={member.id}>
                          {member.name || member.email}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-2">
                <label className="text-sm font-medium">Date Range</label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className={cn(
                        "w-full justify-start text-left font-normal",
                        !dateRange.from && "text-muted-foreground",
                      )}
                    >
                      <CalendarIcon className="mr-2 h-4 w-4" />
                      {dateRange.from ? (
                        dateRange.to ? (
                          <>
                            {format(dateRange.from, "LLL dd, y")} -{" "}
                            {format(dateRange.to, "LLL dd, y")}
                          </>
                        ) : (
                          format(dateRange.from, "LLL dd, y")
                        )
                      ) : (
                        <span>Pick a date range</span>
                      )}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      initialFocus
                      mode="range"
                      defaultMonth={dateRange.from}
                      selected={{
                        from: dateRange.from,
                        to: dateRange.to,
                      }}
                      onSelect={(range) => {
                        if (range) {
                          setDateRange({
                            from: range.from,
                            to: range.to,
                          });
                        }
                      }}
                      numberOfMonths={2}
                    />
                  </PopoverContent>
                </Popover>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Logs ({pagination.total} total)</CardTitle>
          </CardHeader>
          <CardContent>
            {loading && logs.length === 0 ? (
              <div className="text-center py-12">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
              </div>
            ) : logs.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <Clock className="h-8 w-8 mx-auto mb-2 opacity-50" />
                <p>No activity logs found</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Time</TableHead>
                    <TableHead>User</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Entity</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Team</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.map((log) => (
                    <TableRow
                      key={log.id}
                      role="button"
                      tabIndex={0}
                      className="cursor-pointer hover:bg-muted/40 focus:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-primary/40 transition-colors"
                      onClick={() => openLogDialog(log)}
                      onKeyDown={(event) => handleLogRowKeyDown(event, log)}
                    >
                      <TableCell className="whitespace-nowrap">
                        <div className="flex flex-col">
                          <span className="text-sm font-medium">
                            {format(new Date(log.createdAt), "MMM dd, yyyy")}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {format(new Date(log.createdAt), "hh:mm a")}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Avatar className="h-8 w-8">
                            <AvatarFallback>
                              {log.user.name
                                ? log.user.name
                                    .split(" ")
                                    .map((n) => n[0])
                                    .join("")
                                    .toUpperCase()
                                : log.user.email[0].toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex flex-col">
                            <span className="text-sm font-medium">
                              {log.user.name || log.user.email.split("@")[0]}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {log.user.email}
                            </span>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {getActionIcon(log.action)}
                          <Badge
                            variant="outline"
                            className={getActionColor(log.action)}
                          >
                            {log.action}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {getEntityIcon(log.entityType)}
                          <span className="text-sm capitalize">
                            {log.entityType}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="max-w-md">
                        <p
                          className="text-sm text-foreground truncate"
                          title={log.description}
                        >
                          {log.description}
                        </p>
                      </TableCell>
                      <TableCell>
                        {log.team ? (
                          <Badge
                            variant="outline"
                            style={{
                              borderColor: log.team.color || undefined,
                              color: log.team.color || undefined,
                            }}
                          >
                            {log.team.name}
                          </Badge>
                        ) : (
                          <span className="text-sm text-muted-foreground">
                            -
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              </div>
            )}
            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between mt-4">
                <div className="text-sm text-muted-foreground">
                  Showing {(currentPage - 1) * pagination.limit + 1} to{" "}
                  {Math.min(currentPage * pagination.limit, pagination.total)}{" "}
                  of {pagination.total} logs
                </div>
                <div className="flex items-center space-x-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handlePageChange(currentPage - 1)}
                    disabled={currentPage === 1 || loading}
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Previous
                  </Button>
                  <span className="text-sm text-muted-foreground min-w-[120px] text-center">
                    Page {currentPage} of {totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handlePageChange(currentPage + 1)}
                    disabled={currentPage === totalPages || loading}
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <Dialog
          open={logDialogOpen}
          onOpenChange={(open) => {
            setLogDialogOpen(open);
            if (!open) {
              setSelectedLog(null);
            }
          }}
        >
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle>Log Details</DialogTitle>
              {selectedLog && (
                <DialogDescription>
                  {format(new Date(selectedLog.createdAt), "PPpp")} -{" "}
                  {selectedLog.user.name || selectedLog.user.email}
                </DialogDescription>
              )}
            </DialogHeader>
            {selectedLog && (
              <div className="space-y-5">
                <div>
                  <h4 className="text-sm font-semibold text-foreground">
                    Description
                  </h4>
                  <p className="mt-1 text-sm text-muted-foreground whitespace-pre-line">
                    {selectedLog.description}
                  </p>
                </div>

                <div className="grid gap-2 text-sm">
                  <div>
                    <span className="font-medium text-foreground">Action:</span>{" "}
                    <span className="text-muted-foreground">
                      {selectedLog.action}
                    </span>
                  </div>
                  <div>
                    <span className="font-medium text-foreground">Entity:</span>{" "}
                    <span className="text-muted-foreground">
                      {selectedLog.entityType}
                    </span>
                  </div>
                  <div>
                    <span className="font-medium text-foreground">User:</span>{" "}
                    <span className="text-muted-foreground">
                      {selectedLog.user.name ||
                        selectedLog.user.email.split("@")[0]}
                    </span>
                  </div>
                  {selectedLog.team && (
                    <div>
                      <span className="font-medium text-foreground">Team:</span>{" "}
                      <span className="text-muted-foreground">
                        {selectedLog.team.name}
                      </span>
                    </div>
                  )}
                </div>

                {Array.isArray(selectedLog.metadata?.fieldsChanged) &&
                  selectedLog.metadata.fieldsChanged.length > 0 && (
                    <div>
                      <h4 className="text-sm font-semibold text-foreground">
                        Fields Changed
                      </h4>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {(selectedLog.metadata.fieldsChanged as string[]).map(
                          (field) => (
                            <Badge key={field} variant="secondary">
                              {getLogFieldLabel(field)}
                            </Badge>
                          ),
                        )}
                      </div>
                    </div>
                  )}

                {selectedLog.metadata?.changes &&
                  Object.keys(selectedLog.metadata.changes).length > 0 && (
                    <div>
                      <h4 className="text-sm font-semibold text-foreground">
                        Change Summary
                      </h4>
                      <div className="mt-2 space-y-3">
                        {Object.entries(
                          selectedLog.metadata.changes as Record<
                            string,
                            { from: any; to: any }
                          >,
                        ).map(([field, change]) => (
                          <div
                            key={field}
                            className="rounded-md border border-muted bg-muted/40 p-3"
                          >
                            <p className="text-sm font-medium text-foreground">
                              {getLogFieldLabel(field)}
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              From:{" "}
                              {formatLogValueForDialog(field, change.from)}
                            </p>
                            <p className="mt-1 text-xs text-muted-foreground">
                              To: {formatLogValueForDialog(field, change.to)}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                {!selectedLog.metadata?.changes &&
                  renderValueList(
                    "New Values",
                    selectedLog.metadata?.newValues,
                  )}
                {!selectedLog.metadata?.changes &&
                  renderValueList(
                    "Previous Values",
                    selectedLog.metadata?.oldValues,
                  )}

                {selectedLog.metadata &&
                  (() => {
                    const metadataEntries = Object.entries(
                      selectedLog.metadata,
                    ).filter(
                      ([key]) =>
                        key !== "changes" &&
                        key !== "oldValues" &&
                        key !== "newValues" &&
                        key !== "fieldsChanged",
                    );

                    if (metadataEntries.length === 0) {
                      return null;
                    }

                    return (
                      <div>
                        <h4 className="text-sm font-semibold text-foreground">
                          Additional Metadata
                        </h4>
                        <div className="mt-2 grid gap-1 text-xs text-muted-foreground">
                          {metadataEntries.map(([key, value]) => (
                            <p key={key}>
                              <span className="font-medium text-foreground">
                                {getLogFieldLabel(key)}:
                              </span>{" "}
                              {typeof value === "string"
                                ? value
                                : JSON.stringify(value)}
                            </p>
                          ))}
                        </div>
                      </div>
                    );
                  })()}
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </DashboardLayout>
  );
}
