"use client";

import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import { logger } from "@/lib/logger";
import type { KeyboardEvent } from "react";
import { useParams, useRouter, usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { UserRole } from "@prisma/client";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { TeamLogsSkeleton } from "@/components/layout/skeletons";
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
import { format, startOfMonth, endOfMonth } from "date-fns";
import { useAblyChannels } from "@/contexts/ably-provider";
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
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  Plus,
  Edit,
  Trash2,
  CheckCircle,
  UserPlus,
  Users,
  Lock,
  Unlock,
  Key,
  FileText,
  Filter,
  X,
  CalendarIcon,
  Camera,
  Video,
  CheckSquare,
  User,
  UserMinus,
  Clock,
} from "lucide-react";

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

export default function TeamLogsPage() {
  const params = useParams();
  const router = useRouter();
  const { data: session } = useSession();
  const userRole = session?.user?.role as UserRole;
  const teamId = params.id as string;

  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const pathname = usePathname();

  // Reset loading when route changes
  useEffect(() => {
    setLoading(true);
  }, [pathname]);
  const [selectedTeam, setSelectedTeam] = useState<string>(teamId);
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(undefined);
  const [selectedEntityType, setSelectedEntityType] = useState<string>("all");
  const [dateRange, setDateRange] = useState<{
    from: Date | undefined;
    to: Date | undefined;
  }>({
    from: startOfMonth(new Date()),
    to: endOfMonth(new Date()),
  });
  const [pagination, setPagination] = useState({
    total: 0,
    limit: 50,
    offset: 0,
    hasMore: false,
  });
  const [selectedLog, setSelectedLog] = useState<ActivityLog | null>(null);
  const [logDialogOpen, setLogDialogOpen] = useState(false);
  const [selectedStaffUser, setSelectedStaffUser] = useState<string>("all");
  const logsFetchingRef = useRef<boolean>(false);

  const entityTypes = [
    { value: "all", label: "All Types" },
    { value: "shoot", label: "Shoots" },
    { value: "deadline", label: "Deadlines" },
    { value: "reel", label: "Reels" },
    { value: "todo", label: "Todos" },
    { value: "topic", label: "Topics" },
    { value: "team", label: "Teams" },
  ];

  const fetchTeams = useCallback(async () => {
    try {
      // For team managers and team members, only show the current team
      if (
        userRole === UserRole.TEAM_MANAGER ||
        userRole === UserRole.TEAM_MEMBER
      ) {
        const teamResponse = await fetch(`/api/teams/${teamId}`);
        const teamData = await teamResponse.json();
        if (teamData.success) {
          setTeams([teamData.data]);
        }
      } else {
        // Directors and Project Managers can see all teams
        const response = await fetch("/api/teams");
        const data = await response.json();
        if (data.success) {
          setTeams(data.data);
        } else if (response.status === 403) {
          // Fallback: just show current team
          const teamResponse = await fetch(`/api/teams/${teamId}`);
          const teamData = await teamResponse.json();
          if (teamData.success) {
            setTeams([teamData.data]);
          }
        }
      }
    } catch (error) {
      logger.error("Failed to fetch teams:", error);
    }
  }, [teamId, userRole]);

  const fetchStaff = useCallback(async () => {
    try {
      // Always fetch only members of the current team when viewing a team's logs page
      const response = await fetch(`/api/teams/${teamId}/members`);
      if (!response.ok) {
        logger.error(
          "Failed to fetch team members:",
          response.status,
          response.statusText,
        );
        return;
      }
      const data = await response.json();
      if (data.success && Array.isArray(data.data)) {
        // The API returns team.members which may be transformed or raw Prisma result
        // Handle both cases: transformed (has id, name, email directly) or raw (has user object)
        const mappedStaff = data.data.map((member: any) => {
          // If member has user property (raw Prisma result)
          if (member.user) {
            return {
              id: member.user.id,
              name: member.user.name || member.user.email,
              email: member.user.email,
              teams: [{ teamId }],
            };
          }
          // If member is already transformed (has id, name, email directly)
          return {
            id: member.id,
            name: member.name || member.email,
            email: member.email,
            teams: [{ teamId }],
          };
        });
        setStaff(mappedStaff);
      } else {
        logger.error("Invalid API response:", data);
      }
    } catch (error) {
      logger.error("Failed to fetch staff:", error);
    }
  }, [teamId]);

  const fetchLogs = useCallback(
    async (resetOffset = false, silent = false) => {
      try {
        if (!silent) {
          setLoading(true);
        }
        const offset = resetOffset ? 0 : pagination.offset;

        const params = new URLSearchParams({
          limit: pagination.limit.toString(),
          offset: offset.toString(),
        });

        if (selectedTeam && selectedTeam !== "all") {
          params.append("teamId", selectedTeam);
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

        if (selectedStaffUser && selectedStaffUser !== "all") {
          params.append("staffUserId", selectedStaffUser);
        }

        const response = await fetch(`/api/activity-logs?${params.toString()}`);
        const data = await response.json();
        if (data.success) {
          if (resetOffset) {
            setLogs(data.data);
          } else {
            setLogs((prev) => [...prev, ...data.data]);
          }
          setPagination(data.pagination);
        }
      } catch (error) {
        logger.error("Failed to fetch logs:", error);
      } finally {
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [
      pagination.offset,
      pagination.limit,
      selectedTeam,
      dateRange.from,
      dateRange.to,
      selectedEntityType,
      selectedStaffUser,
    ],
  );

  useEffect(() => {
    fetchTeams();
    fetchStaff();
  }, [fetchTeams, fetchStaff]);

  // For team managers and team members, always lock selectedTeam to current team
  useEffect(() => {
    if (
      (userRole === UserRole.TEAM_MANAGER ||
        userRole === UserRole.TEAM_MEMBER) &&
      selectedTeam !== teamId
    ) {
      setSelectedTeam(teamId);
    }
  }, [userRole, selectedTeam, teamId]);

  // Initial fetch when on team logs page
  useEffect(() => {
    if (!pathname?.includes("/logs")) return;
    fetchLogs(true, false);
  }, [pathname, selectedTeam, selectedEntityType, fetchLogs]);

  const activityLogChannels = useMemo(() => {
    if (!pathname?.includes("/logs")) return [];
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

  const handleLoadMore = () => {
    if (pagination.hasMore && !loading) {
      setPagination((prev) => ({ ...prev, offset: prev.offset + prev.limit }));
      fetchLogs(false);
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
    setSelectedTeam(teamId);
    setSelectedEntityType("all");
    setSelectedStaffUser("all");
    setDateRange({
      from: startOfMonth(new Date()),
      to: endOfMonth(new Date()),
    });
    setSelectedDate(undefined);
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

  const getActionIcon = (action: string, entityType: string) => {
    const actionLower = action.toLowerCase();

    switch (actionLower) {
      case "created":
        return <Plus className="h-4 w-4 text-green-600" />;
      case "updated":
      case "edited":
        return <Edit className="h-4 w-4 text-blue-600" />;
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
    selectedTeam !== teamId ||
    selectedEntityType !== "all" ||
    selectedStaffUser !== "all" ||
    dateRange.from !== startOfMonth(new Date()) ||
    dateRange.to !== endOfMonth(new Date());

  const staffOptions = useMemo(() => {
    // Since we're on a team's logs page, always show only members of the current team
    // (staff is already filtered to current team members by fetchStaff)
    return staff;
  }, [staff]);

  useEffect(() => {
    if (
      selectedStaffUser !== "all" &&
      !staffOptions.some((member) => member.id === selectedStaffUser)
    ) {
      setSelectedStaffUser("all");
    }
  }, [staffOptions, selectedStaffUser]);

  return (
    <DashboardLayout loading={loading} skeleton={<TeamLogsSkeleton />}>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Activity Logs</h1>
            <p className="text-sm text-muted-foreground mt-1">
              Track all changes and activities across teams
            </p>
          </div>
          <Button
            variant="default"
            size="sm"
            onClick={() => router.back()}
            className="transition-colors"
          >
            Close
          </Button>
        </div>

        {/* Filters */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Filter className="h-5 w-5" />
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
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {/* Team Filter */}
              <div className="space-y-2">
                <label className="text-sm font-medium">Team</label>
                <Select
                  value={selectedTeam}
                  onValueChange={setSelectedTeam}
                  disabled={
                    userRole === UserRole.TEAM_MANAGER ||
                    userRole === UserRole.TEAM_MEMBER
                  }
                >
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

              {/* Entity Type Filter */}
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

              {/* Date Range Filter */}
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

        {/* Logs Table */}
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
                          {getActionIcon(log.action, log.entityType)}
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
            )}
            {pagination.hasMore && (
              <div className="flex justify-center mt-4">
                <Button
                  variant="outline"
                  onClick={handleLoadMore}
                  disabled={loading}
                >
                  {loading ? "Loading..." : "Load More"}
                </Button>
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
