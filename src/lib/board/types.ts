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

/** A reel a task can be tagged with (always one of the board client's reels) */
export interface BoardReelRef {
  id: string;
  /** The reel's topic / title */
  title: string;
  /** Video status as recorded on the reel (e.g. "Posted", "Delivered"), or null */
  status: string | null;
  /** ISO string of the shoot date the reel came from, or null */
  shootDate: string | null;
}

/** A client topic a task can be tagged with (always one of the board client's topics) */
export interface BoardTopicRef {
  id: string;
  title: string;
  /** "YYYY-MM" the topic is planned for */
  month: string;
  /** Topic status value, e.g. "approved" or "in_review" */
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
  /** Reels this task is tagged with, newest first */
  reels: BoardReelRef[];
  /** Client topics this task is tagged with, newest month first */
  topics: BoardTopicRef[];
  /** Monday ("YYYY-MM-DD") of the week the task currently sits in */
  weekStart: string;
  /** Monday of the week the task was created in; earlier than weekStart = carried over */
  createdWeekStart: string;
  /** A finished task from a past week: read-only (comments still allowed) */
  locked: boolean;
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

/** The week a board is showing. Weeks run Monday to Sunday, India time. */
export interface BoardWeekDTO {
  /** Monday, "YYYY-MM-DD" */
  start: string;
  /** Sunday, "YYYY-MM-DD" */
  end: string;
  /** True for the current week (the only editable one) */
  isCurrent: boolean;
}

/** A past week that has tasks, for the week picker */
export interface BoardPastWeek {
  start: string;
  taskCount: number;
}

export interface BoardPermissions {
  /** Past weeks are view-only: no creating, moving, editing or column changes */
  readOnly: boolean;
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
  /** The client's reels a task can be tagged with, newest first (max 100) */
  reelOptions: BoardReelRef[];
  /** The client's topics a task can be tagged with, newest month first (max 100) */
  topicOptions: BoardTopicRef[];
  /** The week being shown (tasks and columns belong to it) */
  week: BoardWeekDTO;
  /** Earlier weeks that have tasks, newest first (max 26) */
  pastWeeks: BoardPastWeek[];
  permissions: BoardPermissions;
  currentUserId: string;
}

/** Every API route answers with this envelope */
export type BoardApiResponse<T> =
  | { success: true; data: T }
  | { success: false; error: string };
