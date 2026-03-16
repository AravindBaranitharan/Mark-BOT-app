"use client";

import { useState, useEffect, useCallback } from "react";
import { useSession } from "next-auth/react";
import { logger } from "@/lib/logger";
import { useAblyChannel } from "@/contexts/ably-provider";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { format, isSameDay } from "date-fns";
import { LeaveRequestStatus } from "@prisma/client";
import {
  CheckCircle2,
  XCircle,
  Clock,
  CalendarCheck,
  AlertCircle,
} from "lucide-react";

interface RequestStatusSectionProps {
  activeTab?: string;
  onTabChange?: (tab: string) => void;
  // Layout variant: full card (default) or bare table for embedding inside another card
  variant?: "card" | "bare";
}

export function RequestStatusSection({ variant = "card" }: RequestStatusSectionProps) {
  const { data: session } = useSession();
  const userId = session?.user?.id;
  const [loading, setLoading] = useState(true);
  const [leaveRequests, setLeaveRequests] = useState<any[]>([]);

  const fetchRequests = useCallback(async () => {
    try {
      setLoading(true);
      const leaveRes = await fetch("/api/leave-requests");
      const leaveJson = await leaveRes.json();
      if (leaveJson.success) setLeaveRequests(leaveJson.data || []);
    } catch (error) {
      logger.error("Failed to fetch requests:", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  useAblyChannel(
    userId ? `leave-requests:user:${userId}` : "",
    useCallback(() => {
      fetchRequests();
    }, [fetchRequests]),
  );

  const getStatusBadge = (request: any) => {
    const status = request.status;
    const attendanceStatus = request.attendanceStatus;

    // If approved and attendanceStatus is LEAVE, show Loss of Pay
    if (status === "APPROVED" && attendanceStatus === "LEAVE") {
      return (
        <Badge className="bg-purple-500/30 text-purple-700 dark:text-purple-400 border-purple-500/50">
          <CalendarCheck className="h-3 w-3 mr-1" />
          Loss of Pay
        </Badge>
      );
    }

    switch (status) {
      case "PENDING":
        return (
          <Badge className="bg-yellow-500/30 text-yellow-700 dark:text-yellow-400 border-yellow-500/50">
            <Clock className="h-3 w-3 mr-1" />
            Pending
          </Badge>
        );
      case "APPROVED":
        return (
          <Badge className="bg-green-500/30 text-green-700 dark:text-green-400 border-green-500/50">
            <CheckCircle2 className="h-3 w-3 mr-1" />
            Approved
          </Badge>
        );
      case "REJECTED":
        return (
          <Badge className="bg-red-500/30 text-red-700 dark:text-red-400 border-red-500/50">
            <XCircle className="h-3 w-3 mr-1" />
            Rejected
          </Badge>
        );
      case "CANCELLED":
        return (
          <Badge variant="outline" className="border-muted-foreground/50">
            Cancelled
          </Badge>
        );
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  const allRequests = [
    ...leaveRequests.map((r) => ({ ...r, type: "leave" })),
  ].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const renderTable = (requests: any[]) => {
    if (loading) {
      return (
        <div className="space-y-4">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      );
    }

    if (requests.length === 0) {
      return (
        <div className="text-center py-8 text-muted-foreground">
          No requests found
        </div>
      );
    }

    return (
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date(s)</TableHead>
              <TableHead>Details</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Approver</TableHead>
              <TableHead>Reason/Notes</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {requests.map((request) => (
              <TableRow key={request.id}>
                <TableCell>
                  <div>
                    {isSameDay(
                      new Date(request.startDate),
                      new Date(request.endDate)
                    ) ? (
                      format(new Date(request.startDate), "MMM d, yyyy")
                    ) : (
                      <>
                        {format(new Date(request.startDate), "MMM d")} -{" "}
                        {format(new Date(request.endDate), "MMM d, yyyy")}
                      </>
                    )}
                  </div>
                </TableCell>
                <TableCell>
                  <div>
                    <p className="text-sm font-medium">
                      {request.leaveType?.replace(/_/g, " ")}
                    </p>
                  </div>
                </TableCell>
                <TableCell>{getStatusBadge(request)}</TableCell>
                <TableCell>
                  {request.approver ? (
                    <div>
                      <p className="text-sm">{request.approver.name}</p>
                      {request.approvedAt && (
                        <p className="text-xs text-muted-foreground">
                          {format(new Date(request.approvedAt), "MMM d, yyyy")}
                        </p>
                      )}
                    </div>
                  ) : (
                    <span className="text-muted-foreground">-</span>
                  )}
                </TableCell>
                <TableCell>
                  <div className="max-w-xs">
                    <p className="text-sm truncate">{request.reason}</p>
                    {request.rejectionReason && (
                      <p className="text-xs text-red-600 mt-1">
                        Rejection: {request.rejectionReason}
                      </p>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    );
  };

  const content = renderTable(allRequests);

  if (variant === "bare") {
    return content;
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>My Requests</CardTitle>
        <CardDescription>
          View the status of your leave requests
        </CardDescription>
      </CardHeader>
      <CardContent>{content}</CardContent>
    </Card>
  );
}
