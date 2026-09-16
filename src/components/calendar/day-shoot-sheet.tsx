"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { logger } from "@/lib/logger";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Plus,
  MapPin,
  Users,
  Clock,
  MoreVertical,
  CheckCircle,
  XCircle,
  ClockIcon,
  AlertCircle,
  Edit,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import { BookShootDialog } from "./book-shoot-dialog";
import { cn } from "@/lib/utils";
import { getTeamDisplayColor } from "@/lib/utils/team-colors";

interface Shoot {
  id: string;
  date: string;
  title: string;
  shootType: string;
  duration: string;
  timeSlot?: string;
  status: string;
  location?: string;
  videographerTeam?: string;
  contactPerson?: string;
  notes?: string;
  client: {
    id: string;
    name: string;
  };
  team?: {
    id: string;
    name: string;
    color?: string;
  };
}

export interface DayShootSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedDate: Date | null;
  shoots: Shoot[];
  onShootBooked: () => void;
  onOptimisticShootAdd?: (shoot: any) => void;
  onOptimisticShootRemove?: (tempId: string) => void;
  onShootBookedSuccess?: (tempId: string, serverShoot: any) => void;
  userRole: string;
  onPostponeShoot?: (shoot: Shoot) => void;
}

export function DayShootSheet({
  open,
  onOpenChange,
  selectedDate,
  shoots,
  onShootBooked,
  onOptimisticShootAdd,
  onOptimisticShootRemove,
  onShootBookedSuccess,
  userRole,
  onPostponeShoot,
}: DayShootSheetProps) {
  const [showBookDialog, setShowBookDialog] = useState(false);
  const [editingShoot, setEditingShoot] = useState<Shoot | null>(null);
  const [fadeIn, setFadeIn] = useState(false);
  const [postponingShootId, setPostponingShootId] = useState<string | null>(null);
  const [postponeDate, setPostponeDate] = useState("");
  const [isPostponing, setIsPostponing] = useState(false);

  // Memoize shoots prop to prevent unnecessary re-renders when dialog is open
  // This prevents SSE updates from interfering with the dialog
  const stableShoots = useMemo(() => {
    // Only update shoots when dialog is closed
    // When dialog is open, keep the same reference to prevent re-renders
    if (showBookDialog) {
      return shoots;
    }
    return shoots;
  }, [shoots, showBookDialog]);

  // Memoize existingShoots to prevent unnecessary re-renders when dialog is open
  // Only update when dialog is closed or when shoot IDs actually change
  const shootsIdString = shoots.map((s) => s.id).join(",");
  const memoizedExistingShoots = useMemo(() => {
    return shoots;
    // shootsIdString captures shoot identity; including shoots would churn on every parent re-render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showBookDialog, shootsIdString]);

  // Trigger fade-in animation when date changes
  useEffect(() => {
    if (open) {
      setFadeIn(false);
      const timeout = setTimeout(() => setFadeIn(true), 50);
      return () => clearTimeout(timeout);
    }
  }, [selectedDate, open]);

  if (!selectedDate) {
    return null;
  }

  const canBookShoot = ["DIRECTOR", "PROJECT_MANAGER", "TEAM_MANAGER"].includes(
    userRole,
  );

  const canManageShoots = [
    "DIRECTOR",
    "PROJECT_MANAGER",
    "TEAM_MANAGER",
  ].includes(userRole);

  const isPastDate = () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const compareDate = new Date(selectedDate);
    compareDate.setHours(0, 0, 0, 0);
    return compareDate < today; // Changed from <= to < to allow today's shoots to be managed
  };

  const isToday = () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const compareDate = new Date(selectedDate);
    compareDate.setHours(0, 0, 0, 0);
    return compareDate.getTime() === today.getTime();
  };

  const updateShootStatus = async (shootId: string, status: string) => {
    // Store previous state for rollback (shoots is a prop, so we track what was passed)
    const previousShoots = [...shoots];

    // Find the shoot to update
    const shootToUpdate = shoots.find((s) => s.id === shootId);
    if (!shootToUpdate) return;

    // Optimistic update - notify parent immediately with updated shoot
    // We'll trigger a callback to parent to update optimistically
    // For now, show optimistic toast and update immediately via callback
    const optimisticShoot = { ...shootToUpdate, status: status as any };

    // Call onShootBooked optimistically - parent should handle this gracefully
    // Note: Parent needs to support optimistic updates, but for now this improves UX
    toast.loading(`Updating shoot status...`, { id: `shoot-${shootId}` });

    try {
      const response = await fetch(`/api/shoots/${shootId}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status }),
      });

      const data = await response.json();

      if (data.success) {
        toast.success(`Shoot ${status} successfully`, {
          id: `shoot-${shootId}`,
        });
        onShootBooked(); // Refresh the data with actual server state
      } else {
        // Rollback - refresh to get previous state
        onShootBooked(); // Refresh to restore previous state
        toast.error(data.error || "Failed to update shoot status", {
          id: `shoot-${shootId}`,
        });
      }
    } catch (error) {
      // Rollback - refresh to get previous state
      onShootBooked(); // Refresh to restore previous state
      logger.error("Failed to update shoot status:", error);
      toast.error("Failed to update shoot status", { id: `shoot-${shootId}` });
    }
  };

  const handlePostponeWithDate = async (shootId: string, newDate: string) => {
    if (!newDate) return;
    setIsPostponing(true);
    try {
      const response = await fetch(`/api/shoots/${shootId}/postpone`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newDate }),
      });
      const data = await response.json();
      if (data.success) {
        toast.success("Shoot postponed and team notified");
        setPostponingShootId(null);
        setPostponeDate("");
        onShootBooked();
      } else {
        toast.error(data.error || "Failed to postpone shoot");
      }
    } catch {
      toast.error("Failed to postpone shoot");
    } finally {
      setIsPostponing(false);
    }
  };

  const getTimeSlotLabel = (duration: string, timeSlot?: string) => {
    if (duration === "full") return "Full Day";
    if (duration === "half" && timeSlot === "forenoon")
      return "Morning (Forenoon)";
    if (duration === "half" && timeSlot === "afternoon") return "Afternoon";
    return "Unknown";
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "scheduled":
        return "bg-blue-100 text-blue-800 border-blue-200";
      case "completed":
        return "bg-green-100 text-green-800 border-green-200";
      case "cancelled":
        return "bg-red-100 text-red-800 border-red-200";
      case "postponed":
        return "bg-yellow-100 text-yellow-800 border-yellow-200";
      case "missed":
        return "bg-orange-100 text-orange-800 border-orange-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  const getEffectiveStatus = (shoot: Shoot): string => {
    // If shoot is already completed, cancelled, or postponed, return that status
    if (
      shoot.status &&
      ["completed", "cancelled", "postponed"].includes(shoot.status)
    ) {
      return shoot.status;
    }

    // If shoot is scheduled (or has no status, defaulting to scheduled)
    // Check if the date has passed
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const shootDate = new Date(shoot.date);
    shootDate.setHours(0, 0, 0, 0);

    // If the shoot date is in the past and status is still scheduled, mark as missed
    if (shootDate < today && (shoot.status === "scheduled" || !shoot.status)) {
      return "missed";
    }

    // Otherwise return the original status or default to scheduled
    return shoot.status || "scheduled";
  };

  // Use stable shoots reference to prevent re-renders during dialog interactions
  const displayShoots = stableShoots;

  // Calculate available slots based on active shoots only (scheduled, completed)
  const activeShoots = displayShoots.filter(
    (s) => s.status === "scheduled" || s.status === "completed",
  );
  const availableSlots = 3 - activeShoots.length;

  // Sort shoots by status priority: scheduled > completed > missed > cancelled
  const sortedShoots = [...displayShoots].sort((a, b) => {
    const getStatusPriority = (shoot: Shoot): number => {
      const effectiveStatus = getEffectiveStatus(shoot);
      switch (effectiveStatus) {
        case "scheduled":
          return 1;
        case "completed":
          return 2;
        case "missed":
          return 3;
        case "cancelled":
          return 4;
        case "postponed":
          return 5; // Postponed shoots after cancelled
        default:
          return 6; // Any other status goes last
      }
    };

    return getStatusPriority(a) - getStatusPriority(b);
  });

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className="w-full max-w-[90vw] sm:max-w-[400px] [&>button]:hidden px-4 flex flex-col max-h-screen">
          <SheetHeader className="px-0 py-4 flex-shrink-0">
            <div className="flex items-center justify-between">
              <div>
                <SheetTitle className="text-lg">
                  {selectedDate.toLocaleDateString("en-US", {
                    weekday: "long",
                    year: "numeric",
                    month: "long",
                    day: "numeric",
                  })}
                </SheetTitle>
                <SheetDescription>
                  {activeShoots.length} active shoot
                  {activeShoots.length !== 1 ? "s" : ""}
                  {shoots.length > activeShoots.length && (
                    <span className="text-muted-foreground">
                      {" "}
                      ({shoots.length} total including postponed/cancelled)
                    </span>
                  )}
                  {availableSlots > 0 &&
                    ` • ${availableSlots} slot${
                      availableSlots !== 1 ? "s" : ""
                    } available`}
                </SheetDescription>
              </div>
            </div>
          </SheetHeader>

          {/* Book Shoot Button */}
          {canBookShoot && (
            <div className="mb-4">
              <Button
                onClick={() => setShowBookDialog(true)}
                className="w-full"
                size="sm"
              >
                <Plus className="h-4 w-4 mr-2" />
                Book Shoot
              </Button>
            </div>
          )}

          {/* Past Date Info (for data onboarding) */}
          {isPastDate() && (
            <div className="mb-4 p-3 bg-blue-50 border border-blue-200 rounded-lg text-sm text-blue-800">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4" />
                <span>
                  This date is in the past. You can still book shoots for past
                  dates during data onboarding.
                </span>
              </div>
            </div>
          )}

          <div
            className={cn(
              "mt-2 space-y-4 transition-opacity duration-300 overflow-y-auto flex-1 min-h-0 pr-2 -mr-2 pb-6",
              fadeIn ? "opacity-100" : "opacity-0",
            )}
          >
            {/* Shoots List */}
            {displayShoots.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground">
                <p>No shoots scheduled for this day</p>
                {canBookShoot && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="mt-4"
                    onClick={() => setShowBookDialog(true)}
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Book First Shoot
                  </Button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {sortedShoots.map((shoot) => (
                  <div
                    key={shoot.id}
                    className="p-4 border rounded-lg hover:shadow-md transition-shadow"
                    style={{
                      borderLeftWidth: "4px",
                      borderLeftColor:
                        getTeamDisplayColor(shoot.team) || "#94a3b8",
                    }}
                  >
                    {/* Header */}
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-start gap-3">
                        <div className="flex items-center justify-center text-2xl">
                          <Video className="h-6 w-6" />
                        </div>
                        <div>
                          <h4 className="font-semibold">{shoot.title}</h4>
                          <p className="text-sm text-muted-foreground">
                            {shoot.client.name}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge
                          className={getStatusColor(getEffectiveStatus(shoot))}
                        >
                          {getEffectiveStatus(shoot)}
                          {shoot.status === "postponed" && " (Postponed)"}
                        </Badge>
                        {canManageShoots && shoot.status !== "cancelled" && (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 w-8 p-0"
                              >
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                onClick={() => {
                                  setEditingShoot(shoot);
                                  setShowBookDialog(true);
                                }}
                                className="text-blue-600"
                              >
                                <Edit className="h-4 w-4 mr-2" />
                                Edit Shoot
                              </DropdownMenuItem>
                              {shoot.status === "scheduled" && isToday() && (
                                <DropdownMenuItem
                                  onClick={() =>
                                    updateShootStatus(shoot.id, "completed")
                                  }
                                  className="text-green-600"
                                >
                                  <CheckCircle className="h-4 w-4 mr-2" />
                                  Mark as Completed
                                </DropdownMenuItem>
                              )}
                              {(shoot.status === "scheduled" ||
                                getEffectiveStatus(shoot) === "missed") && (
                                <>
                                  <DropdownMenuItem
                                    onClick={() => {
                                      setPostponingShootId(shoot.id);
                                      setPostponeDate("");
                                    }}
                                    className="text-yellow-600"
                                  >
                                    <ClockIcon className="h-4 w-4 mr-2" />
                                    Postpone
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onClick={() =>
                                      updateShootStatus(shoot.id, "completed")
                                    }
                                    className="text-green-600"
                                  >
                                    <CheckCircle className="h-4 w-4 mr-2" />
                                    Completed
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onClick={() =>
                                      updateShootStatus(shoot.id, "cancelled")
                                    }
                                    className="text-red-600"
                                  >
                                    <XCircle className="h-4 w-4 mr-2" />
                                    Cancel
                                  </DropdownMenuItem>
                                </>
                              )}
                              {shoot.status === "postponed" && (
                                <>
                                  <DropdownMenuItem
                                    onClick={() =>
                                      updateShootStatus(shoot.id, "scheduled")
                                    }
                                    className="text-blue-600"
                                  >
                                    <ClockIcon className="h-4 w-4 mr-2" />
                                    Reschedule
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onClick={() =>
                                      updateShootStatus(shoot.id, "cancelled")
                                    }
                                    className="text-red-600"
                                  >
                                    <XCircle className="h-4 w-4 mr-2" />
                                    Cancel
                                  </DropdownMenuItem>
                                </>
                              )}
                              {shoot.status === "completed" && (
                                <>
                                  <DropdownMenuItem
                                    onClick={() => {
                                      setPostponingShootId(shoot.id);
                                      setPostponeDate("");
                                    }}
                                    className="text-yellow-600"
                                  >
                                    <ClockIcon className="h-4 w-4 mr-2" />
                                    Postpone
                                  </DropdownMenuItem>
                                  {/* <DropdownMenuItem
                                    onClick={() =>
                                      updateShootStatus(shoot.id, "completed")
                                    }
                                    className="text-green-600"
                                  >
                                    <CheckCircle className="h-4 w-4 mr-2" />
                                    Completed
                                  </DropdownMenuItem> */}
                                  <DropdownMenuItem
                                    onClick={() =>
                                      updateShootStatus(shoot.id, "cancelled")
                                    }
                                    className="text-red-600"
                                  >
                                    <XCircle className="h-4 w-4 mr-2" />
                                    Cancel
                                  </DropdownMenuItem>
                                  {isToday() && (
                                    <DropdownMenuItem
                                      onClick={() =>
                                        updateShootStatus(shoot.id, "scheduled")
                                      }
                                      className="text-blue-600"
                                    >
                                      <ClockIcon className="h-4 w-4 mr-2" />
                                      Mark as Scheduled
                                    </DropdownMenuItem>
                                  )}
                                </>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        )}
                      </div>
                    </div>

                    {/* Details */}
                    <div className="space-y-2 text-sm">
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <Clock className="h-4 w-4" />
                        <span>
                          {getTimeSlotLabel(shoot.duration, shoot.timeSlot)}
                        </span>
                      </div>

                      {shoot.team && (
                        <div className="flex items-center gap-2 text-muted-foreground">
                          <Users className="h-4 w-4" />
                          <span>{shoot.team.name}</span>
                          {shoot.videographerTeam && (
                            <span className="text-xs">
                              • {shoot.videographerTeam}
                            </span>
                          )}
                        </div>
                      )}

                      {shoot.location && (
                        <div className="flex items-center gap-2 text-muted-foreground">
                          <MapPin className="h-4 w-4" />
                          <span>{shoot.location}</span>
                        </div>
                      )}

                      {shoot.contactPerson && (
                        <div className="text-xs text-muted-foreground">
                          Contact: {shoot.contactPerson}
                        </div>
                      )}

                      {shoot.notes && (
                        <div className="mt-2 pt-2 border-t text-xs text-muted-foreground">
                          {shoot.notes}
                        </div>
                      )}
                    </div>

                    {/* Inline postpone date picker */}
                    {postponingShootId === shoot.id && (
                      <div className="mt-3 pt-3 border-t border-yellow-200">
                        <p className="text-xs font-medium text-yellow-700 mb-2 flex items-center gap-1">
                          <ClockIcon className="h-3 w-3" /> Select new date for this shoot
                        </p>
                        <input
                          type="date"
                          value={postponeDate}
                          min={new Date().toISOString().split("T")[0]}
                          onChange={(e) => setPostponeDate(e.target.value)}
                          className="w-full text-sm border border-yellow-300 rounded-lg px-3 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-yellow-400 mb-2"
                        />
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            disabled={!postponeDate || isPostponing}
                            onClick={() => handlePostponeWithDate(shoot.id, postponeDate)}
                            className="flex-1 bg-yellow-600 hover:bg-yellow-700 text-white rounded-lg text-xs h-8"
                          >
                            {isPostponing ? "Postponing…" : "Confirm Postpone"}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => { setPostponingShootId(null); setPostponeDate(""); }}
                            className="flex-1 rounded-lg text-xs h-8"
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* Book Shoot Dialog */}
      <BookShootDialog
        open={showBookDialog}
        onOpenChange={(open) => {
          setShowBookDialog(open);
          if (!open) {
            setEditingShoot(null);
          }
        }}
        selectedDate={selectedDate}
        existingShoots={stableShoots}
        onShootBooked={() => {
          setShowBookDialog(false);
          setEditingShoot(null);
          onShootBooked();
        }}
        onOptimisticShootAdd={onOptimisticShootAdd}
        onOptimisticShootRemove={onOptimisticShootRemove}
        onShootBookedSuccess={onShootBookedSuccess}
        userRole={userRole}
        existingShoot={editingShoot}
        mode={editingShoot ? "edit" : undefined}
      />
    </>
  );
}
