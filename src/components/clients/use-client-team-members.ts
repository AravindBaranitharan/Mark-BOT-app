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
const inflight = new Map<string, Promise<ClientTeamInfo | null>>();

function fetchClientTeam(clientId: string): Promise<ClientTeamInfo | null> {
  const existing = inflight.get(clientId);
  if (existing) return existing;
  const request = fetch(`/api/clients/${clientId}/team`)
    .then((res) => res.json())
    .then((json) => {
      if (!json.success) throw new Error(json.error);
      return (json.data.team ?? null) as ClientTeamInfo | null;
    })
    .finally(() => {
      inflight.delete(clientId);
    });
  inflight.set(clientId, request);
  return request;
}

/** The team assigned to a client and its members (`team` is null when the client has none). */
export function useClientTeamMembers(clientId: string, enabled = true) {
  const [team, setTeam] = useState<ClientTeamInfo | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setLoading(true);
    setError(false);
    fetchClientTeam(clientId)
      .then((result) => {
        if (!cancelled) setTeam(result);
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

  return {
    team,
    members: team?.members ?? [],
    // Until it has loaded we can't say the client has no team, so don't claim it
    hasTeam: loading || error ? true : team !== null,
    loading,
    error,
  };
}
