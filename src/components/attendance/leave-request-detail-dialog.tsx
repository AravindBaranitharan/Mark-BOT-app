"use client";

import { useEffect, useState } from "react";
import { LeaveType } from "@prisma/client";
import { logger } from "@/lib/logger";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { format, isSameDay } from "date-fns";
import { User, Calendar, FileText, MessageSquare } from "lucide-react";
import { toast } from "sonner";

interface LeaveRequestDetailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leaveRequest: {
    id: string;
    startDate: string | Date;
    endDate: string | Date;
    leaveType: string;
    reason: string;
    status: string;
    attendanceStatus?: string | null;
    user?: {
      id: string;
      name: string | null;
      email: string | null;
      role?: string | null;
    } | null;
  } | null;
  onApproved?: () => void;
  /** False when the viewer may not decide this request (their own, or a Project
   *  Manager's request when they are not a Director) */
  canDecide?: boolean;
}

export function LeaveRequestDetailDialog({
  open,
  onOpenChange,
  leaveRequest,
  onApproved,
  canDecide = true,
}: LeaveRequestDetailDialogProps) {
  const [loading, setLoading] = useState(false);
  const [selectedType, setSelectedType] = useState<string | null>(null);

  // Start from the request's own type each time a request is opened
  useEffect(() => {
    setSelectedType(null);
  }, [leaveRequest?.id, open]);

  if (!leaveRequest) return null;

  const isSingleDay = isSameDay(
    new Date(leaveRequest.startDate),
    new Date(leaveRequest.endDate)
  );

  const handleReject = async () => {
    if (!leaveRequest) return;

    setLoading(true);
    try {
      const response = await fetch(
        `/api/leave-requests/${leaveRequest.id}/approve`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            approved: false,
            rejectionReason: null, // No reason required
          }),
        }
      );

      const json = await response.json();
      if (json.success) {
        toast.success("Leave request rejected");
        onOpenChange(false);
        onApproved?.();
      } else {
        toast.error(json.error || "Failed to reject leave request");
      }
    } catch (error) {
      logger.error("Failed to reject leave request:", error);
      toast.error("Failed to reject leave request");
    } finally {
      setLoading(false);
    }
  };

  // Change the type on its own, without approving or rejecting. If the leave is already
  // approved the server re-applies the paid / Loss of Pay split to attendance.
  const handleChangeType = async () => {
    if (!leaveRequest || !selectedType) return;

    setLoading(true);
    try {
      const response = await fetch(
        `/api/leave-requests/${leaveRequest.id}/type`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ leaveType: selectedType }),
        },
      );
      const json = await response.json();
      if (json.success) {
        const lop = json.meta?.lopDays ?? 0;
        toast.success(
          lop > 0
            ? `Leave type updated. ${lop} day(s) are Loss of Pay.`
            : "Leave type updated",
        );
        onOpenChange(false);
        onApproved?.();
      } else {
        toast.error(json.error || "Failed to change leave type");
      }
    } catch (error) {
      logger.error("Failed to change leave type:", error);
      toast.error("Failed to change leave type");
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async () => {
    if (!leaveRequest) return;

    setLoading(true);
    try {
      const response = await fetch(
        `/api/leave-requests/${leaveRequest.id}/approve`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            approved: true,
            ...(selectedType &&
              selectedType !== leaveRequest.leaveType && {
                leaveType: selectedType,
              }),
          }),
        }
      );

      const json = await response.json();
      if (json.success) {
        const lop = json.meta?.lopDays ?? 0;
        const message =
          lop > 0
            ? `Leave approved. ${lop} day(s) beyond the monthly paid limit are Loss of Pay.`
            : "Leave approved";
        toast.success(message);
        onOpenChange(false);
        onApproved?.();
      } else {
        toast.error(json.error || "Failed to update leave request");
      }
    } catch (error) {
      logger.error("Failed to approve leave request:", error);
      toast.error("Failed to update leave request");
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "PENDING":
        return (
          <Badge
            variant="outline"
            className="bg-yellow-500/10 text-yellow-700 dark:text-yellow-400"
          >
            Pending
          </Badge>
        );
      case "APPROVED":
        return (
          <Badge
            variant="outline"
            className="bg-green-500/10 text-green-700 dark:text-green-400"
          >
            Approved
          </Badge>
        );
      case "REJECTED":
        return (
          <Badge
            variant="outline"
            className="bg-red-500/10 text-red-700 dark:text-red-400"
          >
            Rejected
          </Badge>
        );
      case "LOSS_OF_PAY":
        return (
          <Badge
            variant="outline"
            className="bg-purple-500/10 text-purple-700 dark:text-purple-400"
          >
            Loss of Pay
          </Badge>
        );
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Leave Request Details</DialogTitle>
          <DialogDescription>
            Review, approve, reject, or mark as Loss of Pay
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-4">
          {/* Staff Member */}
          <div className="flex items-start gap-3">
            <div className="flex items-center justify-center w-10 h-10 rounded-full bg-primary/10 flex-shrink-0">
              <User className="h-5 w-5 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-muted-foreground mb-1">
                Staff Member
              </p>
              <p className="text-base font-semibold truncate">
                {leaveRequest.user?.name ||
                  leaveRequest.user?.email ||
                  "Unknown"}
              </p>
            </div>
            <div className="flex-shrink-0">
              {getStatusBadge(
                leaveRequest.attendanceStatus === "LEAVE"
                  ? "LOSS_OF_PAY"
                  : leaveRequest.status
              )}
            </div>
          </div>

          {/* Date/Date Range */}
          <div className="flex items-start gap-3">
            <div className="flex items-center justify-center w-10 h-10 rounded-full bg-primary/10 flex-shrink-0">
              <Calendar className="h-5 w-5 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-muted-foreground mb-1">
                {isSingleDay ? "Date" : "Date Range"}
              </p>
              {isSingleDay ? (
                <p className="text-base font-semibold">
                  {format(new Date(leaveRequest.startDate), "MMMM d, yyyy")}
                </p>
              ) : (
                <p className="text-base font-semibold">
                  {format(new Date(leaveRequest.startDate), "MMMM d, yyyy")} -{" "}
                  {format(new Date(leaveRequest.endDate), "MMMM d, yyyy")}
                </p>
              )}
            </div>
          </div>

          {/* Leave Type */}
          <div className="flex items-start gap-3">
            <div className="flex items-center justify-center w-10 h-10 rounded-full bg-primary/10 flex-shrink-0">
              <FileText className="h-5 w-5 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-muted-foreground mb-1">
                Leave Type
              </p>
              {/* Only approvers see this dialog; they can change the type at any time,
                  including to types staff can't request themselves */}
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={selectedType ?? leaveRequest.leaveType}
                  onValueChange={setSelectedType}
                  disabled={loading || !canDecide}
                >
                  <SelectTrigger
                    className="h-9 w-full sm:w-64"
                    aria-label="Leave type"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.values(LeaveType).map((type) => (
                      <SelectItem key={type} value={type}>
                        {type
                          .split("_")
                          .map((w) => w.charAt(0) + w.slice(1).toLowerCase())
                          .join(" ")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedType && selectedType !== leaveRequest.leaveType && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={handleChangeType}
                    disabled={loading}
                  >
                    {loading ? "Saving..." : "Save type"}
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Reason */}
          <div className="flex items-start gap-3">
            <div className="flex items-center justify-center w-10 h-10 rounded-full bg-primary/10 flex-shrink-0">
              <MessageSquare className="h-5 w-5 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-muted-foreground mb-1">
                Reason
              </p>
              <p className="text-sm text-foreground whitespace-pre-wrap break-words">
                {leaveRequest.reason}
              </p>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          {/* Paid vs Loss of Pay is worked out automatically (2 paid sick/casual days a
              month). Approved requests need no button: change the type above if needed. */}
          {leaveRequest.status === "PENDING" && !canDecide && (
            <p className="w-full text-sm text-muted-foreground">
              Awaiting approval. Only a Director can decide this request.
            </p>
          )}
          {leaveRequest.status === "PENDING" && canDecide && (
            <div className="flex flex-col sm:flex-row gap-2 w-full">
              <Button
                variant="default"
                onClick={handleApprove}
                disabled={loading}
                className="flex-1"
              >
                {loading ? "Processing..." : "Approve Leave"}
              </Button>
              <Button
                variant="destructive"
                onClick={handleReject}
                disabled={loading}
                className="flex-1"
              >
                {loading ? "Processing..." : "Reject"}
              </Button>
            </div>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
