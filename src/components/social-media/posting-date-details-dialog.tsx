"use client";

import { useState, useEffect } from "react";
import { logger } from "@/lib/logger";
import { useSession } from "next-auth/react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { format } from "date-fns";
import { CalendarIcon, Loader2, CheckCircle2, Clock } from "lucide-react";
import { toast } from "sonner";
import { cn, formatDateLocal } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  PostingDetailsFields,
  usePostingDetails,
} from "./posting-details-fields";

interface PostingDateDetailsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  recordId: string | null;
  onStatusUpdate?: () => void;
  mode?: "plan" | "default"; // New prop: "plan" mode only shows date picker
}

export function PostingDateDetailsDialog({
  open,
  onOpenChange,
  recordId,
  onStatusUpdate,
  mode = "default",
}: PostingDateDetailsDialogProps) {
  const { data: session } = useSession();
  const [loading, setLoading] = useState(false);
  const [actionType, setActionType] = useState<"posted" | "planned">(mode === "plan" ? "planned" : "posted");
  const [plannedDate, setPlannedDate] = useState<Date | undefined>(undefined);
  // Caption, hashtags, platform, time and thumbnail the manager prepares for the post
  const details = usePostingDetails(recordId, open && mode === "default");

  const handleMarkPosted = async () => {
    if (!recordId) return;

    // Keep anything typed in the posting details before the status changes
    if (!(await details.save())) return;

    // Optimistic update - close dialog and notify parent immediately
    onStatusUpdate?.(); // Notify parent optimistically
    onOpenChange(false);
    setPlannedDate(undefined);

    setLoading(true);

    try {
      const response = await fetch(`/api/posting-records/${recordId}/status`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          status: "posted",
        }),
      });

      const result = await response.json();

      if (result.success) {
        toast.success("Post marked as posted successfully");
        // Parent will refresh with actual data via onStatusUpdate
      } else {
        // Rollback - re-open dialog on error
        onOpenChange(true);
        toast.error(result.error || "Failed to update status");
      }
    } catch (error) {
      // Rollback - re-open dialog on error
      onOpenChange(true);
      logger.error("Failed to update status:", error);
      toast.error("Failed to update status");
    } finally {
      setLoading(false);
    }
  };

  const handleMarkPlanned = async () => {
    if (!recordId) return;

    if (!plannedDate) {
      toast.error("Please select a planned date");
      return;
    }

    if (!(await details.save())) return;

    // Optimistic update - close dialog and notify parent immediately
    onStatusUpdate?.(); // Notify parent optimistically
    onOpenChange(false);
    const savedPlannedDate = plannedDate; // Save for rollback
    setPlannedDate(undefined);

    setLoading(true);

    try {
      const response = await fetch(`/api/posting-records/${recordId}/status`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          status: "planned",
          plannedDate: formatDateLocal(savedPlannedDate),
        }),
      });

      const result = await response.json();

      if (result.success) {
        toast.success("Post marked as planned successfully");
        // Parent will refresh with actual data via onStatusUpdate
      } else {
        // Rollback - re-open dialog on error
        setPlannedDate(savedPlannedDate);
        onOpenChange(true);
        toast.error(result.error || "Failed to update status");
      }
    } catch (error) {
      // Rollback - re-open dialog on error
      setPlannedDate(savedPlannedDate);
      onOpenChange(true);
      logger.error("Failed to update status:", error);
      toast.error("Failed to update status");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) {
      setActionType(mode === "plan" ? "planned" : "posted");
      setPlannedDate(undefined);
    } else {
      // When dialog opens, set action type based on mode
      setActionType(mode === "plan" ? "planned" : "posted");
    }
  }, [open, mode]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>
            {mode === "plan" ? "Plan Post for Later Date" : "Update Posting Status"}
          </DialogTitle>
          <DialogDescription>
            {mode === "plan"
              ? "Select a date to plan this post for later"
              : "Mark this post as posted or plan it for a later date"}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {mode === "default" && (
            <div className="space-y-2">
              <Label>Action</Label>
              <Select value={actionType} onValueChange={(value: "posted" | "planned") => setActionType(value)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="posted">Mark as Posted</SelectItem>
                  <SelectItem value="planned">Mark as Planned</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {(actionType === "planned" || mode === "plan") && (
            <div className="space-y-2">
              <Label>Planned Date</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className={cn(
                      "w-full justify-start text-left font-normal",
                      !plannedDate && "text-muted-foreground"
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {plannedDate ? (
                      format(plannedDate, "PPP")
                    ) : (
                      <span>Pick a date</span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={plannedDate}
                    onSelect={setPlannedDate}
                    disabled={(date) => date < new Date(new Date().setHours(0, 0, 0, 0))}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>
          )}

          {mode === "default" && (
            <PostingDetailsFields details={details} disabled={loading} />
          )}

          <div className="flex justify-end gap-2 pt-4">
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button
              onClick={actionType === "posted" ? handleMarkPosted : handleMarkPlanned}
              disabled={loading || details.saving || (actionType === "planned" && !plannedDate)}
            >
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Updating...
                </>
              ) : actionType === "posted" ? (
                <>
                  <CheckCircle2 className="mr-2 h-4 w-4" />
                  Mark as Posted
                </>
              ) : (
                <>
                  <Clock className="mr-2 h-4 w-4" />
                  Mark as Planned
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

