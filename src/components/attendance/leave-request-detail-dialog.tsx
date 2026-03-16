"use client";

import { useState } from "react";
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
    } | null;
  } | null;
  onApproved?: () => void;
}

export function LeaveRequestDetailDialog({
  open,
  onOpenChange,
  leaveRequest,
  onApproved,
}: LeaveRequestDetailDialogProps) {
  const [loading, setLoading] = useState(false);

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

  const handleApprove = async (attendanceStatus: "ABSENT" | "LEAVE") => {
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
            attendanceStatus: attendanceStatus,
          }),
        }
      );

      const json = await response.json();
      if (json.success) {
        const isStatusChange = leaveRequest.status === "APPROVED";
        const message =
          attendanceStatus === "ABSENT"
            ? isStatusChange
              ? "Leave status updated to Mark Leave"
              : "Leave marked successfully"
            : isStatusChange
            ? "Leave status updated to Loss of Pay"
            : "Leave marked as Loss of Pay";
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
              <p className="text-base font-semibold">
                {leaveRequest.leaveType.replace(/_/g, " ")}
              </p>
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
          {/* Show buttons based on current status */}
          {leaveRequest.status !== "REJECTED" &&
            leaveRequest.status !== "CANCELLED" && (
              <>
                {/* If marked as Loss of Pay, show only "Mark Leave" button to switch */}
                {leaveRequest.attendanceStatus === "LEAVE" ? (
                  <Button
                    variant="default"
                    onClick={() => handleApprove("ABSENT")}
                    disabled={loading}
                    className="w-full sm:w-auto"
                  >
                    {loading ? "Processing..." : "Mark Leave"}
                  </Button>
                ) : leaveRequest.status === "PENDING" ? (
                  /* If pending, show approve, loss of pay, and reject buttons (reject on the right) */
                  <div className="flex flex-col sm:flex-row gap-2 w-full">
                    <Button
                      variant="default"
                      onClick={() => handleApprove("ABSENT")}
                      disabled={loading}
                      className="flex-1"
                    >
                      {loading ? "Processing..." : "Approve Leave"}
                    </Button>
                    <Button
                      variant="default"
                      onClick={() => handleApprove("LEAVE")}
                      disabled={loading}
                      className="flex-1"
                    >
                      {loading ? "Processing..." : "Loss of Pay"}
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
                ) : (
                  /* If marked as Mark Leave (ABSENT or APPROVED with no attendanceStatus), show only "Loss of Pay" button to switch */
                  <Button
                    variant="default"
                    onClick={() => handleApprove("LEAVE")}
                    disabled={loading}
                    className="w-full sm:w-auto"
                  >
                    {loading ? "Processing..." : "Loss of Pay"}
                  </Button>
                )}
              </>
            )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
