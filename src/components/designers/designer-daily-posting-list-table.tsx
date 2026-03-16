"use client";

import { useState, useEffect, useCallback } from "react";
import { logger } from "@/lib/logger";
import { useAblyChannels } from "@/contexts/ably-provider";
import { useSession } from "next-auth/react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { format, parse } from "date-fns";
import {
  CheckCircle2,
  Clock,
  Calendar as CalendarIcon,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { PostingDateDetailsDialog } from "@/components/social-media/posting-date-details-dialog";
import { formatDateLocal, getNowLocal } from "@/lib/utils";

/**
 * Convert 24-hour time string (HH:MM) to 12-hour format with AM/PM
 * Uses IST (Indian Standard Time) for local timezone
 * @param time24 - Time string in 24-hour format (e.g., "14:30" or "09:00")
 * @returns Formatted time string in 12-hour format (e.g., "2:30 PM" or "9:00 AM")
 */
function formatTime12Hour(time24: string): string {
  if (!time24 || !time24.includes(":")) {
    return time24 || "-";
  }

  try {
    const [hours, minutes] = time24.split(":").map(Number);

    if (isNaN(hours) || isNaN(minutes)) {
      return time24;
    }

    // Create a date object with today's date and the specified time in local timezone (IST)
    const now = new Date();
    const timeDate = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      hours,
      minutes,
    );

    // Format using date-fns with 12-hour format
    return format(timeDate, "h:mm a");
  } catch (error) {
    logger.error("Error formatting time:", error);
    return time24;
  }
}

interface DailyPost {
  id: string | null;
  clientId: string;
  client: {
    id: string;
    name: string;
    email: string;
  };
  scheduledDate: Date | string;
  postingTime: string;
  status: string;
  isBacklog: boolean;
  postedDate?: string | null;
  plannedDate?: string | null;
  videoMonth?: string | null;
  reelSequenceNumber?: number | null;
}

interface DesignerDailyPostingListTableProps {
  designerId: string;
  selectedDate: Date;
  showAllPosts?: boolean; // If true, show all posts from all designers (for Directors/PMs)
}

export function DesignerDailyPostingListTable({
  designerId,
  selectedDate,
  showAllPosts = false,
}: DesignerDailyPostingListTableProps) {
  const { data: session } = useSession();
  const [posts, setPosts] = useState<DailyPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [detailsDialogOpen, setDetailsDialogOpen] = useState(false);
  const [updatingRecordId, setUpdatingRecordId] = useState<string | null>(null);

  // Calculate total count for each videoMonth across all posts (all records with that month, regardless of status)
  // This is used for display purposes, but individual records show their reelSequenceNumber
  const getMonthCount = (
    videoMonth: string | null | undefined,
    clientId: string,
  ): number => {
    if (!videoMonth) return 0;
    return posts.filter(
      (p) => p.videoMonth === videoMonth && p.clientId === clientId,
    ).length;
  };

  // Initial fetch for designer daily posts
  useEffect(() => {
    if (!designerId || !selectedDate) return;
    const dateParam = format(selectedDate, "yyyy-MM-dd");
    let cancelled = false;
    setLoading(true);
    fetch(`/api/designers/${designerId}/daily-posts?date=${dateParam}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((result: any) => {
        if (cancelled) return;
        if (result?.success) setPosts(result.data || []);
      })
      .catch((err) => {
        if (!cancelled) {
          logger.error("Failed to fetch daily posts:", err);
          toast.error("Failed to load posting list");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [designerId, selectedDate]);

  const dateParam = selectedDate ? format(selectedDate, "yyyy-MM-dd") : "";
  const handlePostingUpdate = useCallback(
    (data: { action?: string; record?: any }) => {
      if (!selectedDate || !data.record?.id) return;
      const updatedRecord = data.record;
      if (!updatedRecord.scheduledDate) {
        if (data.action === "deleted") {
          setPosts((prev) => prev.filter((p) => p.id !== updatedRecord.id));
        }
        return;
      }
      const recordDate = format(new Date(updatedRecord.scheduledDate), "yyyy-MM-dd");
      const transformedRecord: DailyPost = {
        id: updatedRecord.id,
        clientId: updatedRecord.clientId,
        client: updatedRecord.client || { id: updatedRecord.clientId, name: "", email: "" },
        scheduledDate: updatedRecord.scheduledDate,
        postingTime: updatedRecord.schedule?.postingTime || "",
        status: updatedRecord.status,
        isBacklog: updatedRecord.isBacklog || false,
        postedDate: updatedRecord.postedDate,
        plannedDate: updatedRecord.plannedDate,
        videoMonth: updatedRecord.videoMonth,
        reelSequenceNumber: updatedRecord.reelSequenceNumber,
      };
      if (recordDate === dateParam) {
        if (data.action === "created") {
          setPosts((prev) => {
            const exists = prev.some((p) => p.id === transformedRecord.id);
            if (exists) return prev.map((p) => (p.id === transformedRecord.id ? transformedRecord : p));
            return [...prev, transformedRecord];
          });
        } else if (data.action === "updated" || data.action === "status-changed") {
          setPosts((prev) =>
            prev.map((p) => (p.id === transformedRecord.id ? transformedRecord : p)),
          );
        }
      } else {
        setPosts((prev) => prev.filter((p) => p.id !== updatedRecord.id));
      }
    },
    [dateParam, selectedDate],
  );

  useAblyChannels(
    designerId && dateParam
      ? ["posting-records:created", "posting-records:updated", "posting-records:status-changed"]
      : [],
    handlePostingUpdate,
  );

  const handleStatusUpdate = () => {
    // Ably will handle updates automatically
  };

  const handleViewDetails = (
    recordId: string | null,
    clientId: string,
    mode: "plan" | "default" = "default",
  ) => {
    if (recordId) {
      setSelectedRecordId(recordId);
      setDetailsDialogOpen(true);
      // Store the mode for the dialog (we'll pass it via a separate state)
      setDialogMode(mode);
    }
  };

  const [dialogMode, setDialogMode] = useState<"plan" | "default">("default");

  const handleStatusChange = async (
    recordId: string | null,
    newStatus: "posted" | "missed",
  ) => {
    if (!recordId) return;

    // Store previous state for rollback
    const previousPosts = [...posts];

    // Determine the actual status to set based on current status and new status
    const post = posts.find((p) => p.id === recordId);
    if (!post) return;

    let statusToSet: string;

    // Status transition logic:
    // - If current is "planned" and newStatus is "posted" → "planned_posted"
    // - Otherwise, use newStatus directly
    if (post.status === "planned" && newStatus === "posted") {
      statusToSet = "planned_posted";
    } else {
      statusToSet = newStatus;
    }

    // Optimistic update - update UI immediately
    setPosts((prev) =>
      prev.map((p) =>
        p.id === recordId
          ? {
              ...p,
              status: statusToSet,
              // Set isBacklog for missed, clear for posted
              isBacklog: statusToSet === "missed",
              // Clear plannedDate and postedDate for missed
              ...(statusToSet === "missed"
                ? {
                    plannedDate: null,
                    postedDate: null,
                  }
                : {}),
              // Set postedDate for posted/planned_posted (using IST)
              ...(statusToSet === "posted" || statusToSet === "planned_posted"
                ? {
                    postedDate: formatDateLocal(getNowLocal()),
                    plannedDate:
                      statusToSet === "planned_posted"
                        ? post.plannedDate
                        : null,
                  }
                : {}),
            }
          : p,
      ),
    );

    setUpdatingRecordId(recordId);

    try {
      const response = await fetch(`/api/posting-records/${recordId}/status`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          status: statusToSet,
        }),
      });

      const result = await response.json();

      if (result.success) {
        // Update with actual server data (includes all fields like plannedDate, etc.)
        setPosts((prev) =>
          prev.map((p) =>
            p.id === recordId
              ? {
                  ...p,
                  ...result.data,
                  scheduledDate:
                    typeof result.data.scheduledDate === "string"
                      ? result.data.scheduledDate
                      : formatDateLocal(new Date(result.data.scheduledDate)),
                }
              : p,
          ),
        );

        toast.success(
          statusToSet === "posted"
            ? "Post marked as posted successfully"
            : statusToSet === "planned_posted"
              ? "Planned post marked as posted successfully"
              : "Post marked as missed successfully",
        );

        // SSE will handle the update automatically
        handleStatusUpdate();
      } else {
        // Rollback on error
        setPosts(previousPosts);
        toast.error(result.error || "Failed to update status");
      }
    } catch (error) {
      // Rollback on network error
      setPosts(previousPosts);
      logger.error("Failed to update status:", error);
      toast.error("Failed to update status");
    } finally {
      setUpdatingRecordId(null);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "posted":
        return (
          <Badge className="bg-green-500/30 text-green-700 dark:text-green-400 border-green-500/50">
            <CheckCircle2 className="h-3 w-3 mr-1" />
            Posted
          </Badge>
        );
      case "planned_posted":
        return (
          <Badge className="bg-purple-500/30 text-purple-700 dark:text-purple-400 border-purple-500/50">
            <CheckCircle2 className="h-3 w-3 mr-1" />
            Planned Posted
          </Badge>
        );
      case "missed":
        return (
          <Badge className="bg-red-500/30 text-red-700 dark:text-red-400 border-red-500/50">
            <Clock className="h-3 w-3 mr-1" />
            Missed
          </Badge>
        );
      case "planned":
        return (
          <Badge className="bg-yellow-500/30 text-yellow-700 dark:text-yellow-400 border-yellow-500/50">
            <CalendarIcon className="h-3 w-3 mr-1" />
            Planned
          </Badge>
        );
      case "posting_date":
        return (
          <Badge className="bg-blue-500/30 text-blue-700 dark:text-blue-400 border-blue-500/50">
            <CalendarIcon className="h-3 w-3 mr-1" />
            Posting Date
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="text-xs">
            Pending
          </Badge>
        );
    }
  };

  /** Human-readable label for status when Actions column shows no buttons (match inline client panel) */
  const getStatusDisplayLabel = (status: string | undefined) => {
    switch (status) {
      case "posted":
        return "Posted";
      case "planned_posted":
        return "Planned Posted";
      case "missed":
        return "Missed";
      case "planned":
        return "Planned";
      case "posting_date":
        return "Posting Date";
      default:
        return "Pending";
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    );
  }

  return (
    <>
      <div className="rounded-md border overflow-x-auto min-w-0">
        <div className="min-w-[600px]">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-xs sm:text-sm whitespace-nowrap">
                  Date
                </TableHead>
                <TableHead className="text-xs sm:text-sm whitespace-nowrap">
                  Client Name
                </TableHead>
                <TableHead className="text-xs sm:text-sm whitespace-nowrap">
                  Month
                </TableHead>
                <TableHead className="text-xs sm:text-sm whitespace-nowrap">
                  Count
                </TableHead>
                <TableHead className="text-xs sm:text-sm whitespace-nowrap">
                  Time
                </TableHead>
                <TableHead className="text-xs sm:text-sm whitespace-nowrap">
                  Status
                </TableHead>
                <TableHead className="text-right text-xs sm:text-sm whitespace-nowrap">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {posts.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-12">
                    <CalendarIcon className="h-12 w-12 mx-auto text-muted-foreground opacity-50 mb-4" />
                    <h3 className="text-base sm:text-lg font-semibold mb-2">
                      No posts scheduled
                    </h3>
                    <p className="text-xs sm:text-sm text-muted-foreground">
                      No posts are scheduled for{" "}
                      {format(selectedDate, "MMMM d, yyyy")}
                    </p>
                  </TableCell>
                </TableRow>
              ) : (
                posts.map((post, index) => {
                  const scheduledDate =
                    typeof post.scheduledDate === "string"
                      ? new Date(post.scheduledDate)
                      : post.scheduledDate;
                  const monthDisplay = post.videoMonth
                    ? format(
                        parse(
                          post.videoMonth + "-01",
                          "yyyy-MM-dd",
                          new Date(),
                        ),
                        "MMM yyyy",
                      )
                    : "-";
                  const sequenceNumber = post.reelSequenceNumber || null;

                  // Use post.id if available, otherwise fallback to clientId-date-index for uniqueness
                  const uniqueKey = post.id
                    ? post.id
                    : `${post.clientId}-${format(scheduledDate, "yyyy-MM-dd")}-${index}`;

                  return (
                    <TableRow key={uniqueKey}>
                      <TableCell className="font-medium text-xs sm:text-sm">
                        {format(scheduledDate, "MMM d, yyyy")}
                      </TableCell>
                      <TableCell className="font-medium text-xs sm:text-sm">
                        {post.client.name}
                      </TableCell>
                      <TableCell className="text-xs sm:text-sm">
                        {monthDisplay}
                      </TableCell>
                      <TableCell className="text-xs sm:text-sm">
                        {sequenceNumber !== null ? (
                          <span className="font-semibold">
                            {sequenceNumber}
                          </span>
                        ) : post.videoMonth ? (
                          <span className="text-muted-foreground">-</span>
                        ) : (
                          "-"
                        )}
                      </TableCell>
                      <TableCell className="text-xs sm:text-sm">
                        {post.postingTime
                          ? formatTime12Hour(post.postingTime)
                          : "-"}
                      </TableCell>
                      <TableCell className="text-xs sm:text-sm">
                        {getStatusBadge(post.status)}
                      </TableCell>
                      <TableCell className="text-right text-xs sm:text-sm">
                        {(() => {
                          const isUpdating = updatingRecordId === post.id;
                          const currentStatus = post.status;

                          // Show "Posted" and "Missed" buttons for: pending, planned, posting_date (match inline client panel)
                          if (
                            currentStatus === "pending" ||
                            !currentStatus ||
                            currentStatus === "" ||
                            currentStatus === "planned" ||
                            currentStatus === "posting_date"
                          ) {
                            return (
                              <div className="flex gap-2">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleStatusChange(post.id, "posted");
                                  }}
                                  disabled={isUpdating}
                                  className="text-xs"
                                >
                                  Posted
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleStatusChange(post.id, "missed");
                                  }}
                                  disabled={isUpdating}
                                  className="text-xs"
                                >
                                  Missed
                                </Button>
                              </div>
                            );
                          }

                          // Show "Plan" button for missed (when no plannedDate exists)
                          if (currentStatus === "missed") {
                            if (post.plannedDate) {
                              return (
                                <span className="text-xs text-muted-foreground">
                                  {getStatusDisplayLabel("planned")}
                                </span>
                              );
                            } else {
                              return (
                                <div className="flex gap-2">
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleViewDetails(
                                        post.id,
                                        post.clientId,
                                        "plan",
                                      );
                                    }}
                                    disabled={isUpdating}
                                    className="text-xs"
                                  >
                                    Plan
                                  </Button>
                                </div>
                              );
                            }
                          }

                          // Show View button for posted/planned_posted (opens details dialog; match client panel pattern)
                          if (
                            currentStatus === "posted" ||
                            currentStatus === "planned_posted"
                          ) {
                            return (
                              <div className="flex gap-2">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleViewDetails(
                                      post.id,
                                      post.clientId,
                                      "default",
                                    );
                                  }}
                                  className="text-xs"
                                >
                                  View
                                </Button>
                              </div>
                            );
                          }

                          // Fallback (match client panel)
                          return (
                            <span className="text-xs text-muted-foreground">
                              -
                            </span>
                          );
                        })()}
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {selectedRecordId && (
        <PostingDateDetailsDialog
          open={detailsDialogOpen}
          onOpenChange={(open) => {
            setDetailsDialogOpen(open);
            if (!open) {
              setDialogMode("default");
            }
          }}
          recordId={selectedRecordId}
          onStatusUpdate={handleStatusUpdate}
          mode={dialogMode}
        />
      )}
    </>
  );
}
