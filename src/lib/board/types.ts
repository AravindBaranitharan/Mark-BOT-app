/**
 * Shared shapes for the per-client Kanban board (Tasks page).
 * Safe to import from both server and client code (no runtime imports).
 */

export type BoardPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export const BOARD_PRIORITIES: BoardPriority[] = [
  "LOW",
  "MEDIUM",
  "HIGH",
  "URGENT",
];

export interface BoardUser {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
  role: string;
}

/** A shoot a task can be tagged with (always one of the board client's shoots) */
export interface BoardShootRef {
  id: string;
  title: string;
  /** ISO string */
  date: string;
  /** "scheduled" | "completed" | "cancelled" | "postponed" */
  status: string;
}

export interface BoardTaskDTO {
  id: string;
  title: string;
  description: string | null;
  priority: BoardPriority;
  /** ISO string, or null */
  dueDate: string | null;
  position: number;
  /** ISO string; set while the task sits in a "done" column */
  completedAt: string | null;
  columnId: string;
  clientId: string;
  assignee: BoardUser | null;
  creator: { id: string; name: string } | null;
  /** Shoots this task is tagged with, newest shoot first */
  shoots: BoardShootRef[];
  /** Number of comments on the task (the thread itself loads on demand) */
  commentCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface BoardCommentDTO {
  id: string;
  taskId: string;
  body: string;
  /** null when the author's account was deleted */
  author: BoardUser | null;
  createdAt: string;
  updatedAt: string;
  /** True when the body was changed after posting */
  edited: boolean;
}

export interface BoardColumnDTO {
  id: string;
  name: string;
  /** Hex colour like #3B82F6, or null */
  color: string | null;
  position: number;
  /** Tasks in this column count as completed */
  isDone: boolean;
  /** Ordered by position */
  tasks: BoardTaskDTO[];
}

/** One entry of the client switcher */
export interface BoardClientOption {
  id: string;
  name: string;
  company: string | null;
  /** The client's team, used to group the switcher (null = no team yet) */
  team: { id: string; name: string } | null;
  /** Tasks not in a "done" column */
  openTasks: number;
}

/** A team the signed-in user belongs to (shown even when it has no clients) */
export interface BoardTeamOption {
  id: string;
  name: string;
  /** Open (active, not closed) clients assigned to the team */
  clientCount: number;
}

/** Response of GET /api/board/clients */
export interface BoardClientsDTO {
  clients: BoardClientOption[];
  /** Teams the user is a member of, so an empty team still shows up */
  myTeams: BoardTeamOption[];
}

export interface BoardPermissions {
  /** Add / rename / recolor / reorder / delete columns (Team Lead and above) */
  canManageColumns: boolean;
  /** Assign a task to anyone (staff may only assign to themselves) */
  canReassign: boolean;
}

export interface BoardDTO {
  client: { id: string; name: string; company: string | null };
  /** Ordered by position */
  columns: BoardColumnDTO[];
  /** Staff a task on this board can be assigned to */
  assignableUsers: BoardUser[];
  /** The client's shoots a task can be tagged with, newest first (max 100) */
  shootOptions: BoardShootRef[];
  permissions: BoardPermissions;
  currentUserId: string;
}

/** Every API route answers with this envelope */
export type BoardApiResponse<T> =
  | { success: true; data: T }
  | { success: false; error: string };
