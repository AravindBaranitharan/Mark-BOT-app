"use client";

import { useState, useEffect } from "react";
import { logger } from "@/lib/logger";
import { useSession } from "next-auth/react";
import { UserRole } from "@prisma/client";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { ClientPostingScheduleForm } from "./client-posting-schedule-form";
import { ClientPostingCalendarView } from "./client-posting-calendar-view";
import { ClientPostingRecordsTable } from "./client-posting-records-table";
import { Skeleton } from "@/components/ui/skeleton";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ClientInlinePanel } from "@/components/teams/client-inline-panel";

interface SocialMediaClientInlinePanelProps {
  clientId: string;
  onClose?: () => void;
  refreshKey?: number;
  inline?: boolean; // If true, render inline instead of in a Sheet
}

export function SocialMediaClientInlinePanel({
  clientId,
  onClose,
  refreshKey,
  inline = false,
}: SocialMediaClientInlinePanelProps) {
  const { data: session } = useSession();
  const userRole = session?.user?.role as UserRole;
  const isDirectorOrPM =
    userRole === UserRole.DIRECTOR || userRole === UserRole.PROJECT_MANAGER;

  const [postingSchedule, setPostingSchedule] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [scheduleSaved, setScheduleSaved] = useState(false);
  const [currentMonth, setCurrentMonth] = useState<Date>(new Date());
  const [assignedManager, setAssignedManager] = useState<{
    id: string;
    name: string;
    email: string;
  } | null>(null);

  useEffect(() => {
    const fetchSchedule = async () => {
      try {
        setLoading(true);
        const response = await fetch(
          `/api/clients/${clientId}/posting-schedule`,
        );
        if (response.ok) {
          const result = await response.json();
          if (result.success && result.data) {
            setPostingSchedule(result.data);
            setScheduleSaved(true);
          } else {
            setPostingSchedule(null);
            setScheduleSaved(false);
          }
        }
      } catch (error) {
        logger.error("Failed to fetch posting schedule:", error);
        setPostingSchedule(null);
        setScheduleSaved(false);
      } finally {
        setLoading(false);
      }
    };

    const fetchAssignedManager = async () => {
      try {
        const response = await fetch(
          `/api/clients/${clientId}/manager-assignment`,
        );
        if (response.ok) {
          const result = await response.json();
          if (result.success && result.data && result.data.manager) {
            setAssignedManager(result.data.manager);
          } else {
            setAssignedManager(null);
          }
        }
      } catch (error) {
        logger.error("Failed to fetch assigned manager:", error);
        setAssignedManager(null);
      }
    };

    if (clientId) {
      fetchSchedule();
      // Fetch assigned manager so we can show action buttons to the manager of this client (and for Directors/PMs)
      fetchAssignedManager();
    }
  }, [clientId, refreshKey]);

  const handleScheduleSaved = () => {
    setScheduleSaved(true);
    // Re-fetch schedule
    fetch(`/api/clients/${clientId}/posting-schedule`)
      .then((res) => res.json())
      .then((result) => {
        if (result.success && result.data) {
          setPostingSchedule(result.data);
        }
      })
      .catch((error) => {
        logger.error("Failed to refresh schedule:", error);
      });
  };

  if (loading) {
    if (inline) {
      return (
        <div className="mt-6 space-y-4">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-64 w-full" />
        </div>
      );
    }
    return (
      <Sheet open={true} onOpenChange={() => onClose?.()}>
        <SheetContent className="w-full sm:max-w-2xl lg:max-w-4xl overflow-y-auto">
          <SheetHeader>
            <Skeleton className="h-8 w-48" />
            <Skeleton className="h-4 w-96 mt-2" />
          </SheetHeader>
          <div className="mt-6 space-y-4">
            <Skeleton className="h-64 w-full" />
          </div>
        </SheetContent>
      </Sheet>
    );
  }

  // If schedule doesn't exist, show form (Directors/PMs and assigned managers can set it)
  if (!postingSchedule || !scheduleSaved) {
    // Directors, Project Managers, and social media managers can set the posting schedule
    const formContent = (
      <div className="mt-6 flex justify-center">
        <Card className="w-full max-w-2xl">
          <CardHeader>
            <CardTitle className="text-base sm:text-lg font-semibold">
              Posting Schedule Setup
            </CardTitle>
            <CardDescription className="text-xs sm:text-sm">
              Set up when and how often to post for this client. All fields are
              required.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ClientPostingScheduleForm
              clientId={clientId}
              onSuccess={handleScheduleSaved}
              existingSchedule={postingSchedule}
            />
          </CardContent>
        </Card>
      </div>
    );

    if (inline) {
      return formContent;
    }

    return (
      <Sheet open={true} onOpenChange={() => onClose?.()}>
        <SheetContent className="w-full sm:max-w-2xl lg:max-w-4xl overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Client Posting Schedule</SheetTitle>
            <SheetDescription>
              Configure the posting schedule for this client. All fields are
              required.
            </SheetDescription>
          </SheetHeader>
          {formContent}
        </SheetContent>
      </Sheet>
    );
  }

  // If schedule exists, show client inline panel with calendar and records table
  const handleCalendarMonthChange = (month: Date) => {
    setCurrentMonth(month);
  };

  const handleStatusUpdate = () => {
    // SSE will handle updates automatically in child components
  };

  const handlePostingDateAssigned = () => {
    // SSE will handle updates automatically in child components
  };

  // Custom section to replace upcoming shoots - Posting Schedule with 1/3 and 2/3 split
  const postingSection = (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex items-center justify-between">
        <h3 className="text-base sm:text-lg font-semibold">Posting Schedule</h3>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        {/* Posting Calendar - Left (1/3) */}
        <div className="lg:col-span-1 space-y-2">
          <ClientPostingCalendarView
            clientId={clientId}
            month={currentMonth}
            onMonthChange={handleCalendarMonthChange}
            onDateSelect={(date) => {
              // Calendar handles date selection internally
            }}
            onPostingDateAssigned={handlePostingDateAssigned}
          />
        </div>
        {/* Posting Records Table - Right (2/3) */}
        <div className="lg:col-span-2 space-y-2">
          <ClientPostingRecordsTable
            clientId={clientId}
            month={currentMonth}
            onStatusUpdate={handleStatusUpdate}
            canPerformActionsOverride={
              !!assignedManager && assignedManager.id === session?.user?.id
            }
          />
        </div>
      </div>
    </div>
  );

  const panelContent = (
    <div className="mt-6 space-y-6">
      {/* Client Inline Panel with posting schedule replacing upcoming shoots */}
      <ClientInlinePanel
        clientId={clientId}
        onClose={onClose}
        refreshKey={refreshKey}
        hideUpcomingShoots={true}
        hidePipelineCards={true} // Hide pipeline cards for social media managers
        customSection={postingSection}
      />
    </div>
  );

  if (inline) {
    return panelContent;
  }

  return (
    <Sheet open={true} onOpenChange={() => onClose?.()}>
      <SheetContent className="w-full sm:max-w-2xl lg:max-w-4xl overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Client Details</SheetTitle>
        </SheetHeader>
        {panelContent}
      </SheetContent>
    </Sheet>
  );
}
