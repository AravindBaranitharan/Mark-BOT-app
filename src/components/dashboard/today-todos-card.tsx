"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { logger } from "@/lib/logger";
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
  CheckSquare,
  Calendar,
  ListTodo,
  Clock,
  User,
  FileText,
  Target,
} from "lucide-react";
import { format } from "date-fns";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useAblyChannel, useAblyChannels } from "@/contexts/ably-provider";

interface TodayTodosCardProps {
  userId: string;
  /** Render nothing once loaded if there are no todos for today. */
  hideWhenEmpty?: boolean;
}

interface DailyTodo {
  id: string;
  title: string;
  description?: string | null;
  date: string;
  status: string;
  assignedToId: string;
  deadlineType?: string | null;
  shootId?: string | null;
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
  shootStage?: {
    id: string;
    stage: string;
    shoot?: {
      id: string;
      title: string;
      date: string;
      client?: {
        id: string;
        name: string;
      } | null;
    } | null;
  } | null;
}

// Deadline types mapping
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

interface Shoot {
  id: string;
  title: string;
  date: string;
  client?: {
    id: string;
    name: string;
  } | null;
}

export function TodayTodosCard({ userId, hideWhenEmpty }: TodayTodosCardProps) {
  const router = useRouter();
  const [todos, setTodos] = useState<DailyTodo[]>([]);
  const [loading, setLoading] = useState(true);
  const [shoots, setShoots] = useState<Shoot[]>([]);
  const [pendingStatusChange, setPendingStatusChange] = useState<{
    todo: DailyTodo;
    nextStatus: "qc" | "completed" | "not_completed";
  } | null>(null);
  const fetchingRef = useRef(false);

  const fetchingShootsRef = useRef(false);
  const fetchShoots = useCallback(async () => {
    // Prevent concurrent fetches
    if (fetchingShootsRef.current) {
      return;
    }

    fetchingShootsRef.current = true;
    try {
      const response = await fetch("/api/shoots");
      let data: { success?: boolean; data?: Shoot[] };
      try {
        data = await response.json();
      } catch {
        data = {};
      }
      if (data.success) {
        setShoots(data.data || []);
      }
    } catch (error) {
      logger.error("Failed to fetch shoots:", error);
    } finally {
      fetchingShootsRef.current = false;
    }
  }, []);

  const fetchTodayTodos = useCallback(async () => {
    // Prevent concurrent fetches
    if (fetchingRef.current) {
      return;
    }

    fetchingRef.current = true;
    try {
      // Get user's teams first
      const teamsResponse = await fetch("/api/teams");
      let teamsJson: { success?: boolean; data?: { id: string }[] };
      try {
        teamsJson = await teamsResponse.json();
      } catch {
        teamsJson = {};
      }

      if (
        !teamsJson.success ||
        !teamsJson.data ||
        teamsJson.data.length === 0
      ) {
        setTodos([]);
        setLoading(false);
        return;
      }

      const teamIds = teamsJson.data.map((team: any) => team.id);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayISO = today.toISOString();

      // Fetch todos for all teams the user belongs to
      const todosPromises = teamIds.map((teamId: string) =>
        fetch(`/api/daily-todos?teamId=${teamId}&date=${todayISO}`).then(
          async (res) => {
            try {
              const json = await res.json();
              return json.success ? json.data : [];
            } catch {
              return [];
            }
          },
        ),
      );

      const allTodos = await Promise.all(todosPromises);
      const flattenedTodos = allTodos.flat();

      // Filter todos assigned to this user
      const userTodos = flattenedTodos.filter(
        (todo: any) => todo.assignedToId === userId,
      );

      // Format todos to match interface - preserve full shootStage structure
      const formattedTodos = userTodos.map((todo: any) => {
        // Deep clone to preserve all nested structures
        const formattedTodo = {
          id: todo.id,
          title: todo.title,
          description: todo.description,
          date: todo.date,
          status: todo.status,
          assignedToId: todo.assignedToId,
          deadlineType: todo.deadlineType || null,
          shootId: todo.shootId || null,
          assignedTo: todo.assignedTo || null,
          createdBy: todo.createdBy || null,
          // Preserve the full shootStage structure exactly as received
          shootStage: todo.shootStage
            ? {
                id: todo.shootStage.id,
                stage: todo.shootStage.stage,
                shoot: todo.shootStage.shoot
                  ? {
                      id: todo.shootStage.shoot.id,
                      title: todo.shootStage.shoot.title,
                      date: todo.shootStage.shoot.date,
                      client: todo.shootStage.shoot.client
                        ? {
                            id: todo.shootStage.shoot.client.id,
                            name: todo.shootStage.shoot.client.name,
                          }
                        : null,
                    }
                  : null,
              }
            : null,
        };

        return formattedTodo;
      });

      setTodos(formattedTodos);
    } catch (error) {
      logger.error("Failed to fetch today's todos:", error);
    } finally {
      setLoading(false);
      fetchingRef.current = false;
    }
  }, [userId]);

  // Real-time todo updates via Ably (no SSE)
  const formatTodo = useCallback((todo: any): DailyTodo => ({
    id: todo.id,
    title: todo.title,
    description: todo.description,
    date: todo.date,
    status: todo.status,
    assignedToId: todo.assignedToId,
    deadlineType: todo.deadlineType || null,
    shootId: todo.shootId || null,
    assignedTo: todo.assignedTo || null,
    createdBy: todo.createdBy || null,
    shootStage: todo.shootStage
      ? {
          id: todo.shootStage.id,
          stage: todo.shootStage.stage,
          shoot: todo.shootStage.shoot
            ? {
                id: todo.shootStage.shoot.id,
                title: todo.shootStage.shoot.title,
                date: todo.shootStage.shoot.date,
                client: todo.shootStage.shoot.client
                  ? {
                      id: todo.shootStage.shoot.client.id,
                      name: todo.shootStage.shoot.client.name,
                    }
                  : null,
              }
            : null,
        }
      : null,
  }), []);

  const handleTodoRealtime = useCallback(
    (data: { todo?: any; todoId?: string; action?: string }) => {
      if (data.action === "deleted" && data.todoId) {
        setTodos((prev) => prev.filter((t) => t.id !== data.todoId));
        return;
      }
      const updatedTodo = data.todo;
      if (!updatedTodo || updatedTodo.assignedToId !== userId) return;
      setTodos((prev) => {
        const exists = prev.find((t) => t.id === updatedTodo.id);
        const formatted = formatTodo(updatedTodo);
        if (exists) return prev.map((t) => (t.id === updatedTodo.id ? formatted : t));
        if (data.action === "deleted") return prev.filter((t) => t.id !== updatedTodo.id);
        return [...prev, formatted];
      });
    },
    [userId, formatTodo],
  );

  useAblyChannel(userId ? `todos:user:${userId}` : null, handleTodoRealtime);

  // Real-time: when shoots change, refresh the shoots list on the card
  useAblyChannels(
    userId
      ? [
          "shoots:created",
          "shoots:updated",
          "shoots:deleted",
          "shoots:status-changed",
        ]
      : [],
    useCallback(() => {
      fetchShoots();
    }, [fetchShoots]),
  );

  useEffect(() => {
    if (!userId) return;
    fetchShoots();
    fetchTodayTodos();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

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
      case "pending":
        return "Pending";
      default:
        return (
          status.charAt(0).toUpperCase() + status.slice(1).replace("_", " ")
        );
    }
  };

  const updateTodoStatus = async (
    todoId: string,
    status: "pending" | "qc" | "completed" | "not_completed",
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
        let data: { success?: boolean; data?: { status?: string } };
        try {
          data = await response.json();
        } catch {
          data = {};
        }
        if (data.success) {
          // Use status from response (API may return "delayed" when "completed" was requested and task is past due)
          const actualStatus = data.data?.status ?? status;
          toast.success("Status updated");
          setTodos((prev) =>
            prev.map((todo) =>
              todo.id === todoId ? { ...todo, status: actualStatus } : todo,
            ),
          );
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

  if (hideWhenEmpty && !loading && todos.length === 0) return null;

  const completedCount = todos.filter(
    (todo) => todo.status === "completed" || todo.status === "delayed",
  ).length;
  const totalCount = todos.length;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CardTitle className="flex items-center gap-2 text-lg font-semibold">
              <CheckSquare className="h-5 w-5 text-primary" />
              My Todos for Today
            </CardTitle>
            {totalCount > 0 && (
              <Badge variant="secondary">
                {completedCount}/{totalCount}
              </Badge>
            )}
          </div>
        </div>
        <CardDescription className="mt-1">
          Tasks assigned to you for today
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="flex items-start gap-3 p-3 rounded-lg border bg-card"
              >
                <Skeleton className="h-5 w-5 rounded mt-1" />
                <div className="flex-1 min-w-0 space-y-2">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
                <Skeleton className="h-5 w-16" />
              </div>
            ))}
          </div>
        ) : todos.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted mb-4">
              <ListTodo className="h-6 w-6 text-muted-foreground" />
            </div>
            <h3 className="text-sm font-semibold mb-1">
              No todos assigned for today
            </h3>
            <p className="text-xs text-muted-foreground mb-4">
              You're all caught up! Check back later for new tasks.
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => router.push("/teams")}
            >
              View All Todos
            </Button>
          </div>
        ) : (
          <div className="space-y-2">
            {todos.slice(0, 5).map((todo) => (
              <div
                key={todo.id}
                className="rounded-lg border bg-card p-4 flex flex-col gap-3"
              >
                {/* Task Title */}
                <div className="flex items-start gap-2">
                  <h3 className="font-semibold text-sm flex-1">{todo.title}</h3>
                </div>

                {/* Details Section */}
                <div className="space-y-1.5 pl-6">
                  {/* Get shoot data - first from shootStage, then fallback to shoots array */}
                  {(() => {
                    const shoot = todo.shootStage?.shoot
                      ? todo.shootStage.shoot
                      : todo.shootId
                        ? shoots.find((s) => s.id === todo.shootId)
                        : null;

                    if (!shoot) return null;

                    return (
                      <>
                        {/* Client Name - Show if available */}
                        {shoot.client?.name && (
                          <div className="flex items-center gap-2 text-xs">
                            <User className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                            <span className="text-muted-foreground">
                              Client:
                            </span>
                            <span className="text-foreground font-medium">
                              {shoot.client.name}
                            </span>
                          </div>
                        )}

                        {/* Shoot Name - Show if available */}
                        {shoot.title && (
                          <div className="flex items-center gap-2 text-xs">
                            <Clock className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                            <span className="text-muted-foreground">
                              Shoot:
                            </span>
                            <span className="text-foreground font-medium">
                              {shoot.title}
                            </span>
                          </div>
                        )}

                        {/* Shoot Date - Show if available */}
                        {shoot.date && (
                          <div className="flex items-center gap-2 text-xs">
                            <Calendar className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                            <span className="text-muted-foreground">
                              Shoot Date:
                            </span>
                            <span className="text-foreground font-medium">
                              {format(new Date(shoot.date), "MMM d, yyyy")}
                            </span>
                          </div>
                        )}
                      </>
                    );
                  })()}

                  {/* Description - Always show if available, below the above fields */}
                  {todo.description ? (
                    <div className="flex items-start gap-2 text-xs pt-1">
                      <FileText className="h-3.5 w-3.5 text-muted-foreground mt-0.5 flex-shrink-0" />
                      <div className="flex-1 min-w-0">
                        <span className="text-muted-foreground">
                          Description:
                        </span>
                        <span className="text-foreground ml-1.5">
                          {todo.description}
                        </span>
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* QC, Completed, Not Completed - hide once Not Completed (locked) */}
                {todo.status !== "not_completed" && (
                  <div className="flex items-center justify-end gap-2 pt-2 border-t">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 px-4"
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
                      className="h-8 px-4"
                      disabled={
                        todo.status === "completed" || todo.status === "delayed"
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
                      className="h-8 px-4 text-red-600 border-red-200 hover:bg-red-50"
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
            {todos.length > 5 && (
              <Button
                variant="outline"
                size="sm"
                className="w-full mt-2"
                onClick={() => router.push("/teams")}
              >
                View All {todos.length} Todos
              </Button>
            )}
          </div>
        )}
      </CardContent>

      {/* Status Change Confirmation Dialog */}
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
                ? `Mark task "${
                    pendingStatusChange.todo.title
                  }" as ${formatTodoStatusLabel(
                    pendingStatusChange.nextStatus,
                  )}?`
                : "Update Task Status"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pendingStatusChange?.nextStatus === "not_completed"
                ? "The task will be marked as Not Completed."
                : "This action will update the status of the task and notify the team via the activity log."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!pendingStatusChange) return;
                const { todo, nextStatus } = pendingStatusChange;
                await updateTodoStatus(todo.id, nextStatus);
                setPendingStatusChange(null);
              }}
            >
              Confirm
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
