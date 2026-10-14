"use client";

import { useEffect, useState } from "react";
import { logger } from "@/lib/logger";
import type { TopicPerson } from "@/lib/client-topics/constants";

export interface TeamMember extends TopicPerson {
  teamRole: string;
  title: string | null;
}

/** Members of the team assigned to a client (empty when the client has no team). */
export function useClientTeamMembers(clientId: string, enabled = true) {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [hasTeam, setHasTeam] = useState(true);
  const [loading, setLoading] = useState(enabled);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setLoading(true);
    fetch(`/api/clients/${clientId}/team`)
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        if (!json.success) throw new Error(json.error);
        setHasTeam(!!json.data.team);
        setMembers(json.data.team?.members ?? []);
      })
      .catch((err) => {
        if (!cancelled) logger.error("Failed to load team members:", err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [clientId, enabled]);

  return { members, hasTeam, loading };
}
