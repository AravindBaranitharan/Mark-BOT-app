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
import { Calendar, Edit, Trash2, User, Plus } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
import { CalendarIcon, Search, Loader2, X } from "lucide-react";
import { cn, toLocalISOString } from "@/lib/utils";
import { getTeamDisplayColor } from "@/lib/utils/team-colors";
import { getUserDisplayColor } from "@/lib/utils/user-colors";

interface Deadline {
  id: string;
  title: string;
  description?: string;
  dueDate: string;
  type: string;
  status: string;
  clientId?: string;
  client?: {
    id: string;
    name: string;
  };
  assignedToId?: string;
  assignedTo?: {
    id: string;
    name: string;
    email: string;
  };
  createdBy?: {
    id: string;
    name: string;
    email: string;
  };
}

interface Client {
  id: string;
  name: string;
  team?: {
    id: string;
    name: string;
    color?: string;
  };
  inventoryVideos?: number;
  stashedReelsCount?: number;
}

interface SocialMediaDateDetailsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  date: Date | null;
  deadlines: Deadline[];
  teamId: string;
  managerId?: string;
  showAllClients?: boolean;
  /** Called when a deadline is updated; pass the updated deadline from API so the sheet updates immediately */
  onDeadlineUpdate: (updatedDeadline?: any) => void;
  /** Called when a deadline is created; (serverDeadline, tempId) for optimistic replace */
  onDeadlineCreated?: (serverDeadline?: any, tempId?: string) => void;
  /** Optimistic: add temporary deadline to calendar before API responds */
  onOptimisticDeadlineAdd?: (deadline: any) => void;
  /** Optimistic: remove temporary deadline on create failure */
  onDeadlineCreateError?: (tempId: string) => void;
  preSelectedDate?: Date;
  canPerformActions?: boolean;
  /** Only SMM team members can edit or mark Completed; when false, show "Does not have correct permissions" */
  canEditAndCompleteDeadlines?: boolean;
  /** Only SMM (and Directors/PMs) can edit deadline title/details; designers see menu but not Edit */
  canEditDeadline?: boolean;
  designingTeamId?: string; // Team ID for the designing team (to fetch designers)
  /** Current user id – used on Designing screen to allow only assignee (or Director/PM) to set In progress/Completed */
  currentUserId?: string;
  /** When true, user can change status and see Edit/Delete/Cancel regardless of assignee (Directors/PMs) */
  isDirectorOrPM?: boolean;
}

export function SocialMediaDateDetailsSheet({
  open,
  onOpenChange,
  date,
  deadlines,
  teamId,
  managerId,
  showAllClients = false,
  onDeadlineUpdate,
  onDeadlineCreated,
  onOptimisticDeadlineAdd,
  onDeadlineCreateError,
  preSelectedDate,
  canPerformActions = true,
  canEditAndCompleteDeadlines = false,
  canEditDeadline = false,
  designingTeamId,
  currentUserId,
  isDirectorOrPM = false,
}: SocialMediaDateDetailsSheetProps) {
  const [loading, setLoading] = useState(false);
  const [editingDeadline, setEditingDeadline] = useState<Deadline | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editDueDate, setEditDueDate] = useState<Date>();
  const [editLoading, setEditLoading] = useState(false);
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [createTitle, setCreateTitle] = useState("");
  const [createDescription, setCreateDescription] = useState("");
  const [createDueDate, setCreateDueDate] = useState<Date>();
  const [selectedClientId, setSelectedClientId] = useState<string>("");
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [showClientSelector, setShowClientSelector] = useState(false);
  const [clientSearchQuery, setClientSearchQuery] = useState("");
  const [clients, setClients] = useState<Client[]>([]);
  const [loadingClients, setLoadingClients] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);

  // Designer assignment state
  const [assigningDeadlineId, setAssigningDeadlineId] = useState<string | null>(
    null,
  );
  const [selectedDesignerId, setSelectedDesignerId] = useState<string>("");
  const [designers, setDesigners] = useState<
    Array<{ id: string; name: string; email: string }>
  >([]);
  const [loadingDesigners, setLoadingDesigners] = useState(false);
  const [assigning, setAssigning] = useState(false);

  // Reassign dialog state
  const [reassigningDeadline, setReassigningDeadline] =
    useState<Deadline | null>(null);
  const [reassignDesignerId, setReassignDesignerId] = useState<string>("");
  const [reassigning, setReassigning] = useState(false);

  // Fetch clients when dialog opens or when client selector is shown
  useEffect(() => {
    if (showCreateDialog || showClientSelector) {
      fetchClients();
    }
    // fetchClients omitted to avoid re-run on every callback identity change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showCreateDialog, showClientSelector, managerId, showAllClients]);

  // Fetch designers when assignment dropdown is opened
  const fetchDesigners = async () => {
    if (!designingTeamId) return;

    try {
      setLoadingDesigners(true);
      const response = await fetch(`/api/teams/${designingTeamId}/members`);
      if (response.ok) {
        const result = await response.json();
        if (result.success) {
          const members = result.data || [];
          setDesigners(
            members.map((member: any) => {
              const user = member.user || member;
              return {
                id: user.id,
                name: user.name || user.email?.split("@")[0] || "Unknown",
                email: user.email || "",
              };
            }),
          );
        }
      }
    } catch (error) {
      logger.error("Failed to fetch designers:", error);
      toast.error("Failed to load designers");
    } finally {
      setLoadingDesigners(false);
    }
  };

  const handleAssignDesigner = async (deadlineId: string) => {
    if (!selectedDesignerId) {
      toast.error("Please select a designer");
      return;
    }

    setAssigning(true);
    try {
      const response = await fetch(`/api/deadlines/${deadlineId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          assignedToId: selectedDesignerId,
        }),
      });

      const data = await response.json();

      if (data.success) {
        toast.success("Designer assigned successfully");
        setAssigningDeadlineId(null);
        setSelectedDesignerId("");
        onDeadlineUpdate();
      } else {
        toast.error(data.error || "Failed to assign designer");
      }
    } catch (error) {
      logger.error("Failed to assign designer:", error);
      toast.error("Failed to assign designer");
    } finally {
      setAssigning(false);
    }
  };

  const handleOpenAssignDropdown = (deadlineId: string) => {
    setAssigningDeadlineId(deadlineId);
    setSelectedDesignerId("");
    if (designers.length === 0 && designingTeamId) {
      fetchDesigners();
    }
  };

  const handleOpenReassignDialog = (deadline: Deadline) => {
    setReassigningDeadline(deadline);
    setReassignDesignerId("");
    if (designers.length === 0 && designingTeamId) {
      fetchDesigners();
    }
  };

  const handleReassignDesigner = async () => {
    if (!reassigningDeadline) return;

    if (!reassignDesignerId) {
      toast.error("Please select a designer");
      return;
    }

    setReassigning(true);
    try {
      const response = await fetch(`/api/deadlines/${reassigningDeadline.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          assignedToId: reassignDesignerId,
        }),
      });

      const data = await response.json();

      if (data.success) {
        toast.success("Designer reassigned successfully");
        setReassigningDeadline(null);
        setReassignDesignerId("");
        onDeadlineUpdate();
      } else {
        toast.error(data.error || "Failed to reassign designer");
      }
    } catch (error) {
      logger.error("Failed to reassign designer:", error);
      toast.error("Failed to reassign designer");
    } finally {
      setReassigning(false);
    }
  };

  // Set pre-selected date when creating deadline
  useEffect(() => {
    if (preSelectedDate && showCreateDialog) {
      setCreateDueDate(preSelectedDate);
    }
  }, [preSelectedDate, showCreateDialog]);

  const fetchClients = async () => {
    try {
      setLoadingClients(true);
      if (managerId) {
        // For social media marketing team, fetch clients assigned to manager
        const url = showAllClients
          ? `/api/social-media/managers/${managerId}/clients?all=true`
          : `/api/social-media/managers/${managerId}/clients`;
        const response = await fetch(url);
        if (response.ok) {
          const result = await response.json();
          if (result.success) {
            // Extract client data with team info
            setClients(
              (result.data || []).map((client: any) => ({
                id: client.id,
                name: client.name,
                team: client.team,
                inventoryVideos: client.inventoryVideos || 0,
                stashedReelsCount: client.stashedReelsCount || 0,
              })),
            );
          }
        }
      } else {
        // For other teams (like designing), fetch all clients
        const response = await fetch("/api/clients");
        if (response.ok) {
          const result = await response.json();
          if (result.success) {
            // Extract client data with team info
            setClients(
              (result.data || []).map((client: any) => ({
                id: client.id,
                name: client.name,
                team: client.team,
                inventoryVideos: client.inventoryVideos || 0,
                stashedReelsCount: client.stashedReelsCount || 0,
              })),
            );
          }
        }
      }
    } catch (error) {
      logger.error("Failed to fetch clients:", error);
    } finally {
      setLoadingClients(false);
    }
  };

  const handleClientSelect = (client: Client) => {
    setSelectedClientId(client.id);
    setSelectedClient(client);
    setShowClientSelector(false);
    setClientSearchQuery("");
  };

  const handleChangeClient = () => {
    setShowClientSelector(true);
    setSelectedClientId("");
    setSelectedClient(null);
  };

  // Filter clients based on search query
  const filteredClients = clients.filter((client) => {
    if (!clientSearchQuery.trim()) return true;
    const query = clientSearchQuery.toLowerCase();
    const clientName = client.name?.toLowerCase() || "";
    const teamName = client.team?.name?.toLowerCase() || "";
    return clientName.includes(query) || teamName.includes(query);
  });

  // Initialize edit form when deadline is selected for editing
  useEffect(() => {
    if (editingDeadline) {
      setEditTitle(editingDeadline.title || "");
      setEditDescription(editingDeadline.description || "");
      setEditDueDate(new Date(editingDeadline.dueDate));
    }
  }, [editingDeadline]);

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

  const getStatusColor = (status: string) => {
    switch (status) {
      case "submitted":
      case "completed":
        return "bg-green-100 text-green-800";
      case "in_progress":
        return "bg-blue-100 text-blue-800";
      case "cancelled":
        return "bg-red-100 text-red-800";
      default:
        return "bg-gray-100 text-gray-800";
    }
  };

  const handleEditDeadline = (deadline: Deadline) => {
    if (!canEditDeadline) {
      toast.error("Does not have correct permissions");
      return;
    }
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
          dueDate: toLocalISOString(editDueDate),
        }),
      });

      const data = await response.json();

      if (data.success) {
        toast.success("Deadline updated successfully");
        setEditingDeadline(null);
        setEditTitle("");
        setEditDescription("");
        setEditDueDate(undefined);
        onDeadlineUpdate(data.data);
      } else {
        toast.error(
          response.status === 403
            ? "Does not have correct permissions"
            : data.error || "Failed to update deadline",
        );
      }
    } catch (error) {
      logger.error("Failed to update deadline:", error);
      toast.error("Failed to update deadline");
    } finally {
      setEditLoading(false);
    }
  };

  const handleStatusChange = async (deadlineId: string, newStatus: string) => {
    const deadline = deadlines.find((d) => d.id === deadlineId);
    const isAssignee =
      !!deadline && !!currentUserId && deadline.assignedToId === currentUserId;
    const allowStatusChange =
      canEditAndCompleteDeadlines ||
      (!!designingTeamId && (isDirectorOrPM || isAssignee));

    if (!allowStatusChange) {
      toast.error("Does not have correct permissions");
      return;
    }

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
        toast.success("Deadline status updated");
        const updated = data.data ?? data.deadline;
        if (updated?.id != null) {
          onDeadlineUpdate(updated);
        } else {
          onDeadlineUpdate();
        }
      } else {
        toast.error(
          response.status === 403
            ? "Does not have correct permissions"
            : data.error || "Failed to update deadline",
        );
      }
    } catch (error) {
      logger.error("Failed to update deadline:", error);
      toast.error("Failed to update deadline");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteDeadline = async (deadlineId: string) => {
    if (!canEditAndCompleteDeadlines) {
      toast.error("Does not have correct permissions");
      return;
    }
    if (!canPerformActions) {
      toast.error("You are not authorized to perform this action");
      return;
    }

    if (!confirm("Are you sure you want to delete this deadline?")) {
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`/api/deadlines/${deadlineId}`, {
        method: "DELETE",
      });

      const data = await response.json();

      if (data.success) {
        toast.success("Deadline deleted");
        onDeadlineUpdate();
      } else {
        toast.error(
          response.status === 403
            ? "Does not have correct permissions"
            : data.error || "Failed to delete deadline",
        );
      }
    } catch (error) {
      logger.error("Failed to delete deadline:", error);
      toast.error("Failed to delete deadline");
    } finally {
      setLoading(false);
    }
  };

  const handleCreateDeadline = async () => {
    if (!canEditAndCompleteDeadlines) {
      toast.error("Does not have correct permissions");
      return;
    }
    if (!canPerformActions) {
      toast.error("You are not authorized to perform this action");
      return;
    }

    if (!createTitle.trim()) {
      toast.error("Please enter a title");
      return;
    }

    if (!createDueDate) {
      toast.error("Please select a due date");
      return;
    }

    if (!selectedClientId) {
      toast.error("Please select a client");
      return;
    }

    const title = createTitle.trim();
    const description = createDescription.trim() || null;
    const dueDate = createDueDate;
    const dueDateIso =
      dueDate instanceof Date ? dueDate.toISOString() : String(dueDate ?? "");

    const tempId = `temp-deadline-${Date.now()}`;
    const optimisticDeadline = {
      id: tempId,
      title,
      description: description || undefined,
      dueDate: dueDateIso,
      type: "custom",
      status: "pending",
      clientId: selectedClientId,
      client: selectedClient
        ? { id: selectedClient.id, name: selectedClient.name }
        : undefined,
      assignedToId: undefined,
      assignedTo: undefined,
    };

    if (onOptimisticDeadlineAdd) {
      onOptimisticDeadlineAdd(optimisticDeadline);
    }
    setShowCreateDialog(false);
    setCreateTitle("");
    setCreateDescription("");
    setCreateDueDate(undefined);
    setSelectedClientId("");
    setSelectedClient(null);
    setShowClientSelector(false);
    setClientSearchQuery("");

    setCreateLoading(true);
    try {
      const response = await fetch("/api/deadlines", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title,
          description,
          dueDate: dueDate ? toLocalISOString(dueDate) : null,
          type: "custom",
          teamId,
          clientId: selectedClientId,
          shootId: null,
          assignedToId: null,
        }),
      });

      const data = await response.json();

      if (data.success && data.data) {
        if (onDeadlineCreated) onDeadlineCreated(data.data, tempId);
        toast.success("Deadline created successfully!");
      } else {
        if (onDeadlineCreateError) onDeadlineCreateError(tempId);
        toast.error(
          response.status === 403
            ? "Does not have correct permissions"
            : data.error || "Failed to create deadline",
        );
      }
    } catch (error) {
      if (onDeadlineCreateError) onDeadlineCreateError(tempId);
      logger.error("Failed to create deadline:", error);
      toast.error("Failed to create deadline");
    } finally {
      setCreateLoading(false);
    }
  };

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          className="w-full max-w-[90vw] sm:max-w-[400px] [&>button]:hidden px-4 flex flex-col max-h-screen"
        >
          <SheetHeader className="px-0 pt-4 pb-0 flex-shrink-0">
            <SheetTitle className="text-lg">
              {format(date, "EEEE, MMMM d, yyyy")}
            </SheetTitle>
            <SheetDescription>
              View and manage deadlines for this date
            </SheetDescription>
          </SheetHeader>

          <div className="space-y-4 overflow-y-auto flex-1 min-h-0 pr-2 -mr-2 pb-8">
            {/* Deadlines Section */}
            {dateDeadlines.length > 0 && (
              <div className="space-y-3">
                <h3 className="text-lg font-semibold flex items-center gap-2">
                  ⏰ Deadlines ({dateDeadlines.length})
                </h3>
                <div className="space-y-2">
                  {dateDeadlines.map((deadline) => (
                    <div
                      key={deadline.id}
                      className="p-4 border rounded-lg hover:shadow-md transition-shadow relative overflow-hidden"
                    >
                      <div className="flex items-start justify-between gap-3 mb-2">
                        <div className="flex-1 min-w-0">
                          <h4 className="font-semibold break-words pr-2">
                            {deadline.title}
                          </h4>
                          {deadline.description && (
                            <p className="text-sm text-muted-foreground mt-1 break-words whitespace-pre-wrap">
                              {deadline.description}
                            </p>
                          )}
                          {deadline.client && (
                            <div className="flex items-center gap-1 text-sm text-muted-foreground mt-1">
                              <User className="h-3 w-3" />
                              <span className="truncate">
                                {deadline.client.name}
                              </span>
                            </div>
                          )}
                          {deadline.createdBy && (
                            <div className="flex items-center gap-2 text-xs text-muted-foreground mt-2">
                              <span
                                className="inline-block h-2.5 w-2.5 rounded-full"
                                style={{
                                  backgroundColor: getUserDisplayColor(
                                    deadline.createdBy,
                                  ),
                                }}
                                aria-hidden="true"
                              />
                              <span className="truncate min-w-0">
                                Created by{" "}
                                {deadline.createdBy.name ||
                                  deadline.createdBy.email}
                              </span>
                            </div>
                          )}
                        </div>
                        {canPerformActions && canEditAndCompleteDeadlines && (
                          <div className="flex items-center gap-2 flex-none shrink-0">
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
                                {canEditDeadline && (
                                  <DropdownMenuItem
                                    onClick={() => handleEditDeadline(deadline)}
                                  >
                                    <Edit className="h-4 w-4 mr-2" />
                                    Edit
                                  </DropdownMenuItem>
                                )}
                                {designingTeamId && deadline.assignedTo && (
                                  <DropdownMenuItem
                                    onClick={() =>
                                      handleOpenReassignDialog(deadline)
                                    }
                                  >
                                    <User className="h-4 w-4 mr-2" />
                                    Reassign
                                  </DropdownMenuItem>
                                )}
                                {/* Mark In Progress, Cancel, Delete: only on SMM screen; hidden on Designing team */}
                                {!designingTeamId && (
                                  <>
                                    <DropdownMenuItem
                                      onClick={() =>
                                        handleStatusChange(
                                          deadline.id,
                                          "in_progress",
                                        )
                                      }
                                    >
                                      Mark In Progress
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      onClick={() =>
                                        handleStatusChange(
                                          deadline.id,
                                          "cancelled",
                                        )
                                      }
                                      className="text-red-600"
                                    >
                                      Cancel
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      onClick={() =>
                                        handleDeleteDeadline(deadline.id)
                                      }
                                      className="text-red-600"
                                    >
                                      <Trash2 className="h-4 w-4 mr-2" />
                                      Delete
                                    </DropdownMenuItem>
                                  </>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-2 flex-wrap mt-2">
                        <Badge className={getStatusColor(deadline.status)}>
                          {deadline.status.replace("_", " ")}
                        </Badge>
                        {deadline.assignedTo ? (
                          <Badge variant="outline" className="text-xs">
                            Assigned to: {deadline.assignedTo.name}
                          </Badge>
                        ) : (
                          !designingTeamId && (
                            <Badge variant="secondary" className="text-xs">
                              Not assigned
                            </Badge>
                          )
                        )}
                      </div>

                      {/* Designer screen: In progress + Completed – for assignee or Director/PM (all designing team members who are assignees see buttons) */}
                      {designingTeamId &&
                        (isDirectorOrPM ||
                          (currentUserId &&
                            deadline.assignedToId === currentUserId)) && (
                          <div className="mt-3 pt-3 border-t flex gap-2 flex-wrap">
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={
                                loading ||
                                deadline.status === "in_progress" ||
                                deadline.status === "completed" ||
                                deadline.status === "submitted"
                              }
                              onClick={() =>
                                handleStatusChange(deadline.id, "in_progress")
                              }
                              className="h-8 text-xs"
                            >
                              In progress
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={
                                loading ||
                                deadline.status === "completed" ||
                                deadline.status === "submitted"
                              }
                              onClick={() =>
                                handleStatusChange(deadline.id, "completed")
                              }
                              className="h-8 text-xs"
                            >
                              Completed
                            </Button>
                          </div>
                        )}

                      {/* Designer Assignment Section - Only show in designing team screen */}
                      {designingTeamId && (
                        <div className="mt-3 pt-3 border-t">
                          {assigningDeadlineId === deadline.id ? (
                            <div className="space-y-2">
                              <Label className="text-xs">
                                Assign to Designer
                              </Label>
                              <Select
                                value={selectedDesignerId}
                                onValueChange={setSelectedDesignerId}
                                disabled={assigning || loadingDesigners}
                              >
                                <SelectTrigger className="h-8 text-xs">
                                  <SelectValue placeholder="Select a designer" />
                                </SelectTrigger>
                                <SelectContent>
                                  {loadingDesigners ? (
                                    <div className="p-2 text-center text-sm text-muted-foreground">
                                      Loading designers...
                                    </div>
                                  ) : designers.length === 0 ? (
                                    <div className="p-2 text-center text-sm text-muted-foreground">
                                      No designers available
                                    </div>
                                  ) : (
                                    designers.map((designer) => (
                                      <SelectItem
                                        key={designer.id}
                                        value={designer.id}
                                      >
                                        {designer.name}
                                      </SelectItem>
                                    ))
                                  )}
                                </SelectContent>
                              </Select>
                              <div className="flex gap-2">
                                <Button
                                  size="sm"
                                  onClick={() =>
                                    handleAssignDesigner(deadline.id)
                                  }
                                  disabled={!selectedDesignerId || assigning}
                                  className="flex-1 h-8 text-xs"
                                >
                                  {assigning ? "Assigning..." : "Assign"}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setAssigningDeadlineId(null);
                                    setSelectedDesignerId("");
                                  }}
                                  disabled={assigning}
                                  className="h-8 text-xs"
                                >
                                  Cancel
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                handleOpenAssignDropdown(deadline.id)
                              }
                              className="w-full h-8 text-xs"
                            >
                              {deadline.assignedTo
                                ? "Reassign Designer"
                                : "Assign Designer"}
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Empty State */}
            {dateDeadlines.length === 0 && (
              <div className="text-center py-12 text-muted-foreground">
                <Calendar className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <p>No deadlines for this date</p>
              </div>
            )}

            {/* Create Deadline Button - only on SMM screen (not on Designing team screen) */}
            {canPerformActions &&
              canEditAndCompleteDeadlines &&
              !designingTeamId && (
                <div className="flex justify-center pt-4 border-t">
                  <Button
                    onClick={() => setShowCreateDialog(true)}
                    className="gap-2"
                  >
                    <Plus className="h-4 w-4" />
                    Create Deadline
                  </Button>
                </div>
              )}
          </div>
        </SheetContent>
      </Sheet>

      {/* Create Deadline Dialog */}
      <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Deadline</DialogTitle>
            <DialogDescription>
              Create a new deadline for this date
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 mt-4">
            {/* Client Selection */}
            <div>
              <Label htmlFor="create-client">Client *</Label>
              {!showClientSelector && !selectedClient ? (
                <Button
                  type="button"
                  variant="outline"
                  className="w-full mt-1 justify-start"
                  onClick={() => setShowClientSelector(true)}
                >
                  Select Client
                </Button>
              ) : !showClientSelector && selectedClient ? (
                <div className="mt-1">
                  <div
                    className="p-4 border rounded-lg"
                    style={{
                      borderLeftWidth: "4px",
                      borderLeftColor:
                        getTeamDisplayColor(selectedClient.team) || "#94a3b8",
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex-1">
                        <h4 className="font-semibold">{selectedClient.name}</h4>
                        {selectedClient.team && (
                          <p className="text-xs text-muted-foreground mt-1">
                            Team: {selectedClient.team.name}
                          </p>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={handleChangeClient}
                      >
                        Change
                      </Button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="mt-1 space-y-3">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground z-10" />
                    <Input
                      type="text"
                      placeholder="Search clients by name or team..."
                      value={clientSearchQuery}
                      onChange={(e) => setClientSearchQuery(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 max-h-[40vh] overflow-y-auto border rounded-lg p-3">
                    {loadingClients ? (
                      <div className="flex items-center justify-center py-8 col-span-full">
                        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                      </div>
                    ) : filteredClients.length === 0 ? (
                      <div className="text-center py-8 text-muted-foreground col-span-full">
                        {clientSearchQuery.trim()
                          ? "No clients found matching your search"
                          : "No clients available"}
                      </div>
                    ) : (
                      filteredClients.map((client) => (
                        <div
                          key={client.id}
                          onClick={() => handleClientSelect(client)}
                          className="p-3 border rounded-lg cursor-pointer hover:bg-accent transition-colors"
                          style={{
                            borderLeftWidth: "4px",
                            borderLeftColor:
                              getTeamDisplayColor(client.team) || "#94a3b8",
                          }}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex-1 min-w-0">
                              <h4 className="font-semibold truncate">
                                {client.name}
                              </h4>
                              {client.team && (
                                <p className="text-xs text-muted-foreground mt-1">
                                  Team: {client.team.name}
                                </p>
                              )}
                            </div>
                            <div className="text-right ml-2 flex-shrink-0">
                              <div className="text-lg font-bold">
                                {client.stashedReelsCount ??
                                  client.inventoryVideos ??
                                  0}
                              </div>
                              <div className="text-xs text-muted-foreground">
                                videos
                              </div>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <div>
              <Label htmlFor="create-title">Title *</Label>
              <Input
                id="create-title"
                value={createTitle}
                onChange={(e) => setCreateTitle(e.target.value)}
                placeholder="Enter deadline title"
                className="mt-1"
              />
            </div>

            <div>
              <Label htmlFor="create-description">Description</Label>
              <Textarea
                id="create-description"
                value={createDescription}
                onChange={(e) => setCreateDescription(e.target.value)}
                placeholder="Enter deadline description (optional)"
                className="mt-1"
                rows={3}
              />
            </div>

            <div>
              <Label htmlFor="create-due-date">Due Date *</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    id="create-due-date"
                    variant="outline"
                    className={cn(
                      "w-full mt-1 justify-start text-left font-normal",
                      !createDueDate && "text-muted-foreground",
                    )}
                  >
                    <CalendarIcon className="mr-2 h-4 w-4" />
                    {createDueDate ? (
                      format(createDueDate, "PPP")
                    ) : (
                      <span>Pick a date</span>
                    )}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <CalendarComponent
                    mode="single"
                    selected={createDueDate}
                    onSelect={(date) => setCreateDueDate(date)}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>

            <div className="flex gap-2 pt-4">
              <Button
                onClick={handleCreateDeadline}
                disabled={
                  createLoading ||
                  !createTitle.trim() ||
                  !createDueDate ||
                  !selectedClientId
                }
                className="flex-1"
              >
                {createLoading ? "Creating..." : "Create Deadline"}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setShowCreateDialog(false);
                  setCreateTitle("");
                  setCreateDescription("");
                  setCreateDueDate(undefined);
                  setSelectedClientId("");
                  setSelectedClient(null);
                  setShowClientSelector(false);
                  setClientSearchQuery("");
                }}
                disabled={createLoading}
              >
                Cancel
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Deadline Dialog */}
      <Dialog
        open={!!editingDeadline}
        onOpenChange={(open) => !open && setEditingDeadline(null)}
      >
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
              <Label htmlFor="edit-due-date">Due Date *</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button
                    id="edit-due-date"
                    variant="outline"
                    className={cn(
                      "w-full mt-1 justify-start text-left font-normal",
                      !editDueDate && "text-muted-foreground",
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
                disabled={editLoading || !editTitle.trim() || !editDueDate}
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
                }}
                disabled={editLoading}
              >
                Cancel
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Reassign Designer Dialog */}
      <Dialog
        open={!!reassigningDeadline}
        onOpenChange={(open) => !open && setReassigningDeadline(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Reassign Designer</DialogTitle>
            <DialogDescription>
              Are you sure you want to reassign this deadline to a different
              designer?
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 mt-4">
            {reassigningDeadline && (
              <div className="p-3 bg-muted rounded-lg">
                <p className="text-sm font-medium">
                  {reassigningDeadline.title}
                </p>
                {reassigningDeadline.assignedTo && (
                  <p className="text-xs text-muted-foreground mt-1">
                    Currently assigned to: {reassigningDeadline.assignedTo.name}
                  </p>
                )}
              </div>
            )}

            <div>
              <Label htmlFor="reassign-designer">Select New Designer *</Label>
              <Select
                value={reassignDesignerId}
                onValueChange={setReassignDesignerId}
                disabled={reassigning || loadingDesigners}
              >
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Select a designer" />
                </SelectTrigger>
                <SelectContent>
                  {loadingDesigners ? (
                    <div className="p-2 text-center text-sm text-muted-foreground">
                      Loading designers...
                    </div>
                  ) : designers.length === 0 ? (
                    <div className="p-2 text-center text-sm text-muted-foreground">
                      No designers available
                    </div>
                  ) : (
                    designers
                      .filter(
                        (designer) =>
                          designer.id !== reassigningDeadline?.assignedToId,
                      )
                      .map((designer) => (
                        <SelectItem key={designer.id} value={designer.id}>
                          {designer.name}
                        </SelectItem>
                      ))
                  )}
                </SelectContent>
              </Select>
            </div>

            <div className="flex gap-2 pt-4">
              <Button
                onClick={handleReassignDesigner}
                disabled={!reassignDesignerId || reassigning}
                className="flex-1"
              >
                {reassigning ? "Reassigning..." : "Submit"}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setReassigningDeadline(null);
                  setReassignDesignerId("");
                }}
                disabled={reassigning}
              >
                Cancel
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
