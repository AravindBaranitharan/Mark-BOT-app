"use client";

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Calendar,
  Plus,
  CalendarCheck,
  Clock,
  CheckCircle2,
  XCircle,
  FileX,
} from "lucide-react";
import { format, isSameDay } from "date-fns";
import { LeaveRequestStatus } from "@prisma/client";

interface PendingRequestsCardProps {
  pendingLeaves: any[];
  onRequestLeave: () => void;
}

export function PendingRequestsCard({
  pendingLeaves,
  onRequestLeave,
}: PendingRequestsCardProps) {
  // Get last 3 leave requests, sorted by creation date (newest first)
  const recentLeaves = [...pendingLeaves]
    .sort(
      (a, b) =>
        new Date(b.createdAt || b.startDate).getTime() -
        new Date(a.createdAt || a.startDate).getTime()
    )
    .slice(0, 3);

  const getStatusBadge = (status: LeaveRequestStatus) => {
    switch (status) {
      case "PENDING":
        return (
          <Badge variant="secondary" className="text-xs">
            <Clock className="h-3 w-3 mr-1" />
            Pending
          </Badge>
        );
      case "APPROVED":
        return (
          <Badge className="bg-green-500/30 text-green-700 dark:text-green-400 border-green-500/50 text-xs">
            <CheckCircle2 className="h-3 w-3 mr-1" />
            Approved
          </Badge>
        );
      case "REJECTED":
        return (
          <Badge className="bg-red-500/30 text-red-700 dark:text-red-400 border-red-500/50 text-xs">
            <XCircle className="h-3 w-3 mr-1" />
            Rejected
          </Badge>
        );
      case "CANCELLED":
        return (
          <Badge variant="outline" className="text-xs">
            Cancelled
          </Badge>
        );
      default:
        return (
          <Badge variant="secondary" className="text-xs">
            {status}
          </Badge>
        );
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2 text-lg font-semibold">
            <CalendarCheck className="h-5 w-5 text-primary" />
            Leave Request
          </CardTitle>
        </div>
        <CardDescription className="mt-1">
          Your recent leave requests
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {recentLeaves.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-6 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-muted mb-3">
              <FileX className="h-5 w-5 text-muted-foreground" />
            </div>
            <p className="text-sm font-medium mb-1">No leave requests</p>
            <p className="text-xs text-muted-foreground">
              You haven't submitted any leave requests yet
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {recentLeaves.map((leave) => (
              <div
                key={leave.id}
                className="p-3 rounded-lg border bg-card hover:bg-muted/50 transition-colors"
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <Calendar className="h-4 w-4 text-muted-foreground" />
                    <span className="text-sm font-medium">
                      {isSameDay(
                        new Date(leave.startDate),
                        new Date(leave.endDate)
                      ) ? (
                        format(new Date(leave.startDate), "MMM d")
                      ) : (
                        <>
                          {format(new Date(leave.startDate), "MMM d")} -{" "}
                          {format(new Date(leave.endDate), "MMM d")}
                        </>
                      )}
                    </span>
                  </div>
                  {getStatusBadge(leave.status)}
                </div>
                <div className="flex items-center justify-between mb-2">
                  <Badge variant="outline" className="text-xs">
                    {leave.leaveType.replace(/_/g, " ")}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground line-clamp-2">
                  {leave.reason}
                </p>
              </div>
            ))}
          </div>
        )}

        <div className="border-t pt-4 space-y-2">
          <Button
            onClick={onRequestLeave}
            variant="outline"
            className="w-full"
            size="sm"
          >
            <Plus className="h-4 w-4 mr-2" />
            Request Leave
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
