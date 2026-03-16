"use client";

import { useEffect, useState, useCallback } from "react";
import { logger } from "@/lib/logger";
import { useParams } from "next/navigation";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { TeamDetailSkeleton } from "@/components/layout/skeletons";
import { ComingSoonOverlay } from "@/components/layout/coming-soon-overlay";
import { TeamTypeRenderer } from "@/components/teams/team-type-screens/team-type-renderer";
import { useTeams } from "@/contexts/team-context";
import type { Team } from "@/components/teams/team-type-screens/types";
import { useAblyChannel } from "@/contexts/ably-provider";

function resolveTeamIdFromList(allTeams: { id: string; name?: string }[], identifier: string): string | null {
  const byId = allTeams.find((t) => t.id === identifier);
  if (byId) return byId.id;
  const slug = identifier;
  const bySlug = allTeams.find((t) => {
    if (!t.name) return false;
    const s = t.name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
    return s === slug;
  });
  return bySlug?.id ?? null;
}

export default function TeamPage() {
  const params = useParams();
  const identifier = params.id as string; // Can be slug or ID
  const { contentCreationTeams } = useTeams();
  const [team, setTeam] = useState<Team | null>(null);
  const [loading, setLoading] = useState(true);
  const [teamId, setTeamId] = useState<string | null>(null); // Resolved team ID from slug or ID

  // Resolve identifier using TeamProvider data first (single source), fallback to one fetch
  useEffect(() => {
    if (!identifier) return;

    const allTeams = contentCreationTeams as { id: string; name?: string }[];
    if (allTeams.length > 0) {
      const resolvedId = resolveTeamIdFromList(allTeams, identifier) ?? identifier;
      setTeamId(resolvedId);
      return;
    }

    let cancelled = false;
    const resolveIdentifier = async () => {
      try {
        setLoading(true);
        const teamsResponse = await fetch("/api/teams");
        if (cancelled) return;
        let resolvedId: string | null = null;
        if (teamsResponse.ok) {
          const teamsResult = await teamsResponse.json();
          const list = teamsResult.data || [];
          resolvedId = resolveTeamIdFromList(list, identifier);
        }
        if (!cancelled) setTeamId(resolvedId ?? identifier);
      } catch (error) {
        if (!cancelled) {
          logger.error("Failed to resolve team identifier:", error);
          setTeamId(identifier);
        }
      }
    };
    resolveIdentifier();
    return () => {
      cancelled = true;
    };
  }, [identifier, contentCreationTeams]);

  const fetchTeam = useCallback(
    async (silent = false) => {
      if (!teamId) return;

      try {
        if (!silent) setLoading(true);
        const teamResponse = await fetch(`/api/teams/${teamId}`);
        if (teamResponse.ok) {
          const teamResult = await teamResponse.json();
          const teamData = teamResult.data;
          setTeam(teamData);
        }
      } catch (error) {
        logger.error("Error fetching team:", error);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [teamId],
  );

  // Initial fetch
  useEffect(() => {
    if (teamId) {
      fetchTeam();
    }
  }, [teamId, fetchTeam]);

  // Refetch when user returns to tab (e.g. added member in another tab)
  useEffect(() => {
    if (!teamId) return;

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        fetchTeam(true);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", handleVisibilityChange);
  }, [teamId, fetchTeam]);

  // Real-time team updates (members, name/description, or deleted) via Ably
  useAblyChannel(
    teamId ? `teams:${teamId}` : "",
    useCallback(
      (data: { type?: string }) => {
        if (data?.type === "members_updated" || data?.type === "team_updated") {
          fetchTeam(true);
        }
        if (data?.type === "team_deleted") {
          window.location.href = "/teams";
        }
      },
      [fetchTeam],
    ),
  );

  // Real-time: when shoots for this team are created/updated/deleted, refetch team (pipeline updates)
  useAblyChannel(
    teamId ? `shoots:team:${teamId}` : "",
    useCallback(() => {
      fetchTeam(true);
    }, [fetchTeam]),
  );

  if (loading) {
    return (
      <DashboardLayout loading={loading} skeleton={<TeamDetailSkeleton />}>
        <div />
      </DashboardLayout>
    );
  }

  if (!team) {
    return (
      <DashboardLayout>
        <div className="text-center py-12">
          <h2 className="text-xl sm:text-2xl lg:text-3xl font-bold text-gray-900 dark:text-white">
            Team not found
          </h2>
          <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300 mt-2">
            The team you&apos;re looking for doesn&apos;t exist.
          </p>
        </div>
      </DashboardLayout>
    );
  }

  const showComingSoon = !team.showInSidebar;

  return (
    <DashboardLayout loading={loading} skeleton={<TeamDetailSkeleton />}>
      <ComingSoonOverlay
        message={`${team.name} Page is coming soon`}
        description="This team's customized page is under development and will be available soon."
        show={showComingSoon}
      >
        <TeamTypeRenderer
          team={team}
          teamId={teamId!}
          loading={loading}
          onRefresh={fetchTeam}
        />
      </ComingSoonOverlay>
    </DashboardLayout>
  );
}
