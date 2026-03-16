"use client";

import { useState, useEffect } from "react";
import { logger } from "@/lib/logger";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Loader2, CheckCircle2, XCircle, Home } from "lucide-react";
import { format } from "date-fns";
import { AttendanceStatus } from "@prisma/client";
import { formatDateLocal, toLocalISOString, getTodayLocal } from "@/lib/utils";

interface MarkAttendanceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
  todayAttendance?: any;
}

export function MarkAttendanceDialog({
  open,
  onOpenChange,
  onSuccess,
  todayAttendance,
}: MarkAttendanceDialogProps) {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    status: "PRESENT" as AttendanceStatus,
    checkInTime: "",
    checkOutTime: "",
    notes: "",
  });

  useEffect(() => {
    if (todayAttendance) {
      // Handle legacy WFH entries (stored as PRESENT with "work from home" in notes)
      let status = todayAttendance.status || "PRESENT";
      if (status === "PRESENT" && todayAttendance.notes?.toLowerCase().includes("work from home")) {
        status = "WORK_FROM_HOME";
      }
      
      setFormData({
        status: status as AttendanceStatus,
        checkInTime: todayAttendance.checkInTime
          ? format(new Date(todayAttendance.checkInTime), "HH:mm")
          : "",
        checkOutTime: todayAttendance.checkOutTime
          ? format(new Date(todayAttendance.checkOutTime), "HH:mm")
          : "",
        notes: todayAttendance.notes || "",
      });
    } else {
      // Set default check-in time to current time
      const now = new Date();
      setFormData({
        status: "PRESENT",
        checkInTime: format(now, "HH:mm"),
        checkOutTime: "",
        notes: "",
      });
    }
  }, [todayAttendance, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!formData.status) {
      toast.error("Please select a status");
      return;
    }

    // Optimistic update - close dialog and notify parent immediately
    const today = getTodayLocal(); // Use local timezone (IST)
    const todayStr = formatDateLocal(today);
    const checkInDateTime = formData.checkInTime
      ? new Date(`${todayStr}T${formData.checkInTime}`)
      : null;
    const checkOutDateTime = formData.checkOutTime
      ? new Date(`${todayStr}T${formData.checkOutTime}`)
      : null;

    // Optimistically close dialog and notify parent
    onOpenChange(false);
    onSuccess?.(); // Notify parent optimistically

    setLoading(true);

    try {
      const response = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: todayStr, // Use local date format (IST)
          status: formData.status,
          checkInTime: checkInDateTime ? toLocalISOString(checkInDateTime) : null, // Use local timezone
          checkOutTime: checkOutDateTime ? toLocalISOString(checkOutDateTime) : null, // Use local timezone
          notes: formData.notes || null,
        }),
      });

      const json = await response.json();
      if (json.success) {
        toast.success("Attendance marked successfully");
        // Parent will refresh with actual data via onSuccess
      } else {
        // Rollback - re-open dialog on error
        onOpenChange(true);
        toast.error(json.error || "Failed to mark attendance");
      }
    } catch (error) {
      // Rollback - re-open dialog on error
      onOpenChange(true);
      logger.error("Mark attendance error:", error);
      toast.error("Failed to mark attendance");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5" />
            Mark Attendance - {format(new Date(), "MMMM d, yyyy")}
          </DialogTitle>
          <DialogDescription>
            Mark your attendance for today with check-in/check-out times
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="status">Status</Label>
            <Select
              value={formData.status}
              onValueChange={(value) =>
                setFormData({ ...formData, status: value as AttendanceStatus })
              }
              required
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="PRESENT">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-green-600" />
                    Present
                  </div>
                </SelectItem>
                <SelectItem value="WORK_FROM_HOME">
                  <div className="flex items-center gap-2">
                    <Home className="h-4 w-4 text-purple-600" />
                    Work From Home
                  </div>
                </SelectItem>
                <SelectItem value="ABSENT">
                  <div className="flex items-center gap-2">
                    <XCircle className="h-4 w-4 text-red-600" />
                    Absent
                  </div>
                </SelectItem>
              </SelectContent>
            </Select>
          </div>


          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="checkInTime">Check-in Time</Label>
              <Input
                id="checkInTime"
                type="time"
                value={formData.checkInTime}
                onChange={(e) =>
                  setFormData({ ...formData, checkInTime: e.target.value })
                }
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="checkOutTime">Check-out Time</Label>
              <Input
                id="checkOutTime"
                type="time"
                value={formData.checkOutTime}
                onChange={(e) =>
                  setFormData({ ...formData, checkOutTime: e.target.value })
                }
                min={formData.checkInTime}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="notes">Notes (Optional)</Label>
            <Textarea
              id="notes"
              value={formData.notes}
              onChange={(e) =>
                setFormData({ ...formData, notes: e.target.value })
              }
              placeholder="Add any additional notes"
              rows={3}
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
                  Saving...
                </>
              ) : (
                "Mark Attendance"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

