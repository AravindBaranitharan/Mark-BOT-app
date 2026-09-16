"use client";

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { logger } from "@/lib/logger";
import { useSession } from "next-auth/react";
import { UserRole } from "@prisma/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ArrowLeft,
  Video,
  Package,
  VideoIcon,
  Calendar,
  Clock,
  MapPin,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { ShootKanbanDrawer } from "@/components/teams/shoot-kanban-drawer";
import { CalendarView } from "@/components/calendar/calendar-view";
import { MarkDatesSheet } from "@/components/teams/mark-dates-sheet";
import { DateDetailsDialog } from "@/components/teams/date-details-dialog";
import { TeamWeeklyTodos } from "@/components/teams/team-weekly-todos";
import { TeamLogsSection } from "@/components/teams/team-logs-section";
import { ClientInlinePanel } from "@/components/teams/client-inline-panel";
import { TeamHeader } from "@/components/teams/shared/team-header";
import { scrollElementToTopOfScrollParent } from "@/lib/utils";
import { TeamStatsCards } from "@/components/teams/shared/team-stats-cards";
import { TeamTypeScreenProps } from "../types";

type ShootStageStatus = "not_started" | "in_progress" | "completed" | "blocked";

interface ShootStage {
  id: string;
  stage: string;
  status: ShootStageStatus;
  dueDate?: string;
  completedAt?: string;
  notes?: string;
  blockers: string[];
  assignedTo?: {
    id: string;
    name: string;
    email: string;
  };
}

interface ShootDetails {
  id: string;
  title: string;
  date: string;
  shootType: "indoor" | "outdoor";
  duration: "full" | "half";
  timeSlot?: "forenoon" | "afternoon";
  location?: string;
  contactPerson?: string;
  notes?: string;
  videographerTeam?: string;
  status: "scheduled" | "completed" | "cancelled" | "postponed" | "missed";
  client: {
    id: string;
    name: string;
    requiresTopicsApproval?: boolean;
  };
  team: {
    id: string;
    name: string;
    color: string;
  };
  stages?: ShootStage[];
}

interface TeamCalendarEvent {
  id: string;
  title: string;
  description?: string;
  startDate: string;
  endDate: string;
  type:
    | "shoot"
    | "script_deadline"
    | "topic_deadline"
    | "meeting"
    | "client_topics_approval"
    | "client_scripts_approval"
    | "approval_deadline"
    | "delivery_deadline"
    | "shoot_deadline"
    | "edit";
  location?: string;
  isAllDay: boolean;
  teamColor?: string;
  shootType?: string;
  priority?: "low" | "medium" | "high";
  assigneeId?: string;
  assigneeName?: string;
  project?: {
    id: string;
    name: string;
    client?: {
      name: string;
    };
  };
}

interface Client {
  id: string;
  name: string;
  email: string;
  company?: string;
  inventoryVideos?: number;
  hasScheduledShoots?: boolean;
  scheduledShootsCount?: number;
  requiresTopicsApproval?: boolean;
  isClosed?: boolean;
}

export function ContentCreationTeamScreen({
  team,
  teamId,
  onRefresh,
}: TeamTypeScreenProps) {
  const { data: session } = useSession();
  const userRole = session?.user?.role as UserRole;
  const canMarkDeadlines =
    userRole &&
    (userRole === UserRole.TEAM_MANAGER ||
      userRole === UserRole.DIRECTOR ||
      userRole === UserRole.PROJECT_MANAGER);

  const canPerformActions =
    userRole &&
    (userRole === UserRole.TEAM_MANAGER ||
      userRole === UserRole.DIRECTOR ||
      userRole === UserRole.PROJECT_MANAGER);

  const [clientsWithInventory, setClientsWithInventory] = useState<Client[]>(
    [],
  );
  const [isLoadingClients, setIsLoadingClients] = useState(true);
  const [isLoadingShoots, setIsLoadingShoots] = useState(true);
  const [isLoadingCalendar, setIsLoadingCalendar] = useState(true);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [clientPanelRefreshKey, setClientPanelRefreshKey] = useState(0);
  const [isClientDetailOpen, setIsClientDetailOpen] = useState(false);
  const clientPanelRef = useRef<HTMLElement>(null);
  const [upcomingShoots, setUpcomingShoots] = useState<ShootDetails[]>([]);
  const [pastShoots, setPastShoots] = useState<ShootDetails[]>([]);
  const [selectedShoot, setSelectedShoot] = useState<ShootDetails | null>(null);
  const [showKanbanDrawer, setShowKanbanDrawer] = useState(false);
  const [calendarEvents, setCalendarEvents] = useState<TeamCalendarEvent[]>([]);
  const [showMarkDatesSheet, setShowMarkDatesSheet] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [showDateDetails, setShowDateDetails] = useState(false);
  const [preSelectedDate, setPreSelectedDate] = useState<Date | undefined>();
  const [customDeadlines, setCustomDeadlines] = useState<
    Array<{
      id: string;
      title: string;
      description?: string;
      dueDate: string;
      type: string;
      priority: string;
      status: string;
    }>
  >([]);

  // Pagination state
  const [upcomingShootsPage, setUpcomingShootsPage] = useState(1);
  const itemsPerPage = 10;

  const allShootsForDeadlines = useMemo(() => {
    const map = new Map<string, ShootDetails>();
    [...upcomingShoots, ...pastShoots].forEach((shoot) => {
      map.set(shoot.id, shoot);
    });
    return Array.from(map.values());
  }, [upcomingShoots, pastShoots]);

  // Map API deadline to calendar event (same logic as in fetchTeamAndAssets)
  const deadlineToCalendarEvent = useCallback(
    (deadline: {
      id: string;
      title: string;
      description?: string;
      dueDate: string;
      type: string;
      priority?: string;
      team?: { color: string };
      assignedToId?: string;
      assignedTo?: { name: string };
      shootId?: string;
      clientId?: string;
      shoot?: { title: string; client?: { name: string } };
      client?: { name: string };
    }): TeamCalendarEvent => {
      let eventType: TeamCalendarEvent["type"];
      if (deadline.type === "client_approval_topics") {
        eventType = "client_topics_approval";
      } else if (deadline.type === "client_approval_script") {
        eventType = "client_scripts_approval";
      } else if (
        deadline.type.startsWith("topic") ||
        deadline.type === "topic"
      ) {
        eventType = "topic_deadline";
      } else if (
        deadline.type.startsWith("script") ||
        deadline.type === "script"
      ) {
        eventType = "script_deadline";
      } else if (
        deadline.type.includes("approval") ||
        deadline.type === "approval"
      ) {
        eventType = "approval_deadline";
      } else if (deadline.type === "editing") {
        eventType = "edit";
      } else if (deadline.type === "delivery") {
        eventType = "delivery_deadline";
      } else if (deadline.type === "shooting") {
        eventType = "shoot_deadline";
      } else {
        eventType = "topic_deadline";
      }
      return {
        id: deadline.id,
        title: deadline.title,
        description: deadline.description,
        startDate: deadline.dueDate,
        endDate: deadline.dueDate,
        type: eventType,
        isAllDay: true,
        teamColor: deadline.team?.color || "#3b82f6",
        priority: (deadline.priority as "low" | "medium" | "high") || "medium",
        assigneeId: deadline.assignedToId,
        assigneeName: deadline.assignedTo?.name,
        project: {
          id: deadline.shootId || deadline.clientId || "unknown",
          name:
            deadline.shoot?.title ||
            deadline.client?.name ||
            "Unknown",
          client: {
            name:
              deadline.shoot?.client?.name ||
              deadline.client?.name ||
              "Unknown",
          },
        },
      };
    },
    [],
  );

  const fetchTeamAndAssets = useCallback(async () => {
    if (!teamId) return;

    try {
      setIsLoadingClients(true);
      setIsLoadingShoots(true);
      setIsLoadingCalendar(true);
      // Fetch team details
      const teamResponse = await fetch(`/api/teams/${teamId}`);
      if (teamResponse.ok) {
        const teamResult = await teamResponse.json();
        const teamData = teamResult.data;

        // Fetch assets and shoots to calculate inventory videos per client
        if (teamData.clients && teamData.clients.length > 0) {
          const inventoryByClient: Record<string, number> = {};

          teamData.clients.forEach(
            (client: { id: string; inventoryVideos?: number }) => {
              inventoryByClient[client.id] = client.inventoryVideos ?? 0;
            },
          );

          const assetsResponse = await fetch("/api/assets");

          if (assetsResponse.ok) {
            const assetsResult = await assetsResponse.json();
            const assets = assetsResult.data || [];

            // Count inventory videos (not posted) per client
            assets.forEach((asset: { status?: string; clientId?: string }) => {
              if (asset.status !== "posted" && asset.clientId) {
                inventoryByClient[asset.clientId] =
                  (inventoryByClient[asset.clientId] || 0) + 1;
              }
            });
          }

          // Fetch shoots to check for scheduled shoots per client
          const shootsResponse = await fetch("/api/shoots");
          const shootsByClient: Record<string, number> = {};
          const teamShoots: ShootDetails[] = [];
          const pastTeamShoots: ShootDetails[] = [];
          const todayStart = new Date(new Date().setHours(0, 0, 0, 0));

          if (shootsResponse.ok) {
            const shootsResult = await shootsResponse.json();
            const shoots = shootsResult.data || [];
            const toIsoString = (value?: string | Date | null) => {
              if (!value) return undefined;
              if (typeof value === "string") return value;
              return value.toISOString();
            };
            const normalizeShootStages = (
              rawStages?: Array<{
                id: string;
                stage: string;
                status?: string | null;
                dueDate?: string | Date | null;
                completedAt?: string | Date | null;
                notes?: string | null;
                blockers?: string[] | null;
                assignedTo?: {
                  id: string;
                  name: string | null;
                  email: string | null;
                } | null;
              }>,
            ): ShootStage[] =>
              (rawStages ?? []).map((stage) => ({
                id: stage.id,
                stage: stage.stage,
                status: (stage.status || "not_started") as ShootStageStatus,
                dueDate: toIsoString(stage.dueDate),
                completedAt: toIsoString(stage.completedAt),
                notes: stage.notes ?? undefined,
                blockers: stage.blockers ?? [],
                assignedTo: stage.assignedTo
                  ? {
                      id: stage.assignedTo.id,
                      name: stage.assignedTo.name || "Unnamed",
                      email: stage.assignedTo.email || "",
                    }
                  : undefined,
              }));

            // Count scheduled shoots per client and collect team shoots
            shoots.forEach(
              (shoot: {
                id: string;
                title: string;
                date: string;
                shootType: string;
                duration: string;
                timeSlot?: string;
                location?: string;
                contactPerson?: string;
                notes?: string;
                videographerTeam?: string;
                status: string;
                clientId: string;
                teamId: string;
                client?: { name: string; requiresTopicsApproval?: boolean };
                team?: { name: string; color: string };
                shootStages?: Array<{
                  id: string;
                  stage: string;
                  status?: string | null;
                  dueDate?: string | Date | null;
                  completedAt?: string | Date | null;
                  notes?: string | null;
                  blockers?: string[] | null;
                  assignedTo?: {
                    id: string;
                    name: string | null;
                    email: string | null;
                  } | null;
                }>;
              }) => {
                if (shoot.status === "scheduled" && shoot.clientId) {
                  shootsByClient[shoot.clientId] =
                    (shootsByClient[shoot.clientId] || 0) + 1;
                }

                const shootDate = new Date(shoot.date);

                // Collect upcoming shoots for this team (including today)
                if (
                  shoot.teamId === teamId &&
                  (shoot.status === "scheduled" ||
                    shoot.status === "postponed") &&
                  shootDate >= todayStart
                ) {
                  teamShoots.push({
                    id: shoot.id,
                    title: shoot.title,
                    date: shoot.date,
                    shootType: shoot.shootType as "indoor" | "outdoor",
                    duration: shoot.duration as "full" | "half",
                    timeSlot: shoot.timeSlot as
                      | "forenoon"
                      | "afternoon"
                      | undefined,
                    location: shoot.location,
                    contactPerson: shoot.contactPerson,
                    notes: shoot.notes,
                    videographerTeam: shoot.videographerTeam,
                    status: shoot.status as
                      | "scheduled"
                      | "completed"
                      | "cancelled"
                      | "postponed",
                    client: {
                      id: shoot.clientId,
                      name: shoot.client?.name || "Unknown Client",
                      requiresTopicsApproval:
                        shoot.client?.requiresTopicsApproval ?? false,
                    },
                    team: {
                      id: shoot.teamId,
                      name: shoot.team?.name || "Unknown Team",
                      color: shoot.team?.color || "#3b82f6",
                    },
                    stages: normalizeShootStages(shoot.shootStages),
                  });
                }

                // Collect past shoots for this team
                if (
                  shoot.teamId === teamId &&
                  (shoot.status === "completed" ||
                    shoot.status === "cancelled" ||
                    (shoot.status === "scheduled" && shootDate < todayStart))
                ) {
                  const normalizedStatus:
                    | "scheduled"
                    | "completed"
                    | "cancelled"
                    | "postponed"
                    | "missed" =
                    shoot.status === "scheduled" && shootDate < todayStart
                      ? "missed"
                      : (shoot.status as
                          | "scheduled"
                          | "completed"
                          | "cancelled"
                          | "postponed");

                  pastTeamShoots.push({
                    id: shoot.id,
                    title: shoot.title,
                    date: shoot.date,
                    shootType: shoot.shootType as "indoor" | "outdoor",
                    duration: shoot.duration as "full" | "half",
                    timeSlot: shoot.timeSlot as
                      | "forenoon"
                      | "afternoon"
                      | undefined,
                    location: shoot.location,
                    contactPerson: shoot.contactPerson,
                    notes: shoot.notes,
                    videographerTeam: shoot.videographerTeam,
                    status: normalizedStatus,
                    client: {
                      id: shoot.clientId,
                      name: shoot.client?.name || "Unknown Client",
                      requiresTopicsApproval:
                        shoot.client?.requiresTopicsApproval ?? false,
                    },
                    team: {
                      id: shoot.teamId,
                      name: shoot.team?.name || "Unknown Team",
                      color: shoot.team?.color || "#3b82f6",
                    },
                    stages: normalizeShootStages(shoot.shootStages),
                  });
                }
              },
            );

            // Sort team shoots by date
            teamShoots.sort(
              (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
            );
            setUpcomingShoots(teamShoots);
            setIsLoadingShoots(false);

            // Sort past team shoots by date (most recent first)
            pastTeamShoots.sort(
              (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
            );
            setPastShoots(pastTeamShoots);

            // Create calendar events from shoots and add deadline events
            const events: TeamCalendarEvent[] = [];

            // Add shoot events
            shoots.forEach(
              (shoot: {
                id: string;
                title: string;
                date: string;
                shootType: string;
                duration: string;
                timeSlot?: string;
                location?: string;
                contactPerson?: string;
                notes?: string;
                status: string;
                clientId: string;
                teamId: string;
                client?: { name: string };
                team?: { name: string; color: string };
              }) => {
                if (shoot.teamId === teamId && shoot.status !== "cancelled") {
                  events.push({
                    id: shoot.id,
                    title: shoot.title,
                    description: shoot.notes,
                    startDate: shoot.date,
                    endDate: shoot.date,
                    type: "shoot",
                    location: shoot.location,
                    isAllDay: shoot.duration === "full",
                    teamColor: shoot.team?.color || "#3b82f6",
                    shootType: shoot.shootType,
                    project: {
                      id: shoot.clientId,
                      name: shoot.client?.name || "Unknown Client",
                      client: {
                        name: shoot.client?.name || "Unknown Client",
                      },
                    },
                  });
                }
              },
            );

            // Fetch custom deadlines
            const deadlinesResponse = await fetch(
              `/api/deadlines?teamId=${teamId}`,
            );
            if (deadlinesResponse.ok) {
              const deadlinesData = await deadlinesResponse.json();
              if (deadlinesData.success) {
                const customDeadlinesData = deadlinesData.data || [];
                setCustomDeadlines(customDeadlinesData);

                // Add custom deadlines to calendar events
                customDeadlinesData.forEach(
                  (deadline: {
                    id: string;
                    title: string;
                    description?: string;
                    dueDate: string;
                    type: string;
                    priority: string;
                    team?: { color: string };
                    assignedToId?: string;
                    assignedTo?: { name: string };
                    shootId?: string;
                    clientId?: string;
                    shoot?: { title: string; client?: { name: string } };
                    client?: { name: string };
                  }) => {
                    let eventType: TeamCalendarEvent["type"];
                    if (deadline.type === "client_approval_topics") {
                      eventType = "client_topics_approval";
                    } else if (deadline.type === "client_approval_script") {
                      eventType = "client_scripts_approval";
                    } else if (
                      deadline.type.startsWith("topic") ||
                      deadline.type === "topic"
                    ) {
                      eventType = "topic_deadline";
                    } else if (
                      deadline.type.startsWith("script") ||
                      deadline.type === "script"
                    ) {
                      eventType = "script_deadline";
                    } else if (
                      deadline.type.includes("approval") ||
                      deadline.type === "approval"
                    ) {
                      eventType = "approval_deadline";
                    } else if (deadline.type === "editing") {
                      eventType = "edit";
                    } else if (deadline.type === "delivery") {
                      eventType = "delivery_deadline";
                    } else if (deadline.type === "shooting") {
                      eventType = "shoot_deadline";
                    } else {
                      eventType = "topic_deadline";
                    }

                    events.push({
                      id: deadline.id,
                      title: deadline.title,
                      description: deadline.description,
                      startDate: deadline.dueDate,
                      endDate: deadline.dueDate,
                      type: eventType,
                      isAllDay: true,
                      teamColor: deadline.team?.color || "#3b82f6",
                      priority: deadline.priority as "low" | "medium" | "high",
                      assigneeId: deadline.assignedToId,
                      assigneeName: deadline.assignedTo?.name,
                      project: {
                        id: deadline.shootId || deadline.clientId || "unknown",
                        name:
                          deadline.shoot?.title ||
                          deadline.client?.name ||
                          "Unknown",
                        client: {
                          name:
                            deadline.shoot?.client?.name ||
                            deadline.client?.name ||
                            "Unknown",
                        },
                      },
                    });
                  },
                );
              }
            }

            // Sort events by date
            events.sort((a, b) => {
              const dateDiff =
                new Date(a.startDate).getTime() -
                new Date(b.startDate).getTime();
              if (dateDiff !== 0) return dateDiff;
              return a.id.localeCompare(b.id);
            });
            setCalendarEvents(events);
            setIsLoadingCalendar(false);
          } else {
            setIsLoadingShoots(false);
            setIsLoadingCalendar(false);
          }

          // Enrich clients with inventory count and shoots data
          const enrichedClients = teamData.clients
            .filter((client: Client) => !client.isClosed)
            .map((client: Client) => ({
              ...client,
              inventoryVideos: inventoryByClient[client.id] || 0,
              hasScheduledShoots: (shootsByClient[client.id] || 0) > 0,
              scheduledShootsCount: shootsByClient[client.id] || 0,
            }))
            .sort(
              (a: Client, b: Client) =>
                (a.inventoryVideos || 0) - (b.inventoryVideos || 0),
            );

          setClientsWithInventory(enrichedClients);
          setClientPanelRefreshKey((prev) => prev + 1);
          setSelectedClientId((prev) => {
            if (
              prev &&
              enrichedClients.some((client: Client) => client.id === prev)
            ) {
              return prev;
            }
            return enrichedClients.length > 0 ? enrichedClients[0].id : null;
          });
        } else {
          setClientsWithInventory([]);
          setSelectedClientId(null);
          setIsClientDetailOpen(false);
          setClientPanelRefreshKey((prev) => prev + 1);
        }
        setIsLoadingClients(false);
      } else {
        // If team response is not ok, still set loading to false
        setIsLoadingClients(false);
        setIsLoadingShoots(false);
        setIsLoadingCalendar(false);
      }
    } catch (error) {
      logger.error("Error fetching team:", error);
      setIsLoadingClients(false);
      setIsLoadingShoots(false);
      setIsLoadingCalendar(false);
    }
  }, [teamId]);

  useEffect(() => {
    if (teamId) {
      fetchTeamAndAssets();
    }
  }, [teamId, fetchTeamAndAssets]);

  type DeadlinePayload = {
    id: string;
    title: string;
    description?: string;
    dueDate: string;
    type: string;
    priority?: string;
    status?: string;
    team?: { color: string };
    assignedToId?: string;
    assignedTo?: { name: string };
    shootId?: string;
    clientId?: string;
    shoot?: { title: string; client?: { name: string } };
    client?: { name: string };
  };

  // Merge one deadline into calendar state (dedupe by id)
  const mergeDeadlineIntoState = useCallback(
    (deadline: DeadlinePayload) => {
      if (!deadline?.id) return;
      const norm = {
        id: deadline.id,
        title: deadline.title,
        description: deadline.description,
        dueDate:
          typeof deadline.dueDate === "string"
            ? deadline.dueDate
            : (deadline.dueDate as Date) instanceof Date
              ? (deadline.dueDate as Date).toISOString()
              : String(deadline.dueDate ?? ""),
        type: deadline.type,
        priority: deadline.priority ?? "medium",
        status: deadline.status ?? "pending",
      };
      setCustomDeadlines((prev) => {
        const byId = new Map(prev.map((d) => [d.id, d]));
        byId.set(norm.id, norm);
        return Array.from(byId.values()).sort(
          (a, b) =>
            new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
        );
      });
      setCalendarEvents((prev) => {
        const event = deadlineToCalendarEvent({
          ...deadline,
          dueDate: norm.dueDate,
          priority: norm.priority,
        });
        const byId = new Map(prev.map((e) => [e.id, e]));
        byId.set(event.id, event);
        return Array.from(byId.values()).sort((a, b) => {
          const d =
            new Date(a.startDate).getTime() - new Date(b.startDate).getTime();
          if (d !== 0) return d;
          return a.id.localeCompare(b.id);
        });
      });
    },
    [deadlineToCalendarEvent],
  );

  // Optimistic: add temporary deadline (dedupe by id)
  const addOptimisticDeadline = useCallback(
    (deadline: DeadlinePayload) => {
      mergeDeadlineIntoState(deadline);
    },
    [mergeDeadlineIntoState],
  );

  // Optimistic: remove temporary deadline by id
  const removeOptimisticDeadline = useCallback((tempId: string) => {
    setCustomDeadlines((prev) => prev.filter((d) => d.id !== tempId));
    setCalendarEvents((prev) => prev.filter((e) => e.id !== tempId));
  }, []);

  // Optimistic: replace temp with server deadline (dedupe so no duplicates)
  const replaceOptimisticWithServer = useCallback(
    (tempId: string, serverDeadline: DeadlinePayload) => {
      if (!serverDeadline?.id) return;
      setCustomDeadlines((prev) => {
        const byId = new Map(
          prev.filter((d) => d.id !== tempId).map((d) => [d.id, d]),
        );
        const norm = {
          id: serverDeadline.id,
          title: serverDeadline.title,
          description: serverDeadline.description,
          dueDate:
            typeof serverDeadline.dueDate === "string"
              ? serverDeadline.dueDate
              : (serverDeadline.dueDate as Date) instanceof Date
                ? (serverDeadline.dueDate as Date).toISOString()
                : String(serverDeadline.dueDate ?? ""),
          type: serverDeadline.type,
          priority: serverDeadline.priority ?? "medium",
          status: serverDeadline.status ?? "pending",
        };
        byId.set(norm.id, norm);
        return Array.from(byId.values()).sort(
          (a, b) =>
            new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
        );
      });
      setCalendarEvents((prev) => {
        const withoutTemp = prev.filter((e) => e.id !== tempId);
        const event = deadlineToCalendarEvent({
          ...serverDeadline,
          dueDate:
            typeof serverDeadline.dueDate === "string"
              ? serverDeadline.dueDate
              : (serverDeadline.dueDate as Date) instanceof Date
                ? (serverDeadline.dueDate as Date).toISOString()
                : String(serverDeadline.dueDate ?? ""),
          priority: serverDeadline.priority ?? "medium",
        });
        const byId = new Map(withoutTemp.map((e) => [e.id, e]));
        byId.set(event.id, event);
        return Array.from(byId.values()).sort((a, b) => {
          const d =
            new Date(a.startDate).getTime() - new Date(b.startDate).getTime();
          if (d !== 0) return d;
          return a.id.localeCompare(b.id);
        });
      });
    },
    [deadlineToCalendarEvent],
  );

  // Merge new deadline (optimistic replace or direct add); always deduped by id
  const handleDeadlineCreated = useCallback(
    (serverDeadline: DeadlinePayload | undefined, tempId?: string) => {
      if (!serverDeadline?.id) {
        if (tempId) removeOptimisticDeadline(tempId);
        return;
      }
      if (tempId) {
        replaceOptimisticWithServer(tempId, serverDeadline);
      } else {
        mergeDeadlineIntoState(serverDeadline);
      }
    },
    [
      mergeDeadlineIntoState,
      removeOptimisticDeadline,
      replaceOptimisticWithServer,
    ],
  );

  // Merge updated/deleted deadline into state without full calendar refresh
  const handleDeadlineUpdate = useCallback(
    (
      updatedDeadline?: {
        id: string;
        title: string;
        description?: string;
        dueDate: string;
        type: string;
        priority?: string;
        status?: string;
        team?: { color: string };
        assignedToId?: string;
        assignedTo?: { name: string };
        shootId?: string;
        clientId?: string;
        shoot?: { title: string; client?: { name: string } };
        client?: { name: string };
      },
      deletedId?: string,
    ) => {
      if (deletedId) {
        setCustomDeadlines((prev) => prev.filter((d) => d.id !== deletedId));
        setCalendarEvents((prev) => prev.filter((e) => e.id !== deletedId));
        return;
      }
      if (updatedDeadline?.id) {
        const norm = {
          id: updatedDeadline.id,
          title: updatedDeadline.title,
          description: updatedDeadline.description,
          dueDate:
            typeof updatedDeadline.dueDate === "string"
              ? updatedDeadline.dueDate
              : (updatedDeadline.dueDate as Date) instanceof Date
                ? (updatedDeadline.dueDate as Date).toISOString()
                : String(updatedDeadline.dueDate ?? ""),
          type: updatedDeadline.type,
          priority: updatedDeadline.priority ?? "medium",
          status: updatedDeadline.status ?? "pending",
        };
        setCustomDeadlines((prev) => {
          const byId = new Map(prev.map((d) => [d.id, d]));
          byId.set(norm.id, norm);
          return Array.from(byId.values()).sort(
            (a, b) =>
              new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
          );
        });
        setCalendarEvents((prev) => {
          const event = deadlineToCalendarEvent({
            ...updatedDeadline,
            dueDate: norm.dueDate,
            priority: norm.priority,
          });
          const byId = new Map(prev.map((e) => [e.id, e]));
          byId.set(event.id, event);
          return Array.from(byId.values()).sort((a, b) => {
            const d =
              new Date(a.startDate).getTime() -
              new Date(b.startDate).getTime();
            if (d !== 0) return d;
            return a.id.localeCompare(b.id);
          });
        });
        return;
      }
      // Rollback / no payload: refetch only deadlines and merge into calendar (no loading skeleton)
      fetch(`/api/deadlines?teamId=${teamId}`)
        .then((res) => res.json())
        .then((result) => {
          if (result?.success && Array.isArray(result.data)) {
            const list = result.data
              .map((d: any) => ({
                id: d.id,
                title: d.title,
                description: d.description,
                dueDate:
                  typeof d.dueDate === "string"
                    ? d.dueDate
                    : d.dueDate?.toISOString?.() ?? String(d.dueDate ?? ""),
                type: d.type,
                priority: d.priority ?? "medium",
                status: d.status ?? "pending",
              }))
              .sort(
                (a: { dueDate: string }, b: { dueDate: string }) =>
                  new Date(a.dueDate).getTime() -
                  new Date(b.dueDate).getTime(),
              );
            setCustomDeadlines(list);
            setCalendarEvents((prev) => {
              const deadlineEvents = result.data.map((d: any) =>
                deadlineToCalendarEvent({
                  ...d,
                  dueDate:
                    typeof d.dueDate === "string"
                      ? d.dueDate
                      : d.dueDate?.toISOString?.() ?? String(d.dueDate ?? ""),
                }),
              );
              const shootEvents = prev.filter((e) =>
                allShootsForDeadlines.some((s) => s.id === e.id),
              );
              const byId = new Map(shootEvents.map((e) => [e.id, e]));
              deadlineEvents.forEach((e: TeamCalendarEvent) =>
                byId.set(e.id, e),
              );
              return Array.from(byId.values()).sort((a, b) => {
                const d =
                  new Date(a.startDate).getTime() -
                  new Date(b.startDate).getTime();
                if (d !== 0) return d;
                return a.id.localeCompare(b.id);
              });
            });
          }
        })
        .catch(() => {});
    },
    [teamId, deadlineToCalendarEvent, allShootsForDeadlines],
  );

  // Paginated upcoming shoots
  const paginatedUpcomingShoots = useMemo(() => {
    const start = (upcomingShootsPage - 1) * itemsPerPage;
    const end = start + itemsPerPage;
    return upcomingShoots.slice(start, end);
  }, [upcomingShoots, upcomingShootsPage]);

  const upcomingShootsTotalPages = Math.ceil(
    upcomingShoots.length / itemsPerPage,
  );

  const handleClientCardClick = (clientId: string) => {
    setSelectedClientId(clientId);
    setIsClientDetailOpen(true);
  };

  // Scroll to top of inline client section when a client is selected
  useEffect(() => {
    if (selectedClientId && isClientDetailOpen && clientPanelRef.current) {
      const el = clientPanelRef.current;
      setTimeout(() => {
        scrollElementToTopOfScrollParent(el, { behavior: "smooth" });
      }, 100);
    }
  }, [selectedClientId, isClientDetailOpen]);

  const handleClientDetailClose = () => {
    setIsClientDetailOpen(false);
  };

  const showClientDetailView = isClientDetailOpen && Boolean(selectedClientId);
  const totalInventory = clientsWithInventory.reduce(
    (sum, client) => sum + (client.inventoryVideos || 0),
    0,
  );

  return (
    <div className="space-y-6">
      {/* Team Header */}
      <TeamHeader team={team} />

      {/* Stats Cards */}
      <TeamStatsCards
        memberCount={team.members?.length || 0}
        clientCount={team.clients?.length || 0}
        totalInventory={totalInventory}
      />

      {showClientDetailView ? (
        <section ref={clientPanelRef} className="space-y-6">
          <div className="flex items-center justify-between">
            <Button
              variant="outline"
              onClick={handleClientDetailClose}
              className="flex items-center gap-2"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to team overview
            </Button>
            {selectedClientId && (
              <Badge variant="secondary">
                {clientsWithInventory.find(
                  (client) => client.id === selectedClientId,
                )?.name ?? "Client Details"}
              </Badge>
            )}
          </div>

          <ClientInlinePanel
            clientId={selectedClientId as string}
            onClose={handleClientDetailClose}
            refreshKey={clientPanelRefreshKey}
          />
        </section>
      ) : (
        <>
          {/* Client Inventory Cards */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white">
                Client Inventory
              </h2>
            </div>

            {isLoadingClients ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {Array.from({ length: 4 }).map((_, index) => (
                  <Card key={`skeleton-${index}`}>
                    <CardHeader className="pb-3">
                      <div className="flex items-start gap-3">
                        <Skeleton className="h-10 w-10 rounded-full" />
                        <div className="flex-1 space-y-2">
                          <Skeleton className="h-4 w-24" />
                          <Skeleton className="h-3 w-32" />
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="flex items-center justify-between gap-3">
                        <Skeleton className="h-4 w-16" />
                        <Skeleton className="h-6 w-12" />
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : clientsWithInventory && clientsWithInventory.length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {clientsWithInventory.map((client) => {
                  const isSelected = selectedClientId === client.id;
                  return (
                    <Card
                      key={client.id}
                      className={`hover:shadow-lg transition-shadow cursor-pointer relative overflow-hidden ${
                        isSelected ? "ring-2 ring-primary" : ""
                      }`}
                      onClick={() => handleClientCardClick(client.id)}
                    >
                      <CardHeader className="pb-3 relative pr-10">
                        <div className="flex items-start gap-3">
                          <Avatar className="h-10 w-10 flex-shrink-0">
                            <AvatarFallback className="bg-primary text-primary-foreground">
                              {client.name?.charAt(0).toUpperCase() ||
                                client.email?.charAt(0).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex-1 min-w-0 pr-2">
                            <CardTitle className="text-sm sm:text-base font-semibold break-words leading-tight">
                              {client.name}
                            </CardTitle>
                            {client.company && (
                              <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 break-words leading-tight mt-1">
                                {client.company}
                              </p>
                            )}
                          </div>
                          {client.hasScheduledShoots && (
                            <VideoIcon className="h-4 w-4 text-gray-500 flex-shrink-0 absolute top-4 right-4" />
                          )}
                        </div>
                      </CardHeader>
                      <CardContent>
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <Video className="h-5 w-5 text-primary" />
                            <span className="text-sm font-medium text-gray-700">
                              Videos
                            </span>
                          </div>
                          <Badge
                            variant="secondary"
                            className="text-lg font-semibold text-gray-900 bg-neutral-200/80 px-3 py-1"
                          >
                            {client.inventoryVideos || 0}
                          </Badge>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            ) : (
              <Card>
                <CardContent className="text-center py-12">
                  <Package className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                  <p className="text-gray-500">
                    No clients assigned to this team yet
                  </p>
                </CardContent>
              </Card>
            )}
          </div>

          {/* Upcoming Shoots Section */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl font-bold text-gray-900">
                Upcoming Shoots
              </h2>
            </div>

            {isLoadingShoots ? (
              <Card className="py-0">
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead className="bg-muted/50">
                        <tr>
                          <th className="text-left p-4 font-medium">
                            Shoot Details
                          </th>
                          <th className="text-left p-4 font-medium">
                            Date & Time
                          </th>
                          <th className="text-left p-4 font-medium">Client</th>
                          <th className="text-left p-4 font-medium">
                            Videographer
                          </th>
                          <th className="text-left p-4 font-medium">
                            Location
                          </th>
                          <th className="text-left p-4 font-medium">Status</th>
                          <th className="text-left p-4 font-medium">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {Array.from({ length: 3 }).map((_, index) => (
                          <tr
                            key={`skeleton-shoot-${index}`}
                            className="border-b"
                          >
                            <td className="p-4">
                              <div className="flex items-center gap-2">
                                <Skeleton className="h-4 w-4" />
                                <Skeleton className="h-4 w-32" />
                              </div>
                            </td>
                            <td className="p-4">
                              <div className="space-y-2">
                                <Skeleton className="h-4 w-24" />
                                <Skeleton className="h-3 w-20" />
                              </div>
                            </td>
                            <td className="p-4">
                              <Skeleton className="h-4 w-28" />
                            </td>
                            <td className="p-4">
                              <Skeleton className="h-4 w-20" />
                            </td>
                            <td className="p-4">
                              <Skeleton className="h-4 w-24" />
                            </td>
                            <td className="p-4">
                              <Skeleton className="h-6 w-20" />
                            </td>
                            <td className="p-4">
                              <Skeleton className="h-8 w-24" />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            ) : upcomingShoots.length > 0 ? (
              <>
                <Card className="py-0">
                  <CardContent className="p-0">
                    <div className="overflow-x-auto">
                      <table className="w-full">
                        <thead className="bg-muted/50">
                          <tr>
                            <th className="text-left p-4 font-medium">
                              Shoot Details
                            </th>
                            <th className="text-left p-4 font-medium">
                              Date & Time
                            </th>
                            <th className="text-left p-4 font-medium">
                              Client
                            </th>
                            <th className="text-left p-4 font-medium">
                              Videographer
                            </th>
                            <th className="text-left p-4 font-medium">
                              Location
                            </th>
                            <th className="text-left p-4 font-medium">
                              Status
                            </th>
                            <th className="text-left p-4 font-medium">
                              Actions
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {paginatedUpcomingShoots.map((shoot) => (
                            <tr
                              key={shoot.id}
                              className="border-b hover:bg-muted/30 transition-colors cursor-pointer"
                              onClick={() => {
                                setSelectedShoot(shoot);
                                setShowKanbanDrawer(true);
                              }}
                            >
                              <td className="p-4">
                                <div className="space-y-1">
                                  <div className="flex items-center gap-2">
                                    <Video className="h-[18px] w-[18px]" />
                                    <h4 className="font-semibold">
                                      {shoot.title}
                                    </h4>
                                  </div>
                                </div>
                              </td>
                              <td className="p-4">
                                <div className="space-y-1">
                                  <div className="flex items-center gap-2 text-sm">
                                    <Calendar className="h-4 w-4 text-muted-foreground" />
                                    <span>
                                      {new Date(shoot.date).toLocaleDateString(
                                        "en-US",
                                        {
                                          weekday: "short",
                                          month: "short",
                                          day: "numeric",
                                        },
                                      )}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                    <Clock className="h-4 w-4" />
                                    <span>
                                      {shoot.duration === "full"
                                        ? "All Day"
                                        : shoot.timeSlot === "forenoon"
                                          ? "Morning"
                                          : shoot.timeSlot === "afternoon"
                                            ? "Afternoon"
                                            : "TBD"}
                                    </span>
                                  </div>
                                </div>
                              </td>
                              <td className="p-4">
                                <div className="space-y-1">
                                  <p className="font-medium">
                                    {shoot.client.name}
                                  </p>
                                  {shoot.contactPerson && (
                                    <p className="text-sm text-muted-foreground">
                                      Contact: {shoot.contactPerson}
                                    </p>
                                  )}
                                </div>
                              </td>
                              <td className="p-4">
                                <div className="text-sm">
                                  {shoot.videographerTeam ? (
                                    <span className="font-medium">
                                      {shoot.videographerTeam}
                                    </span>
                                  ) : (
                                    <span className="text-muted-foreground">
                                      TBD
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="p-4">
                                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                                  <MapPin className="h-4 w-4" />
                                  <span>{shoot.location || "TBD"}</span>
                                </div>
                              </td>
                              <td className="p-4">
                                {(() => {
                                  const getEffectiveStatus = (
                                    shoot: ShootDetails,
                                  ): string => {
                                    if (
                                      shoot.status &&
                                      [
                                        "completed",
                                        "cancelled",
                                        "postponed",
                                      ].includes(shoot.status)
                                    ) {
                                      return shoot.status;
                                    }

                                    const today = new Date();
                                    today.setHours(0, 0, 0, 0);
                                    const shootDate = new Date(shoot.date);
                                    shootDate.setHours(0, 0, 0, 0);

                                    if (
                                      shootDate < today &&
                                      (shoot.status === "scheduled" ||
                                        !shoot.status)
                                    ) {
                                      return "missed";
                                    }

                                    return shoot.status || "scheduled";
                                  };

                                  const effectiveStatus =
                                    getEffectiveStatus(shoot);
                                  const getStatusColor = (status: string) => {
                                    switch (status) {
                                      case "scheduled":
                                        return "bg-blue-100 text-blue-800";
                                      case "completed":
                                        return "bg-green-100 text-green-800";
                                      case "cancelled":
                                        return "bg-red-100 text-red-800";
                                      case "postponed":
                                        return "bg-yellow-100 text-yellow-800";
                                      case "missed":
                                        return "bg-orange-100 text-orange-800";
                                      default:
                                        return "bg-gray-100 text-gray-800";
                                    }
                                  };

                                  return (
                                    <Badge
                                      variant="secondary"
                                      className={getStatusColor(
                                        effectiveStatus,
                                      )}
                                    >
                                      {effectiveStatus}
                                    </Badge>
                                  );
                                })()}
                              </td>
                              <td className="p-4">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedShoot(shoot);
                                    setShowKanbanDrawer(true);
                                  }}
                                >
                                  Manage Topics
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </CardContent>
                </Card>

                {/* Pagination for Upcoming Shoots */}
                {upcomingShoots.length > itemsPerPage && (
                  <div className="flex items-center justify-between mt-4">
                    <div className="text-sm text-muted-foreground">
                      Showing {(upcomingShootsPage - 1) * itemsPerPage + 1} to{" "}
                      {Math.min(
                        upcomingShootsPage * itemsPerPage,
                        upcomingShoots.length,
                      )}{" "}
                      of {upcomingShoots.length} shoots
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setUpcomingShootsPage((p) => Math.max(1, p - 1))
                        }
                        disabled={upcomingShootsPage === 1}
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </Button>
                      <div className="flex items-center gap-1">
                        {Array.from(
                          { length: upcomingShootsTotalPages },
                          (_, i) => i + 1,
                        ).map((page) => (
                          <Button
                            key={page}
                            variant={
                              upcomingShootsPage === page
                                ? "default"
                                : "outline"
                            }
                            size="sm"
                            onClick={() => setUpcomingShootsPage(page)}
                            className="w-8 h-8 p-0"
                          >
                            {page}
                          </Button>
                        ))}
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setUpcomingShootsPage((p) =>
                            Math.min(upcomingShootsTotalPages, p + 1),
                          )
                        }
                        disabled={
                          upcomingShootsPage === upcomingShootsTotalPages
                        }
                      >
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                )}
              </>
            ) : (
              <Card>
                <CardContent className="text-center py-12">
                  <Calendar className="h-12 w-12 text-gray-400 mx-auto mb-4" />
                  <p className="text-gray-500">
                    No upcoming shoots scheduled for this team
                  </p>
                </CardContent>
              </Card>
            )}
          </div>

          {/* Team Calendar Section */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-bold text-gray-900">
                  Team Calendar
                </h2>
              </div>
              {canMarkDeadlines && (
                <Button
                  onClick={() => setShowMarkDatesSheet(true)}
                  size="lg"
                  className="gap-2"
                >
                  <Calendar className="h-4 w-4" />
                  Add Deadlines
                </Button>
              )}
            </div>

            {isLoadingCalendar ? (
              <Card>
                <CardContent className="p-6">
                  <div className="space-y-4">
                    <Skeleton className="h-8 w-full" />
                    <div className="grid grid-cols-7 gap-2">
                      {Array.from({ length: 35 }).map((_, index) => (
                        <Skeleton
                          key={`skeleton-calendar-${index}`}
                          className="h-20 w-full"
                        />
                      ))}
                    </div>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <Card>
                <CardContent>
                  <CalendarView
                    events={calendarEvents}
                    onEventClick={(event) => {
                      const originalEvent = calendarEvents.find(
                        (e) => e.id === event.id,
                      );
                      if (originalEvent?.type === "shoot") {
                        const shoot = upcomingShoots.find(
                          (s) => s.id === event.id,
                        );
                        if (shoot) {
                          setSelectedShoot(shoot);
                          setShowKanbanDrawer(true);
                        }
                      } else {
                        console.log("Deadline clicked:", originalEvent);
                      }
                    }}
                    onDateClick={(date) => {
                      setSelectedDate(date);
                      setShowDateDetails(true);
                      if (canPerformActions) {
                        setPreSelectedDate(date);
                      }
                    }}
                    onEditEvent={
                      canPerformActions
                        ? (event) => {
                            console.log("Edit event:", event);
                          }
                        : undefined
                    }
                    onDeleteEvent={
                      canPerformActions
                        ? (event) => {
                            console.log("Delete event:", event);
                          }
                        : undefined
                    }
                  />
                </CardContent>
              </Card>
            )}
          </div>

          {/* Weekly Team Tasks */}
          <TeamWeeklyTodos
            teamId={teamId}
            teamMembers={team?.members || []}
            shoots={allShootsForDeadlines}
          />

          {/* Activity Logs Section */}
          <TeamLogsSection teamId={teamId} />
        </>
      )}

      {/* Shoot Kanban Drawer */}
      <ShootKanbanDrawer
        open={showKanbanDrawer}
        onOpenChange={setShowKanbanDrawer}
        shoot={selectedShoot}
        teamId={teamId}
        onInventoryUpdated={fetchTeamAndAssets}
        canPerformActions={canPerformActions}
      />

      {/* Mark Dates Sheet */}
      <MarkDatesSheet
        open={showMarkDatesSheet}
        onOpenChange={setShowMarkDatesSheet}
        shoots={allShootsForDeadlines}
        teamId={teamId}
        onOptimisticDeadlineAdd={addOptimisticDeadline}
        onDeadlineCreateError={removeOptimisticDeadline}
        onDeadlineCreated={(serverDeadline, tempId) => {
          handleDeadlineCreated(serverDeadline, tempId);
        }}
        preSelectedDate={preSelectedDate}
        canPerformActions={canPerformActions}
      />

      {/* Date Details Dialog */}
      <DateDetailsDialog
        open={showDateDetails}
        onOpenChange={setShowDateDetails}
        date={selectedDate}
        deadlines={customDeadlines}
        shoots={allShootsForDeadlines}
        onDeadlineUpdate={(updatedDeadline, deletedId) => {
          handleDeadlineUpdate(updatedDeadline, deletedId);
        }}
        onMarkDate={
          canMarkDeadlines && canPerformActions
            ? (date) => {
                setPreSelectedDate(date);
                setShowMarkDatesSheet(true);
              }
            : undefined
        }
        canPerformActions={canPerformActions}
      />
    </div>
  );
}
