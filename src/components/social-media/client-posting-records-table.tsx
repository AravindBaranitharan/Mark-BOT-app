"use client";

import React, { useState, useEffect, useCallback } from "react";
import { logger } from "@/lib/logger";
import { useAblyChannel } from "@/contexts/ably-provider";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { format, startOfMonth, parse } from "date-fns";
import {
  CheckCircle2,
  XCircle,
  Calendar as CalendarIcon,
  Clock,
  X,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { PostingDateDetailsDialog } from "./posting-date-details-dialog";
import { formatDateLocal, getNowLocal } from "@/lib/utils";
import { useSocialMediaAccess } from "@/hooks/use-social-media-access";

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

interface PostingRecord {
  id: string;
  scheduledDate: string | Date;
  status: string;
  isBacklog?: boolean;
  postedDate?: string | Date | null;
  plannedDate?: string | Date | null;
  videoMonth?: string | null;
  reelSequenceNumber?: number | null;
  reelId?: string | null;
  reelTitle?: string | null;
  notes?: string | null;
}

interface StashedReel {
  id: string;
  topics: string;
  videoStatus?: string | null;
  shoot?: {
    id: string;
    title?: string | null;
    date?: string | null;
  } | null;
}

interface ClientPostingRecordsTableProps {
  clientId: string;
  month?: Date;
  onStatusUpdate?: () => void;
  /** When true, show action buttons (Posted/Missed/Plan/View) even if useSocialMediaAccess is false. Use when current user is the assigned manager of this client. */
  canPerformActionsOverride?: boolean;
}

export function ClientPostingRecordsTable({
  clientId,
  month = new Date(),
  onStatusUpdate,
  canPerformActionsOverride = false,
}: ClientPostingRecordsTableProps) {
  const { hasAccess: hasSocialMediaAccess, loading: accessLoading } =
    useSocialMediaAccess();
  const canPerformPostingActions =
    hasSocialMediaAccess || canPerformActionsOverride;
  const [records, setRecords] = useState<PostingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [postingTime, setPostingTime] = useState<string>("");
  const [updatingRecordId, setUpdatingRecordId] = useState<string | null>(null);
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [detailsDialogOpen, setDetailsDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<"default" | "plan">("default");
  const [monthCounts, setMonthCounts] = useState<Map<string, number>>(
    new Map(),
  );

  // Expansion state for posted rows
  const [expandedRecordIds, setExpandedRecordIds] = useState<Set<string>>(
    new Set(),
  );
  const [selectedReelIds, setSelectedReelIds] = useState<
    Record<string, string>
  >({});
  const [reelTitles, setReelTitles] = useState<Record<string, string>>({});
  const [stashedReels, setStashedReels] = useState<StashedReel[]>([]);
  const [loadingReels, setLoadingReels] = useState(false);
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [pendingRecordId, setPendingRecordId] = useState<string | null>(null);

  // Fetch counts for all videoMonths (across all dates, not just current month view)
  useEffect(() => {
    const fetchMonthCounts = async () => {
      if (!clientId) return;

      try {
        // Fetch all records for this client (no month filter) to get accurate counts
        const response = await fetch(
          `/api/clients/${clientId}/posting-records?all=true`,
        );
        if (response.ok) {
          const result = await response.json();
          if (result.success) {
            const allRecords = result.data || [];
            const counts = new Map<string, number>();

            // Count records by videoMonth
            allRecords.forEach((r: PostingRecord) => {
              if (r.videoMonth) {
                counts.set(r.videoMonth, (counts.get(r.videoMonth) || 0) + 1);
              }
            });

            setMonthCounts(counts);
          }
        }
      } catch (error) {
        logger.error("Failed to fetch month counts:", error);
      }
    };

    fetchMonthCounts();
  }, [clientId]);

  // Calculate count for each videoMonth from the fetched counts
  const getMonthCount = (videoMonth: string | null | undefined): number => {
    if (!videoMonth) return 0;
    return monthCounts.get(videoMonth) || 0;
  };

  useEffect(() => {
    const fetchSchedule = async () => {
      try {
        const response = await fetch(
          `/api/clients/${clientId}/posting-schedule`,
        );
        if (response.ok) {
          const result = await response.json();
          if (result.success && result.data) {
            setPostingTime(result.data.postingTime || "");
          }
        }
      } catch (error) {
        logger.error("Failed to fetch posting schedule:", error);
      }
    };

    if (clientId) {
      fetchSchedule();
    }
  }, [clientId]);

  // Initial fetch for client posting records
  useEffect(() => {
    if (!clientId) return;
    const monthParam = format(startOfMonth(month), "yyyy-MM");
    let cancelled = false;
    setLoading(true);
    fetch(`/api/clients/${clientId}/posting-records?month=${monthParam}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((result: any) => {
        if (cancelled) return;
        if (result?.success) setRecords(result.data || []);
      })
      .catch((err) => {
        if (!cancelled) logger.error("Failed to fetch posting records:", err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [clientId, month]);

  // Real-time updates via Ably (client channel)
  const handlePostingUpdate = useCallback(
    (data: { action?: string; record?: any }) => {
      const updatedRecord = data.record;
      if (!updatedRecord?.id) return;

      if (data.action === "created") {
        const recordDate = new Date(updatedRecord.scheduledDate);
        const monthStart = startOfMonth(month);
        const monthEnd = new Date(monthStart);
        monthEnd.setMonth(monthEnd.getMonth() + 1);
        monthEnd.setDate(0);
        if (recordDate >= monthStart && recordDate <= monthEnd) {
          setRecords((prev) => {
            const exists = prev.some((r) => r.id === updatedRecord.id);
            if (exists) {
              return prev.map((r) => (r.id === updatedRecord.id ? updatedRecord : r));
            }
            return [...prev, updatedRecord].sort((a, b) => {
              return new Date(a.scheduledDate).getTime() - new Date(b.scheduledDate).getTime();
            });
          });
        }
        if (updatedRecord.videoMonth) {
          setMonthCounts((prev) => {
            const next = new Map(prev);
            next.set(updatedRecord.videoMonth, (next.get(updatedRecord.videoMonth) || 0) + 1);
            return next;
          });
        }
      } else if (data.action === "updated" || data.action === "status-changed") {
        setRecords((prev) => {
          const oldRecord = prev.find((r) => r.id === updatedRecord.id);
          if (oldRecord) {
            const oldVideoMonth = oldRecord.videoMonth;
            const newVideoMonth = updatedRecord.videoMonth ?? oldRecord.videoMonth;
            if (oldVideoMonth !== newVideoMonth) {
              setMonthCounts((prevCounts) => {
                const newCounts = new Map(prevCounts);
                if (oldVideoMonth && (newCounts.get(oldVideoMonth) || 0) > 0) {
                  newCounts.set(oldVideoMonth, (newCounts.get(oldVideoMonth) || 0) - 1);
                }
                if (newVideoMonth) {
                  newCounts.set(newVideoMonth, (newCounts.get(newVideoMonth) || 0) + 1);
                }
                return newCounts;
              });
            }
          }
          return prev.map((r) => {
            if (r.id !== updatedRecord.id) return r;
            return {
              ...updatedRecord,
              videoMonth: updatedRecord.videoMonth ?? r.videoMonth ?? null,
              reelSequenceNumber: updatedRecord.reelSequenceNumber != null ? updatedRecord.reelSequenceNumber : r.reelSequenceNumber,
            };
          });
        });
      }
    },
    [month],
  );

  useAblyChannel(
    clientId ? `posting-records:client:${clientId}` : "",
    handlePostingUpdate,
  );

  const handleStatusUpdate = () => {
    // SSE will handle updates automatically, just notify parent
    onStatusUpdate?.();
  };

  // Fetch stashed reels lazily - only when a row is expanded
  // This prevents unnecessary API calls on component mount

  // Collapse all expanded rows when month changes
  useEffect(() => {
    setExpandedRecordIds(new Set());
    setSelectedReelIds({});
    setReelTitles({});
  }, [month]);

  // Handle "Posted" button click - expand row instead of immediate posting
  const handlePostedClick = (recordId: string) => {
    // Expand the row
    setExpandedRecordIds((prev) => new Set(prev).add(recordId));

    // Lazy-load stashed reels only when needed (if not already loaded)
    if (stashedReels.length === 0 && !loadingReels) {
      const fetchStashedReels = async () => {
        if (!clientId) return;

        setLoadingReels(true);
        try {
          const response = await fetch(
            `/api/clients/${clientId}/stashed-reels`,
          );
          if (response.ok) {
            const result = await response.json();
            if (result.success) {
              setStashedReels(result.data || []);
            }
          }
        } catch (error) {
          logger.error("Failed to fetch stashed reels:", error);
          toast.error("Failed to load stashed reels");
        } finally {
          setLoadingReels(false);
        }
      };

      fetchStashedReels();
    }
  };

  // Handle cancel expansion
  const handleCancelExpansion = (recordId: string) => {
    setExpandedRecordIds((prev) => {
      const newSet = new Set(prev);
      newSet.delete(recordId);
      return newSet;
    });
    // Clear selections for this record
    setSelectedReelIds((prev) => {
      const updated = { ...prev };
      delete updated[recordId];
      return updated;
    });
    setReelTitles((prev) => {
      const updated = { ...prev };
      delete updated[recordId];
      return updated;
    });
  };

  // Handle submit with reel selection
  const handleSubmitWithReel = async (recordId: string) => {
    const record = records.find((r) => r.id === recordId);
    if (!record) return;

    const selectedReelId = selectedReelIds[recordId];
    const reelTitle = reelTitles[recordId]?.trim();

    // If no reel selected and no title entered, show confirmation dialog
    if (!selectedReelId && !reelTitle) {
      setPendingRecordId(recordId);
      setConfirmDialogOpen(true);
      return;
    }

    // Proceed with posting
    await handleStatusChange(
      recordId,
      "posted",
      selectedReelId || undefined,
      reelTitle || undefined,
    );

    // Close expansion
    handleCancelExpansion(recordId);
  };

  // Handle confirmation dialog submit
  const handleConfirmSubmit = async () => {
    if (!pendingRecordId) return;

    const reelTitle = reelTitles[pendingRecordId]?.trim();
    if (!reelTitle) {
      toast.error("Please enter a reel title");
      return;
    }

    await handleStatusChange(pendingRecordId, "posted", undefined, reelTitle);
    handleCancelExpansion(pendingRecordId);
    setConfirmDialogOpen(false);
    setPendingRecordId(null);
  };

  const handleStatusChange = async (
    recordId: string,
    newStatus: "posted" | "missed",
    reelId?: string,
    reelTitle?: string,
  ) => {
    // Store previous state for rollback
    const previousRecords = [...records];

    // Determine the actual status to set based on current status and new status
    const record = records.find((r) => r.id === recordId);
    if (!record) return;

    let statusToSet: string;

    // Status transition logic:
    // - If current is "planned" and newStatus is "posted" → "planned_posted"
    // - Otherwise, use newStatus directly
    if (record.status === "planned" && newStatus === "posted") {
      statusToSet = "planned_posted";
    } else {
      statusToSet = newStatus;
    }

    // Optimistic update - update UI immediately
    setRecords((prev) =>
      prev.map((r) =>
        r.id === recordId
          ? {
              ...r,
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
                        ? record.plannedDate
                        : null,
                  }
                : {}),
            }
          : r,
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
          reelId: reelId || null,
          reelTitle: reelTitle || null,
        }),
      });

      const result = await response.json();

      if (result.success) {
        // Update with actual server data; preserve videoMonth/reelSequenceNumber so Count column never resets
        const server = result.data || {};
        setRecords((prev) =>
          prev.map((r) => {
            if (r.id !== recordId) return r;
            const merged = {
              ...r,
              ...server,
              scheduledDate:
                typeof server.scheduledDate === "string"
                  ? server.scheduledDate
                  : server.scheduledDate
                    ? formatDateLocal(new Date(server.scheduledDate))
                    : r.scheduledDate,
              reelId: server.reelId ?? r.reelId ?? null,
              reelTitle: server.reelTitle ?? r.reelTitle ?? null,
              videoMonth: server.videoMonth ?? r.videoMonth ?? null,
              reelSequenceNumber:
                server.reelSequenceNumber != null
                  ? server.reelSequenceNumber
                  : r.reelSequenceNumber,
            };
            return merged;
          }),
        );

        toast.success(
          statusToSet === "posted"
            ? "Post marked as posted successfully"
            : statusToSet === "planned_posted"
              ? "Planned post marked as posted successfully"
              : "Post marked as missed successfully",
        );
        // Optimistic update already applied; SSE keeps list in sync (no refetch).
      } else {
        // Rollback on error
        setRecords(previousRecords);
        toast.error(result.error || "Failed to update status");
      }
    } catch (error) {
      // Rollback on network error
      setRecords(previousRecords);
      logger.error("Failed to update status:", error);
      toast.error("Failed to update status");
    } finally {
      setUpdatingRecordId(null);
    }
  };

  /** Human-readable label for status when Actions column shows no buttons (no permission or loading) */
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

  const getStatusBadge = (record: PostingRecord) => {
    switch (record.status) {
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

  if (loading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    );
  }

  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Date</TableHead>
            <TableHead>Month</TableHead>
            <TableHead>Count</TableHead>
            <TableHead>Time</TableHead>
            <TableHead>Actions</TableHead>
            <TableHead className="text-right">Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {records.length === 0 ? (
            <TableRow>
              <TableCell colSpan={6} className="text-center py-12">
                <CalendarIcon className="h-12 w-12 mx-auto text-muted-foreground opacity-50 mb-4" />
                <h3 className="text-base sm:text-lg font-semibold mb-2">
                  No posting records
                </h3>
                <p className="text-xs sm:text-sm text-muted-foreground">
                  No posting records found for {format(month, "MMMM yyyy")}
                </p>
              </TableCell>
            </TableRow>
          ) : (
            records.map((record) => {
              const scheduledDate =
                typeof record.scheduledDate === "string"
                  ? new Date(record.scheduledDate)
                  : record.scheduledDate;
              const isUpdating = updatingRecordId === record.id;
              const plannedDate = record.plannedDate
                ? typeof record.plannedDate === "string"
                  ? new Date(record.plannedDate)
                  : record.plannedDate
                : null;

              const monthDisplay = record.videoMonth
                ? format(
                    parse(record.videoMonth + "-01", "yyyy-MM-dd", new Date()),
                    "MMM yyyy",
                  )
                : "-";
              const totalCount = record.videoMonth
                ? getMonthCount(record.videoMonth)
                : 0;
              const sequenceNumber = record.reelSequenceNumber || null;

              return (
                <React.Fragment key={record.id}>
                  <TableRow className="hover:bg-muted/50">
                    <TableCell className="font-medium text-xs sm:text-sm">
                      {format(scheduledDate, "MMM d, yyyy")}
                    </TableCell>
                    <TableCell className="text-xs sm:text-sm">
                      {monthDisplay}
                    </TableCell>
                    <TableCell className="text-xs sm:text-sm">
                      {sequenceNumber !== null ? (
                        <span className="font-semibold">{sequenceNumber}</span>
                      ) : record.videoMonth ? (
                        <span className="text-muted-foreground">-</span>
                      ) : (
                        "-"
                      )}
                    </TableCell>
                    <TableCell className="text-xs sm:text-sm">
                      {postingTime ? formatTime12Hour(postingTime) : "-"}
                    </TableCell>
                    <TableCell className="text-xs sm:text-sm">
                      {(() => {
                        const currentStatus = record.status;

                        // Show "Posted" and "Missed" buttons for: pending, planned, posting_date
                        // Only show if user has access to posting actions
                        if (
                          currentStatus === "pending" ||
                          !currentStatus ||
                          currentStatus === "" ||
                          currentStatus === "planned" ||
                          currentStatus === "posting_date"
                        ) {
                          if (!canPerformPostingActions) {
                            return (
                              <span className="text-xs text-muted-foreground">
                                {getStatusDisplayLabel(currentStatus)}
                              </span>
                            );
                          }
                          return (
                            <div className="flex gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handlePostedClick(record.id);
                                }}
                                disabled={isUpdating || accessLoading}
                                className="text-xs"
                              >
                                Posted
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleStatusChange(record.id, "missed");
                                }}
                                disabled={isUpdating || accessLoading}
                                className="text-xs"
                              >
                                Missed
                              </Button>
                            </div>
                          );
                        }

                        // Show "Plan" button for missed (when no plannedDate exists)
                        // Only show if user has access to posting actions
                        if (currentStatus === "missed") {
                          if (plannedDate) {
                            return (
                              <span className="text-xs text-muted-foreground">
                                {getStatusDisplayLabel("planned")}
                              </span>
                            );
                          } else {
                            if (!canPerformPostingActions) {
                              return (
                                <span className="text-xs text-muted-foreground">
                                  {getStatusDisplayLabel("missed")}
                                </span>
                              );
                            }
                            return (
                              <div className="flex gap-2">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedRecordId(record.id);
                                    setDialogMode("plan");
                                    setDetailsDialogOpen(true);
                                  }}
                                  disabled={isUpdating || accessLoading}
                                  className="text-xs"
                                >
                                  Plan
                                </Button>
                              </div>
                            );
                          }
                        }

                        // Show view button for posted/planned_posted to see reel info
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
                                  const isExpanded = expandedRecordIds.has(
                                    record.id,
                                  );
                                  if (isExpanded) {
                                    handleCancelExpansion(record.id);
                                  } else {
                                    setExpandedRecordIds((prev) =>
                                      new Set(prev).add(record.id),
                                    );
                                  }
                                }}
                                className="text-xs"
                              >
                                {expandedRecordIds.has(record.id)
                                  ? "Hide"
                                  : "View"}
                              </Button>
                            </div>
                          );
                        }

                        // Fallback for any other status
                        return (
                          <span className="text-xs text-muted-foreground">
                            -
                          </span>
                        );
                      })()}
                    </TableCell>
                    <TableCell className="text-right text-xs sm:text-sm">
                      {getStatusBadge(record)}
                    </TableCell>
                  </TableRow>
                  {/* Expansion row for posting reel selection */}
                  {expandedRecordIds.has(record.id) &&
                    (record.status === "pending" ||
                      !record.status ||
                      record.status === "" ||
                      record.status === "planned" ||
                      record.status === "posting_date") && (
                      <TableRow>
                        <TableCell colSpan={6} className="p-4 bg-muted/30">
                          <div className="space-y-4">
                            <div className="flex items-center justify-between">
                              <h4 className="text-sm font-semibold">
                                Select Reel to Post
                              </h4>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleCancelExpansion(record.id)}
                                className="h-7 w-7 p-0"
                              >
                                <X className="h-4 w-4" />
                              </Button>
                            </div>

                            {/* Reel Selection Dropdown */}
                            <div className="space-y-2">
                              <Label
                                htmlFor={`reel-select-${record.id}`}
                                className="text-sm"
                              >
                                Reel:
                              </Label>
                              <Select
                                value={selectedReelIds[record.id] || ""}
                                onValueChange={(value) => {
                                  setSelectedReelIds((prev) => ({
                                    ...prev,
                                    [record.id]: value,
                                  }));
                                  // Auto-fill title from selected reel
                                  const reel = stashedReels.find(
                                    (r) => r.id === value,
                                  );
                                  if (reel) {
                                    setReelTitles((prev) => ({
                                      ...prev,
                                      [record.id]: reel.topics || "",
                                    }));
                                  }
                                }}
                                disabled={loadingReels}
                              >
                                <SelectTrigger className="w-full">
                                  <SelectValue placeholder="Select a stashed reel" />
                                </SelectTrigger>
                                <SelectContent>
                                  {loadingReels ? (
                                    <div className="p-2 text-center text-sm text-muted-foreground">
                                      Loading reels...
                                    </div>
                                  ) : stashedReels.length === 0 ? (
                                    <div className="p-2 text-center text-sm text-muted-foreground">
                                      No stashed reels available
                                    </div>
                                  ) : (
                                    stashedReels.map((reel) => (
                                      <SelectItem key={reel.id} value={reel.id}>
                                        {reel.topics || "Untitled Reel"}
                                      </SelectItem>
                                    ))
                                  )}
                                </SelectContent>
                              </Select>
                            </div>

                            {/* Manual Title Input */}
                            <div className="space-y-2">
                              <Label
                                htmlFor={`reel-title-${record.id}`}
                                className="text-sm"
                              >
                                Or enter reel title manually:
                              </Label>
                              <Input
                                id={`reel-title-${record.id}`}
                                value={reelTitles[record.id] || ""}
                                onChange={(e) => {
                                  setReelTitles((prev) => ({
                                    ...prev,
                                    [record.id]: e.target.value,
                                  }));
                                }}
                                placeholder="Enter reel title"
                                className="w-full"
                              />
                            </div>

                            {/* Action Buttons */}
                            <div className="flex justify-end gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleCancelExpansion(record.id)}
                                disabled={isUpdating}
                              >
                                Cancel
                              </Button>
                              <Button
                                size="sm"
                                onClick={() => handleSubmitWithReel(record.id)}
                                disabled={isUpdating}
                              >
                                {isUpdating ? (
                                  <>
                                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                                    Submitting...
                                  </>
                                ) : (
                                  "Submit"
                                )}
                              </Button>
                            </div>
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                  {/* Expansion row for viewing posted reel info */}
                  {(record.status === "posted" ||
                    record.status === "planned_posted") &&
                    expandedRecordIds.has(record.id) && (
                      <TableRow>
                        <TableCell colSpan={6} className="p-4 bg-muted/30">
                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <h4 className="text-sm font-semibold">
                                Posted Reel Information
                              </h4>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleCancelExpansion(record.id)}
                                className="h-7 w-7 p-0"
                              >
                                <X className="h-4 w-4" />
                              </Button>
                            </div>
                            {record.reelTitle ? (
                              <div className="text-sm">
                                <span className="font-medium">
                                  Reel Title:{" "}
                                </span>
                                <span>{record.reelTitle}</span>
                              </div>
                            ) : (
                              <div className="text-sm text-muted-foreground">
                                No reel information available
                              </div>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    )}
                </React.Fragment>
              );
            })
          )}
        </TableBody>
      </Table>

      {/* Confirmation Dialog for posting without reel */}
      <Dialog open={confirmDialogOpen} onOpenChange={setConfirmDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Posting Without Reel</DialogTitle>
            <DialogDescription>
              No reel was selected. Do you want to proceed with posting? Please
              enter a reel title below.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="confirm-reel-title">Reel Title *</Label>
              <Input
                id="confirm-reel-title"
                value={pendingRecordId ? reelTitles[pendingRecordId] || "" : ""}
                onChange={(e) => {
                  if (pendingRecordId) {
                    setReelTitles((prev) => ({
                      ...prev,
                      [pendingRecordId]: e.target.value,
                    }));
                  }
                }}
                placeholder="Enter reel title"
                className="w-full"
              />
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setConfirmDialogOpen(false);
                setPendingRecordId(null);
              }}
            >
              Cancel
            </Button>
            <Button onClick={handleConfirmSubmit}>Confirm & Post</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {selectedRecordId && (
        <PostingDateDetailsDialog
          open={detailsDialogOpen}
          onOpenChange={(open) => {
            setDetailsDialogOpen(open);
            if (!open) {
              setSelectedRecordId(null);
              setDialogMode("default");
              handleStatusUpdate();
            }
          }}
          recordId={selectedRecordId}
          onStatusUpdate={handleStatusUpdate}
          mode={dialogMode}
        />
      )}
    </div>
  );
}
