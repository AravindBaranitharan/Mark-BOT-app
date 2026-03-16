"use client";

import { useState, useRef } from "react";
import { useSession } from "next-auth/react";
import { UserRole } from "@prisma/client";
import { toast } from "sonner";
import { DeadlinesStreamProvider } from "@/contexts/deadlines-stream-context";
import { DesignerCardsSection } from "@/components/designers/designer-cards-section";
import { DesignerClientInventorySection } from "@/components/designers/designer-client-inventory-section";
import { DesignerDeadlinesSection } from "@/components/designers/designer-deadlines-section";
import { SocialMediaDeadlineCalendar } from "@/components/social-media/social-media-deadline-calendar";
import { TeamHeader } from "@/components/teams/shared/team-header";
import { TeamTypeScreenProps } from "../types";
import { SOCIAL_MEDIA_TEAM_ID } from "@/lib/constants/social-media";
import { useSocialMediaAccess } from "@/hooks/use-social-media-access";

export function DesigningTeamScreen({ team, teamId }: TeamTypeScreenProps) {
  const { data: session } = useSession();
  const { hasAccess: hasSocialMediaAccess } = useSocialMediaAccess();
  const [clientInventoryRefreshTrigger, setClientInventoryRefreshTrigger] =
    useState(0);
  const [calendarMonth, setCalendarMonth] = useState(() => new Date());
  const currentDesignerId = session?.user?.id || "";
  const userRole = session?.user?.role as UserRole;
  // Directors and Project Managers should see all clients, so pass their role
  // Designers see only their own clients
  const isDirectorOrPM =
    userRole === UserRole.DIRECTOR || userRole === UserRole.PROJECT_MANAGER;

  // Track deadlines to detect new ones for notifications
  const previousDeadlineIdsRef = useRef<Set<string>>(new Set());
  const hasReceivedInitialDataRef = useRef(false);

  // Handle initial data received - mark all initial deadlines as seen
  const handleInitialDataReceived = (deadlineIds: string[]) => {
    deadlineIds.forEach((id) => {
      previousDeadlineIdsRef.current.add(id);
    });
    hasReceivedInitialDataRef.current = true;
  };

  // Handle new deadline creation - show toast notification
  const handleDeadlineCreated = (deadline: any) => {
    // Only show toast if initial data has been received and this is a new deadline
    if (
      hasReceivedInitialDataRef.current &&
      !previousDeadlineIdsRef.current.has(deadline.id)
    ) {
      previousDeadlineIdsRef.current.add(deadline.id);

      const clientName = deadline.client?.name || "Unknown Client";
      const dueDate = new Date(deadline.dueDate).toLocaleDateString();

      toast.info("New Designer Deadline", {
        description: `${deadline.title} for ${clientName} - Due: ${dueDate}`,
        duration: 5000,
      });
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6 lg:space-y-8 px-2 sm:px-4 lg:px-0">
      {/* Header */}
      <TeamHeader team={team} />

      {/* Designer Cards Section */}
      <DesignerCardsSection
        teamId={teamId}
        onClientAssigned={() => {
          // Trigger refresh of client inventory when a client is assigned
          setClientInventoryRefreshTrigger((prev) => prev + 1);
        }}
      />

      {/* Client Inventory Section */}
      {currentDesignerId && (
        <DesignerClientInventorySection
          designerId={currentDesignerId}
          showAllClients={isDirectorOrPM}
          refreshTrigger={clientInventoryRefreshTrigger}
        />
      )}

      {/* Deadline Calendar Section - Single shared SSE for calendar + My Deadlines */}
      <div className="space-y-3 sm:space-y-4">
        <h2 className="text-lg sm:text-xl md:text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white px-1">
          Deadline Calendar
        </h2>
        <DeadlinesStreamProvider
          teamId={teamId}
          additionalTeamIds={[SOCIAL_MEDIA_TEAM_ID]}
          onDeadlineCreated={handleDeadlineCreated}
          onInitialDataReceived={handleInitialDataReceived}
        >
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
            {/* Calendar (3/4) - report month changes so right list can filter */}
            <div className="lg:col-span-3 overflow-x-auto -mx-2 sm:mx-0 px-2 sm:px-0">
              <SocialMediaDeadlineCalendar
                teamId={teamId}
                additionalTeamIds={[SOCIAL_MEDIA_TEAM_ID]}
                managerId={currentDesignerId}
                showAllClients={isDirectorOrPM}
                canPerformActions={
                  isDirectorOrPM ||
                  userRole === UserRole.TEAM_MANAGER ||
                  hasSocialMediaAccess ||
                  (Array.isArray(team?.members) &&
                    team.members.some((m) => m.id === session?.user?.id))
                }
                canEditAndCompleteDeadlines={
                  isDirectorOrPM ||
                  hasSocialMediaAccess ||
                  (Array.isArray(team?.members) &&
                    team.members.some((m) => m.id === session?.user?.id))
                }
                canEditDeadline={isDirectorOrPM || hasSocialMediaAccess}
                onDeadlineCreated={handleDeadlineCreated}
                onInitialDataReceived={handleInitialDataReceived}
                designingTeamId={teamId}
                onMonthChange={setCalendarMonth}
              />
            </div>

            {/* My Deadlines (1/4, right side) - filtered by calendar month */}
            <div className="lg:col-span-1">
              <DesignerDeadlinesSection
                teamId={teamId}
                additionalTeamIds={[SOCIAL_MEDIA_TEAM_ID]}
                designerId={currentDesignerId}
                showAll={isDirectorOrPM}
                calendarMonth={calendarMonth}
              />
            </div>
          </div>
        </DeadlinesStreamProvider>
      </div>
    </div>
  );
}
