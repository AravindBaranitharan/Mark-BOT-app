"use client";

import { useState } from "react";
import { DesignerPostingCalendarView } from "./designer-posting-calendar-view";
import { DesignerDailyPostingListTable } from "./designer-daily-posting-list-table";
import { format, startOfDay } from "date-fns";

interface DesignerDailyPostingListSectionProps {
  designerId: string;
  showAllPosts?: boolean; // If true, show all posts from all designers (for Directors/PMs)
}

export function DesignerDailyPostingListSection({
  designerId,
  showAllPosts = false,
}: DesignerDailyPostingListSectionProps) {
  const [selectedDate, setSelectedDate] = useState<Date>(
    startOfDay(new Date()),
  );

  const handleDateSelect = (date: Date | null) => {
    if (date) {
      setSelectedDate(startOfDay(date));
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-base sm:text-lg font-semibold text-gray-900 dark:text-white">
          Daily Posting Schedule
        </h2>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        {/* Calendar - Left (1/3), no outer box */}
        <div className="lg:col-span-1 min-w-0 space-y-2">
          <p className="text-xs sm:text-sm text-muted-foreground">
            Click on a date to view posting list
          </p>
          <DesignerPostingCalendarView
            designerId={designerId}
            onDateSelect={handleDateSelect}
            defaultSelectedDate={selectedDate}
          />
        </div>
        {/* Daily Posting Table - Right (2/3), horizontal scroll when narrow */}
        <div className="lg:col-span-2 min-w-0 space-y-2 flex flex-col">
          <h3 className="text-sm font-medium text-gray-900 dark:text-white shrink-0">
            {format(selectedDate, "EEEE, MMMM d, yyyy") ===
            format(new Date(), "EEEE, MMMM d, yyyy")
              ? "Today's Posting List"
              : `Posting List for ${format(selectedDate, "MMMM d, yyyy")}`}
          </h3>
          <div className="overflow-x-auto min-w-0 flex-1">
            <DesignerDailyPostingListTable
              designerId={designerId}
              selectedDate={selectedDate}
              showAllPosts={showAllPosts}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
