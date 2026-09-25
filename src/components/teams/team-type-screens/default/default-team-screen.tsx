"use client";

import { TeamHeader } from "@/components/teams/shared/team-header";
import { TeamStatsCards } from "@/components/teams/shared/team-stats-cards";
import { TeamClientsSection } from "@/components/teams/shared/team-clients-section";
import { TeamLogsSection } from "@/components/teams/team-logs-section";
import { TeamTypeScreenProps } from "../types";

export function DefaultTeamScreen({
  team,
  teamId,
  onRefresh,
}: TeamTypeScreenProps) {
  return (
    <div className="space-y-6">
      {/* Team Header */}
      <TeamHeader team={team} />

      {/* Stats Cards */}
      <TeamStatsCards
        memberCount={team.members?.length || 0}
        clientCount={team.clients?.length || 0}
      />

      {/* Clients */}
      <TeamClientsSection
        teamId={teamId}
        teamName={team.name}
        clients={team.clients || []}
        onChanged={onRefresh}
      />

      {/* Activity Logs Section */}
      <TeamLogsSection teamId={teamId} />
    </div>
  );
}
