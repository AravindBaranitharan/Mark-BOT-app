"use client";

import { useState, useEffect, useCallback } from "react";
import { logger } from "@/lib/logger";
import { useAblyChannel } from "@/contexts/ably-provider";
import { Calendar } from "@/components/ui/calendar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  format,
  isSameDay,
  startOfDay,
  addMonths,
  subMonths,
  startOfMonth,
} from "date-fns";
import {
  CheckCircle2,
  XCircle,
  Calendar as CalendarIcon,
  Clock,
  Sparkles,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { AssignPostingDateDialog } from "./assign-posting-date-dialog";

interface ClientPostingCalendarViewProps {
  clientId: string;
  month?: Date;
  onDateSelect?: (date: Date | null) => void;
  defaultSelectedDate?: Date | null;
  onMonthChange?: (month: Date) => void;
  onPostingDateAssigned?: () => void;
}

export function ClientPostingCalendarView({
  clientId,
  month,
  onDateSelect,
  defaultSelectedDate = null,
  onMonthChange,
  onPostingDateAssigned,
}: ClientPostingCalendarViewProps) {
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(
    defaultSelectedDate || undefined,
  );
  const [currentMonth, setCurrentMonth] = useState<Date>(month || new Date());
  const [records, setRecords] = useState<
    Array<{
      scheduledDate: string;
      status: string;
      id: string;
      videoMonth?: string | null;
    }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [assignDialogOpen, setAssignDialogOpen] = useState(false);
  const [selectedDateForAssign, setSelectedDateForAssign] =
    useState<Date | null>(null);

  useEffect(() => {
    if (month) {
      setCurrentMonth(month);
    }
  }, [month]);

  // Initial fetch for client posting records (calendar month)
  useEffect(() => {
    if (!clientId) return;
    const monthParam = format(startOfMonth(currentMonth), "yyyy-MM");
    let cancelled = false;
    setLoading(true);
    fetch(`/api/clients/${clientId}/posting-records?month=${monthParam}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((result: any) => {
        if (cancelled) return;
        if (result?.success) setRecords(result.data || []);
      })
      .catch((err) => {
        if (!cancelled) logger.error("Failed to fetch posting records:", err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [clientId, currentMonth]);

  const handlePostingUpdate = useCallback(
    (data: { action?: string; record?: any }) => {
      const updatedRecord = data.record;
      if (!updatedRecord?.id) return;
      const monthStart = startOfMonth(currentMonth);
      const monthEnd = new Date(monthStart);
      monthEnd.setMonth(monthEnd.getMonth() + 1);
      monthEnd.setDate(0);

      if (data.action === "created") {
        const recordDate = new Date(updatedRecord.scheduledDate);
        if (recordDate >= monthStart && recordDate <= monthEnd) {
          setRecords((prev) => {
            const exists = prev.some((r) => r.id === updatedRecord.id);
            if (exists) {
              return prev.map((r) => (r.id === updatedRecord.id ? updatedRecord : r));
            }
            return [...prev, updatedRecord];
          });
        }
      } else if (data.action === "updated" || data.action === "status-changed") {
        setRecords((prev) =>
          prev.map((r) => (r.id === updatedRecord.id ? updatedRecord : r)),
        );
      }
    },
    [currentMonth],
  );

  useAblyChannel(
    clientId ? `posting-records:client:${clientId}` : "",
    handlePostingUpdate,
  );

  useEffect(() => {
    if (defaultSelectedDate) {
      const defaultDateStr = format(defaultSelectedDate, "yyyy-MM-dd");
      const currentDateStr = selectedDate
        ? format(selectedDate, "yyyy-MM-dd")
        : null;
      if (defaultDateStr !== currentDateStr) {
        setSelectedDate(defaultSelectedDate);
      }
    } else if (defaultSelectedDate === null && selectedDate) {
      setSelectedDate(undefined);
    }
  }, [defaultSelectedDate, selectedDate]);

  const handleDateSelect = (date: Date | undefined) => {
    setSelectedDate(date);
    onDateSelect?.(date || null);

    // Always open assign dialog when clicking on any date
    if (date) {
      setSelectedDateForAssign(date);
      setAssignDialogOpen(true);
    }
  };

  const handleMonthChange = (newMonth: Date) => {
    setCurrentMonth(newMonth);
    onMonthChange?.(newMonth);
  };

  const getDateStatus = (
    date: Date,
  ):
    | "posted"
    | "missed"
    | "planned"
    | "planned_posted"
    | "posting_date"
    | "backlog"
    | null => {
    const dateStr = format(date, "yyyy-MM-dd");
    const record = records.find((r) => {
      const recordDateStr = format(new Date(r.scheduledDate), "yyyy-MM-dd");
      return recordDateStr === dateStr;
    });

    if (!record) return null;

    if (record.status === "posted") return "posted";
    if (record.status === "planned_posted") return "planned_posted";
    if (record.status === "missed") return "missed";
    if (record.status === "planned") return "planned";
    if (record.status === "posting_date") return "posting_date";

    return null;
  };

  const modifiers = {
    posted: (date: Date) => getDateStatus(date) === "posted",
    planned_posted: (date: Date) => getDateStatus(date) === "planned_posted",
    missed: (date: Date) => getDateStatus(date) === "missed",
    planned: (date: Date) => getDateStatus(date) === "planned",
    posting_date: (date: Date) => getDateStatus(date) === "posting_date",
  };

  const modifiersClassNames = {
    posted: "bg-green-500/30 border-green-500/50 rounded-md",
    planned_posted: "bg-purple-500/30 border-purple-500/50 rounded-md",
    missed: "bg-red-500/30 border-red-500/50 rounded-md",
    planned: "bg-yellow-500/30 border-yellow-500/50 rounded-md",
    posting_date: "bg-blue-500/30 border-blue-500/50 rounded-md",
  };

  const handlePreviousMonth = () => {
    const newMonth = subMonths(currentMonth, 1);
    setCurrentMonth(newMonth);
    onMonthChange?.(newMonth);
  };

  const handleNextMonth = () => {
    const newMonth = addMonths(currentMonth, 1);
    setCurrentMonth(newMonth);
    onMonthChange?.(newMonth);
  };

  const handleStatusUpdate = () => {
    // SSE will handle updates automatically, just notify parent
    onPostingDateAssigned?.();
  };

  if (loading) {
    return (
      <div className="space-y-3">
        <div className="text-center">
          <span className="text-sm font-medium">Loading...</span>
        </div>
        <div className="h-[300px] border rounded-md animate-pulse bg-muted/20" />
      </div>
    );
  }

  const backlogCount = records.filter(
    (r) => r.status === "missed" && !r.scheduledDate, // Simplified backlog check
  ).length;

  return (
    <>
      <div className="flex flex-col h-full space-y-3">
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

        {/* Calendar - Hide built-in navigation */}
        <div className="flex-1 w-full [&_.rdp-nav]:hidden [&_.rdp-button_previous]:hidden [&_.rdp-button_next]:hidden [&_.rdp-dropdowns]:hidden [&_.rdp-caption]:hidden [&_.rdp-caption_label]:hidden [&_.rdp-month_caption]:hidden [&_.rdp-caption_start]:hidden [&_.rdp-caption_end]:hidden [&_.rdp-caption_dropdowns]:hidden [&_thead]:hidden [&_thead_th]:hidden [&_.rdp-head_cell]:hidden [&_button[data-selected-single='true']]:bg-primary [&_button[data-selected-single='true']]:text-primary-foreground [&_button[data-selected-single='true']]:hover:bg-primary [&_button[data-selected-single='true']]:hover:text-primary-foreground">
          <Calendar
            mode="single"
            selected={selectedDate}
            onSelect={handleDateSelect}
            month={currentMonth}
            onMonthChange={handleMonthChange}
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
            defaultMonth={currentMonth}
          />
        </div>

        {/* Legend */}
        <div className="flex flex-wrap gap-2 pt-2 border-t">
          <Badge variant="outline" className="text-xs">
            <CheckCircle2 className="h-3 w-3 mr-1 text-green-600" />
            Posted
          </Badge>
          <Badge variant="outline" className="text-xs">
            <Sparkles className="h-3 w-3 mr-1 text-purple-600" />
            Planned Posted
          </Badge>
          <Badge variant="outline" className="text-xs">
            <XCircle className="h-3 w-3 mr-1 text-red-600" />
            Missed
          </Badge>
          <Badge variant="outline" className="text-xs">
            <CalendarIcon className="h-3 w-3 mr-1 text-yellow-600" />
            Planned
          </Badge>
          <Badge variant="outline" className="text-xs">
            <Clock className="h-3 w-3 mr-1 text-gray-600" />
            Backlog
          </Badge>
          <Badge variant="outline" className="text-xs">
            <CalendarIcon className="h-3 w-3 mr-1 text-blue-600" />
            Posting Date
          </Badge>
        </div>

        {/* Backlog Count */}
        {/* {backlogCount > 0 && (
          <div className="pt-2 border-t">
            <Badge variant="destructive" className="w-full justify-center">
              Backlog: {backlogCount} post{backlogCount !== 1 ? "s" : ""}
            </Badge>
          </div>
        )} */}
      </div>

      {selectedDateForAssign && (
        <AssignPostingDateDialog
          open={assignDialogOpen}
          onOpenChange={(open) => {
            setAssignDialogOpen(open);
            if (!open) {
              setSelectedDateForAssign(null);
            }
          }}
          clientId={clientId}
          selectedDate={selectedDateForAssign}
          onSuccess={() => {
            // SSE will handle the update automatically
            onPostingDateAssigned?.(); // Notify parent
          }}
        />
      )}
    </>
  );
}
