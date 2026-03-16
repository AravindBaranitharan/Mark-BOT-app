"use client";

import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { logger } from "@/lib/logger";
import { useAblyChannel, useAblyChannels } from "@/contexts/ably-provider";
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
import { format, parse } from "date-fns";
import {
  CheckCircle2,
  Clock,
  Calendar as CalendarIcon,
  Loader2,
  X,
} from "lucide-react";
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
  reelId?: string | null;
  reelTitle?: string | null;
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

interface DailyPostingListTableProps {
  managerId: string;
  selectedDate: Date;
  showAllPosts?: boolean; // If true, show all posts from all managers (for Directors/PMs)
}

export function DailyPostingListTable({
  managerId,
  selectedDate,
  showAllPosts = false,
}: DailyPostingListTableProps) {
  const { data: session } = useSession();
  const { hasAccess: hasSocialMediaAccess, loading: accessLoading } =
    useSocialMediaAccess();
  // Show action buttons if user has SMM team access OR is the manager whose daily list we're viewing (same as inline client panel override)
  const canPerformPostingActions =
    hasSocialMediaAccess || session?.user?.id === managerId;
  const [posts, setPosts] = useState<DailyPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);
  const [detailsDialogOpen, setDetailsDialogOpen] = useState(false);
  const [updatingRecordId, setUpdatingRecordId] = useState<string | null>(null);

  // Expansion state for posted rows
  const [expandedPostIds, setExpandedPostIds] = useState<Set<string>>(
    new Set(),
  );
  const [selectedReelIds, setSelectedReelIds] = useState<
    Record<string, string>
  >({});
  const [reelTitles, setReelTitles] = useState<Record<string, string>>({});
  const [stashedReels, setStashedReels] = useState<
    Record<string, StashedReel[]>
  >({});
  const [loadingReels, setLoadingReels] = useState<Record<string, boolean>>({});
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [pendingPostId, setPendingPostId] = useState<string | null>(null);
  const fetchStashedReelsRef = useRef<(clientId: string, forceRefetch?: boolean) => Promise<void>>(null!);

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

  // Initial fetch + Ably real-time for posting records (manager view)
  const dateParam = selectedDate ? format(selectedDate, "yyyy-MM-dd") : "";

  const transformToDailyPost = useCallback((record: any): DailyPost => ({
    id: record.id,
    clientId: record.clientId,
    client: record.client || { id: record.clientId, name: "", email: "" },
    scheduledDate: record.scheduledDate,
    postingTime: record.schedule?.postingTime || "",
    status: record.status,
    isBacklog: record.isBacklog || false,
    postedDate: record.postedDate,
    plannedDate: record.plannedDate,
    videoMonth: record.videoMonth,
    reelSequenceNumber: record.reelSequenceNumber,
    reelId: record.reelId || null,
    reelTitle: record.reelTitle || null,
  }), []);

  useEffect(() => {
    if (!managerId || !selectedDate) return;
    const d = format(selectedDate, "yyyy-MM-dd");
    let cancelled = false;
    setLoading(true);
    fetch(`/api/social-media/managers/${managerId}/daily-posts?date=${d}`)
      .then((r) => r.ok ? r.json() : null)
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
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [managerId, selectedDate]);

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
      if (recordDate !== dateParam) {
        setPosts((prev) => prev.filter((p) => p.id !== updatedRecord.id));
        return;
      }
      const transformed = transformToDailyPost(updatedRecord);
      if (data.action === "created") {
        setPosts((prev) => {
          const exists = prev.some((p) => p.id === transformed.id);
          if (exists) return prev.map((p) => (p.id === transformed.id ? transformed : p));
          return [...prev, transformed];
        });
      } else if (data.action === "updated" || data.action === "status-changed") {
        setPosts((prev) =>
          prev.map((p) => (p.id === transformed.id ? transformed : p)),
        );
      }
    },
    [dateParam, selectedDate, transformToDailyPost],
  );

  useAblyChannel(
    managerId ? `posting-records:manager:${managerId}` : "",
    handlePostingUpdate,
  );

  // Collapse all expanded rows when date changes
  useEffect(() => {
    setExpandedPostIds(new Set());
    setSelectedReelIds({});
    setReelTitles({});
  }, [selectedDate]);

  const handleStatusUpdate = () => {
    // SSE will handle updates automatically
  };

  // Fetch stashed reels for a client (lazy-loaded only when needed)
  const fetchStashedReels = async (clientId: string, forceRefetch = false) => {
    if (!forceRefetch && stashedReels[clientId]) return;
    if (!forceRefetch && loadingReels[clientId]) return;

    setLoadingReels((prev) => ({ ...prev, [clientId]: true }));
    try {
      const response = await fetch(`/api/clients/${clientId}/stashed-reels`);
      if (response.ok) {
        const result = await response.json();
        if (result.success) {
          setStashedReels((prev) => ({
            ...prev,
            [clientId]: result.data || [],
          }));
        }
      }
    } catch (error) {
      logger.error("Failed to fetch stashed reels:", error);
      toast.error("Failed to load stashed reels");
    } finally {
      setLoadingReels((prev) => ({ ...prev, [clientId]: false }));
    }
  };

  fetchStashedReelsRef.current = fetchStashedReels;
  const stashedReelsClientChannels = useMemo(
    () => Object.keys(stashedReels).map((id) => `reels:client:${id}`),
    [stashedReels],
  );
  useAblyChannels(
    stashedReelsClientChannels,
    useCallback((data: { reel?: { clientId?: string } }) => {
      const clientId = data?.reel?.clientId;
      if (clientId) fetchStashedReelsRef.current?.(clientId, true);
    }, []),
  );

  // Handle "Posted" button click - expand row instead of immediate posting
  const handlePostedClick = (postId: string | null, clientId: string) => {
    if (!postId) return;

    // Expand the row
    setExpandedPostIds((prev) => new Set(prev).add(postId));

    // Lazy-load stashed reels only when row is expanded (if not already fetched)
    if (!stashedReels[clientId] && !loadingReels[clientId]) {
      fetchStashedReels(clientId);
    }
  };

  // Handle cancel expansion
  const handleCancelExpansion = (postId: string) => {
    setExpandedPostIds((prev) => {
      const newSet = new Set(prev);
      newSet.delete(postId);
      return newSet;
    });
    // Clear selections for this post
    setSelectedReelIds((prev) => {
      const updated = { ...prev };
      delete updated[postId];
      return updated;
    });
    setReelTitles((prev) => {
      const updated = { ...prev };
      delete updated[postId];
      return updated;
    });
  };

  // Handle submit with reel selection
  const handleSubmitWithReel = async (postId: string | null) => {
    if (!postId) return;

    const post = posts.find((p) => p.id === postId);
    if (!post) return;

    const selectedReelId = selectedReelIds[postId];
    const reelTitle = reelTitles[postId]?.trim();

    // If no reel selected and no title entered, show confirmation dialog
    if (!selectedReelId && !reelTitle) {
      setPendingPostId(postId);
      setConfirmDialogOpen(true);
      return;
    }

    // Proceed with posting
    await handleStatusChange(
      postId,
      "posted",
      selectedReelId || undefined,
      reelTitle || undefined,
    );

    // Close expansion
    handleCancelExpansion(postId);
  };

  // Handle confirmation dialog submit
  const handleConfirmSubmit = async () => {
    if (!pendingPostId) return;

    const reelTitle = reelTitles[pendingPostId]?.trim();
    if (!reelTitle) {
      toast.error("Please enter a reel title");
      return;
    }

    await handleStatusChange(pendingPostId, "posted", undefined, reelTitle);
    handleCancelExpansion(pendingPostId);
    setConfirmDialogOpen(false);
    setPendingPostId(null);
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
    reelId?: string,
    reelTitle?: string,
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
          reelId: reelId || null,
          reelTitle: reelTitle || null,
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
                  reelId: result.data.reelId || null,
                  reelTitle: result.data.reelTitle || null,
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
        // Optimistic update already applied; SSE keeps list in sync (no refetch).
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
                  const isUpdating = updatingRecordId === post.id;

                  // Use post.id if available, otherwise fallback to clientId-date-index for uniqueness
                  const uniqueKey = post.id
                    ? post.id
                    : `${post.clientId}-${format(scheduledDate, "yyyy-MM-dd")}-${index}`;

                  return (
                    <React.Fragment key={uniqueKey}>
                      <TableRow>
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
                            const currentStatus = post.status;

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
                                      handlePostedClick(post.id, post.clientId);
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
                                      handleStatusChange(post.id, "missed");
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
                              if (post.plannedDate) {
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
                                      onClick={() =>
                                        handleViewDetails(
                                          post.id,
                                          post.clientId,
                                          "plan",
                                        )
                                      }
                                      disabled={isUpdating || accessLoading}
                                      className="text-xs"
                                    >
                                      Plan
                                    </Button>
                                  </div>
                                );
                              }
                            }

                            // Show View/Hide button for posted/planned_posted to expand reel info (match inline client panel)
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
                                      const isExpanded = expandedPostIds.has(
                                        post.id || "",
                                      );
                                      if (isExpanded) {
                                        handleCancelExpansion(post.id || "");
                                      } else {
                                        setExpandedPostIds((prev) =>
                                          new Set(prev).add(post.id || ""),
                                        );
                                      }
                                    }}
                                    className="text-xs"
                                  >
                                    {expandedPostIds.has(post.id || "")
                                      ? "Hide"
                                      : "View"}
                                  </Button>
                                </div>
                              );
                            }

                            // Fallback for any other status (match client panel)
                            return (
                              <span className="text-xs text-muted-foreground">
                                -
                              </span>
                            );
                          })()}
                        </TableCell>
                      </TableRow>
                      {/* Expansion row for posting reel selection */}
                      {expandedPostIds.has(post.id || "") &&
                        (post.status === "pending" ||
                          !post.status ||
                          post.status === "" ||
                          post.status === "planned" ||
                          post.status === "posting_date") && (
                          <TableRow>
                            <TableCell colSpan={7} className="p-4 bg-muted/30">
                              <div className="space-y-4">
                                <div className="flex items-center justify-between">
                                  <h4 className="text-sm font-semibold">
                                    Select Reel to Post
                                  </h4>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() =>
                                      handleCancelExpansion(post.id || "")
                                    }
                                    className="h-7 w-7 p-0"
                                  >
                                    <X className="h-4 w-4" />
                                  </Button>
                                </div>

                                {/* Reel Selection Dropdown */}
                                <div className="space-y-2">
                                  <Label
                                    htmlFor={`reel-select-${post.id}`}
                                    className="text-sm"
                                  >
                                    Reel:
                                  </Label>
                                  <Select
                                    value={selectedReelIds[post.id || ""] || ""}
                                    onValueChange={(value) => {
                                      setSelectedReelIds((prev) => ({
                                        ...prev,
                                        [post.id || ""]: value,
                                      }));
                                      // Auto-fill title from selected reel
                                      const reel = stashedReels[
                                        post.clientId
                                      ]?.find((r) => r.id === value);
                                      if (reel) {
                                        setReelTitles((prev) => ({
                                          ...prev,
                                          [post.id || ""]: reel.topics || "",
                                        }));
                                      }
                                    }}
                                    disabled={loadingReels[post.clientId]}
                                  >
                                    <SelectTrigger className="w-full">
                                      <SelectValue placeholder="Select a stashed reel" />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {loadingReels[post.clientId] ? (
                                        <div className="p-2 text-center text-sm text-muted-foreground">
                                          Loading reels...
                                        </div>
                                      ) : stashedReels[post.clientId]
                                          ?.length === 0 ? (
                                        <div className="p-2 text-center text-sm text-muted-foreground">
                                          No stashed reels available
                                        </div>
                                      ) : (
                                        stashedReels[post.clientId]?.map(
                                          (reel) => (
                                            <SelectItem
                                              key={reel.id}
                                              value={reel.id}
                                            >
                                              {reel.topics || "Untitled Reel"}
                                            </SelectItem>
                                          ),
                                        )
                                      )}
                                    </SelectContent>
                                  </Select>
                                </div>

                                {/* Manual Title Input */}
                                <div className="space-y-2">
                                  <Label
                                    htmlFor={`reel-title-${post.id}`}
                                    className="text-sm"
                                  >
                                    Or enter reel title manually:
                                  </Label>
                                  <Input
                                    id={`reel-title-${post.id}`}
                                    value={reelTitles[post.id || ""] || ""}
                                    onChange={(e) => {
                                      setReelTitles((prev) => ({
                                        ...prev,
                                        [post.id || ""]: e.target.value,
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
                                    onClick={() =>
                                      handleCancelExpansion(post.id || "")
                                    }
                                    disabled={isUpdating}
                                  >
                                    Cancel
                                  </Button>
                                  <Button
                                    size="sm"
                                    onClick={() =>
                                      handleSubmitWithReel(post.id)
                                    }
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
                      {(post.status === "posted" ||
                        post.status === "planned_posted") &&
                        expandedPostIds.has(post.id || "") && (
                          <TableRow>
                            <TableCell colSpan={7} className="p-4 bg-muted/30">
                              <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                  <h4 className="text-sm font-semibold">
                                    Posted Reel Information
                                  </h4>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() =>
                                      handleCancelExpansion(post.id || "")
                                    }
                                    className="h-7 w-7 p-0"
                                  >
                                    <X className="h-4 w-4" />
                                  </Button>
                                </div>
                                {post.reelTitle ? (
                                  <div className="text-sm">
                                    <span className="font-medium">
                                      Reel Title:{" "}
                                    </span>
                                    <span>{post.reelTitle}</span>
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
        </div>
      </div>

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
                value={pendingPostId ? reelTitles[pendingPostId] || "" : ""}
                onChange={(e) => {
                  if (pendingPostId) {
                    setReelTitles((prev) => ({
                      ...prev,
                      [pendingPostId]: e.target.value,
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
                setPendingPostId(null);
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
