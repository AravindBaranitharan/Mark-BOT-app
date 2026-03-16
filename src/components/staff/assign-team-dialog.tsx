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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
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
  memberId: string | null;
  currentTeam?: string;
  onTeamAssigned: () => void;
}

export function AssignTeamDialog({
  open,
  onOpenChange,
  memberId,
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
        console.log("Fetched teams:", result);
        setTeams(result.data || []);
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

    if (!memberId) {
      toast.error("No member selected");
      return;
    }

    try {
      setLoading(true);

      const teamId =
        selectedTeam === "none"
          ? null
          : teams.find((t) => t.name === selectedTeam)?.id;

      const response = await fetch(`/api/staff/${memberId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          teamId: teamId,
        }),
      });

      if (response.ok) {
        toast.success("Team assignment updated successfully!");
        onTeamAssigned();
        onOpenChange(false);
      } else {
        const errorData = await response.json();
        toast.error(errorData.message || "Failed to update team assignment");
      }
    } catch (error) {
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
            Assign this team member to a different team or remove them from all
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
