"use client";

import { useEffect, useState } from "react";
import { logger } from "@/lib/logger";
import {
  PastShootsDrawer,
  type TeamMember,
} from "@/components/teams/past-shoots-drawer";
import { SOCIAL_MEDIA_TEAM_ID } from "@/lib/constants/social-media";

interface ShootDetails {
  id: string;
  title: string;
  date: string;
  shootType: "indoor" | "outdoor";
  duration: "full" | "half";
  timeSlot?: "forenoon" | "afternoon";
  location?: string;
  contactPerson?: string;
  notes?: string;
  status: "scheduled" | "completed" | "cancelled" | "postponed" | "missed";
  client?: {
    id: string;
    name: string;
    requiresTopicsApproval?: boolean;
  };
  team?: {
    id: string;
    name: string;
    color: string;
  };
}

interface ShootKanbanDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shoot: ShootDetails | null;
  teamId: string;
  onInventoryUpdated?: () => Promise<void> | void;
  canPerformActions?: boolean; // Whether user can perform actions
}

export function ShootKanbanDrawer({
  open,
  onOpenChange,
  shoot,
  teamId,
  onInventoryUpdated,
  canPerformActions = true,
}: ShootKanbanDrawerProps) {
  const [socialMediaManagers, setSocialMediaManagers] = useState<TeamMember[]>(
    []
  );

  useEffect(() => {
    const loadSocialMediaManagers = async () => {
      try {
        const response = await fetch(
          `/api/teams/${SOCIAL_MEDIA_TEAM_ID}/members`
        );
        if (response.ok) {
          const result = await response.json();
          setSocialMediaManagers(result.data || []);
        } else {
          logger.error(
            "Failed to load social media managers:",
            await response.text()
          );
          setSocialMediaManagers([]);
        }
      } catch (error) {
        logger.error("Failed to load social media managers:", error);
        setSocialMediaManagers([]);
      }
    };

    if (open) {
      loadSocialMediaManagers();
    }
  }, [open]);

  if (!shoot) {
    return null;
  }

  const normalizedShoot = {
    ...shoot,
    client: shoot.client
      ? {
          id: shoot.client.id,
          name: shoot.client.name,
        }
      : undefined,
    team: shoot.team
      ? {
          id: shoot.team.id,
          name: shoot.team.name,
          color: shoot.team.color,
        }
      : undefined,
  };

  return (
    <PastShootsDrawer
      open={open}
      onOpenChange={onOpenChange}
      shoot={normalizedShoot}
      teamId={teamId}
      onInventoryUpdated={onInventoryUpdated}
      socialMediaManagersOverride={socialMediaManagers}
      canPerformActions={canPerformActions}
    />
  );
}
