"use client";

import { useSession } from "next-auth/react";
import { TeamMembersList } from "@/components/teams/team-members-list";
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
  const { data: session } = useSession();

  return (
    <div className="space-y-6">
      {/* Team Header */}
      <TeamHeader team={team} />

      {/* Stats Cards */}
      <TeamStatsCards
        memberCount={team.members?.length || 0}
        clientCount={team.clients?.length || 0}
      />

      {/* Members */}
      <TeamMembersList
        teamId={teamId}
        teamName={team.name}
        userRole={session?.user?.role ?? ""}
        currentUserId={session?.user?.id}
        members={(team.members || []).map((m) => ({
          id: m.id,
          name: m.name,
          email: m.email,
          avatar: m.avatar,
          role: m.role === "manager" ? "manager" : "member",
          title: m.title ?? null,
          isActive: m.isActive ?? true,
        }))}
        onMemberUpdated={onRefresh}
        onMemberRemoved={() => onRefresh?.()}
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
