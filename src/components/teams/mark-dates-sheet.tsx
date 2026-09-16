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
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Calendar as CalendarIcon,
  Clock,
  Target,
  FileText,
  CheckCircle,
  Video,
} from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { cn, toLocalISOString } from "@/lib/utils";

interface ShootDetails {
  id: string;
  title: string;
  date: string;
  shootType: "indoor" | "outdoor";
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
}

interface MarkDatesSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shoots: ShootDetails[];
  teamId: string;
  onOptimisticDeadlineAdd?: (deadline: any) => void;
  onDeadlineCreateError?: (tempId: string) => void;
  onDeadlineCreated?: (serverDeadline?: any, tempId?: string) => void;
  preSelectedDate?: Date;
  canPerformActions?: boolean; // Whether user can perform actions
}

const DEADLINE_TYPES = [
  {
    id: "topics_planning",
    label: "Topics Planning",
    icon: Target,
    description: "Plan topics for the shoot",
  },
  {
    id: "client_approval_topics",
    label: "Topics Approval",
    icon: CheckCircle,
    description: "Get client approval for topics",
  },
  {
    id: "script_writing",
    label: "Script Writing",
    icon: FileText,
    description: "Write script for the content",
  },
  {
    id: "client_approval_script",
    label: "Script Approval",
    icon: CheckCircle,
    description: "Get client approval for script",
  },
  {
    id: "shooting",
    label: "Shoot",
    icon: Target,
    description: "Shoot the content",
  },
  {
    id: "editing",
    label: "Editing",
    icon: Clock,
    description: "Edit the content",
  },
  {
    id: "delivery",
    label: "Delivery",
    icon: CheckCircle,
    description: "Deliver the final content",
  },
  {
    id: "custom",
    label: "Custom Task",
    icon: Clock,
    description: "Add a custom deadline",
  },
];

export function MarkDatesSheet({
  open,
  onOpenChange,
  shoots,
  teamId,
  onOptimisticDeadlineAdd,
  onDeadlineCreateError,
  onDeadlineCreated,
  preSelectedDate,
  canPerformActions = true,
}: MarkDatesSheetProps) {
  const [selectedShoot, setSelectedShoot] = useState<string>("");
  const [deadlineType, setDeadlineType] = useState<string>("topics_planning");
  const [title, setTitle] = useState<string>("");
  const [description, setDescription] = useState<string>("");
  const [dueDate, setDueDate] = useState<Date>();
  const [loading, setLoading] = useState(false);

  const scheduledShoots = shoots.filter(
    (shoot) => (shoot.status ?? "scheduled").toLowerCase() === "scheduled"
  );

  useEffect(() => {
    if (!selectedShoot) {
      return;
    }
    const stillScheduled = scheduledShoots.some(
      (shoot) => shoot.id === selectedShoot
    );
    if (!stillScheduled) {
      setSelectedShoot("");
    }
  }, [scheduledShoots, selectedShoot]);

  // Auto-fill title based on deadline type and selected shoot
  useEffect(() => {
    if (selectedShoot && deadlineType && deadlineType !== "custom") {
      const shoot = scheduledShoots.find((s) => s.id === selectedShoot);
      if (shoot) {
        const typeLabels: Record<string, string> = {
          topics_planning: "Topics Planning",
          client_approval_topics: "Topics Approval",
          script_writing: "Script Writing",
          client_approval_script: "Script Approval",
          shooting: "Shoot",
          editing: "Editing",
          delivery: "Delivery",
        };
        setTitle(`${typeLabels[deadlineType]} - ${shoot.client.name}`);
      }
    } else if (deadlineType === "custom") {
      setTitle("");
    }
  }, [selectedShoot, deadlineType, scheduledShoots]);

  // Set pre-selected date when provided
  useEffect(() => {
    if (preSelectedDate && open) {
      setDueDate(preSelectedDate);
    }
  }, [preSelectedDate, open]);

  const handleSubmit = async () => {
    // Authorization check - prevent unauthorized actions
    if (!canPerformActions) {
      toast.error("You are not authorized to perform this action");
      return;
    }

    if (!selectedShoot) {
      toast.error("Please select a shoot");
      return;
    }

    if (!title) {
      toast.error("Please enter a title");
      return;
    }

    if (!dueDate) {
      toast.error("Please select a due date");
      return;
    }

    const shoot = scheduledShoots.find((s) => s.id === selectedShoot);

    // Check if deadline date matches shoot date
    if (shoot && dueDate) {
      const shootDate = new Date(shoot.date);
      const deadlineDate = new Date(dueDate);
      if (
        shootDate.getDate() === deadlineDate.getDate() &&
        shootDate.getMonth() === deadlineDate.getMonth() &&
        shootDate.getFullYear() === deadlineDate.getFullYear()
      ) {
        toast.error("Cannot create deadline on the same date as the shoot");
        return;
      }
    }

    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const dueDateStr = toLocalISOString(dueDate);
    const optimisticDeadline = {
      id: tempId,
      title,
      description: description || undefined,
      dueDate: dueDateStr,
      type: deadlineType,
      priority: "medium" as const,
      status: "pending" as const,
      team: shoot?.team ? { color: shoot.team.color } : undefined,
      shootId: selectedShoot,
      clientId: shoot?.client?.id,
      shoot: shoot
        ? { title: shoot.title, client: { name: shoot.client.name } }
        : undefined,
      client: shoot?.client ? { name: shoot.client.name } : undefined,
    };

    onOptimisticDeadlineAdd?.(optimisticDeadline);
    onOpenChange(false);
    setSelectedShoot("");
    setDeadlineType("topics_planning");
    setTitle("");
    setDescription("");
    setDueDate(undefined);

    setLoading(true);
    try {
      const response = await fetch("/api/deadlines", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title,
          description,
          dueDate: dueDateStr,
          type: deadlineType,
          shootId: selectedShoot,
          teamId,
          clientId: shoot?.client.id,
          assignedToId: null,
        }),
      });

      const data = await response.json();

      if (data.success && data.data) {
        toast.success("Deadline created successfully!");
        onDeadlineCreated?.(data.data, tempId);
      } else {
        onDeadlineCreateError?.(tempId);
        logger.error("Deadline creation failed:", data);
        if (
          response.status === 403 ||
          data.error?.includes("authorized") ||
          data.error?.includes("permission")
        ) {
          toast.error("You are not authorized to perform this action");
        } else {
          toast.error(data.error || "Failed to create deadline");
          if (data.details) {
            toast.error(`Details: ${data.details}`);
          }
        }
      }
    } catch (error) {
      onDeadlineCreateError?.(tempId);
      logger.error("Failed to create deadline:", error);
      toast.error("Failed to create deadline");
    } finally {
      setLoading(false);
    }
  };

  const selectedShootData = scheduledShoots.find((s) => s.id === selectedShoot);

  const getStatusBadgeClasses = (status?: string | null) => {
    switch (status) {
      case "completed":
        return "bg-green-100 text-green-800 border-green-200";
      case "cancelled":
        return "bg-red-100 text-red-800 border-red-200";
      case "postponed":
        return "bg-yellow-100 text-yellow-800 border-yellow-200";
      case "missed":
        return "bg-orange-100 text-orange-800 border-orange-200";
      default:
        return "bg-blue-100 text-blue-800 border-blue-200";
    }
  };

  const formatStatusLabel = (status?: string | null) => {
    if (!status) return "Scheduled";
    return status.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full max-w-[90vw] sm:max-w-[400px] [&>button]:hidden px-4 flex flex-col max-h-screen">
        <SheetHeader className="px-0 py-4 flex-shrink-0">
          <SheetTitle className="text-lg flex items-center gap-2">
            <CalendarIcon className="h-5 w-5" />
            Mark Dates & Create Deadlines
          </SheetTitle>
          <SheetDescription>
            Select a shoot and create deadlines for topics, scripts, or other
            tasks
          </SheetDescription>
        </SheetHeader>

        <div className="mt-2 space-y-4 overflow-y-auto flex-1 min-h-0 pr-2 -mr-2">
          {/* Shoot Selection */}
          <div className="space-y-4">
            <Label htmlFor="shoot">Select Shoot *</Label>
            <Select value={selectedShoot} onValueChange={setSelectedShoot}>
              <SelectTrigger
                id="shoot"
                className="h-auto min-h-[75px] py-4 px-4"
              >
                <SelectValue placeholder="Choose a shoot..." />
              </SelectTrigger>
              <SelectContent>
                {scheduledShoots.length === 0 ? (
                  <div className="p-4 text-center text-sm text-muted-foreground">
                    No scheduled shoots available for this team
                  </div>
                ) : (
                  scheduledShoots.map((shoot) => {
                    const statusLabel = formatStatusLabel(shoot.status);
                    const statusClasses = getStatusBadgeClasses(shoot.status);

                    return (
                      <SelectItem
                        key={shoot.id}
                        value={shoot.id}
                        className="py-4"
                      >
                        <div className="flex flex-col gap-2">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3">
                              <span className="leading-none mt-0.5">
                                <Video className="h-5 w-5" />
                              </span>
                              <div className="space-y-1">
                                <p className="font-medium leading-tight truncate">
                                  {shoot.client.name}
                                </p>
                                <p className="text-xs text-muted-foreground leading-tight">
                                  {format(new Date(shoot.date), "PPP")}
                                </p>
                              </div>
                            </div>
                            <Badge
                              variant="secondary"
                              className={`${statusClasses} text-[11px] uppercase whitespace-nowrap px-2 py-1`}
                            >
                              {statusLabel}
                            </Badge>
                          </div>
                          <p className="text-xs text-muted-foreground truncate">
                            {shoot.title}
                          </p>
                        </div>
                      </SelectItem>
                    );
                  })
                )}
              </SelectContent>
            </Select>

            {/* Selected Shoot Info */}
            {selectedShootData && (
              <div
                className="mt-2 p-3 rounded-lg border-l-4"
                style={{
                  borderLeftColor: selectedShootData.team.color,
                  backgroundColor: `${selectedShootData.team.color}10`,
                }}
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-semibold">{selectedShootData.title}</p>
                    <p className="text-sm text-muted-foreground">
                      {selectedShootData.client.name} •{" "}
                      {format(new Date(selectedShootData.date), "PPP")}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {/* <Badge
                      variant="secondary"
                      style={{
                        backgroundColor: selectedShootData.team.color,
                        color: "#ffffff",
                      }}
                    >
                      {selectedShootData.team.name}
                    </Badge> */}
                    <Badge
                      className={`${getStatusBadgeClasses(
                        selectedShootData.status
                      )} text-[10px] uppercase`}
                    >
                      {formatStatusLabel(selectedShootData.status)}
                    </Badge>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Deadline Type */}
          <div className="space-y-4">
            <Label htmlFor="deadline-type">Deadline Type *</Label>
            <Select value={deadlineType} onValueChange={setDeadlineType}>
              <SelectTrigger id="deadline-type">
                <SelectValue placeholder="Select deadline type..." />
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

          {/* Title */}
          <div className="space-y-4">
            <Label htmlFor="title">Title *</Label>
            <Input
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Enter deadline title"
            />
          </div>

          {/* Description */}
          <div className="space-y-4">
            <Label htmlFor="description">Description</Label>
            <Textarea
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Add details about this deadline..."
              rows={3}
            />
          </div>

          {/* Due Date */}
          <div className="space-y-4">
            <Label>Due Date *</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(
                    "w-full justify-start text-left font-normal",
                    !dueDate && "text-muted-foreground"
                  )}
                >
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {dueDate ? format(dueDate, "PPP") : "Pick a date"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={dueDate}
                  onSelect={setDueDate}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
          </div>
        </div>
        {/* Submit Button - Fixed at bottom */}
        <div className="flex gap-4 pt-4 pb-4 px-4 flex-shrink-0 border-t bg-background">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="flex-1"
            disabled={loading}
          >
            Cancel
          </Button>
          <Button
            onClick={canPerformActions ? handleSubmit : undefined}
            disabled={
              !canPerformActions ||
              loading ||
              !selectedShoot ||
              !title ||
              !dueDate
            }
            className="flex-1"
          >
            {loading ? "Creating..." : "Create Deadline"}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
