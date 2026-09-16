"use client";

import { useState } from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Plus,
  MoreHorizontal,
  Calendar,
  User,
  Clock,
  AlertCircle,
  CheckCircle,
  Circle,
  MessageSquare,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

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

interface KanbanColumn {
  id: string;
  title: string;
  status: "TODO" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  color: string;
  tasks: Task[];
}

interface KanbanBoardProps {
  columns: KanbanColumn[];
  onTaskMove?: (taskId: string, fromStatus: string, toStatus: string) => void;
  onTaskClick?: (task: Task) => void;
  onAddTask?: (status: string) => void;
  onEditTask?: (task: Task) => void;
  onDeleteTask?: (task: Task) => void;
  className?: string;
}

export function KanbanBoard({
  columns,
  onTaskMove,
  onTaskClick,
  onAddTask,
  onEditTask,
  onDeleteTask,
  className = "",
}: KanbanBoardProps) {
  const [draggedTask, setDraggedTask] = useState<string | null>(null);
  // Cap rendered cards per column (FRONT-05) — every task in every column was
  // previously a live DOM node/drag target with no limit, degrading
  // hover/drag interactions as a column grew. Drag only ever changes a
  // task's column (not its position within one), so slicing the visible
  // list per column doesn't affect drag/drop correctness.
  const PAGE_SIZE = 25;
  const [visibleCounts, setVisibleCounts] = useState<Record<string, number>>(
    {},
  );

  const showMore = (columnId: string) => {
    setVisibleCounts((prev) => ({
      ...prev,
      [columnId]: (prev[columnId] ?? PAGE_SIZE) + PAGE_SIZE,
    }));
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "COMPLETED":
        return <CheckCircle className="h-4 w-4 text-green-600" />;
      case "IN_PROGRESS":
        return <Clock className="h-4 w-4 text-blue-600" />;
      case "CANCELLED":
        return <AlertCircle className="h-4 w-4 text-red-600" />;
      default:
        return <Circle className="h-4 w-4 text-gray-600" />;
    }
  };

  const handleDragStart = (taskId: string) => {
    setDraggedTask(taskId);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (status: string) => {
    if (draggedTask && onTaskMove) {
      const fromColumn = columns.find((col) =>
        col.tasks.some((task) => task.id === draggedTask)
      );
      if (fromColumn && fromColumn.status !== status) {
        onTaskMove(draggedTask, fromColumn.status, status);
      }
    }
    setDraggedTask(null);
  };

  const isOverdue = (dueDate?: string) => {
    if (!dueDate) return false;
    return new Date(dueDate) < new Date();
  };

  return (
    <div className={`${className} flex space-x-4 overflow-x-auto pb-4`}>
      {columns.map((column) => (
        <div
          key={column.id}
          className="flex-shrink-0 w-80"
          onDragOver={handleDragOver}
          onDrop={() => handleDrop(column.status)}
        >
          <Card className="h-full">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <div
                    className="w-3 h-3 rounded-full"
                    style={{ backgroundColor: column.color }}
                  />
                  <CardTitle className="text-sm font-semibold">
                    {column.title}
                  </CardTitle>
                  <Badge variant="secondary" className="text-xs">
                    {column.tasks.length}
                  </Badge>
                </div>
                {onAddTask && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onAddTask(column.status)}
                  >
                    <Plus className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {column.tasks.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <p className="text-sm">No tasks</p>
                  </div>
                ) : (
                  column.tasks
                    .slice(0, visibleCounts[column.id] ?? PAGE_SIZE)
                    .map((task) => (
                    <Card
                      key={task.id}
                      className="cursor-move hover:shadow-md transition-all border-l-4 border-l-muted"
                      draggable
                      onDragStart={() => handleDragStart(task.id)}
                      onClick={() => onTaskClick?.(task)}
                    >
                      <CardContent className="p-4">
                        <div className="space-y-3">
                          {/* Header */}
                          <div className="flex items-start justify-between">
                            <div className="flex-1">
                              <h4 className="font-medium text-sm">
                                {task.title}
                              </h4>
                              {task.project && (
                                <p className="text-xs text-muted-foreground mt-1">
                                  {task.project.name}
                                </p>
                              )}
                            </div>
                            <DropdownMenu>
                              <DropdownMenuTrigger
                                asChild
                                onClick={(e) => e.stopPropagation()}
                              >
                                <Button variant="ghost" size="sm">
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                {onEditTask && (
                                  <DropdownMenuItem
                                    onClick={() => onEditTask(task)}
                                  >
                                    Edit Task
                                  </DropdownMenuItem>
                                )}
                                {onDeleteTask && (
                                  <DropdownMenuItem
                                    onClick={() => onDeleteTask(task)}
                                    className="text-red-600"
                                  >
                                    Delete Task
                                  </DropdownMenuItem>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>

                          {/* Description */}
                          {task.description && (
                            <p className="text-xs text-muted-foreground line-clamp-2">
                              {task.description}
                            </p>
                          )}

                          {/* Tags */}
                          {task.tags && task.tags.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {task.tags.map((tag, index) => (
                                <Badge
                                  key={index}
                                  variant="outline"
                                  className="text-xs"
                                >
                                  {tag}
                                </Badge>
                              ))}
                            </div>
                          )}

                          {/* Footer */}
                          <div className="flex items-center justify-between text-xs">
                            {/* Assignee */}
                            {task.assignee && (
                              <div className="flex items-center space-x-1">
                                <Avatar className="h-5 w-5">
                                  <AvatarImage src={task.assignee.avatar} />
                                  <AvatarFallback className="text-xs">
                                    {task.assignee.name.charAt(0)}
                                  </AvatarFallback>
                                </Avatar>
                                <span className="text-muted-foreground">
                                  {task.assignee.name}
                                </span>
                              </div>
                            )}

                            {/* Due Date */}
                            {task.dueDate && (
                              <div
                                className={`flex items-center space-x-1 ${
                                  isOverdue(task.dueDate)
                                    ? "text-red-600"
                                    : "text-muted-foreground"
                                }`}
                              >
                                <Calendar className="h-3 w-3" />
                                <span>
                                  {new Date(task.dueDate).toLocaleDateString()}
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Comments Count */}
                          {task.commentsCount !== undefined &&
                            task.commentsCount > 0 && (
                              <div className="flex items-center justify-end">
                                <div className="flex items-center gap-1 text-xs text-muted-foreground">
                                  <MessageSquare className="h-3.5 w-3.5" />
                                  {task.commentsCount}
                                </div>
                              </div>
                            )}
                        </div>
                      </CardContent>
                    </Card>
                  ))
                )}
                {column.tasks.length >
                  (visibleCounts[column.id] ?? PAGE_SIZE) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full text-muted-foreground"
                    onClick={() => showMore(column.id)}
                  >
                    Load {Math.min(
                      PAGE_SIZE,
                      column.tasks.length -
                        (visibleCounts[column.id] ?? PAGE_SIZE),
                    )}{" "}
                    more
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      ))}
    </div>
  );
}
