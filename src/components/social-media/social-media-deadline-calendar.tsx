"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useSession } from "next-auth/react";
import { UserRole } from "@prisma/client";
import {
  CalendarView,
  CalendarEvent,
} from "@/components/calendar/calendar-view";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Calendar } from "lucide-react";
import { useDeadlinesStream } from "@/contexts/deadlines-stream-context";
import { SocialMediaDateDetailsSheet } from "./social-media-date-details-sheet";
import { getUserDisplayColor } from "@/lib/utils/user-colors";
import { devLog, logger } from "@/lib/logger";
import { useAblyChannels } from "@/contexts/ably-provider";

interface Deadline {
  id: string;
  title: string;
  description?: string;
  dueDate: string;
  type: string;
  status: string;
  clientId?: string;
  client?: {
    id: string;
    name: string;
  };
  assignedToId?: string;
  assignedTo?: {
    id: string;
    name: string;
    email: string;
  };
  createdBy?: {
    id: string;
    name: string;
    email: string;
  };
}

/** Normalize raw deadline from API/SSE to Deadline type (preserves createdBy for colors) */
function normalizeDeadline(raw: any): Deadline {
  const dueDate =
    typeof raw.dueDate === "string"
      ? raw.dueDate
      : raw.dueDate instanceof Date
        ? raw.dueDate.toISOString()
        : raw.dueDate
          ? String(raw.dueDate)
          : "";
  const assignedToData = raw.assignedTo;
  const createdByData = raw.createdBy;
  return {
    id: raw.id,
    title: raw.title ?? "",
    description: raw.description,
    dueDate,
    type: raw.type ?? "custom",
    status: raw.status ?? "pending",
    clientId: raw.clientId,
    assignedToId: raw.assignedToId ?? undefined,
    assignedTo:
      assignedToData &&
      typeof assignedToData === "object" &&
      assignedToData !== null
        ? {
            id: assignedToData.id ?? (assignedToData as any).id,
            name: assignedToData.name ?? (assignedToData as any).name ?? "",
            email: assignedToData.email ?? (assignedToData as any).email ?? "",
          }
        : undefined,
    createdBy:
      createdByData &&
      typeof createdByData === "object" &&
      createdByData !== null
        ? {
            id: createdByData.id ?? (createdByData as any).id,
            name: createdByData.name ?? (createdByData as any).name ?? "",
            email: createdByData.email ?? (createdByData as any).email ?? "",
          }
        : undefined,
    client: raw.client
      ? { id: raw.client.id, name: raw.client.name ?? "" }
      : undefined,
  };
}

interface SocialMediaDeadlineCalendarProps {
  teamId: string;
  additionalTeamIds?: string[]; // Additional team IDs to fetch deadlines from
  managerId?: string;
  showAllClients?: boolean;
  canPerformActions?: boolean;
  /** Only SMM team members can edit deadlines or mark Completed; when false, show "Does not have correct permissions" */
  canEditAndCompleteDeadlines?: boolean;
  /** Only SMM (and Directors/PMs) can edit deadline title/details; designers see menu but not Edit */
  canEditDeadline?: boolean;
  onDeadlineCreated?: (deadline: Deadline) => void; // Callback when a new deadline is created
  onInitialDataReceived?: (deadlineIds: string[]) => void; // Callback when initial data is received
  designingTeamId?: string; // Team ID for the designing team (for designer assignment)
  /** When provided (e.g. on Designing team), parent can sync calendar month with right-side deadlines list */
  onMonthChange?: (month: Date) => void;
}

export function SocialMediaDeadlineCalendar({
  teamId,
  additionalTeamIds = [],
  managerId,
  showAllClients = false,
  canPerformActions = true,
  canEditAndCompleteDeadlines = false,
  canEditDeadline = false,
  onDeadlineCreated,
  onInitialDataReceived,
  designingTeamId,
  onMonthChange,
}: SocialMediaDeadlineCalendarProps) {
  const { data: session } = useSession();
  const sharedStream = useDeadlinesStream();
  const currentUserId = session?.user?.id;
  const userRole = session?.user?.role as UserRole | undefined;
  const isDirectorOrPM =
    userRole === UserRole.DIRECTOR || userRole === UserRole.PROJECT_MANAGER;
  const [deadlines, setDeadlines] = useState<Deadline[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [showDateDetails, setShowDateDetails] = useState(false);
  const [preSelectedDate, setPreSelectedDate] = useState<Date | undefined>();

  // When using shared stream (Designing team), use its data; otherwise use local state
  const effectiveDeadlines = sharedStream ? sharedStream.deadlines : deadlines;
  const effectiveLoading = sharedStream ? sharedStream.loading : loading;

  // Store teamIds in ref to avoid dependency issues
  const teamIdsRef = useRef<string[]>([]);
  const previousTeamIdsRef = useRef<string>("");

  // Fetch deadlines function (used when not using shared stream) - returns list for onInitialDataReceived
  const fetchDeadlines = useCallback(async (): Promise<Deadline[]> => {
    const allTeamIds = teamIdsRef.current;
    if (allTeamIds.length === 0) {
      setLoading(false);
      return [];
    }

    try {
      const deadlinePromises = allTeamIds.map((tid) =>
        fetch(`/api/deadlines?teamId=${tid}`).then((res) => res.json()),
      );

      const results = await Promise.all(deadlinePromises);
      const allDeadlines: Deadline[] = [];
      const seenIds = new Set<string>();

      results.forEach((result) => {
        if (result.success && result.data) {
          result.data.forEach((deadline: any) => {
            if (!seenIds.has(deadline.id)) {
              seenIds.add(deadline.id);
              const formattedDeadline: Deadline = {
                id: deadline.id,
                title: deadline.title,
                description: deadline.description,
                dueDate:
                  typeof deadline.dueDate === "string"
                    ? deadline.dueDate
                    : deadline.dueDate instanceof Date
                      ? deadline.dueDate.toISOString()
                      : String(deadline.dueDate ?? ""),
                type: deadline.type,
                status: deadline.status,
                clientId: deadline.clientId,
                assignedToId: deadline.assignedToId,
                assignedTo: deadline.assignedTo
                  ? {
                      id: deadline.assignedTo.id,
                      name: deadline.assignedTo.name,
                      email: deadline.assignedTo.email,
                    }
                  : undefined,
                createdBy: deadline.createdBy
                  ? {
                      id: deadline.createdBy.id,
                      name: deadline.createdBy.name ?? "",
                      email: deadline.createdBy.email ?? "",
                    }
                  : undefined,
                client: deadline.client
                  ? {
                      id: deadline.client.id,
                      name: deadline.client.name,
                    }
                  : undefined,
              };
              allDeadlines.push(formattedDeadline);
            }
          });
        }
      });

      allDeadlines.sort(
        (a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
      );

      setDeadlines(allDeadlines);
      setLoading(false);
      return allDeadlines;
    } catch (error) {
      logger.error("Failed to fetch deadlines:", error);
      setLoading(false);
      return [];
    }
  }, []);

  // Memoize teamIds to prevent unnecessary re-renders
  const currentTeamIds = useMemo(() => {
    return [teamId, ...(additionalTeamIds || [])]
      .filter(Boolean)
      .sort()
      .join(",");
  }, [teamId, additionalTeamIds]);

  // When not using shared stream: initial fetch only; Ably updates merge into state (no full refetch).
  useEffect(() => {
    if (sharedStream) return;
    const allTeamIds = currentTeamIds.split(",").filter(Boolean);
    teamIdsRef.current = allTeamIds;
    previousTeamIdsRef.current = currentTeamIds;
    if (allTeamIds.length === 0) {
      setLoading(false);
      return;
    }
    setLoading(true);
    fetchDeadlines().then((list) => {
      if (list?.length && onInitialDataReceived) {
        onInitialDataReceived(list.map((d) => d.id));
      }
    });
  }, [currentTeamIds, sharedStream, fetchDeadlines, onInitialDataReceived]);

  const deadlineChannels = useMemo(() => {
    if (sharedStream) return [];
    const ids = currentTeamIds.split(",").filter(Boolean);
    if (ids.length === 0) return [];
    const ch = [
      "deadlines:created",
      "deadlines:updated",
      "deadlines:deleted",
      "deadlines:status-changed",
      ...ids.map((id) => `deadlines:team:${id}`),
    ];
    return ch;
  }, [sharedStream, currentTeamIds]);

  const handleAblyDeadlineMessage = useCallback(
    (data: { deadline?: any; deadlineId?: string; action?: string }) => {
      if (sharedStream) return;
      const action = data.action;
      const raw = data.deadline;

      if (action === "deleted") {
        const id = data.deadlineId || raw?.id;
        if (id) setDeadlines((prev) => prev.filter((d) => d.id !== id));
        return;
      }

      if (!raw?.id) return;
      const normalized = normalizeDeadline(raw);

      if (action === "created") {
        setDeadlines((prev) => {
          const serverDay = new Date(normalized.dueDate).toDateString();
          const withoutTempForSameDay = prev.filter((d) => {
            if (String(d.id || "").startsWith("temp-")) {
              const dDay = new Date(d.dueDate).toDateString();
              return dDay !== serverDay;
            }
            return true;
          });
          const exists = withoutTempForSameDay.some(
            (d) => d.id === normalized.id,
          );
          const next = exists
            ? withoutTempForSameDay.map((d) =>
                d.id === normalized.id ? normalized : d,
              )
            : [...withoutTempForSameDay, normalized];
          const byId = new Map<string, Deadline>();
          next.forEach((d) => byId.set(d.id, d));
          return Array.from(byId.values()).sort(
            (a, b) =>
              new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
          );
        });
        onDeadlineCreated?.(normalized);
        return;
      }

      if (action === "updated" || action === "status-changed") {
        setDeadlines((prev) => {
          const next = prev.some((d) => d.id === normalized.id)
            ? prev.map((d) => (d.id === normalized.id ? normalized : d))
            : [...prev, normalized];
          const byId = new Map<string, Deadline>();
          next.forEach((d) => byId.set(d.id, d));
          return Array.from(byId.values()).sort(
            (a, b) =>
              new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
          );
        });
      }
    },
    [sharedStream, onDeadlineCreated],
  );

  useAblyChannels(deadlineChannels, handleAblyDeadlineMessage);

  // Convert deadlines to calendar events
  const calendarEvents = useMemo<CalendarEvent[]>(() => {
    const events = effectiveDeadlines.map((deadline) => {
      // Extract assignee name from assignedTo object
      // Handle both object format and potential string format from SSE
      const assigneeName =
        deadline.assignedTo?.name ||
        (typeof deadline.assignedTo === "object" && deadline.assignedTo !== null
          ? (deadline.assignedTo as any).name
          : undefined);

      // Convert dueDate to ISO string format
      // Handle both string and Date types (Date can come from API responses)
      let startDateStr: string;
      let endDateStr: string;

      const dueDateValue = deadline.dueDate as string | Date;

      if (typeof dueDateValue === "string") {
        startDateStr = dueDateValue;
        endDateStr = dueDateValue;
      } else if (dueDateValue instanceof Date) {
        startDateStr = dueDateValue.toISOString();
        endDateStr = dueDateValue.toISOString();
      } else {
        startDateStr = String(dueDateValue);
        endDateStr = String(dueDateValue);
      }

      const event = {
        id: deadline.id,
        title: deadline.title,
        description: deadline.description,
        startDate: startDateStr,
        endDate: endDateStr,
        type: "deadline" as const,
        isAllDay: true,
        // Use creator-based color so different team members' deadlines are visually distinct
        teamColor: getUserDisplayColor(deadline.createdBy as any),
        project: deadline.client
          ? {
              id: deadline.client.id,
              name: deadline.client.name,
            }
          : undefined,
        assigneeId: deadline.assignedToId,
        assigneeName: assigneeName,
      };

      return event;
    });

    return events;
  }, [effectiveDeadlines]);

  const handleDateClick = (date: Date) => {
    setSelectedDate(date);
    setShowDateDetails(true);
    if (canPerformActions) {
      setPreSelectedDate(date);
    }
  };

  // Optimistic helpers when not using shared stream (dedupe by id to avoid duplicates)
  const addOptimisticDeadlineLocal = useCallback((deadline: Deadline) => {
    setDeadlines((prev) => {
      const byId = new Map(prev.map((d) => [d.id, d]));
      byId.set(deadline.id, deadline);
      return Array.from(byId.values()).sort(
        (a, b) =>
          new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
      );
    });
  }, []);
  const removeOptimisticDeadlineLocal = useCallback((tempId: string) => {
    setDeadlines((prev) => prev.filter((d) => d.id !== tempId));
  }, []);
  const replaceOptimisticWithServerLocal = useCallback(
    (tempId: string, serverDeadline: any) => {
      if (!serverDeadline?.id) return;
      const normalized = normalizeDeadline(serverDeadline);
      setDeadlines((prev) => {
        const mapped = prev.map((d) => (d.id === tempId ? normalized : d));
        const byId = new Map<string, Deadline>();
        mapped.forEach((d) => byId.set(d.id, d));
        return Array.from(byId.values()).sort(
          (a, b) =>
            new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
        );
      });
    },
    [],
  );

  const handleDeadlineCreated = useCallback(
    (serverDeadline?: any, tempId?: string) => {
      if (tempId && serverDeadline) {
        if (sharedStream?.replaceOptimisticWithServer) {
          sharedStream.replaceOptimisticWithServer(
            tempId,
            normalizeDeadline(serverDeadline),
          );
        } else {
          replaceOptimisticWithServerLocal(tempId, serverDeadline);
        }
      }
    },
    [sharedStream, replaceOptimisticWithServerLocal],
  );

  const handleDeadlineUpdate = useCallback(
    (updatedDeadline?: any) => {
      if (sharedStream) return; // Shared stream receives updates via SSE
      if (updatedDeadline?.id) {
        const normalized = normalizeDeadline(updatedDeadline);
        setDeadlines((prev) => {
          const without = prev.filter((d) => d.id !== normalized.id);
          const next = [...without, normalized].sort(
            (a, b) =>
              new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime(),
          );
          return next;
        });
      } else {
        fetchDeadlines();
      }
    },
    [fetchDeadlines, sharedStream],
  );

  if (effectiveLoading) {
    return (
      <Card>
        <CardContent className={designingTeamId ? "px-6" : "p-6"}>
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto mb-4"></div>
            <p className="text-sm text-muted-foreground">Loading calendar...</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <Card>
        <CardContent className={designingTeamId ? "px-6" : "p-6"}>
          <CalendarView
            events={calendarEvents}
            onEventClick={(event) => {
              // Find the deadline and open date details
              const deadline = effectiveDeadlines.find(
                (d) => d.id === event.id,
              );
              if (deadline) {
                const deadlineDate = new Date(deadline.dueDate);
                setSelectedDate(deadlineDate);
                setShowDateDetails(true);
              }
            }}
            onDateClick={handleDateClick}
            onMonthChange={onMonthChange}
          />
        </CardContent>
      </Card>

      {/* Date Details Sheet */}
      <SocialMediaDateDetailsSheet
        open={showDateDetails}
        onOpenChange={setShowDateDetails}
        date={selectedDate}
        deadlines={effectiveDeadlines}
        teamId={teamId}
        managerId={managerId}
        showAllClients={showAllClients}
        onDeadlineCreated={handleDeadlineCreated}
        onOptimisticDeadlineAdd={
          sharedStream?.addOptimisticDeadline ?? addOptimisticDeadlineLocal
        }
        onDeadlineCreateError={
          sharedStream?.removeOptimisticDeadline ??
          removeOptimisticDeadlineLocal
        }
        onDeadlineUpdate={handleDeadlineUpdate}
        preSelectedDate={preSelectedDate}
        canPerformActions={canPerformActions}
        canEditAndCompleteDeadlines={canEditAndCompleteDeadlines}
        canEditDeadline={canEditDeadline}
        designingTeamId={designingTeamId}
        currentUserId={currentUserId}
        isDirectorOrPM={isDirectorOrPM}
      />
    </>
  );
}
