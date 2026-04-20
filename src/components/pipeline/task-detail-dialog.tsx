"use client";

import { useState, useEffect } from "react";
import { toast } from "sonner";
import { format } from "date-fns";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Calendar, User, Pencil, Loader2 } from "lucide-react";

interface Task {
  id: string;
  title: string;
  description?: string;
  status: "TODO" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  dueDate?: string;
  assignee?: { id: string; name: string; avatar?: string };
  project?: { id: string; name: string };
  tags?: string[];
  commentsCount?: number;
}

interface TaskDetailDialogProps {
  task: Task | null;
  open: boolean;
  editMode?: boolean;
  onClose: () => void;
  onSaved: (updated: Task) => void;
}

const STATUS_OPTIONS = [
  { value: "TODO", label: "To Do" },
  { value: "IN_PROGRESS", label: "In Progress" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CANCELLED", label: "Cancelled" },
];

const STATUS_COLORS: Record<string, string> = {
  TODO: "bg-gray-100 text-gray-700",
  IN_PROGRESS: "bg-blue-100 text-blue-700",
  COMPLETED: "bg-green-100 text-green-700",
  CANCELLED: "bg-red-100 text-red-700",
};

export function TaskDetailDialog({ task, open, editMode = false, onClose, onSaved }: TaskDetailDialogProps) {
  const [isEditing, setIsEditing] = useState(editMode);
  const [saving, setSaving] = useState(false);
  const [users, setUsers] = useState<Array<{ id: string; name: string }>>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<Task["status"]>("TODO");
  const [assigneeId, setAssigneeId] = useState("");
  const [dueDate, setDueDate] = useState("");

  useEffect(() => {
    if (task && open) {
      setTitle(task.title);
      setDescription(task.description || "");
      setStatus(task.status);
      setAssigneeId(task.assignee?.id || "");
      setDueDate(task.dueDate ? format(new Date(task.dueDate), "yyyy-MM-dd") : "");
    }
    setIsEditing(editMode);
  }, [task, editMode, open]);

  useEffect(() => {
    if (open) {
      fetch("/api/users")
        .then((r) => r.json())
        .then((d) => { if (d.success) setUsers(d.data || []); })
        .catch(() => {});
    }
  }, [open]);

  async function handleSave() {
    if (!task || !title.trim()) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim() || undefined,
          status,
          assigneeId: assigneeId || undefined,
          dueDate: dueDate ? new Date(dueDate).toISOString() : undefined,
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success("Task updated");
        onSaved(data.data);
        setIsEditing(false);
      } else {
        toast.error(data.error || "Failed to update task");
      }
    } catch {
      toast.error("Failed to update task");
    } finally {
      setSaving(false);
    }
  }

  if (!task) return null;

  const isOverdue =
    task.dueDate &&
    new Date(task.dueDate) < new Date() &&
    task.status !== "COMPLETED" &&
    task.status !== "CANCELLED";

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <div className="flex items-center justify-between pr-6">
            <DialogTitle>{isEditing ? "Edit Task" : "Task Details"}</DialogTitle>
            {!isEditing && (
              <Button variant="ghost" size="sm" onClick={() => setIsEditing(true)}>
                <Pencil className="h-4 w-4 mr-1" /> Edit
              </Button>
            )}
          </div>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {isEditing ? (
            <>
              <div className="space-y-1.5">
                <Label>Title *</Label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Task title"
                  className="rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Description</Label>
                <Textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  placeholder="Optional description"
                  className="rounded-xl resize-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Status</Label>
                  <Select value={status} onValueChange={(v) => setStatus(v as Task["status"])}>
                    <SelectTrigger className="rounded-xl"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {STATUS_OPTIONS.map((s) => (
                        <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Due Date</Label>
                  <Input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="rounded-xl"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Assignee</Label>
                <Select
                  value={assigneeId || "__none"}
                  onValueChange={(v) => setAssigneeId(v === "__none" ? "" : v)}
                >
                  <SelectTrigger className="rounded-xl">
                    <SelectValue placeholder="Unassigned" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none">Unassigned</SelectItem>
                    {users.map((u) => (
                      <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </>
          ) : (
            <>
              <div>
                <h3 className="font-semibold text-base text-[#0E0F0C]">{task.title}</h3>
                {task.project && (
                  <p className="text-xs text-[#6A6C6A] mt-0.5">{task.project.name}</p>
                )}
              </div>
              {task.description && (
                <p className="text-sm text-[#454745] leading-relaxed">{task.description}</p>
              )}
              <div className="flex flex-wrap gap-3">
                <Badge className={`${STATUS_COLORS[task.status]} border-0 text-xs`}>
                  {STATUS_OPTIONS.find((s) => s.value === task.status)?.label}
                </Badge>
                {task.dueDate && (
                  <span
                    className={`flex items-center gap-1 text-xs font-medium ${
                      isOverdue ? "text-red-600" : "text-[#6A6C6A]"
                    }`}
                  >
                    <Calendar className="h-3.5 w-3.5" />
                    {new Date(task.dueDate).toLocaleDateString("en-IN", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    })}
                    {isOverdue && " · Overdue"}
                  </span>
                )}
                {task.assignee && (
                  <span className="flex items-center gap-1 text-xs text-[#6A6C6A]">
                    <User className="h-3.5 w-3.5" />
                    {task.assignee.name}
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        <DialogFooter>
          {isEditing ? (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsEditing(false)}
                disabled={saving}
                className="rounded-xl"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleSave}
                disabled={saving || !title.trim()}
                className="rounded-xl bg-[#163300] hover:bg-[#163300]/90 text-white"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                Save Changes
              </Button>
            </>
          ) : (
            <Button variant="outline" size="sm" onClick={onClose} className="rounded-xl">
              Close
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
