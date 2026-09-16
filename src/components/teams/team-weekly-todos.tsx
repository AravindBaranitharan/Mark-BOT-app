"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useSession } from "next-auth/react";
import { UserRole } from "@prisma/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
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
  Calendar as CalendarIcon,
  Plus,
  CheckCircle2,
  Circle,
  Clock,
  X,
  Edit,
  Save,
  ClipboardList,
} from "lucide-react";
import { format, startOfWeek, addDays, isSameDay } from "date-fns";
import { toast } from "sonner";
import {
  toLocalISOString,
  getTodayLocalString,
  getTodayLocal,
  formatDateLocal,
  parseDateLocal,
} from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { devLog, logger } from "@/lib/logger";
import { useAblyChannel } from "@/contexts/ably-provider";

interface TeamMember {
  id: string;
  name: string;
  email: string;
}

interface DailyTodo {
  id: string;
  title: string;
  description?: string;
  date: string;
  status: string;
  assignedToId: string;
  assignedTo: {
    id: string;
    name: string;
    email: string;
    isActive?: boolean;
  };
  shootId?: string | null;
  deadlineType?: string | null;
  shootStage?: {
    id?: string;
    shoot?: {
      id: string;
      title: string;
      date: string;
      client?: {
        id: string;
        name: string;
      };
    };
  } | null;
}

interface Shoot {
  id: string;
  title: string;
  date: string;
  client: {
    name: string;
  };
}

interface TeamWeeklyTodosProps {
  teamId: string;
  teamMembers: TeamMember[];
  shoots: Shoot[];
}

export function TeamWeeklyTodos({
  teamId,
  teamMembers,
  shoots,
}: TeamWeeklyTodosProps) {
  const { data: session } = useSession();
  const userRole = session?.user?.role as UserRole;
  const userId = session?.user?.id;
  const isTeamMember = userRole === UserRole.TEAM_MEMBER;
  const canAssignTodos =
    userRole &&
    (userRole === UserRole.TEAM_MANAGER ||
      userRole === UserRole.DIRECTOR ||
      userRole === UserRole.PROJECT_MANAGER);
  const canDeleteTodos =
    userRole &&
    (userRole === UserRole.TEAM_MANAGER ||
      userRole === UserRole.DIRECTOR ||
      userRole === UserRole.PROJECT_MANAGER);

  // Helper function to check if user can edit a specific todo
  const canEditTodo = (todo: DailyTodo) => {
    if (!userId) return false;
    // TEAM_MEMBER can only edit their own todos
    if (isTeamMember) {
      return todo.assignedToId === userId;
    }
    // TEAM_MANAGER, DIRECTOR, and PROJECT_MANAGER can edit all todos
    return canAssignTodos || false;
  };

  const [todos, setTodos] = useState<DailyTodo[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentWeekStart, setCurrentWeekStart] = useState(
    startOfWeek(new Date(), { weekStartsOn: 1 }), // Monday
  );
  const [showAssignDialog, setShowAssignDialog] = useState(false);
  const [selectedMember, setSelectedMember] = useState<TeamMember | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [selectedShootId, setSelectedShootId] = useState<string>("");
  const [selectedDeadlineType, setSelectedDeadlineType] = useState<string>("");
  const [selectedTopic, setSelectedTopic] = useState<string>("");
  const [availableTopics, setAvailableTopics] = useState<string[]>([]);
  const [loadingTopics, setLoadingTopics] = useState(false);
  const [newTodoTitle, setNewTodoTitle] = useState("");
  const [newTodoDescription, setNewTodoDescription] = useState("");
  const [pendingStatusChange, setPendingStatusChange] = useState<{
    todo: DailyTodo;
    nextStatus: "qc" | "completed" | "not_completed";
  } | null>(null);
  const [pendingDelete, setPendingDelete] = useState<DailyTodo | null>(null);
  const [selectedTodo, setSelectedTodo] = useState<DailyTodo | null>(null);
  const [isEditingTodo, setIsEditingTodo] = useState(false);
  const [editTodoTitle, setEditTodoTitle] = useState("");
  const [editTodoDescription, setEditTodoDescription] = useState("");
  const [editTodoAssignedToId, setEditTodoAssignedToId] = useState("");
  const [editTodoDate, setEditTodoDate] = useState<Date | null>(null);
  const [editTodoStatus, setEditTodoStatus] = useState("");
  const [editTodoLoading, setEditTodoLoading] = useState(false);
  const [isCreatingTodo, setIsCreatingTodo] = useState(false);
  const [showAssignToElseDialog, setShowAssignToElseDialog] = useState(false);
  const [assignToElseTodo, setAssignToElseTodo] = useState<DailyTodo | null>(
    null,
  );
  const [assignToElseNewAssigneeId, setAssignToElseNewAssigneeId] =
    useState("");
  const [assignToElseDate, setAssignToElseDate] = useState("");
  const [assignToElseLoading, setAssignToElseLoading] = useState(false);

  // Next 7 days including today, excluding Sunday (for Assign to someone else date dropdown)
  const assignToElseDateOptions = useMemo(() => {
    const options: { value: string; label: string }[] = [];
    let d = getTodayLocal();
    if (d.getDay() === 0) d = addDays(d, 1);
    const todayStr = getTodayLocalString();
    for (let i = 0; i < 7; i++) {
      const value = formatDateLocal(d);
      const label =
        value === todayStr
          ? `Today — ${format(d, "EEE, MMM d")}`
          : format(d, "EEE, MMM d");
      options.push({ value, label });
      d = addDays(d, 1);
      if (d.getDay() === 0) d = addDays(d, 1);
    }
    return options;
  }, []);

  // Initialize edit form when todo is selected
  useEffect(() => {
    if (selectedTodo && isEditingTodo) {
      setEditTodoTitle(selectedTodo.title || "");
      setEditTodoDescription(selectedTodo.description || "");
      setEditTodoAssignedToId(selectedTodo.assignedToId || "");
      setEditTodoDate(new Date(selectedTodo.date));
      setEditTodoStatus(selectedTodo.status || "pending");
    } else if (!selectedTodo) {
      // Reset form when dialog closes
      setIsEditingTodo(false);
      setEditTodoTitle("");
      setEditTodoDescription("");
      setEditTodoAssignedToId("");
      setEditTodoDate(null);
      setEditTodoStatus("");
    }
  }, [selectedTodo, isEditingTodo]);

  const handleUpdateTodo = async () => {
    if (!selectedTodo) return;

    if (!editTodoTitle.trim()) {
      toast.error("Please enter a task title");
      return;
    }

    // Only require date if user has permission to change it
    if (canAssignTodos && !editTodoDate) {
      toast.error("Please select a date");
      return;
    }

    setEditTodoLoading(true);
    try {
      const updateData: any = {
        title: editTodoTitle.trim(),
        description: editTodoDescription.trim() || null,
        status: editTodoStatus,
      };

      // Only include date if user has permission to change it
      if (canAssignTodos && editTodoDate) {
        updateData.date = toLocalISOString(editTodoDate); // Use local timezone (IST)
      }

      // Only include assignedToId if user has permission to change it
      if (canAssignTodos && editTodoAssignedToId) {
        updateData.assignedToId = editTodoAssignedToId;
      }

      const response = await fetch(`/api/daily-todos/${selectedTodo.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(updateData),
      });

      let data: { success?: boolean; data?: unknown; error?: string };
      try {
        data = await response.json();
      } catch {
        data = {
          success: false,
          error: response.ok ? "Invalid response" : "Something went wrong",
        };
      }

      if (data.success) {
        toast.success("Task updated successfully");
        setIsEditingTodo(false);
        setSelectedTodo(data.data as DailyTodo);
      } else {
        if (
          response.status === 403 ||
          data.error?.includes("authorized") ||
          data.error?.includes("permission")
        ) {
          toast.error("You are not authorized to perform this action");
        } else {
          toast.error(data.error || "Failed to update task");
        }
      }
    } catch (error) {
      logger.error("Failed to update task:", error);
      toast.error("Failed to update task");
    } finally {
      setEditTodoLoading(false);
    }
  };
  const [showTodoDetailsDialog, setShowTodoDetailsDialog] = useState(false);

  // Deadline types for the dropdown
  const deadlineTypes = [
    { id: "topics_planning", label: "Topics Planning" },
    { id: "client_approval_topics", label: "Topics Approval" },
    { id: "script_writing", label: "Script Writing" },
    { id: "client_approval_script", label: "Script Approval" },
    { id: "shooting", label: "Shoot" },
    { id: "editing", label: "Editing" },
    { id: "delivery", label: "Delivery" },
    { id: "custom", label: "Custom Task" },
  ];

  const isDialogOpenRef = useRef(false);
  useEffect(() => {
    isDialogOpenRef.current = showAssignDialog;
  }, [showAssignDialog]);

  const fetchTodos = useCallback(async () => {
    if (isDialogOpenRef.current) return;
    try {
      setLoading(true);
      const response = await fetch(`/api/daily-todos?teamId=${teamId}`);
      if (response.ok) {
        const data = await response.json();
        if (data.success) setTodos(data.data || []);
      }
    } catch (error) {
      logger.error("Failed to fetch todos:", error);
      if (!isDialogOpenRef.current) toast.error("Failed to load todos");
    } finally {
      setLoading(false);
    }
  }, [teamId]);

  // Initial fetch when teamId is set
  useEffect(() => {
    if (!teamId) return;
    fetchTodos();
  }, [teamId, fetchTodos]);

  // Real-time updates via Ably (same payload shape as former SSE "update")
  const handleTeamTodosMessage = useCallback(
    (data: { action?: string; todo?: DailyTodo; todoId?: string }) => {
      if (data.action === "deleted" || (data.todoId && !data.todo)) {
        const todoIdToRemove = data.todoId || data.todo?.id;
        if (!todoIdToRemove) return;
        setTodos((prev) =>
          prev.some((t) => t.id === todoIdToRemove)
            ? prev.filter((t) => t.id !== todoIdToRemove)
            : prev,
        );
        return;
      }
      if (data.todo?.id) {
        setTodos((prev) => {
          const exists = prev.some((t) => t.id === data.todo!.id);
          if (exists) {
            return prev.map((t) =>
              t.id === data.todo!.id ? { ...t, ...data.todo } : t,
            );
          }
          const todoTeamId = (data.todo as { teamId?: string }).teamId;
          if (todoTeamId && todoTeamId !== teamId) return prev;
          return [...prev, data.todo];
        });
      }
    },
    [teamId],
  );

  useAblyChannel(
    teamId ? `todos:team:${teamId}` : "",
    handleTeamTodosMessage,
  );

  const createTodo = async () => {
    if (
      !newTodoTitle ||
      !selectedMember ||
      !selectedDate ||
      !selectedShootId ||
      !selectedDeadlineType
    ) {
      toast.error("Please fill in all required fields");
      return;
    }

    // Prevent double clicks
    if (isCreatingTodo) {
      return;
    }

    // Store form data before closing dialog
    // Append topic to description if selected
    const descriptionWithTopic = selectedTopic
      ? newTodoDescription
        ? `${newTodoDescription}\n\nTopic: ${selectedTopic}`
        : `Topic: ${selectedTopic}`
      : newTodoDescription;

    const todoData = {
      title: newTodoTitle,
      description: descriptionWithTopic,
      date: toLocalISOString(selectedDate), // Use local timezone (IST)
      assignedToId: selectedMember.id,
      teamId,
      shootId: selectedShootId,
      deadlineType: selectedDeadlineType,
    };

    // Close dialog immediately and reset form
    setIsCreatingTodo(true);
    setShowAssignDialog(false);
    setNewTodoTitle("");
    setNewTodoDescription("");
    setSelectedMember(null);
    setSelectedDate(null);
    setSelectedShootId("");
    setSelectedDeadlineType("");
    setSelectedTopic("");
    setAvailableTopics([]);

    // Handle API call in background
    try {
      const response = await fetch("/api/daily-todos", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(todoData),
      });

      if (response.ok) {
        const data = await response.json();
        if (data.success) {
          toast.success("Task assigned successfully");
          // SSE will handle the update automatically
        } else {
          // Check if it's an editor already assigned error
          if (
            data.error &&
            data.error.includes("already has an editor assigned")
          ) {
            toast.error(data.error, { duration: 5000 });
          } else {
            toast.error(data.error || "Failed to assign task");
          }
        }
      } else {
        const errorData = await response.json().catch(() => ({}));
        // Check if it's an editor already assigned error
        if (
          errorData.error &&
          errorData.error.includes("already has an editor assigned")
        ) {
          toast.error(errorData.error, { duration: 5000 });
        } else {
          toast.error(errorData.error || "Failed to assign task");
        }
      }
    } catch (error) {
      logger.error("Failed to create todo:", error);
      toast.error("Failed to assign task");
    } finally {
      setIsCreatingTodo(false);
    }
  };

  const createTaskForElse = async () => {
    if (!assignToElseTodo || !assignToElseNewAssigneeId) {
      toast.error("Please select a team member");
      return;
    }
    if (!assignToElseDate) {
      toast.error("Please select a date");
      return;
    }
    setAssignToElseLoading(true);
    try {
      const todoData = {
        title: assignToElseTodo.title,
        description: assignToElseTodo.description ?? undefined,
        date: toLocalISOString(parseDateLocal(assignToElseDate)),
        assignedToId: assignToElseNewAssigneeId,
        teamId,
        shootId: assignToElseTodo.shootId ?? undefined,
        shootStageId: assignToElseTodo.shootStage?.id ?? undefined,
        deadlineType: assignToElseTodo.deadlineType ?? undefined,
      };
      const response = await fetch("/api/daily-todos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(todoData),
      });
      let data: { success?: boolean; data?: unknown; error?: string };
      try {
        data = await response.json();
      } catch {
        data = { success: false, error: "Something went wrong" };
      }
      if (response.ok && data.success) {
        const newAssignee = teamMembers.find(
          (m) => m.id === assignToElseNewAssigneeId,
        );
        toast.success(
          `New task created for ${newAssignee?.name ?? "the selected person"}. Original task stays with ${assignToElseTodo.assignedTo?.name ?? assignToElseTodo.assignedTo?.email?.split("@")[0]} as Not Completed.`,
        );
        setShowAssignToElseDialog(false);
        setAssignToElseTodo(null);
        setAssignToElseNewAssigneeId("");
        setAssignToElseDate("");
        setShowTodoDetailsDialog(false);
        setSelectedTodo(null);
      } else {
        if (
          data.error &&
          data.error.includes("already has an editor assigned")
        ) {
          toast.error(data.error, { duration: 5000 });
        } else {
          toast.error(data.error || "Failed to create task");
        }
      }
    } catch (error) {
      logger.error("Failed to create task for else:", error);
      toast.error("Failed to create task");
    } finally {
      setAssignToElseLoading(false);
    }
  };

  const updateTodoStatus = async (
    todoId: string,
    status: "pending" | "qc" | "completed" | "not_completed" | "delayed",
  ) => {
    try {
      const response = await fetch(`/api/daily-todos/${todoId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status }),
      });

      if (response.ok) {
        let data: { success?: boolean };
        try {
          data = await response.json();
        } catch {
          data = {};
        }
        if (data.success) {
          toast.success("Status updated");
          // Don't call fetchTodos() - SSE will handle the update automatically
          return true;
        }
      }
      // Check if it's an authorization error
      if (response.status === 403) {
        toast.error("You are not authorized to perform this action");
      } else {
        toast.error("Failed to update status");
      }
      return false;
    } catch (error) {
      logger.error("Failed to update todo status:", error);
      toast.error("Failed to update status");
      return false;
    }
  };

  const deleteTodo = async (todoId: string) => {
    // Find the todo to delete for optimistic update
    const todoToDelete = todos.find((t) => t.id === todoId);

    try {
      // Optimistically remove todo from UI immediately
      if (todoToDelete) {
        setTodos((prev) => prev.filter((t) => t.id !== todoId));
      }

      const response = await fetch(`/api/daily-todos/${todoId}`, {
        method: "DELETE",
      });

      if (response.ok) {
        let data: { success?: boolean };
        try {
          data = await response.json();
        } catch {
          data = {};
        }
        if (data.success) {
          toast.success("Task deleted");
          // Don't call fetchTodos() - we already updated optimistically
          // The SSE will handle real-time updates if needed
        } else {
          // Revert on error
          if (todoToDelete) {
            setTodos((prev) => [...prev, todoToDelete]);
          }
          toast.error("Failed to delete task");
        }
      } else {
        // Revert on error
        if (todoToDelete) {
          setTodos((prev) => [...prev, todoToDelete]);
        }
        toast.error("Failed to delete task");
      }
    } catch (error) {
      logger.error("Failed to delete todo:", error);
      // Revert on error
      if (todoToDelete) {
        setTodos((prev) => [...prev, todoToDelete]);
      }
      toast.error("Failed to delete task");
    } finally {
      setPendingDelete(null);
    }
  };

  const weekDays = Array.from({ length: 7 }, (_, i) =>
    addDays(currentWeekStart, i),
  );

  const getTodosForMemberAndDate = (memberId: string, date: Date) => {
    return todos.filter(
      (todo) =>
        todo.assignedToId === memberId &&
        isSameDay(new Date(todo.date), date) &&
        // Filter out tasks assigned to deactivated users
        todo.assignedTo?.isActive !== false,
    );
  };

  // Use app's local date (IST) so "delayed" is consistent with rest of app
  const isPastDue = (todo: DailyTodo) => {
    const dueLocal = formatDateLocal(new Date(todo.date));
    const todayLocal = getTodayLocalString();
    return dueLocal < todayLocal;
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "qc":
        return <CheckCircle2 className="h-4 w-4 text-purple-600" />;
      case "completed":
        return <CheckCircle2 className="h-4 w-4 text-green-600" />;
      case "delayed":
        return <CheckCircle2 className="h-4 w-4 text-amber-600" />;
      case "not_completed":
        return <X className="h-4 w-4 text-red-500" />;
      case "in_progress":
        return <Clock className="h-4 w-4 text-blue-600" />;
      default:
        return <Circle className="h-4 w-4 text-gray-400" />;
    }
  };

  const formatTodoStatusLabel = (status: string) => {
    switch (status) {
      case "qc":
        return "QC";
      case "completed":
        return "Completed";
      case "delayed":
        return "Delayed";
      case "not_completed":
        return "Not Completed";
      case "in_progress":
        return "In Progress";
      default:
        return "Pending";
    }
  };

  const getStatusBadgeClasses = (status: string) => {
    switch (status) {
      case "qc":
        return "bg-purple-100 text-purple-700 border-purple-200";
      case "completed":
        return "bg-green-100 text-green-700 border-green-200";
      case "delayed":
        return "bg-amber-100 text-amber-700 border-amber-200";
      case "not_completed":
        return "bg-red-100 text-red-700 border-red-200";
      case "in_progress":
        return "bg-blue-100 text-blue-700 border-blue-200";
      default:
        return "bg-gray-100 text-gray-600 border-gray-200";
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <ClipboardList className="h-6 w-6" /> Weekly Team Tasks
        </h2>
        <div className="text-center py-8">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
          <ClipboardList className="h-6 w-6" /> Weekly Team Tasks
        </h2>
        <div className="flex items-center gap-4">
          <div className="text-sm text-gray-600">
            Week of {format(currentWeekStart, "MMM d, yyyy")}
          </div>
          <Button
            onClick={() => {
              setCurrentWeekStart(addDays(currentWeekStart, -7));
            }}
            variant="outline"
            size="sm"
          >
            Previous Week
          </Button>
          <Button
            onClick={() => {
              setCurrentWeekStart(addDays(currentWeekStart, 7));
            }}
            variant="outline"
            size="sm"
          >
            Next Week
          </Button>
          <Button
            onClick={() => {
              setCurrentWeekStart(startOfWeek(new Date(), { weekStartsOn: 1 }));
            }}
            variant="outline"
            size="sm"
          >
            This Week
          </Button>
        </div>
      </div>

      {teamMembers.length === 0 ? (
        <Card>
          <CardContent className="text-center py-12">
            <p className="text-gray-500">No team members found.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4 gap-6">
          {teamMembers.map((member) => (
            <Card key={member.id} className="overflow-hidden py-0">
              <CardContent className="p-4 relative">
                <div className="space-y-4">
                  {/* Member Header */}
                  <div className="flex items-start justify-between pr-10">
                    <div className="flex-1 min-w-0 pr-2">
                      <h3 className="text-lg font-bold text-gray-900 break-words leading-tight">
                        {member.name}
                      </h3>
                      <p className="text-xs text-gray-500 break-words leading-tight mt-1">
                        {member.email}
                      </p>
                    </div>
                  </div>
                  {canAssignTodos && (
                    <div className="absolute top-4 right-4 flex-shrink-0 z-10">
                      <Dialog
                        open={
                          showAssignDialog && selectedMember?.id === member.id
                        }
                        onOpenChange={(open) => {
                          setShowAssignDialog(open);
                          if (open) {
                            setSelectedMember(member);
                          } else {
                            setSelectedMember(null);
                            setSelectedDate(null);
                            setSelectedShootId("none");
                            setSelectedTopic("");
                            setAvailableTopics([]);
                            setNewTodoTitle("");
                            setNewTodoDescription("");
                          }
                        }}
                      >
                        <DialogTrigger asChild>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8"
                            onClick={() => setSelectedMember(member)}
                          >
                            <Plus className="h-3 w-3 mr-1" />
                            Assign
                          </Button>
                        </DialogTrigger>
                        <DialogContent className="max-w-md max-h-[90vh] sm:max-h-[85vh] flex flex-col">
                          <DialogHeader className="flex-shrink-0">
                            <DialogTitle>
                              Assign Task to {member.name}
                            </DialogTitle>
                            <DialogDescription>
                              Create a new task for this team member
                            </DialogDescription>
                          </DialogHeader>
                          <div className="space-y-4 overflow-y-auto flex-1 min-h-0 pr-2 -mr-2">
                            <div>
                              <label className="text-sm font-medium">
                                Select Date
                              </label>
                              <Select
                                onValueChange={(value) => {
                                  const dayIndex = parseInt(value);
                                  setSelectedDate(weekDays[dayIndex]);
                                }}
                              >
                                <SelectTrigger>
                                  <SelectValue placeholder="Choose a day" />
                                </SelectTrigger>
                                <SelectContent>
                                  {weekDays.map((day, index) => (
                                    <SelectItem
                                      key={index}
                                      value={index.toString()}
                                    >
                                      {format(day, "EEEE, MMM d")}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                            <div>
                              <label className="text-sm font-medium">
                                Related Shoot *
                              </label>
                              <Select
                                value={selectedShootId}
                                onValueChange={async (value) => {
                                  setSelectedShootId(value);
                                  setSelectedTopic(""); // Reset topic when shoot changes
                                  if (value && value !== "none") {
                                    // Fetch reels for the selected shoot to get topics
                                    setLoadingTopics(true);
                                    try {
                                      const reelsResponse = await fetch(
                                        `/api/reels?shootId=${value}`,
                                      );
                                      const reelsData =
                                        await reelsResponse.json();
                                      if (reelsData.success && reelsData.data) {
                                        // Extract unique topics from reels
                                        const topics = reelsData.data
                                          .map((reel: any) => reel.topics)
                                          .filter(
                                            (
                                              topic: string | null | undefined,
                                            ) => topic && topic.trim() !== "",
                                          )
                                          .filter(
                                            (
                                              topic: string,
                                              index: number,
                                              self: string[],
                                            ) => self.indexOf(topic) === index,
                                          )
                                          .sort();
                                        setAvailableTopics(topics);
                                      } else {
                                        setAvailableTopics([]);
                                      }
                                    } catch (error) {
                                      logger.error(
                                        "Failed to fetch topics:",
                                        error,
                                      );
                                      setAvailableTopics([]);
                                    } finally {
                                      setLoadingTopics(false);
                                    }
                                  } else {
                                    setAvailableTopics([]);
                                  }
                                }}
                              >
                                <SelectTrigger>
                                  <SelectValue placeholder="Select a shoot" />
                                </SelectTrigger>
                                <SelectContent>
                                  {shoots.map((shoot) => (
                                    <SelectItem key={shoot.id} value={shoot.id}>
                                      {shoot.title} - {shoot.client.name} (
                                      {format(new Date(shoot.date), "MMM d")})
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                            <div>
                              <label className="text-sm font-medium">
                                Topics
                              </label>
                              <Select
                                value={selectedTopic}
                                onValueChange={setSelectedTopic}
                                disabled={
                                  !selectedShootId ||
                                  selectedShootId === "none" ||
                                  loadingTopics
                                }
                              >
                                <SelectTrigger>
                                  <SelectValue
                                    placeholder={
                                      loadingTopics
                                        ? "Loading topics..."
                                        : availableTopics.length === 0
                                          ? "No topics available"
                                          : "Select a topic (optional)"
                                    }
                                  />
                                </SelectTrigger>
                                <SelectContent>
                                  {availableTopics.length > 0 ? (
                                    availableTopics.map((topic, index) => (
                                      <SelectItem key={index} value={topic}>
                                        {topic}
                                      </SelectItem>
                                    ))
                                  ) : (
                                    <div className="px-2 py-1.5 text-sm text-muted-foreground">
                                      No topics available
                                    </div>
                                  )}
                                </SelectContent>
                              </Select>
                            </div>
                            <div>
                              <label className="text-sm font-medium">
                                Deadline Type *
                              </label>
                              <Select
                                value={selectedDeadlineType}
                                onValueChange={setSelectedDeadlineType}
                              >
                                <SelectTrigger>
                                  <SelectValue placeholder="Select deadline type" />
                                </SelectTrigger>
                                <SelectContent>
                                  {deadlineTypes.map((type) => (
                                    <SelectItem key={type.id} value={type.id}>
                                      {type.label}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </div>
                            <div>
                              <label className="text-sm font-medium">
                                Task Title *
                              </label>
                              <Input
                                value={newTodoTitle}
                                onChange={(e) =>
                                  setNewTodoTitle(e.target.value)
                                }
                                placeholder="e.g., Edit product video"
                              />
                            </div>
                            <div>
                              <label className="text-sm font-medium">
                                Description
                              </label>
                              <Textarea
                                value={newTodoDescription}
                                onChange={(e) =>
                                  setNewTodoDescription(e.target.value)
                                }
                                placeholder="Additional details..."
                                rows={3}
                              />
                            </div>

                            {/* Summary Section */}
                            {(selectedDate ||
                              selectedShootId ||
                              selectedDeadlineType ||
                              newTodoTitle) && (
                              <div className="mt-4 p-4 bg-blue-50 border border-blue-200 rounded-lg">
                                <h4 className="text-sm font-semibold text-blue-900 mb-3">
                                  Task Summary
                                </h4>
                                <div className="space-y-2 text-sm">
                                  <div className="flex">
                                    <span className="font-medium text-blue-800 w-24">
                                      Assigned To:
                                    </span>
                                    <span className="text-blue-700">
                                      {member.name}
                                    </span>
                                  </div>
                                  {selectedDate && (
                                    <div className="flex">
                                      <span className="font-medium text-blue-800 w-24">
                                        Date:
                                      </span>
                                      <span className="text-blue-700">
                                        {format(
                                          selectedDate,
                                          "EEEE, MMMM d, yyyy",
                                        )}
                                      </span>
                                    </div>
                                  )}
                                  {selectedShootId &&
                                    (() => {
                                      const selectedShoot = shoots.find(
                                        (s) => s.id === selectedShootId,
                                      );
                                      return selectedShoot ? (
                                        <>
                                          <div className="flex">
                                            <span className="font-medium text-blue-800 w-24">
                                              Shoot:
                                            </span>
                                            <span className="text-blue-700">
                                              {selectedShoot.title}
                                            </span>
                                          </div>
                                          <div className="flex">
                                            <span className="font-medium text-blue-800 w-24">
                                              Client:
                                            </span>
                                            <span className="text-blue-700">
                                              {selectedShoot.client.name}
                                            </span>
                                          </div>
                                          <div className="flex">
                                            <span className="font-medium text-blue-800 w-24">
                                              Shoot Date:
                                            </span>
                                            <span className="text-blue-700">
                                              {format(
                                                new Date(selectedShoot.date),
                                                "MMM d, yyyy",
                                              )}
                                            </span>
                                          </div>
                                        </>
                                      ) : null;
                                    })()}
                                  {selectedDeadlineType && (
                                    <div className="flex">
                                      <span className="font-medium text-blue-800 w-24">
                                        Deadline Type:
                                      </span>
                                      <span className="text-blue-700">
                                        {deadlineTypes.find(
                                          (t) => t.id === selectedDeadlineType,
                                        )?.label || selectedDeadlineType}
                                      </span>
                                    </div>
                                  )}
                                  {newTodoTitle && (
                                    <div className="flex">
                                      <span className="font-medium text-blue-800 w-24">
                                        Task Title:
                                      </span>
                                      <span className="text-blue-700">
                                        {newTodoTitle}
                                      </span>
                                    </div>
                                  )}
                                  {selectedTopic && (
                                    <div className="flex">
                                      <span className="font-medium text-blue-800 w-24">
                                        Topic:
                                      </span>
                                      <span className="text-blue-700">
                                        {selectedTopic}
                                      </span>
                                    </div>
                                  )}
                                  {newTodoDescription && (
                                    <div className="flex">
                                      <span className="font-medium text-blue-800 w-24">
                                        Description:
                                      </span>
                                      <span className="text-blue-700">
                                        {newTodoDescription}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                          <div className="flex gap-2 flex-shrink-0 pt-4 border-t">
                            <Button
                              onClick={createTodo}
                              className="flex-1"
                              disabled={isCreatingTodo}
                            >
                              {isCreatingTodo ? "Assigning..." : "Assign Task"}
                            </Button>
                            <Button
                              variant="outline"
                              onClick={() => {
                                setShowAssignDialog(false);
                                setSelectedMember(null);
                                setSelectedDate(null);
                                setSelectedShootId("");
                                setSelectedDeadlineType("");
                                setSelectedTopic("");
                                setAvailableTopics([]);
                                setNewTodoTitle("");
                                setNewTodoDescription("");
                              }}
                            >
                              Cancel
                            </Button>
                          </div>
                        </DialogContent>
                      </Dialog>
                    </div>
                  )}

                  {/* Week Days */}
                  <div className="space-y-3 border-t pt-3">
                    {weekDays.map((day) => {
                      const dayTodos = getTodosForMemberAndDate(member.id, day);
                      const isToday = isSameDay(day, new Date());

                      return (
                        <div
                          key={format(day, "yyyy-MM-dd")}
                          className="space-y-2"
                        >
                          {" "}
                          {/* Use local date format */}
                          <div className="flex items-center justify-between">
                            <h4
                              className={`text-xs font-semibold ${
                                isToday ? "text-blue-600" : "text-gray-700"
                              }`}
                            >
                              {format(day, "EEE, MMM d")}
                              {isToday && (
                                <Badge
                                  variant="secondary"
                                  className="ml-2 text-[10px] py-0"
                                >
                                  Today
                                </Badge>
                              )}
                            </h4>
                          </div>
                          {dayTodos.length === 0 ? (
                            <p className="text-xs text-gray-400 italic">
                              No tasks
                            </p>
                          ) : (
                            <div className="space-y-2">
                              {dayTodos.map((todo) => (
                                <div
                                  key={todo.id}
                                  className="flex flex-col gap-2 p-2 bg-gray-50 rounded border cursor-pointer hover:bg-gray-100 transition-colors"
                                  onClick={() => {
                                    setSelectedTodo(todo);
                                    setShowTodoDetailsDialog(true);
                                  }}
                                >
                                  <div className="flex items-start gap-2">
                                    <div className="mt-0.5 flex-shrink-0">
                                      {getStatusIcon(todo.status)}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                      <div className="flex items-start gap-2 flex-wrap">
                                        <div className="flex-1 min-w-0">
                                          <p className="text-xs font-medium text-gray-900 break-words leading-tight">
                                            {todo.title}
                                          </p>
                                          {(() => {
                                            // Get client name from shootStage or shoots array
                                            const clientName =
                                              todo.shootStage?.shoot?.client
                                                ?.name ||
                                              (todo.shootId
                                                ? shoots.find(
                                                    (s) =>
                                                      s.id === todo.shootId,
                                                  )?.client.name
                                                : null);
                                            return clientName ? (
                                              <p className="text-[10px] text-gray-500 mt-0.5">
                                                {clientName}
                                              </p>
                                            ) : null;
                                          })()}
                                        </div>
                                        <Badge
                                          variant="secondary"
                                          className={`text-[10px] uppercase flex-shrink-0 ${getStatusBadgeClasses(
                                            todo.status,
                                          )}`}
                                        >
                                          {formatTodoStatusLabel(todo.status)}
                                        </Badge>
                                      </div>
                                    </div>
                                    {canDeleteTodos && canEditTodo(todo) && (
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setPendingDelete(todo);
                                        }}
                                        className="text-gray-400 hover:text-red-600 flex-shrink-0"
                                        aria-label="Delete task"
                                      >
                                        <X className="h-3 w-3" />
                                      </button>
                                    )}
                                  </div>
                                  {/* Only show QC, Completed, Not Completed for assignee; once Not Completed, no status change (locked) */}
                                  {userId &&
                                    todo.assignedToId === userId &&
                                    todo.status !== "not_completed" && (
                                      <div
                                        className="flex items-center gap-2 justify-end flex-wrap"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          className="h-7 px-3 text-[11px]"
                                          disabled={todo.status === "qc"}
                                          onClick={() =>
                                            setPendingStatusChange({
                                              todo,
                                              nextStatus: "qc",
                                            })
                                          }
                                        >
                                          QC
                                        </Button>
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="secondary"
                                          className="h-7 px-3 text-[11px]"
                                          disabled={
                                            todo.status === "completed" ||
                                            todo.status === "delayed"
                                          }
                                          onClick={() =>
                                            setPendingStatusChange({
                                              todo,
                                              nextStatus: "completed",
                                            })
                                          }
                                        >
                                          Completed
                                        </Button>
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          className="h-7 px-3 text-[11px] text-red-600 border-red-200 hover:bg-red-50"
                                          onClick={() =>
                                            setPendingStatusChange({
                                              todo,
                                              nextStatus: "not_completed",
                                            })
                                          }
                                        >
                                          Not Completed
                                        </Button>
                                      </div>
                                    )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <AlertDialog
        open={pendingStatusChange !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingStatusChange(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingStatusChange
                ? pendingStatusChange.nextStatus === "completed" &&
                  isPastDue(pendingStatusChange.todo)
                  ? `Mark task "${pendingStatusChange.todo.title}" as Delayed?`
                  : `Mark task "${
                      pendingStatusChange.todo.title
                    }" as ${formatTodoStatusLabel(
                      pendingStatusChange.nextStatus,
                    )}?`
                : "Update Task Status"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingStatusChange?.nextStatus === "completed" &&
              isPastDue(pendingStatusChange.todo)
                ? "This task is past its due date. It will be marked as Delayed and recorded in the activity log."
                : pendingStatusChange?.nextStatus === "not_completed"
                  ? 'The task will be marked as Not Completed and cannot be changed back. It will stay in this person\'s list. Managers can use "Assign to someone else" to create a new task for another person (they will see QC / Completed buttons).'
                  : "This action will update the status of the task and notify the team via the activity log."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!pendingStatusChange) return;
                const { todo, nextStatus } = pendingStatusChange;
                const effectiveStatus =
                  nextStatus === "completed" && isPastDue(todo)
                    ? "delayed"
                    : nextStatus;
                await updateTodoStatus(todo.id, effectiveStatus);
                setPendingStatusChange(null);
              }}
            >
              Confirm
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {/* Task Details Dialog */}
      <Dialog
        open={showTodoDetailsDialog}
        onOpenChange={setShowTodoDetailsDialog}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center justify-between">
              <div>
                <DialogTitle>Task Details</DialogTitle>
                <DialogDescription>
                  Complete information about this task
                </DialogDescription>
              </div>
              {selectedTodo && canEditTodo(selectedTodo) && !isEditingTodo && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsEditingTodo(true)}
                  className="ml-auto"
                >
                  <Edit className="h-4 w-4 mr-2" />
                  Edit
                </Button>
              )}
            </div>
          </DialogHeader>
          {selectedTodo && (
            <div className="space-y-4">
              {isEditingTodo ? (
                // Edit Form
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="edit-title">Task Title *</Label>
                    <Input
                      id="edit-title"
                      value={editTodoTitle}
                      onChange={(e) => setEditTodoTitle(e.target.value)}
                      placeholder="Enter task title"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="edit-description">Description</Label>
                    <Textarea
                      id="edit-description"
                      value={editTodoDescription}
                      onChange={(e) => setEditTodoDescription(e.target.value)}
                      placeholder="Enter task description (optional)"
                      rows={3}
                    />
                  </div>

                  {canAssignTodos &&
                    selectedTodo.status !== "not_completed" && (
                      <div className="space-y-2">
                        <Label htmlFor="edit-assigned-to">Assigned To</Label>
                        <Select
                          value={editTodoAssignedToId}
                          onValueChange={setEditTodoAssignedToId}
                        >
                          <SelectTrigger id="edit-assigned-to">
                            <SelectValue placeholder="Select team member" />
                          </SelectTrigger>
                          <SelectContent>
                            {teamMembers.map((member) => (
                              <SelectItem key={member.id} value={member.id}>
                                {member.name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                  {selectedTodo.status === "not_completed" &&
                    canAssignTodos && (
                      <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
                        <p className="text-sm text-amber-800">
                          This task is Not Completed. Assigned To and Status
                          cannot be changed. Use &quot;Assign to someone
                          else&quot; to create a new task for another person.
                        </p>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="text-amber-700 border-amber-300 hover:bg-amber-100"
                          onClick={() => {
                            setAssignToElseTodo(selectedTodo);
                            setAssignToElseNewAssigneeId("");
                            setAssignToElseDate(
                              assignToElseDateOptions[0]?.value ?? "",
                            );
                            setShowAssignToElseDialog(true);
                          }}
                        >
                          Assign to someone else
                        </Button>
                      </div>
                    )}

                  {canAssignTodos && (
                    <div className="space-y-2">
                      <Label htmlFor="edit-date">Date</Label>
                      <Popover>
                        <PopoverTrigger asChild>
                          <Button
                            id="edit-date"
                            variant="outline"
                            className="w-full justify-start text-left font-normal"
                          >
                            <CalendarIcon className="mr-2 h-4 w-4" />
                            {editTodoDate ? (
                              format(editTodoDate, "PPP")
                            ) : (
                              <span>Pick a date</span>
                            )}
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-0" align="start">
                          <Calendar
                            mode="single"
                            selected={editTodoDate || undefined}
                            onSelect={(date) => setEditTodoDate(date || null)}
                            initialFocus
                          />
                        </PopoverContent>
                      </Popover>
                    </div>
                  )}

                  {selectedTodo.status !== "not_completed" && (
                    <div className="space-y-2">
                      <Label htmlFor="edit-status">Status</Label>
                      <Select
                        value={editTodoStatus}
                        onValueChange={setEditTodoStatus}
                      >
                        <SelectTrigger id="edit-status">
                          <SelectValue placeholder="Select status" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="pending">Pending</SelectItem>
                          <SelectItem value="in_progress">
                            In Progress
                          </SelectItem>
                          <SelectItem value="qc">QC</SelectItem>
                          <SelectItem value="completed">Completed</SelectItem>
                          <SelectItem value="delayed">Delayed</SelectItem>
                          <SelectItem value="not_completed">
                            Not Completed
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-4 border-t">
                    <Button
                      variant="outline"
                      onClick={() => {
                        setIsEditingTodo(false);
                        // Reset form to original values
                        if (selectedTodo) {
                          setEditTodoTitle(selectedTodo.title || "");
                          setEditTodoDescription(
                            selectedTodo.description || "",
                          );
                          setEditTodoAssignedToId(selectedTodo.assignedToId);
                          setEditTodoDate(new Date(selectedTodo.date));
                          setEditTodoStatus(selectedTodo.status || "pending");
                        }
                      }}
                      disabled={editTodoLoading}
                    >
                      Cancel
                    </Button>
                    <Button
                      onClick={handleUpdateTodo}
                      disabled={editTodoLoading}
                    >
                      <Save className="h-4 w-4 mr-2" />
                      {editTodoLoading ? "Saving..." : "Save Changes"}
                    </Button>
                  </div>
                </div>
              ) : (
                // View Mode
                <>
                  <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
                    <h4 className="text-sm font-semibold text-blue-900 mb-3">
                      Task Summary
                    </h4>
                    <div className="space-y-3 text-sm">
                      <div className="flex">
                        <span className="font-medium text-blue-800 w-32">
                          Assigned To:
                        </span>
                        <span className="text-blue-700">
                          {selectedTodo.assignedTo.name}
                        </span>
                      </div>
                      <div className="flex">
                        <span className="font-medium text-blue-800 w-32">
                          Date:
                        </span>
                        <span className="text-blue-700">
                          {format(
                            new Date(selectedTodo.date),
                            "EEEE, MMMM d, yyyy",
                          )}
                        </span>
                      </div>
                      {selectedTodo.shootStage?.shoot && (
                        <>
                          <div className="flex">
                            <span className="font-medium text-blue-800 w-32">
                              Shoot:
                            </span>
                            <span className="text-blue-700">
                              {selectedTodo.shootStage.shoot.title}
                            </span>
                          </div>
                          <div className="flex">
                            <span className="font-medium text-blue-800 w-32">
                              Client:
                            </span>
                            <span className="text-blue-700">
                              {selectedTodo.shootStage.shoot.client?.name ||
                                "N/A"}
                            </span>
                          </div>
                          <div className="flex">
                            <span className="font-medium text-blue-800 w-32">
                              Shoot Date:
                            </span>
                            <span className="text-blue-700">
                              {format(
                                new Date(selectedTodo.shootStage.shoot.date),
                                "MMM d, yyyy",
                              )}
                            </span>
                          </div>
                        </>
                      )}
                      {selectedTodo.shootId &&
                        !selectedTodo.shootStage?.shoot &&
                        (() => {
                          const shoot = shoots.find(
                            (s) => s.id === selectedTodo.shootId,
                          );
                          return shoot ? (
                            <>
                              <div className="flex">
                                <span className="font-medium text-blue-800 w-32">
                                  Shoot:
                                </span>
                                <span className="text-blue-700">
                                  {shoot.title}
                                </span>
                              </div>
                              <div className="flex">
                                <span className="font-medium text-blue-800 w-32">
                                  Client:
                                </span>
                                <span className="text-blue-700">
                                  {shoot.client.name}
                                </span>
                              </div>
                              <div className="flex">
                                <span className="font-medium text-blue-800 w-32">
                                  Shoot Date:
                                </span>
                                <span className="text-blue-700">
                                  {format(new Date(shoot.date), "MMM d, yyyy")}
                                </span>
                              </div>
                            </>
                          ) : null;
                        })()}
                      {selectedTodo.deadlineType && (
                        <div className="flex">
                          <span className="font-medium text-blue-800 w-32">
                            Deadline Type:
                          </span>
                          <span className="text-blue-700">
                            {deadlineTypes.find(
                              (t) => t.id === selectedTodo.deadlineType,
                            )?.label || selectedTodo.deadlineType}
                          </span>
                        </div>
                      )}
                      <div className="flex">
                        <span className="font-medium text-blue-800 w-32">
                          Task Title:
                        </span>
                        <span className="text-blue-700">
                          {selectedTodo.title}
                        </span>
                      </div>
                      {selectedTodo.description && (
                        <div className="flex">
                          <span className="font-medium text-blue-800 w-32">
                            Description:
                          </span>
                          <span className="text-blue-700">
                            {selectedTodo.description}
                          </span>
                        </div>
                      )}
                      <div className="flex">
                        <span className="font-medium text-blue-800 w-32">
                          Status:
                        </span>
                        <Badge
                          variant="secondary"
                          className={`text-xs uppercase ${getStatusBadgeClasses(
                            selectedTodo.status,
                          )}`}
                        >
                          {formatTodoStatusLabel(selectedTodo.status)}
                        </Badge>
                      </div>
                    </div>
                  </div>

                  {selectedTodo.status === "not_completed" &&
                    canAssignTodos && (
                      <div className="space-y-2">
                        <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                          This task is Not Completed and stays with{" "}
                          {selectedTodo.assignedTo?.name ||
                            selectedTodo.assignedTo?.email?.split("@")[0]}
                          . Use &quot;Assign to someone else&quot; to create a
                          new task for another person (they will see QC /
                          Completed buttons).
                        </p>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="text-amber-700 border-amber-300 hover:bg-amber-50"
                          onClick={() => {
                            setAssignToElseTodo(selectedTodo);
                            setAssignToElseNewAssigneeId("");
                            setAssignToElseDate(
                              assignToElseDateOptions[0]?.value ?? "",
                            );
                            setShowAssignToElseDialog(true);
                          }}
                        >
                          Assign to someone else
                        </Button>
                      </div>
                    )}

                  {/* QC, Completed, Not Completed - only for assignee; once Not Completed, locked (no buttons) */}
                  {userId &&
                    selectedTodo.assignedToId === userId &&
                    selectedTodo.status !== "not_completed" && (
                      <div className="flex items-center gap-2 justify-end pt-4 border-t flex-wrap">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 px-4"
                          disabled={selectedTodo.status === "qc"}
                          onClick={() =>
                            setPendingStatusChange({
                              todo: selectedTodo,
                              nextStatus: "qc",
                            })
                          }
                        >
                          QC
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="h-8 px-4"
                          disabled={
                            selectedTodo.status === "completed" ||
                            selectedTodo.status === "delayed"
                          }
                          onClick={() =>
                            setPendingStatusChange({
                              todo: selectedTodo,
                              nextStatus: "completed",
                            })
                          }
                        >
                          Completed
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 px-4 text-red-600 border-red-200 hover:bg-red-50"
                          onClick={() =>
                            setPendingStatusChange({
                              todo: selectedTodo,
                              nextStatus: "not_completed",
                            })
                          }
                        >
                          Not Completed
                        </Button>
                      </div>
                    )}
                </>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingDelete(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pendingDelete
                ? `Delete task "${pendingDelete.title}"?`
                : "Delete task"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              This action cannot be undone. The task will be removed from the
              weekly view and activity log will record the deletion.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!pendingDelete) return;
                await deleteTodo(pendingDelete.id);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Assign to someone else: create new task for another person (original stays as not_completed) */}
      <Dialog
        open={showAssignToElseDialog}
        onOpenChange={(open) => {
          if (!open) {
            setShowAssignToElseDialog(false);
            setAssignToElseTodo(null);
            setAssignToElseNewAssigneeId("");
            setAssignToElseDate("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Assign to someone else</DialogTitle>
            <DialogDescription>
              Create a new task for another person with the same title and
              details. Choose assignee and date below. The original task stays
              with{" "}
              {assignToElseTodo?.assignedTo?.name ||
                assignToElseTodo?.assignedTo?.email?.split("@")[0] ||
                "the previous assignee"}{" "}
              as Not Completed. The new person will see QC and Completed
              buttons.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            {assignToElseTodo && (
              <p className="text-sm text-muted-foreground">
                Task: &quot;{assignToElseTodo.title}&quot; (original date:{" "}
                {format(new Date(assignToElseTodo.date), "PPP")})
              </p>
            )}
            <div className="space-y-2">
              <Label htmlFor="assign-to-else-date">Date</Label>
              <Select
                value={assignToElseDate}
                onValueChange={setAssignToElseDate}
              >
                <SelectTrigger id="assign-to-else-date">
                  <SelectValue placeholder="Select date" />
                </SelectTrigger>
                <SelectContent>
                  {assignToElseDateOptions.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="assign-to-else-member">New assignee</Label>
              <Select
                value={assignToElseNewAssigneeId}
                onValueChange={setAssignToElseNewAssigneeId}
              >
                <SelectTrigger id="assign-to-else-member">
                  <SelectValue placeholder="Select team member" />
                </SelectTrigger>
                <SelectContent>
                  {teamMembers
                    .filter((m) => m.id !== assignToElseTodo?.assignedToId)
                    .map((member) => (
                      <SelectItem key={member.id} value={member.id}>
                        {member.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button
              variant="outline"
              onClick={() => {
                setShowAssignToElseDialog(false);
                setAssignToElseTodo(null);
                setAssignToElseNewAssigneeId("");
                setAssignToElseDate("");
              }}
            >
              Cancel
            </Button>
            <Button
              onClick={createTaskForElse}
              disabled={
                !assignToElseNewAssigneeId ||
                !assignToElseDate ||
                assignToElseLoading
              }
            >
              {assignToElseLoading ? "Creating..." : "Create new task"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
