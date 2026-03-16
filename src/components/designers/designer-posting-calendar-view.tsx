"use client";

import { useState, useEffect } from "react";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { format, addMonths, subMonths } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface DesignerPostingCalendarViewProps {
  designerId: string;
  month?: Date;
  onDateSelect?: (date: Date | null) => void;
  defaultSelectedDate?: Date | null;
}

export function DesignerPostingCalendarView({
  designerId,
  month,
  onDateSelect,
  defaultSelectedDate = null,
}: DesignerPostingCalendarViewProps) {
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(
    defaultSelectedDate || undefined,
  );
  const [currentMonth, setCurrentMonth] = useState<Date>(month || new Date());
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (month) {
      setCurrentMonth(month);
    }
  }, [month]);

  // No need to fetch calendar data - calendar is just for date selection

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
  };

  const handleMonthChange = (newMonth: Date) => {
    setCurrentMonth(newMonth);
  };

  // No modifiers needed - calendar is just for date selection, not status display
  const modifiers = {};
  const modifiersClassNames = {};

  const handlePreviousMonth = () => {
    const newMonth = subMonths(currentMonth, 1);
    setCurrentMonth(newMonth);
  };

  const handleNextMonth = () => {
    const newMonth = addMonths(currentMonth, 1);
    setCurrentMonth(newMonth);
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

  return (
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
    </div>
  );
}
