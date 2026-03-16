"use client";

import { useState, useEffect } from "react";
import { logger } from "@/lib/logger";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";

interface Team {
  id: string;
  name: string;
  description?: string;
  teamTypeId: string;
}

interface AssignTeamDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string | null;
  currentTeam?: string;
  onTeamAssigned: (updatedClient?: any) => void;
}

export function AssignTeamDialog({
  open,
  onOpenChange,
  clientId,
  currentTeam,
  onTeamAssigned,
}: AssignTeamDialogProps) {
  const [teams, setTeams] = useState<Team[]>([]);
  const [selectedTeam, setSelectedTeam] = useState<string>("none");
  const [loading, setLoading] = useState(false);
  const [loadingTeams, setLoadingTeams] = useState(false);

  // Fetch teams when dialog opens
  useEffect(() => {
    if (open) {
      fetchTeams();
      setSelectedTeam(currentTeam || "none");
    }
  }, [open, currentTeam]);

  const fetchTeams = async () => {
    try {
      setLoadingTeams(true);
      const response = await fetch("/api/teams");
      if (response.ok) {
        const result = await response.json();
        // Filter for Content Creation Teams only
        const contentTeams = (result.data || []).filter(
          (team: Team) => team.teamTypeId === "content-creation"
        );
        setTeams(contentTeams);
      } else {
        const errorData = await response.json();
        logger.error("Failed to fetch teams:", errorData);
        toast.error(errorData.error || "Failed to fetch teams");
      }
    } catch (error) {
      logger.error("Error fetching teams:", error);
      toast.error("Failed to fetch teams");
    } finally {
      setLoadingTeams(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!clientId) {
      toast.error("No client selected");
      return;
    }

    // Store previous state for rollback
    const previousTeamName = currentTeam || "none";

    const teamId =
      selectedTeam === "none"
        ? null
        : teams.find((t) => t.name === selectedTeam)?.id;

    const selectedTeamObj = teams.find((t) => t.name === selectedTeam);

    // Optimistic update - update UI immediately
    const optimisticClient = {
      id: clientId,
      teamId: teamId,
      team: selectedTeamObj || null,
    };
    onTeamAssigned(optimisticClient);
    onOpenChange(false); // Close dialog optimistically

    setLoading(true);

    try {
      const response = await fetch(`/api/clients/${clientId}/assign-team`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          teamId: teamId,
        }),
      });

      const result = await response.json();

      if (response.ok && result.success) {
        toast.success("Team assignment updated successfully!");
        // Update with actual server data (includes computed fields)
        onTeamAssigned(result.data);
      } else {
        // Rollback on error
        const previousTeamObj = previousTeamName && previousTeamName !== "none"
          ? teams.find((t) => t.id === previousTeamName || t.name === previousTeamName)
          : null;
        const rollbackClient = {
          id: clientId,
          teamId: previousTeamObj?.id || null,
          team: previousTeamObj || null,
        };
        onTeamAssigned(rollbackClient);
        onOpenChange(true); // Re-open dialog on error
        toast.error(result.message || result.error || "Failed to update team assignment");
      }
    } catch (error) {
      // Rollback on network error
      const previousTeamObj = previousTeamName && previousTeamName !== "none"
        ? teams.find((t) => t.id === previousTeamName || t.name === previousTeamName)
        : null;
      const rollbackClient = {
        id: clientId,
        teamId: previousTeamObj?.id || null,
        team: previousTeamObj || null,
      };
      onTeamAssigned(rollbackClient);
      onOpenChange(true); // Re-open dialog on error
      logger.error("Failed to update team assignment:", error);
      toast.error("Failed to update team assignment");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Assign Team</DialogTitle>
          <DialogDescription>
            Assign this client to a different team or remove them from all
            teams.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="team">Team</Label>
            <Select
              value={selectedTeam}
              onValueChange={setSelectedTeam}
              disabled={loadingTeams}
            >
              <SelectTrigger>
                <SelectValue
                  placeholder={
                    loadingTeams ? "Loading teams..." : "Select a team"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No Team</SelectItem>
                {teams.map((team) => (
                  <SelectItem key={team.id} value={team.name}>
                    {team.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? "Updating..." : "Update Assignment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
