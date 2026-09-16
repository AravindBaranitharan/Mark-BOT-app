"use client";

import { useState, useEffect } from "react";
import { logger } from "@/lib/logger";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Calendar,
  Clock,
  User,
  MapPin,
  Edit,
  Trash2,
  Target,
  FileText,
  CheckCircle,
  Lightbulb,
  MessageCircleQuestion,
  PenLine,
  Scissors,
  Send,
  Clapperboard,
  Video,
  type LucideIcon,
} from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { CalendarIcon } from "lucide-react";
import { cn, toLocalISOString } from "@/lib/utils";

interface Deadline {
  id: string;
  title: string;
  description?: string;
  dueDate: string;
  type: string;
  status: string;
  shoot?: {
    id: string;
    title: string;
    date: string;
    shootType: string;
    duration?: string;
    timeSlot?: string;
    location?: string;
    status: string;
    client: {
      id: string;
      name: string;
    };
    team: {
      id: string;
      name: string;
      color: string;
    };
  };
  assignedTo?: {
    id: string;
    name: string;
    email: string;
  };
}

interface Shoot {
  id: string;
  title: string;
  date: string;
  shootType: string;
  duration: string;
  timeSlot?: string;
  location?: string;
  status: string;
  client: {
    name: string;
  };
  team: {
    name: string;
    color: string;
  };
}

interface DateDetailsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: Date | null;
  deadlines: Deadline[];
  shoots: Shoot[];
  onDeadlineUpdate: (updatedDeadline?: any, deletedId?: string) => void;
  onMarkDate?: (date: Date) => void;
  canPerformActions?: boolean; // Whether user can perform actions
}

const DEADLINE_TYPES = [
  { id: "topics_planning", label: "Topics Planning" },
  { id: "client_approval_topics", label: "Topics Approval" },
  { id: "script_writing", label: "Script Writing" },
  { id: "client_approval_script", label: "Script Approval" },
  { id: "shooting", label: "Shoot" },
  { id: "editing", label: "Editing" },
  { id: "delivery", label: "Delivery" },
  { id: "custom", label: "Custom Task" },
];

export function DateDetailsDialog({
  open,
  onOpenChange,
  date,
  deadlines,
  shoots,
  onDeadlineUpdate,
  onMarkDate,
  canPerformActions = true,
}: DateDetailsDialogProps) {
  const [loading, setLoading] = useState(false);
  const [editingDeadline, setEditingDeadline] = useState<Deadline | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editDueDate, setEditDueDate] = useState<Date>();
  const [editType, setEditType] = useState("");
  const [editLoading, setEditLoading] = useState(false);

  // Initialize edit form when deadline is selected for editing
  useEffect(() => {
    if (editingDeadline) {
      setEditTitle(editingDeadline.title || "");
      setEditDescription(editingDeadline.description || "");
      setEditDueDate(new Date(editingDeadline.dueDate));
      setEditType(editingDeadline.type || "");
    }
  }, [editingDeadline]);

  const handleEditDeadline = (deadline: Deadline) => {
    // Authorization check
    if (!canPerformActions) {
      toast.error("You are not authorized to perform this action");
      return;
    }
    setEditingDeadline(deadline);
  };

  const handleUpdateDeadline = async () => {
    if (!editingDeadline) return;

    if (!editTitle.trim()) {
      toast.error("Please enter a title");
      return;
    }

    if (!editDueDate) {
      toast.error("Please select a due date");
      return;
    }

    setEditLoading(true);
    try {
      const response = await fetch(`/api/deadlines/${editingDeadline.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: editTitle.trim(),
          description: editDescription.trim() || null,
          dueDate: toLocalISOString(editDueDate), // Use local timezone (IST)
          type: editType,
        }),
      });

      const data = await response.json();

      if (data.success) {
        toast.success("Deadline updated successfully");
        setEditingDeadline(null);
        setEditTitle("");
        setEditDescription("");
        setEditDueDate(undefined);
        setEditType("");
        onDeadlineUpdate(data.data); // Merge server data, no full refresh
      } else {
        if (
          response.status === 403 ||
          data.error?.includes("authorized") ||
          data.error?.includes("permission")
        ) {
          toast.error("You are not authorized to perform this action");
        } else {
          toast.error(data.error || "Failed to update deadline");
        }
      }
    } catch (error) {
      logger.error("Failed to update deadline:", error);
      toast.error("Failed to update deadline");
    } finally {
      setEditLoading(false);
    }
  };

  if (!date) return null;

  // Filter deadlines for this date
  const dateDeadlines = deadlines.filter((d) => {
    const deadlineDate = new Date(d.dueDate);
    return (
      deadlineDate.getDate() === date.getDate() &&
      deadlineDate.getMonth() === date.getMonth() &&
      deadlineDate.getFullYear() === date.getFullYear()
    );
  });

  // Filter shoots for this date
  const dateShoots = shoots.filter((s) => {
    const shootDate = new Date(s.date);
    return (
      shootDate.getDate() === date.getDate() &&
      shootDate.getMonth() === date.getMonth() &&
      shootDate.getFullYear() === date.getFullYear()
    );
  });

  const getDeadlineIcon = (type: string): LucideIcon => {
    // Map deadline types to icons matching the team calendar
    if (
      type === "topics_planning" ||
      type.startsWith("topic") ||
      type === "topic"
    ) {
      return Lightbulb; // topic_deadline
    } else if (
      type === "client_approval_topics" ||
      type === "client_topics_approval"
    ) {
      return MessageCircleQuestion; // client_topics_approval
    } else if (
      type === "client_approval_script" ||
      type === "client_scripts_approval"
    ) {
      return FileText; // client_scripts_approval
    } else if (type.includes("approval") || type === "approval") {
      return CheckCircle; // approval_deadline
    } else if (
      type === "script_writing" ||
      type.startsWith("script") ||
      type === "script"
    ) {
      return PenLine; // script_deadline
    } else if (type === "editing" || type === "edit") {
      return Scissors; // edit
    } else if (type === "delivery" || type === "delivery_deadline") {
      return Send; // delivery_deadline
    } else if (type === "shooting" || type === "shoot_deadline") {
      return Clapperboard; // shoot_deadline
    }
    return Clock; // default deadline
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "completed":
        return "bg-green-100 text-green-800";
      case "in_progress":
      case "scheduled":
        return "bg-blue-100 text-blue-800";
      case "cancelled":
        return "bg-red-100 text-red-800";
      case "postponed":
        return "bg-yellow-100 text-yellow-800";
      case "missed":
        return "bg-orange-100 text-orange-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  const getEffectiveStatus = (shoot: Shoot): string => {
    // If shoot is already completed, cancelled, or postponed, return that status
    if (
      shoot.status &&
      ["completed", "cancelled", "postponed"].includes(
        shoot.status.toLowerCase()
      )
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
    if (
      shootDate < today &&
      (shoot.status?.toLowerCase() === "scheduled" || !shoot.status)
    ) {
      return "missed";
    }

    // Otherwise return the original status or default to scheduled
    return shoot.status || "scheduled";
  };

  const handleStatusChange = async (deadlineId: string, newStatus: string) => {
    // Authorization check - prevent unauthorized actions
    if (!canPerformActions) {
      toast.error("You are not authorized to perform this action");
      return;
    }

    // Store previous state for rollback (deadlines come from parent as props)
    const previousDeadlines = [...deadlines];
    const previousDeadline = deadlines.find((d) => d.id === deadlineId);
    if (!previousDeadline) return;

    toast.success("Deadline status updated");
    setLoading(true);

    try {
      const response = await fetch(`/api/deadlines/${deadlineId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status: newStatus }),
      });

      const data = await response.json();

      if (data.success) {
        onDeadlineUpdate(data.data); // Merge server data, no full refresh
      } else {
        onDeadlineUpdate(); // Rollback: parent may refetch deadlines only
        // Check if it's an authorization error
        if (
          response.status === 403 ||
          data.error?.includes("authorized") ||
          data.error?.includes("permission")
        ) {
          toast.error("You are not authorized to perform this action");
        } else {
          toast.error(data.error || "Failed to update deadline");
        }
      }
    } catch (error) {
      onDeadlineUpdate(); // Rollback
      logger.error("Failed to update deadline:", error);
      toast.error("Failed to update deadline");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteDeadline = async (deadlineId: string) => {
    // Authorization check - prevent unauthorized actions
    if (!canPerformActions) {
      toast.error("You are not authorized to perform this action");
      return;
    }

    if (!confirm("Are you sure you want to delete this deadline?")) {
      return;
    }

    // Store previous state for rollback (deadlines come from parent as props)
    const previousDeadlines = [...deadlines];
    const deadlineToDelete = deadlines.find((d) => d.id === deadlineId);
    if (!deadlineToDelete) return;

    // Optimistic update - remove from UI immediately
    onDeadlineUpdate(undefined, deadlineId); // Parent removes by id, no full refresh
    toast.success("Deadline deleted");
    setLoading(true);

    try {
      const response = await fetch(`/api/deadlines/${deadlineId}`, {
        method: "DELETE",
      });

      const data = await response.json();

      if (data.success) {
        onDeadlineUpdate(undefined, deadlineId); // Confirm removal (idempotent merge)
      } else {
        onDeadlineUpdate(); // Rollback: parent may refetch deadlines only
        toast.error(data.error || "Failed to delete deadline");
      }
    } catch (error) {
      onDeadlineUpdate(); // Rollback
      logger.error("Failed to delete deadline:", error);
      toast.error("Failed to delete deadline");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className="w-full max-w-[90vw] sm:max-w-[400px] [&>button]:hidden px-4 flex flex-col max-h-screen"
      >
        <SheetHeader className="px-0 py-4 flex-shrink-0">
          <SheetTitle className="text-lg">
            {format(date, "EEEE, MMMM d, yyyy")}
          </SheetTitle>
          <SheetDescription>
            View all shoots and deadlines for this date
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-4 mt-2 overflow-y-auto flex-1 min-h-0 pr-2 -mr-2">
          {/* Shoots Section */}
          {dateShoots.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-lg font-semibold flex items-center gap-2">
                <Video className="h-5 w-5" /> Shoots ({dateShoots.length})
              </h3>
              <div className="space-y-2">
                {dateShoots.map((shoot) => (
                  <div
                    key={shoot.id}
                    className="p-4 border rounded-lg"
                    style={{
                      borderLeftWidth: "4px",
                      borderLeftColor: shoot.team.color,
                    }}
                  >
                    <div className="flex items-start justify-between mb-2">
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
                      <div className="flex flex-col items-end gap-1">
                        <Badge
                          className={getStatusColor(getEffectiveStatus(shoot))}
                        >
                          {getEffectiveStatus(shoot)}
                        </Badge>
                        <Badge
                          variant="secondary"
                          style={{
                            backgroundColor: shoot.team.color,
                            color: "#ffffff",
                          }}
                        >
                          {shoot.team.name}
                        </Badge>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 text-sm text-muted-foreground">
                      <div className="flex items-center gap-1">
                        <Clock className="h-4 w-4" />
                        <span>
                          {shoot.duration === "full"
                            ? "Full Day"
                            : shoot.timeSlot === "forenoon"
                            ? "Morning"
                            : "Afternoon"}
                        </span>
                      </div>
                      {shoot.location && (
                        <div className="flex items-center gap-1">
                          <MapPin className="h-4 w-4" />
                          <span>{shoot.location}</span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Deadlines Section */}
          {dateDeadlines.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-lg font-semibold flex items-center gap-2">
                <Clock className="h-5 w-5" /> Deadlines ({dateDeadlines.length})
              </h3>
              <div className="space-y-2">
                {dateDeadlines.map((deadline) => (
                  <div
                    key={deadline.id}
                    className="p-4 border rounded-lg hover:shadow-md transition-shadow"
                  >
                    <div className="flex items-start justify-between mb-2">
                      <div className="flex items-start gap-3">
                        <div className="flex items-center justify-center text-2xl">
                          {(() => {
                            const DeadlineIcon = getDeadlineIcon(deadline.type);
                            return <DeadlineIcon className="h-6 w-6" />;
                          })()}
                        </div>
                        <div className="flex-1">
                          <h4 className="font-semibold">{deadline.title}</h4>
                          {deadline.description && (
                            <p className="text-sm text-muted-foreground mt-1">
                              {deadline.description}
                            </p>
                          )}
                        </div>
                      </div>
                      {canPerformActions && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={loading}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onClick={() => handleEditDeadline(deadline)}
                            >
                              <Edit className="h-4 w-4 mr-2" />
                              Edit
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() =>
                                handleStatusChange(deadline.id, "in_progress")
                              }
                            >
                              Mark In Progress
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() =>
                                handleStatusChange(deadline.id, "completed")
                              }
                            >
                              Mark Completed
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() =>
                                handleStatusChange(deadline.id, "cancelled")
                              }
                              className="text-red-600"
                            >
                              Cancel
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() => handleDeleteDeadline(deadline.id)}
                              className="text-red-600"
                            >
                              <Trash2 className="h-4 w-4 mr-2" />
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge className={getStatusColor(deadline.status)}>
                        {deadline.status.replace("_", " ")}
                      </Badge>
                      <Badge variant="outline" className="capitalize">
                        {deadline.type}
                      </Badge>
                      {deadline.assignedTo && (
                        <div className="flex items-center gap-1 text-sm text-muted-foreground">
                          <User className="h-3 w-3" />
                          <span>{deadline.assignedTo.name}</span>
                        </div>
                      )}
                    </div>

                    {/* Shoot Details Card */}
                    {deadline.shoot && (
                      <div
                        className="mt-3 p-3 border rounded-lg"
                        style={{
                          borderLeftWidth: "4px",
                          borderLeftColor: deadline.shoot.team.color,
                        }}
                      >
                        <div className="flex items-start gap-2">
                          <div className="flex items-center justify-center text-xl flex-shrink-0">
                            <Video className="h-5 w-5" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <h5 className="font-semibold text-sm truncate">
                              {deadline.shoot.title}
                            </h5>
                            <div className="flex items-center gap-2 text-xs text-muted-foreground mt-1">
                              <span>{deadline.shoot.client.name}</span>
                              <span>•</span>
                              <span>
                                {format(
                                  new Date(deadline.shoot.date),
                                  "MMM d, yyyy"
                                )}
                              </span>
                              {deadline.shoot.duration && (
                                <>
                                  <span>•</span>
                                  <span>
                                    {deadline.shoot.duration === "full"
                                      ? "Full Day"
                                      : deadline.shoot.timeSlot === "forenoon"
                                      ? "Morning"
                                      : "Afternoon"}
                                  </span>
                                </>
                              )}
                            </div>
                            {deadline.shoot.location && (
                              <div className="flex items-center gap-1 text-xs text-muted-foreground mt-1">
                                <MapPin className="h-3 w-3" />
                                <span className="truncate">
                                  {deadline.shoot.location}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Empty State */}
          {dateDeadlines.length === 0 && dateShoots.length === 0 && (
            <div className="text-center py-12 text-muted-foreground">
              <Calendar className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No shoots or deadlines for this date</p>
            </div>
          )}

          {/* Mark Date Button */}
          {onMarkDate && date && canPerformActions && (
            <div className="flex justify-center pt-4 border-t">
              <Button
                onClick={() => {
                  onMarkDate(date);
                  onOpenChange(false);
                }}
                className="gap-2"
              >
                <Calendar className="h-4 w-4" />
                Create Deadline
              </Button>
            </div>
          )}
        </div>
      </SheetContent>

      {/* Edit Deadline Dialog */}
      <Dialog open={!!editingDeadline} onOpenChange={(open) => !open && setEditingDeadline(null)}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Deadline</DialogTitle>
            <DialogDescription>
              Update the deadline details below
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 mt-4">
            <div>
              <Label htmlFor="edit-title">Title *</Label>
              <Input
                id="edit-title"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                placeholder="Enter deadline title"
                className="mt-1"
              />
            </div>

            <div>
              <Label htmlFor="edit-description">Description</Label>
              <Textarea
                id="edit-description"
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                placeholder="Enter deadline description (optional)"
                className="mt-1"
                rows={3}
              />
            </div>

            <div>
              <Label htmlFor="edit-type">Deadline Type *</Label>
              <Select value={editType} onValueChange={setEditType}>
                <SelectTrigger id="edit-type" className="mt-1">
                  <SelectValue placeholder="Select deadline type" />
                </SelectTrigger>
                <SelectContent>
                  {DEADLINE_TYPES.map((type) => (
                    <SelectItem key={type.id} value={type.id}>
                      {type.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label htmlFor="edit-due-date">Due Date *</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    id="edit-due-date"
                    variant="outline"
                    className={cn(
                      "w-full mt-1 justify-start text-left font-normal",
                      !editDueDate && "text-muted-foreground"
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {editDueDate ? (
                      format(editDueDate, "PPP")
                    ) : (
                      <span>Pick a date</span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <CalendarComponent
                    mode="single"
                    selected={editDueDate}
                    onSelect={(date) => setEditDueDate(date)}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>

            <div className="flex gap-2 pt-4">
              <Button
                onClick={handleUpdateDeadline}
                disabled={editLoading || !editTitle.trim() || !editDueDate || !editType}
                className="flex-1"
              >
                {editLoading ? "Updating..." : "Update Deadline"}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setEditingDeadline(null);
                  setEditTitle("");
                  setEditDescription("");
                  setEditDueDate(undefined);
                  setEditType("");
                }}
                disabled={editLoading}
              >
                Cancel
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </Sheet>
  );
}
