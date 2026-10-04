import type { UiBoard, UiColumn, UiTask } from "./board-types";

/** Pure helpers that produce the next board state for optimistic updates. */

export function findTask(
  board: UiBoard,
  taskId: string,
): { task: UiTask; column: UiColumn } | null {
  for (const column of board.columns) {
    const task = column.tasks.find((t) => t.id === taskId);
    if (task) return { task, column };
  }
  return null;
}

export function updateTaskIn(
  board: UiBoard,
  taskId: string,
  fn: (task: UiTask) => UiTask,
): UiBoard {
  return {
    ...board,
    columns: board.columns.map((column) =>
      column.tasks.some((t) => t.id === taskId)
        ? {
            ...column,
            tasks: column.tasks.map((t) => (t.id === taskId ? fn(t) : t)),
          }
        : column,
    ),
  };
}

export function removeTaskFrom(board: UiBoard, taskId: string): UiBoard {
  return {
    ...board,
    columns: board.columns.map((column) =>
      column.tasks.some((t) => t.id === taskId)
        ? { ...column, tasks: column.tasks.filter((t) => t.id !== taskId) }
        : column,
    ),
  };
}

/**
 * Move a task to `index` of the destination column. `index` is the slot in
 * the destination list AFTER the task has been taken out of it, which is the
 * same meaning the move endpoint gives it.
 */
export function moveTaskIn(
  board: UiBoard,
  taskId: string,
  columnId: string,
  index: number,
): UiBoard {
  const found = findTask(board, taskId);
  const destination = board.columns.find((c) => c.id === columnId);
  if (!found || !destination) return board;

  const moved: UiTask = {
    ...found.task,
    columnId,
    completedAt: destination.isDone
      ? (found.task.completedAt ?? new Date().toISOString())
      : null,
  };

  return {
    ...board,
    columns: board.columns.map((column) => {
      const without = column.tasks.filter((t) => t.id !== taskId);
      if (column.id !== columnId) {
        return without.length === column.tasks.length
          ? column
          : { ...column, tasks: without };
      }
      const at = Math.max(0, Math.min(index, without.length));
      return {
        ...column,
        tasks: [...without.slice(0, at), moved, ...without.slice(at)],
      };
    }),
  };
}

export function appendTaskTo(
  board: UiBoard,
  columnId: string,
  task: UiTask,
): UiBoard {
  return {
    ...board,
    columns: board.columns.map((column) =>
      column.id === columnId
        ? { ...column, tasks: [...column.tasks, task] }
        : column,
    ),
  };
}

/** Count of tasks sitting outside "done" columns (the switcher badge). */
export function countOpenTasks(board: UiBoard): number {
  return board.columns.reduce(
    (sum, column) => sum + (column.isDone ? 0 : column.tasks.length),
    0,
  );
}
