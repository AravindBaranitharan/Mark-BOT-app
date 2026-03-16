"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { UserRole } from "@prisma/client";
import { ManagerCardsSection } from "@/components/social-media/manager-cards-section";
import { ClientInventorySection } from "@/components/social-media/client-inventory-section";
import { DailyPostingListSection } from "@/components/social-media/daily-posting-list-section";
import { SocialMediaDeadlineCalendar } from "@/components/social-media/social-media-deadline-calendar";
import { TeamHeader } from "@/components/teams/shared/team-header";
import { TeamTypeScreenProps } from "../types";
import { SOCIAL_MEDIA_TEAM_ID } from "@/lib/constants/social-media";
import { useSocialMediaAccess } from "@/hooks/use-social-media-access";

export function SocialMediaMarketingTeamScreen({
  team,
  teamId,
}: TeamTypeScreenProps) {
  const { data: session } = useSession();
  const { hasAccess: hasSocialMediaAccess } = useSocialMediaAccess();
  const [clientInventoryRefreshTrigger, setClientInventoryRefreshTrigger] =
    useState(0);
  const currentManagerId = session?.user?.id || "";
  const userRole = session?.user?.role as UserRole;
  // Directors and Project Managers should see all clients, so pass their role
  // Social media managers see only their own clients
  const isDirectorOrPM =
    userRole === UserRole.DIRECTOR || userRole === UserRole.PROJECT_MANAGER;
  // Team membership from props (may be empty if team not loaded from API with members); fallback to hook for SMM members
  const isTeamMember =
    team?.members?.some((m) => m.id === session?.user?.id) ?? false;
  const canEditDeadlines =
    isDirectorOrPM || isTeamMember || hasSocialMediaAccess;
  const canPerformCalendarActions =
    isDirectorOrPM ||
    userRole === UserRole.TEAM_MANAGER ||
    isTeamMember ||
    hasSocialMediaAccess;

  return (
    <div className="space-y-4 sm:space-y-6 lg:space-y-8 px-2 sm:px-4 lg:px-0">
      {/* Header */}
      <TeamHeader team={team} />

      {/* Manager Cards Section */}
      <ManagerCardsSection
        teamId={SOCIAL_MEDIA_TEAM_ID}
        onClientAssigned={() => {
          // Trigger refresh of client inventory when a client is assigned
          setClientInventoryRefreshTrigger((prev) => prev + 1);
        }}
      />

      {/* Client Inventory Section */}
      {currentManagerId && (
        <ClientInventorySection
          managerId={currentManagerId}
          showAllClients={isDirectorOrPM}
          refreshTrigger={clientInventoryRefreshTrigger}
        />
      )}

      {/* Daily Posting List Section (Calendar + Table) */}
      {currentManagerId && (
        <DailyPostingListSection
          managerId={currentManagerId}
          showAllPosts={isDirectorOrPM}
        />
      )}

      {/* Designer Deadline Section */}
      <div className="space-y-3 sm:space-y-4">
        <h2 className="text-lg sm:text-xl md:text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white px-1">
          Designer Deadline
        </h2>
        <div className="overflow-x-auto -mx-2 sm:mx-0 px-2 sm:px-0">
          <SocialMediaDeadlineCalendar
            teamId={SOCIAL_MEDIA_TEAM_ID}
            managerId={currentManagerId}
            showAllClients={isDirectorOrPM}
            canPerformActions={canPerformCalendarActions}
            canEditAndCompleteDeadlines={canEditDeadlines}
            canEditDeadline={canEditDeadlines}
          />
        </div>
      </div>
    </div>
  );
}
