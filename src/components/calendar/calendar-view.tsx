"use client";

import { useState, useEffect, useMemo, useCallback, memo } from "react";
import {
  ChevronLeft,
  ChevronRight,
  XCircle,
  Clapperboard,
  PenLine,
  Lightbulb,
  MessageCircleQuestion,
  FileText,
  CheckCircle,
  Send,
  Clock,
  Scissors,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { format } from "date-fns";

export interface CalendarEvent {
  id: string;
  title: string;
  description?: string;
  startDate: string;
  endDate: string;
  type:
    | "shoot"
    | "edit"
    | "deadline"
    | "meeting"
    | "script_deadline"
    | "topic_deadline"
    | "client_topics_approval"
    | "client_scripts_approval"
    | "approval_deadline"
    | "shoot_deadline"
    | "delivery_deadline";
  location?: string;
  isAllDay: boolean;
  teamColor?: string;
  teamName?: string;
  shootType?: string;
  status?: string; // Shoot status (scheduled, completed, cancelled, etc.)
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

interface CalendarViewProps {
  events: CalendarEvent[];
  onEventClick: (event: CalendarEvent) => void;
  onDateClick?: (date: Date) => void; // Optional - may not be provided if user can't perform actions
  onEditEvent?: (event: CalendarEvent) => void; // Optional
  onDeleteEvent?: (event: CalendarEvent) => void; // Optional
  onMonthChange?: (month: Date) => void; // Callback when month changes
  /**
   * Opt-in (default false): makes day cells and event pills keyboard operable
   * (tab stop, Enter/Space, aria-label, focus ring) and honours
   * prefers-reduced-motion. The admin calendar leaves this off.
   */
  accessible?: boolean;
}

// Memoized Event Card Component - only re-renders when event data changes
const EventCard = memo(
  ({
    event,
    onEventClick,
    accessible = false,
  }: {
    event: CalendarEvent;
    onEventClick: (event: CalendarEvent) => void;
    accessible?: boolean;
  }) => {
    return (
      <div
        key={event.id}
        onClick={(e) => {
          e.stopPropagation();
          onEventClick(event);
        }}
        {...(accessible
          ? {
              role: "button",
              tabIndex: 0,
              "aria-label": `${event.title}${event.status ? `, ${event.status}` : ""}`,
              onKeyDown: (e: React.KeyboardEvent) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  e.stopPropagation();
                  onEventClick(event);
                }
              },
            }
          : {})}
        className={cn(
          "text-[10px] sm:text-xs p-1 sm:p-1.5 rounded shadow-sm cursor-pointer",
          // Only apply transform on hover, not during re-renders
          "hover:scale-105 transition-transform duration-150 ease-in-out",
          accessible &&
            "motion-reduce:transition-none motion-reduce:hover:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-card",
          event.status === "cancelled" && "opacity-60 line-through",
          // Allow content to wrap for deadlines with assignees
          event.type === "deadline" && event.assigneeName
            ? "min-h-[2.5rem] sm:min-h-[3rem]"
            : "",
        )}
        style={{
          backgroundColor:
            event.status === "cancelled"
              ? "#9ca3af" // Gray for cancelled shoots
              : event.type === "shoot"
                ? event.teamColor || "#3b82f6"
                : event.type === "script_deadline"
                  ? "#f59e0b"
                  : event.type === "topic_deadline"
                    ? "#8b5cf6"
                    : event.type === "client_topics_approval"
                      ? "#10b981"
                      : event.type === "client_scripts_approval"
                        ? "#0ea5e9"
                        : event.type === "approval_deadline"
                          ? "#10b981"
                          : event.type === "shoot_deadline"
                            ? "#6366f1"
                            : event.type === "delivery_deadline"
                              ? "#06b6d4"
                              : event.type === "deadline"
                                ? event.teamColor || "#ef4444"
                                : event.type === "edit"
                                  ? "#ec4899"
                                  : "#64748b",
          color: "#ffffff",
        }}
      >
        <div className="flex flex-col gap-0.5 w-full">
          <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
            {(() => {
              const EventIcon =
                event.status === "cancelled"
                  ? XCircle
                  : event.type === "shoot"
                    ? Clapperboard
                    : event.type === "script_deadline"
                      ? PenLine
                      : event.type === "topic_deadline"
                        ? Lightbulb
                        : event.type === "client_topics_approval"
                          ? MessageCircleQuestion
                          : event.type === "client_scripts_approval"
                            ? FileText
                            : event.type === "approval_deadline"
                              ? CheckCircle
                              : event.type === "shoot_deadline"
                                ? Clapperboard
                                : event.type === "delivery_deadline"
                                  ? Send
                                  : event.type === "deadline"
                                    ? Clock
                                    : event.type === "edit"
                                      ? Scissors
                                      : Users;
              return (
                <EventIcon className="h-3 w-3 sm:h-3.5 sm:w-3.5 flex-shrink-0" />
              );
            })()}
            <span className="truncate font-medium min-w-0 flex-1">
              {(() => {
                // For deadline types, always show the deadline title
                const isDeadlineType = [
                  "script_deadline",
                  "topic_deadline",
                  "client_topics_approval",
                  "client_scripts_approval",
                  "approval_deadline",
                  "shoot_deadline",
                  "delivery_deadline",
                  "deadline",
                ].includes(event.type);

                if (isDeadlineType) {
                  return event.title;
                }

                // For shoots and other events, show project name or client name
                return event.project?.name && event.project.name !== event.title
                  ? event.project.name
                  : event.project?.client?.name || event.title;
              })()}
              {event.status === "cancelled" && " (Cancelled)"}
            </span>
          </div>
          {/* Show assignee name as a badge below title for deadlines */}
          {event.type === "deadline" && event.assigneeName && (
            <div className="flex items-center gap-1 pl-2 sm:pl-4 mt-0.5">
              <span
                className="text-[8px] sm:text-[9px] font-semibold bg-white/30 backdrop-blur-sm px-1 sm:px-1.5 py-0.5 rounded border border-white/20 truncate max-w-full inline-block"
                style={{
                  textShadow: "0 1px 2px rgba(0,0,0,0.2)",
                  lineHeight: "1.2",
                }}
              >
                {event.assigneeName}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  },
  (prevProps, nextProps) => {
    // Custom comparison: only re-render if event data actually changed
    // Include assigneeName and assigneeId in the comparison to ensure updates are detected
    const prev = prevProps.event;
    const next = nextProps.event;

    return (
      prev.id === next.id &&
      prev.title === next.title &&
      prev.startDate === next.startDate &&
      prev.status === next.status &&
      prev.type === next.type &&
      prev.teamColor === next.teamColor &&
      prev.assigneeId === next.assigneeId &&
      prev.assigneeName === next.assigneeName &&
      prev.project?.name === next.project?.name &&
      prev.project?.client?.name === next.project?.client?.name
    );
  },
);

EventCard.displayName = "EventCard";

// Memoized Date Cell Component - only re-renders when date data or events change
interface DateCellProps {
  date: Date;
  events: CalendarEvent[];
  isSelected: boolean;
  isToday: boolean;
  isPast: boolean;
  onDateClick: (date: Date) => void;
  onEventClick: (event: CalendarEvent) => void;
  accessible?: boolean;
}

const DateCell = memo(
  ({
    date,
    events,
    isSelected,
    isToday,
    isPast,
    onDateClick,
    onEventClick,
    accessible = false,
  }: DateCellProps) => {
    return (
      <div
        onClick={() => onDateClick(date)}
        {...(accessible
          ? {
              role: "button",
              tabIndex: 0,
              "aria-label": `${date.toLocaleDateString("en-US", {
                weekday: "long",
                month: "long",
                day: "numeric",
                year: "numeric",
              })}, ${events.length} ${events.length === 1 ? "shoot" : "shoots"}`,
              onKeyDown: (e: React.KeyboardEvent) => {
                // Ignore keys bubbling from nested event pills
                if (e.target !== e.currentTarget) return;
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onDateClick(date);
                }
              },
            }
          : {})}
        className={cn(
          "bg-card min-h-[80px] sm:min-h-[100px] md:min-h-[120px] p-1 sm:p-1.5 md:p-2 transition-all duration-200 relative",
          "cursor-pointer hover:bg-accent hover:shadow-sm",
          accessible &&
            "duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          isSelected && "ring-2 ring-primary ring-inset",
          isToday && (accessible ? "bg-primary/5" : "bg-white"),
          isPast && "opacity-60 bg-muted/20",
        )}
      >
        {/* Date number */}
        <div className="flex items-center justify-between mb-1 sm:mb-2">
          <div
            className={cn(
              "text-xs sm:text-sm font-semibold",
              isToday &&
                "inline-flex items-center justify-center w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-primary text-primary-foreground text-xs sm:text-sm",
              isPast && "text-muted-foreground",
            )}
          >
            {date.getDate()}
          </div>
        </div>

        {/* Event cards */}
        <div className="space-y-0.5 sm:space-y-1">
          {events.slice(0, 2).map((event) => (
            <EventCard
              key={event.id}
              event={event}
              onEventClick={onEventClick}
              accessible={accessible}
            />
          ))}
          {events.length > 2 && (
            <div className="text-[10px] sm:text-xs text-muted-foreground font-medium pl-0.5 sm:pl-1">
              +{events.length - 2} more
            </div>
          )}
        </div>
      </div>
    );
  },
  (prevProps, nextProps) => {
    // Custom comparison: only re-render if date or events actually changed
    if (
      prevProps.date.getTime() !== nextProps.date.getTime() ||
      prevProps.isSelected !== nextProps.isSelected ||
      prevProps.isToday !== nextProps.isToday ||
      prevProps.isPast !== nextProps.isPast
    ) {
      return false; // Re-render needed
    }

    // Compare events arrays - only re-render if events changed
    if (prevProps.events.length !== nextProps.events.length) {
      return false; // Re-render needed
    }

    // Create maps by id for comparison (order-independent)
    const prevEventsMap = new Map(prevProps.events.map((e) => [e.id, e]));
    const nextEventsMap = new Map(nextProps.events.map((e) => [e.id, e]));

    // Check if all event IDs match
    if (prevEventsMap.size !== nextEventsMap.size) {
      return false; // Re-render needed
    }

    // Deep comparison of events (order-independent)
    for (const [id, prev] of prevEventsMap) {
      const next = nextEventsMap.get(id);
      if (!next) {
        return false; // Re-render needed - event missing
      }

      if (
        prev.id !== next.id ||
        prev.title !== next.title ||
        prev.startDate !== next.startDate ||
        prev.status !== next.status ||
        prev.type !== next.type ||
        prev.teamColor !== next.teamColor ||
        prev.assigneeId !== next.assigneeId ||
        prev.assigneeName !== next.assigneeName ||
        prev.project?.name !== next.project?.name ||
        prev.project?.client?.name !== next.project?.client?.name
      ) {
        return false; // Re-render needed
      }
    }

    return true; // No re-render needed
  },
);

DateCell.displayName = "DateCell";

export function CalendarView({
  events,
  onEventClick,
  onDateClick,
  onEditEvent,
  onDeleteEvent,
  onMonthChange,
  accessible = false,
}: CalendarViewProps) {
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);

  // Notify parent of initial month on mount
  useEffect(() => {
    if (onMonthChange) {
      onMonthChange(currentMonth);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Only on mount - onMonthChange is a callback, don't include in deps

  // Create a map of date strings to events for efficient lookup
  // This prevents recalculation on every render and stabilizes the events
  // Sort events by startDate, then by id for stable ordering
  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    // Sort events by startDate, then by id for stable ordering
    // This ensures consistent ordering even when multiple events have the same date
    const sortedEvents = [...events].sort((a, b) => {
      const dateDiff =
        new Date(a.startDate).getTime() - new Date(b.startDate).getTime();
      if (dateDiff !== 0) return dateDiff;
      // If dates are the same, sort by id for stable ordering
      return a.id.localeCompare(b.id);
    });
    sortedEvents.forEach((event) => {
      const eventDate = new Date(event.startDate);
      const dateKey = `${eventDate.getFullYear()}-${eventDate.getMonth()}-${eventDate.getDate()}`;
      if (!map.has(dateKey)) {
        map.set(dateKey, []);
      }
      map.get(dateKey)!.push(event);
    });
    return map;
  }, [events]);

  // Memoize days array to prevent recalculation when month hasn't changed
  const currentMonthYear = currentMonth.getFullYear();
  const currentMonthMonth = currentMonth.getMonth();
  const days = useMemo(() => {
    const year = currentMonthYear;
    const month = currentMonthMonth;
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const daysInMonth = lastDay.getDate();
    const startingDayOfWeek = firstDay.getDay();

    const daysArray: (Date | null)[] = [];

    // Add empty slots for days before the first day of the month
    for (let i = 0; i < startingDayOfWeek; i++) {
      daysArray.push(null);
    }

    // Add all days of the month
    for (let day = 1; day <= daysInMonth; day++) {
      daysArray.push(new Date(year, month, day));
    }

    return daysArray;
  }, [currentMonthYear, currentMonthMonth]);

  // Efficiently get events for a date using the pre-computed map
  // The eventsByDate map already has stable sorted arrays, so we can use it directly
  const getEventsForDate = useCallback(
    (date: Date) => {
      const dateKey = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
      // Return the array directly from the map - it's already sorted and stable
      return eventsByDate.get(dateKey) || [];
    },
    [eventsByDate],
  );

  const handlePrevMonth = () => {
    const newDate = new Date(currentMonth);
    newDate.setMonth(newDate.getMonth() - 1);
    setCurrentMonth(newDate);
    onMonthChange?.(newDate);
  };

  const handleNextMonth = () => {
    const newDate = new Date(currentMonth);
    newDate.setMonth(newDate.getMonth() + 1);
    setCurrentMonth(newDate);
    onMonthChange?.(newDate);
  };

  const handleDateClick = (date: Date) => {
    setSelectedDate(date);
    onDateClick?.(date);
  };

  const handleToday = () => {
    const today = new Date();
    setCurrentMonth(today);
    onMonthChange?.(today);
  };

  const isToday = useCallback((date: Date) => {
    const today = new Date();
    return (
      date.getDate() === today.getDate() &&
      date.getMonth() === today.getMonth() &&
      date.getFullYear() === today.getFullYear()
    );
  }, []);

  const isPast = useCallback((date: Date) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const compareDate = new Date(date);
    compareDate.setHours(0, 0, 0, 0);
    return compareDate < today;
  }, []);

  const isSelected = useCallback(
    (date: Date) => {
      if (!selectedDate) return false;
      return (
        date.getDate() === selectedDate.getDate() &&
        date.getMonth() === selectedDate.getMonth() &&
        date.getFullYear() === selectedDate.getFullYear()
      );
    },
    [selectedDate],
  );

  // Memoize date cell calculations to prevent recalculation
  // events is already in the dependency chain via getEventsForDate -> eventsByDate -> events
  const dateCellData = useMemo(() => {
    return days.map((date) => {
      if (!date) return null;

      const daysEvents = getEventsForDate(date);
      const past = isPast(date);
      const selected = isSelected(date);
      const today = isToday(date);

      return {
        date,
        events: daysEvents,
        isPast: past,
        isSelected: selected,
        isToday: today,
      };
    });
  }, [days, getEventsForDate, isPast, isSelected, isToday]);

  const renderMonthView = () => {
    const weekDays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

    return (
      <div>
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sm:gap-4 mb-4 sm:mb-6">
          <h2 className="text-lg sm:text-xl md:text-2xl font-bold">
            {currentMonth.toLocaleDateString("en-US", {
              month: "long",
              year: "numeric",
            })}
          </h2>
          <div className="flex gap-2 w-full sm:w-auto">
            <Button
              variant="outline"
              size="sm"
              onClick={handleToday}
              className="h-8 sm:h-9 text-xs sm:text-sm flex-1 sm:flex-initial"
            >
              Today
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={handlePrevMonth}
              aria-label="Previous month"
              className="h-8 sm:h-9 w-8 sm:w-9"
            >
              <ChevronLeft className="h-3 w-3 sm:h-4 sm:w-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              onClick={handleNextMonth}
              aria-label="Next month"
              className="h-8 sm:h-9 w-8 sm:w-9"
            >
              <ChevronRight className="h-3 w-3 sm:h-4 sm:w-4" />
            </Button>
          </div>
        </div>

        {/* Calendar Grid */}
        <div className="grid grid-cols-7 gap-px bg-border rounded-lg overflow-hidden">
          {/* Week day headers */}
          {weekDays.map((day) => (
            <div
              key={day}
              className="bg-muted p-1.5 sm:p-2 md:p-3 text-center text-xs sm:text-sm font-semibold text-muted-foreground"
            >
              <span className="hidden sm:inline">{day}</span>
              <span className="sm:hidden">{day.slice(0, 1)}</span>
            </div>
          ))}

          {/* Date cells */}
          {dateCellData.map((cellData, index) => {
            if (!cellData) {
              return (
                <div
                  key={`empty-${index}`}
                  className="bg-card min-h-[80px] sm:min-h-[100px] md:min-h-[120px] p-1 sm:p-2"
                />
              );
            }

            // Create a key that includes event IDs and assignee IDs to force re-render when assignees change
            const eventsKey = cellData.events
              .map((e) => `${e.id}:${e.assigneeId || "none"}`)
              .join(",");
            return (
              <DateCell
                key={`${format(cellData.date, "yyyy-MM-dd")}-${eventsKey}`} // Include events in key to force re-render
                date={cellData.date}
                events={cellData.events}
                isSelected={cellData.isSelected}
                isToday={cellData.isToday}
                isPast={cellData.isPast}
                onDateClick={handleDateClick}
                onEventClick={onEventClick}
                accessible={accessible}
              />
            );
          })}
        </div>
      </div>
    );
  };

  return renderMonthView();
}
