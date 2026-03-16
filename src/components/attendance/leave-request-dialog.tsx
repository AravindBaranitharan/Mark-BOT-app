"use client";

import { useState } from "react";
import { logger } from "@/lib/logger";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LeaveType } from "@prisma/client";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

interface LeaveRequestDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

export function LeaveRequestDialog({
  open,
  onOpenChange,
  onSuccess,
}: LeaveRequestDialogProps) {
  const [loading, setLoading] = useState(false);
  const [leaveDurationType, setLeaveDurationType] = useState<"single" | "multiple">("single");
  const [formData, setFormData] = useState({
    startDate: "",
    endDate: "",
    leaveType: "" as LeaveType | "",
    reason: "",
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Validation based on leave duration type
    if (leaveDurationType === "single") {
      if (!formData.startDate || !formData.leaveType || !formData.reason.trim()) {
        toast.error("Please fill in all fields");
        return;
      }
    } else {
      if (!formData.startDate || !formData.endDate || !formData.leaveType || !formData.reason.trim()) {
        toast.error("Please fill in all fields");
        return;
      }
      
      // Validate that end date is after start date
      if (new Date(formData.endDate) < new Date(formData.startDate)) {
        toast.error("End date must be after start date");
        return;
      }
    }

    try {
      setLoading(true);
      
      // For single day, use startDate as both start and end date
      const endDate = leaveDurationType === "single" ? formData.startDate : formData.endDate;
      
      const response = await fetch("/api/leave-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startDate: formData.startDate,
          endDate: endDate,
          leaveType: formData.leaveType,
          reason: formData.reason.trim(),
        }),
      });

      const json = await response.json();
      if (json.success) {
        toast.success("Leave request submitted successfully");
        setFormData({
          startDate: "",
          endDate: "",
          leaveType: "" as LeaveType | "",
          reason: "",
        });
        setLeaveDurationType("single");
        onOpenChange(false);
        onSuccess?.();
      } else {
        toast.error(json.error || "Failed to submit leave request");
      }
    } catch (error) {
      logger.error("Leave request error:", error);
      toast.error("Failed to submit leave request");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Request Leave</DialogTitle>
          <DialogDescription>
            Submit a leave request for approval. Please provide accurate dates and a clear reason.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="leaveDurationType">Leave Duration</Label>
            <Select
              value={leaveDurationType}
              onValueChange={(value: "single" | "multiple") => {
                setLeaveDurationType(value);
                // Reset end date when switching to single
                if (value === "single") {
                  setFormData({ ...formData, endDate: "" });
                }
              }}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select duration" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="single">Single Day</SelectItem>
                <SelectItem value="multiple">Multiple Days</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {leaveDurationType === "single" ? (
            <div className="space-y-2">
              <Label htmlFor="startDate">Date</Label>
              <Input
                id="startDate"
                type="date"
                value={formData.startDate}
                onChange={(e) =>
                  setFormData({ ...formData, startDate: e.target.value })
                }
                required
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="startDate">Start Date</Label>
                <Input
                  id="startDate"
                  type="date"
                  value={formData.startDate}
                  onChange={(e) =>
                    setFormData({ ...formData, startDate: e.target.value })
                  }
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="endDate">End Date</Label>
                <Input
                  id="endDate"
                  type="date"
                  value={formData.endDate}
                  onChange={(e) =>
                    setFormData({ ...formData, endDate: e.target.value })
                  }
                  required
                  min={formData.startDate}
                />
              </div>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="leaveType">Leave Type</Label>
            <Select
              value={formData.leaveType}
              onValueChange={(value) =>
                setFormData({ ...formData, leaveType: value as LeaveType })
              }
              required
            >
              <SelectTrigger>
                <SelectValue placeholder="Select leave type" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={LeaveType.SICK_LEAVE}>Sick Leave</SelectItem>
                <SelectItem value={LeaveType.CASUAL_LEAVE}>Casual Leave</SelectItem>
                <SelectItem value={LeaveType.EARNED_LEAVE}>Earned Leave</SelectItem>
                <SelectItem value={LeaveType.COMPENSATORY_LEAVE}>
                  Compensatory Leave
                </SelectItem>
                <SelectItem value={LeaveType.LOSS_OF_PAY}>Loss of Pay</SelectItem>
                <SelectItem value={LeaveType.OTHER}>Other</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="reason">Reason</Label>
            <Textarea
              id="reason"
              value={formData.reason}
              onChange={(e) =>
                setFormData({ ...formData, reason: e.target.value })
              }
              placeholder="Please provide a reason for your leave request"
              required
              rows={4}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Submitting...
                </>
              ) : (
                "Submit Request"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

