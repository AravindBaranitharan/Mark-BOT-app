"use client";

import { useSession } from "next-auth/react";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState, useRef, useCallback } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  KanbanSquare,
  Search,
  Plus,
  Filter,
  Users,
  CheckCircle,
  Clock,
  AlertTriangle,
} from "lucide-react";
import { logger } from "@/lib/logger";
import { toast } from "sonner";
import { KanbanBoard } from "@/components/pipeline/kanban-board";
import { CreateTaskDialog } from "@/components/pipeline/create-task-dialog";
import { TaskDetailDialog } from "@/components/pipeline/task-detail-dialog";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { PipelineSkeleton } from "@/components/layout/skeletons";
import { useAblyChannel } from "@/contexts/ably-provider";

interface Task {
  id: string;
  title: string;
  description?: string;
  status: "TODO" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  dueDate?: string;
  assignee?: {
    id: string;
    name: string;
    avatar?: string;
  };
  project?: {
    id: string;
    name: string;
  };
  tags?: string[];
  commentsCount?: number;
}

export default function PipelinePage() {
  const { data: session } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [filterAssignee, setFilterAssignee] = useState<string>("all");
  const [detailTask, setDetailTask] = useState<Task | null>(null);
  const [detailEditMode, setDetailEditMode] = useState(false);
  const [addTaskOpen, setAddTaskOpen] = useState(false);

  const isUserInteractingRef = useRef(false);

  // Reset loading when route changes
  useEffect(() => {
    setLoading(true);
  }, [pathname]);

  // Initial fetch + real-time task updates via Ably (no SSE, no fallback polling)
  const fetchTasks = async () => {
    try {
      setLoading(true);
      const response = await fetch("/api/tasks");
      const data = await response.json();
      if (data.success) setTasks(data.data || []);
      else setTasks([]);
    } catch (error) {
      logger.error("Failed to fetch tasks:", error);
      setTasks([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!session?.user?.id) {
      if (session === null) setLoading(true);
      return;
    }
    fetchTasks();
  }, [session?.user?.id, pathname]);

  const handleTaskRealtime = useCallback(
    (data: { task?: Task; taskId?: string; action?: string }) => {
      if (data.action === "deleted" || (data.taskId && !data.task)) {
        const taskIdToRemove = data.taskId || data.task?.id;
        if (taskIdToRemove) {
          setTasks((prev) => prev.filter((t) => t.id !== taskIdToRemove));
        }
        return;
      }
      if (!data.task) return;
      if (isUserInteractingRef.current) return;
      setTasks((prev) => {
        const exists = prev.some((t) => t.id === data.task!.id);
        if (exists) {
          return prev.map((t) =>
            t.id === data.task!.id ? { ...t, ...data.task } : t,
          );
        }
        return [...prev, data.task];
      });
    },
    [],
  );

  useAblyChannel(
    session?.user?.id ? `tasks:user:${session.user.id}` : null,
    handleTaskRealtime,
  );

  const userRole = session?.user?.role || "TEAM_MEMBER";

  // Filter tasks
  const filteredTasks = tasks.filter((task) => {
    const matchesSearch =
      task.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      task.description?.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesAssignee =
      filterAssignee === "all" ||
      (filterAssignee === "me" && task.assignee?.id === session?.user?.id) ||
      (filterAssignee === "unassigned" && !task.assignee);
    return matchesSearch && matchesAssignee;
  });

  // Organize tasks into columns
  const columns = [
    {
      id: "todo",
      title: "To Do",
      status: "TODO" as const,
      color: "#6b7280",
      tasks: filteredTasks.filter((t) => t.status === "TODO"),
    },
    {
      id: "in_progress",
      title: "In Progress",
      status: "IN_PROGRESS" as const,
      color: "#3b82f6",
      tasks: filteredTasks.filter((t) => t.status === "IN_PROGRESS"),
    },
    {
      id: "completed",
      title: "Completed",
      status: "COMPLETED" as const,
      color: "#10b981",
      tasks: filteredTasks.filter((t) => t.status === "COMPLETED"),
    },
    {
      id: "cancelled",
      title: "Cancelled",
      status: "CANCELLED" as const,
      color: "#ef4444",
      tasks: filteredTasks.filter((t) => t.status === "CANCELLED"),
    },
  ];

  const handleTaskMove = async (
    taskId: string,
    fromStatus: string,
    toStatus: string,
  ) => {
    // Store previous state for rollback
    const previousTasks = [...tasks];

    // Optimistic update - update UI immediately
    setTasks(
      tasks.map((task) =>
        task.id === taskId ? { ...task, status: toStatus as any } : task,
      ),
    );

    try {
      const response = await fetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status: toStatus }),
      });

      const result = await response.json();

      if (response.ok && result.success) {
        // Update with actual server data (includes computed fields)
        setTasks(
          tasks.map((task) => (task.id === taskId ? result.data : task)),
        );
        toast.success("Task updated successfully");
      } else {
        // Rollback on error
        setTasks(previousTasks);
        toast.error(result.error || "Failed to update task");
      }
    } catch (error) {
      // Rollback on network error
      setTasks(previousTasks);
      logger.error("Failed to update task:", error);
      toast.error("Failed to update task");
    }
  };

  const handleTaskCreated = () => {
    // Optimistic refresh - fetch tasks without full page reload
    const fetchTasks = async () => {
      try {
        const response = await fetch("/api/tasks");
        const data = await response.json();

        if (data.success) {
          setTasks(data.data || []);
        }
      } catch (error) {
        logger.error("Failed to refresh tasks:", error);
      }
    };

    fetchTasks();
  };

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.status === "COMPLETED").length;
  const inProgressTasks = tasks.filter(
    (t) => t.status === "IN_PROGRESS",
  ).length;
  const overdueTasks = tasks.filter(
    (t) =>
      t.dueDate && new Date(t.dueDate) < new Date() && t.status !== "COMPLETED",
  ).length;

  return (
    <DashboardLayout loading={loading} skeleton={<PipelineSkeleton />}>
      {/* Header */}
      <div className="mb-6 sm:mb-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold text-gray-900 dark:text-white flex items-center space-x-2">
              <KanbanSquare className="h-6 w-6 sm:h-8 sm:w-8" />
              <span>Pipeline & Tasks</span>
            </h1>
            <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300 mt-2">
              Manage your tasks with drag-and-drop Kanban boards
            </p>
          </div>
          <CreateTaskDialog onTaskCreated={handleTaskCreated} />
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 mb-6 sm:mb-8">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">
              Total Tasks
            </CardTitle>
            <KanbanSquare className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl lg:text-3xl font-bold">
              {totalTasks}
            </div>
            <p className="text-xs text-muted-foreground mt-1">All tasks</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">
              In Progress
            </CardTitle>
            <Clock className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl lg:text-3xl font-bold">
              {inProgressTasks}
            </div>
            <p className="text-xs text-muted-foreground mt-1">Active tasks</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">
              Completed
            </CardTitle>
            <CheckCircle className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl lg:text-3xl font-bold">
              {completedTasks}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {totalTasks > 0
                ? `${((completedTasks / totalTasks) * 100).toFixed(0)}%`
                : "0%"}{" "}
              complete
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs sm:text-sm font-medium">
              Overdue
            </CardTitle>
            <AlertTriangle className="h-3 w-3 sm:h-4 sm:w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl lg:text-3xl font-bold text-red-600">
              {overdueTasks}
            </div>
            <p className="text-xs text-muted-foreground mt-1">Need attention</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center space-x-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search tasks..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10 w-64"
            />
          </div>

          <div className="flex items-center space-x-2">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <select
              value={filterAssignee}
              onChange={(e) => setFilterAssignee(e.target.value)}
              className="px-3 py-1 border rounded-md text-sm"
            >
              <option value="all">All Assignees</option>
              <option value="me">My Tasks</option>
              <option value="unassigned">Unassigned</option>
            </select>
          </div>
        </div>

        <div className="text-sm text-muted-foreground">
          {filteredTasks.length} task{filteredTasks.length !== 1 ? "s" : ""}
        </div>
      </div>

      {/* Task detail / edit dialog */}
      <TaskDetailDialog
        task={detailTask}
        open={!!detailTask}
        editMode={detailEditMode}
        onClose={() => {
          setDetailTask(null);
          isUserInteractingRef.current = false;
        }}
        onSaved={(updated) => {
          setTasks((prev) =>
            prev.map((t) => (t.id === updated.id ? { ...t, ...updated } : t)),
          );
          setDetailTask(null);
          isUserInteractingRef.current = false;
        }}
      />

      {/* Controlled create-task dialog triggered from column + buttons */}
      <CreateTaskDialog
        open={addTaskOpen}
        onOpenChange={setAddTaskOpen}
        onTaskCreated={() => {
          setAddTaskOpen(false);
          handleTaskCreated();
        }}
        trigger={<span />}
      />

      {/* Kanban Board */}
      <KanbanBoard
        columns={columns}
        onTaskMove={handleTaskMove}
        onTaskClick={(task) => {
          isUserInteractingRef.current = true;
          setDetailTask(task);
          setDetailEditMode(false);
        }}
        onAddTask={() => {
          setAddTaskOpen(true);
        }}
        onEditTask={(task) => {
          isUserInteractingRef.current = true;
          setDetailTask(task);
          setDetailEditMode(true);
        }}
        onDeleteTask={async (task) => {
          if (!confirm(`Are you sure you want to delete "${task.title}"?`)) {
            return;
          }

          try {
            // Optimistically remove task from UI immediately
            setTasks((prev) => prev.filter((t) => t.id !== task.id));

            const response = await fetch(`/api/tasks/${task.id}`, {
              method: "DELETE",
            });

            if (response.ok) {
              toast.success("Task deleted successfully");
              // Task will be removed via SSE, but we already did optimistic update
            } else {
              // Revert on error
              setTasks((prev) => [...prev, task]);
              toast.error("Failed to delete task");
            }
          } catch (error) {
            logger.error("Failed to delete task:", error);
            // Revert on error
            setTasks((prev) => [...prev, task]);
            toast.error("Failed to delete task");
          }
        }}
      />
    </DashboardLayout>
  );
}
