"use client";

import {
  createContext,
  useContext,
  useCallback,
  useState,
  useEffect,
} from "react";
import { useSession } from "next-auth/react";

import { logger } from "@/lib/logger";
import { useAblyChannel } from "@/contexts/ably-provider";
interface Team {
  id: string;
  name: string;
  teamTypeId: string;
  showInSidebar?: boolean;
  teamType?: {
    id: string;
    name: string;
    color: string;
    icon?: string;
  };
  color?: string;
  members?: Array<{
    id: string;
    name: string;
    email: string;
    role: "manager" | "member";
    title?: string | null;
    teamId: string;
  }>;
}

interface TeamContextType {
  refreshTeams: () => void;
  contentCreationTeams: Team[];
  isLoading: boolean;
}

const TeamContext = createContext<TeamContextType | undefined>(undefined);

export function TeamProvider({ children }: { children: React.ReactNode }) {
  const [contentCreationTeams, setContentCreationTeams] = useState<Team[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [shouldRefresh, setShouldRefresh] = useState(0);
  const { status } = useSession();

  useEffect(() => {
    if (status !== "authenticated") {
      if (status === "unauthenticated") {
        setContentCreationTeams([]);
        setIsLoading(false);
      }
      return;
    }

    const fetchTeams = async () => {
      try {
        setIsLoading(true);
        const response = await fetch("/api/teams", { cache: "no-store" });

        if (response.ok) {
          const result = await response.json();
          const teams = result.data || [];
          setContentCreationTeams(teams);
        }
      } catch (error) {
        logger.error("Error fetching teams:", error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchTeams();
  }, [shouldRefresh, status]);

  const refreshTeams = useCallback(() => {
    setShouldRefresh((v) => v + 1);
  }, []);

  // Real-time: team created/updated/deleted/reordered so sidebar and teams list stay in sync
  useAblyChannel(
    status === "authenticated" ? "teams:list" : "",
    useCallback(
      (_data: { type?: string }) => {
        refreshTeams();
      },
      [refreshTeams],
    ),
  );

  return (
    <TeamContext.Provider
      value={{ refreshTeams, contentCreationTeams, isLoading }}
    >
      {children}
    </TeamContext.Provider>
  );
}

export function useTeams() {
  const context = useContext(TeamContext);
  if (context === undefined) {
    throw new Error("useTeams must be used within a TeamProvider");
  }
  return context;
}
