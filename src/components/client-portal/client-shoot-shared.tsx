"use client";

import { Badge } from "@/components/ui/badge";
import type { CalendarEvent } from "@/components/calendar/calendar-view";

export interface RescheduleRequest {
  id: string;
  originalDate: string;
  requestedDate: string;
  reason: string | null;
  status: "pending" | "accepted" | "declined";
  responseNote: string | null;
}

export interface ClientShoot {
  id: string;
  title: string;
  date: string;
  location: string | null;
  status: string;
  shootType: string;
  duration: string;
  timeSlot: string | null;
  team: { name: string } | null;
  rescheduleRequest: RescheduleRequest | null;
  rescheduleOpen: boolean;
}

/** Badge styles per shoot status (same palette as before, plus dark variants). */
export const STATUS_STYLE: Record<string, string> = {
  scheduled: "bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300",
  completed: "bg-[#9FE870] text-[#163300]",
  cancelled: "bg-gray-100 text-gray-500 dark:bg-gray-500/20 dark:text-gray-400",
  postponed: "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300",
};

const FALLBACK_STATUS_STYLE =
  "bg-gray-100 text-gray-600 dark:bg-gray-500/20 dark:text-gray-300";

/**
 * Calendar pill colour per status. CalendarView paints shoots with `teamColor`
 * (and forces grey for cancelled), so the status colour is passed through it.
 * Shades are picked to keep white pill text readable.
 */
export const STATUS_COLOR: Record<string, string> = {
  scheduled: "#2563eb",
  completed: "#16A34A",
  postponed: "#d97706",
  cancelled: "#9ca3af",
};

export const LEGEND_ITEMS: { status: string; label: string }[] = [
  { status: "scheduled", label: "Scheduled" },
  { status: "completed", label: "Completed" },
  { status: "postponed", label: "Postponed" },
  { status: "cancelled", label: "Cancelled" },
];

export const formatDate = (d: string | Date) =>
  new Date(d).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

export const durationLabel = (shoot: ClientShoot) =>
  shoot.duration === "half"
    ? `Half day${shoot.timeSlot ? ` (${shoot.timeSlot})` : ""}`
    : "Full day";

/** Upcoming = on/after now and not cancelled (same rule as the old Upcoming tab). */
export const isUpcomingShoot = (shoot: ClientShoot, nowMs: number) =>
  new Date(shoot.date).getTime() >= nowMs && shoot.status !== "cancelled";

/**
 * A reschedule can be requested only for upcoming shoots that are scheduled
 * and have no open request.
 */
export const canRequestReschedule = (shoot: ClientShoot, nowMs: number) =>
  isUpcomingShoot(shoot, nowMs) &&
  shoot.status === "scheduled" &&
  !shoot.rescheduleOpen;

export function shootToEvent(shoot: ClientShoot): CalendarEvent {
  return {
    id: shoot.id,
    title: shoot.title,
    startDate: shoot.date,
    endDate: shoot.date,
    type: "shoot",
    location: shoot.location || undefined,
    isAllDay: shoot.duration === "full",
    teamColor: STATUS_COLOR[shoot.status] || STATUS_COLOR.scheduled,
    teamName: shoot.team?.name,
    shootType: shoot.shootType,
    status: shoot.status,
  };
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge
      className={`${STATUS_STYLE[status] || FALLBACK_STATUS_STYLE} border-0 capitalize`}
    >
      {status}
    </Badge>
  );
}

/** The three reschedule status messages (requested / moved / declined). */
export function RescheduleNote({ shoot }: { shoot: ClientShoot }) {
  const req = shoot.rescheduleRequest;
  return (
    <>
      {shoot.rescheduleOpen && req && (
        <p className="text-xs bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200 rounded-lg px-2 py-1 mt-1.5 inline-block">
          Reschedule requested for {formatDate(req.requestedDate)}
        </p>
      )}
      {!shoot.rescheduleOpen && req?.status === "accepted" && (
        <p className="text-xs bg-[#9FE870]/20 text-[#163300] dark:text-[#9FE870] rounded-lg px-2 py-1 mt-1.5 inline-block">
          Moved to {formatDate(req.requestedDate)}
          {req.responseNote ? ` — ${req.responseNote}` : ""}
        </p>
      )}
      {!shoot.rescheduleOpen && req?.status === "declined" && (
        <p className="text-xs bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300 rounded-lg px-2 py-1 mt-1.5 inline-block">
          Request declined
          {req.responseNote ? `: ${req.responseNote}` : "."}
        </p>
      )}
    </>
  );
}
