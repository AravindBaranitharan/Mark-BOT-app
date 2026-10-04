import type {
  BoardColumnDTO,
  BoardDTO,
  BoardTaskDTO,
} from "@/lib/board/types";

/**
 * Client-side extensions of the shared DTOs. The extra fields never reach the
 * API; they only keep React keys stable while an optimistic row is swapped for
 * the server copy.
 */
export type UiTask = BoardTaskDTO & {
  /** Stable React key (the temp id of an optimistically created task) */
  _key?: string;
  /** Created locally, API call still in flight: not draggable or openable */
  _pending?: boolean;
};

export type UiColumn = Omit<BoardColumnDTO, "tasks"> & { tasks: UiTask[] };

export type UiBoard = Omit<BoardDTO, "columns"> & { columns: UiColumn[] };

export interface BoardFilters {
  query: string;
  /** Only tasks assigned to the current user */
  mine: boolean;
  /** A user id, "unassigned", or null for everyone */
  assignee: string | null;
}

export const EMPTY_FILTERS: BoardFilters = {
  query: "",
  mine: false,
  assignee: null,
};

export const UNASSIGNED_FILTER = "unassigned";

export function hasActiveFilters(f: BoardFilters): boolean {
  return f.query.trim() !== "" || f.mine || f.assignee !== null;
}

export function taskMatchesFilters(
  task: UiTask,
  filters: BoardFilters,
  currentUserId: string,
): boolean {
  if (filters.mine && task.assignee?.id !== currentUserId) return false;
  if (filters.assignee) {
    if (filters.assignee === UNASSIGNED_FILTER) {
      if (task.assignee) return false;
    } else if (task.assignee?.id !== filters.assignee) {
      return false;
    }
  }
  const q = filters.query.trim().toLowerCase();
  if (q) {
    const haystack = `${task.title} ${task.description ?? ""}`.toLowerCase();
    if (!haystack.includes(q)) return false;
  }
  return true;
}
