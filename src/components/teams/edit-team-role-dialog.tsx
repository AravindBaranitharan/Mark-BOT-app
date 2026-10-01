"use client";

import { useEffect, useState } from "react";
import { logger } from "@/lib/logger";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { TeamRoleField } from "./team-role-field";

interface EditTeamRoleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  teamId: string;
  memberId: string | null;
  memberName: string;
  currentTitle?: string | null;
  onUpdated?: (title: string | null) => void;
}

export function EditTeamRoleDialog({
  open,
  onOpenChange,
  teamId,
  memberId,
  memberName,
  currentTitle,
  onUpdated,
}: EditTeamRoleDialogProps) {
  const [title, setTitle] = useState(currentTitle ?? "");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) setTitle(currentTitle ?? "");
  }, [open, currentTitle]);

  const handleSave = async () => {
    if (!memberId) return;
    try {
      setLoading(true);
      const response = await fetch(`/api/teams/${teamId}/members/${memberId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.trim() || null }),
      });
      const result = await response.json();

      if (result.success) {
        toast.success("Team role updated");
        onOpenChange(false);
        onUpdated?.(title.trim() || null);
      } else {
        toast.error(result.error || "Failed to update team role");
      }
    } catch (error) {
      logger.error("Update team role error:", error);
      toast.error("Failed to update team role");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Team Role</DialogTitle>
          <DialogDescription>
            Set {memberName}&apos;s role within this team.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label>Team Role</Label>
          <TeamRoleField
            value={title}
            onChange={setTitle}
            disabled={loading}
          />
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
          <Button type="button" onClick={handleSave} disabled={loading}>
            {loading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
