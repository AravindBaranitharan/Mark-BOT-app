"use client";

import { useEffect, useState } from "react";
import { logger } from "@/lib/logger";
import type { TopicPerson } from "@/lib/client-topics/constants";

export interface TeamMember extends TopicPerson {
  teamRole: string;
  title: string | null;
}

export interface ClientTeamInfo {
  id: string;
  name: string;
  color: string | null;
  members: TeamMember[];
}

// Several components on one page ask for the same client's team at once (the team card, the
// topics list, the script step). Requests already in flight are shared, so it is one call.
const inflight = new Map<string, Promise<ClientTeamInfo[]>>();

function fetchClientTeams(clientId: string): Promise<ClientTeamInfo[]> {
  const existing = inflight.get(clientId);
  if (existing) return existing;
  const request = fetch(`/api/clients/${clientId}/team`)
    .then((res) => res.json())
    .then((json) => {
      if (!json.success) throw new Error(json.error);
      return (json.data.teams ?? (json.data.team ? [json.data.team] : [])) as ClientTeamInfo[];
    })
    .finally(() => {
      inflight.delete(clientId);
    });
  inflight.set(clientId, request);
  return request;
}

/**
 * The teams assigned to a client, primary first. `team` is the primary team (null when the client
 * has none); `members` is everyone on any of its teams, each person once.
 */
export function useClientTeamMembers(clientId: string, enabled = true) {
  const [teams, setTeams] = useState<ClientTeamInfo[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setLoading(true);
    setError(false);
    fetchClientTeams(clientId)
      .then((result) => {
        if (!cancelled) setTeams(result);
      })
      .catch((err) => {
        if (cancelled) return;
        logger.error("Failed to load team members:", err);
        setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [clientId, enabled]);

  const members = teams
    .flatMap((t) => t.members)
    .filter((m, i, all) => all.findIndex((x) => x.id === m.id) === i);
  return {
    team: teams[0] ?? null,
    teams,
    members,
    // Until it has loaded we can't say the client has no team, so don't claim it
    hasTeam: loading || error ? true : teams.length > 0,
    loading,
    error,
    reload: () => {
      setLoading(true);
      fetchClientTeams(clientId)
        .then(setTeams)
        .catch(() => setError(true))
        .finally(() => setLoading(false));
    },
  };
}
