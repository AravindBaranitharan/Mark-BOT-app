"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { logger } from "@/lib/logger";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface TeamOption {
  id: string;
  name: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  clientId: string;
  /** Ids of the teams the client is on now (primary first) */
  currentTeamIds: string[];
  onSaved: () => void;
}

/** Pick every team that works on a client. The first team in the list stays the primary one. */
export function ManageClientTeamsDialog({ open, onOpenChange, clientId, currentTeamIds, onSaved }: Props) {
  const [teams, setTeams] = useState<TeamOption[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Only when the dialog opens: the parent re-renders (and rebuilds the id list) while it is open
  useEffect(() => {
    if (!open) return;
    setSelected(new Set(currentTeamIds));
    setLoading(true);
    fetch("/api/teams")
      .then((res) => res.json())
      .then((json) => setTeams((json.data ?? []).map((t: TeamOption) => ({ id: t.id, name: t.name }))))
      .catch((error) => {
        logger.error("Failed to load teams:", error);
        toast.error("Failed to load teams");
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const save = async () => {
    setSaving(true);
    try {
      // Keep the current order so the primary team does not change by accident
      const ordered = [
        ...currentTeamIds.filter((id) => selected.has(id)),
        ...teams.map((t) => t.id).filter((id) => selected.has(id) && !currentTeamIds.includes(id)),
      ];
      const res = await fetch(`/api/clients/${clientId}/assign-team`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ teamIds: ordered }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || "Failed to update teams");
      toast.success("Teams updated");
      onOpenChange(false);
      onSaved();
    } catch (error) {
      logger.error("Failed to update client teams:", error);
      toast.error(error instanceof Error ? error.message : "Failed to update teams");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Manage teams</DialogTitle>
          <DialogDescription>Choose every team that works on this client.</DialogDescription>
        </DialogHeader>
        <div className="max-h-72 space-y-1 overflow-y-auto rounded-md border p-2">
          {loading ? (
            <p className="p-2 text-sm text-muted-foreground">Loading teams…</p>
          ) : teams.length === 0 ? (
            <p className="p-2 text-sm text-muted-foreground">No teams found.</p>
          ) : (
            teams.map((team) => (
              <label
                key={team.id}
                className="flex cursor-pointer items-center gap-3 rounded px-2 py-1.5 text-sm hover:bg-muted"
              >
                <Checkbox checked={selected.has(team.id)} onCheckedChange={() => toggle(team.id)} />
                <span className="truncate">{team.name}</span>
              </label>
            ))
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button type="button" onClick={save} disabled={saving || loading}>
            {saving ? "Saving..." : "Save teams"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
