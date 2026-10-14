"use client";

import { useCallback, useMemo, useState, type MutableRefObject } from "react";
import {
  DndContext,
  DragOverlay,
  defaultDropAnimationSideEffects,
  type DropAnimation,
} from "@dnd-kit/core";
import {
  SortableContext,
  horizontalListSortingStrategy,
} from "@dnd-kit/sortable";
import { AddColumn } from "./add-column";
import { BoardColumn, columnSortId } from "./board-column";
import {
  taskMatchesFilters,
  type BoardFilters,
  type UiBoard,
  type UiTask,
} from "./board-types";
import { DeleteColumnDialog } from "./delete-column-dialog";
import { TaskCardOverlay } from "./task-card";
import { useBoardDnd, type LaneItems } from "./use-board-dnd";
import type { BoardActions } from "./use-board";
import { useReducedMotion } from "./use-reduced-motion";

const DROP_ANIMATION: DropAnimation = {
  duration: 180,
  easing: "cubic-bezier(0.2, 0, 0, 1)",
  sideEffects: defaultDropAnimationSideEffects({
    styles: { active: { opacity: "0" } },
  }),
};

interface TaskBoardProps {
  board: UiBoard;
  filters: BoardFilters;
  actions: BoardActions;
  freshKeys: ReadonlySet<string>;
  leavingIds: ReadonlySet<string>;
  dragLockRef: MutableRefObject<boolean>;
  selectedTaskId: string | null;
  highlightId: string | null;
  onAddTask: (columnId: string) => void;
  onOpenTask: (taskId: string) => void;
}

export function TaskBoard({
  board,
  filters,
  actions,
  freshKeys,
  leavingIds,
  dragLockRef,
  selectedTaskId,
  highlightId,
  onAddTask,
  onOpenTask,
}: TaskBoardProps) {
  const reduced = useReducedMotion();
  const [deletingColumnId, setDeletingColumnId] = useState<string | null>(null);
  const readOnly = board.permissions.readOnly || !board.week.isCurrent;
  const canManageColumns = board.permissions.canManageColumns && !readOnly;

  const taskById = useMemo(() => {
    const map = new Map<string, UiTask>();
    for (const column of board.columns) {
      for (const task of column.tasks) map.set(task.id, task);
    }
    return map;
  }, [board]);

  const visibleItems = useMemo<LaneItems>(
    () =>
      Object.fromEntries(
        board.columns.map((column) => [
          column.id,
          column.tasks
            .filter((t) => taskMatchesFilters(t, filters, board.currentUserId))
            .map((t) => t.id),
        ]),
      ),
    [board, filters],
  );

  const dnd = useBoardDnd({
    board,
    visibleItems,
    taskById,
    actions,
    dragLockRef,
    readOnly,
  });

  const handleRename = useCallback(
    (columnId: string, name: string) => actions.updateColumn(columnId, { name }),
    [actions],
  );
  const handleRecolor = useCallback(
    (columnId: string, color: string) => {
      void actions.updateColumn(columnId, { color });
    },
    [actions],
  );
  const handleToggleDone = useCallback(
    (columnId: string, isDone: boolean) => {
      void actions.updateColumn(columnId, { isDone });
    },
    [actions],
  );

  const deletingColumn =
    board.columns.find((c) => c.id === deletingColumnId) ?? null;
  const activeColumn = dnd.dropLaneId
    ? board.columns.find((c) => c.id === dnd.dropLaneId)
    : undefined;

  return (
    <>
      <DndContext
        sensors={dnd.sensors}
        collisionDetection={dnd.collisionDetection}
        accessibility={dnd.accessibility}
        {...dnd.handlers}
      >
        <SortableContext
          items={board.columns.map((c) => columnSortId(c.id))}
          strategy={horizontalListSortingStrategy}
          disabled={!canManageColumns}
        >
          <div className="flex h-full min-h-0 items-stretch gap-2 overflow-x-auto overflow-y-hidden pb-1">
            {board.columns.map((column, index) => (
              <BoardColumn
                key={column.id}
                column={column}
                tasks={(dnd.items[column.id] ?? [])
                  .map((id) => taskById.get(id))
                  .filter((t): t is UiTask => t != null)}
                visibleCount={visibleItems[column.id]?.length ?? 0}
                totalCount={column.tasks.length}
                canManage={canManageColumns}
                readOnly={readOnly}
                weekStart={board.week.start}
                canDelete={board.columns.length > 1}
                isFirst={index === 0}
                isDropTarget={dnd.dropLaneId === column.id}
                selectedTaskId={selectedTaskId}
                highlightId={highlightId}
                freshKeys={freshKeys}
                leavingIds={leavingIds}
                reduced={reduced}
                onAddTask={onAddTask}
                onOpenTask={onOpenTask}
                onRename={handleRename}
                onRecolor={handleRecolor}
                onToggleDone={handleToggleDone}
                onRequestDelete={setDeletingColumnId}
              />
            ))}
            {canManageColumns ? <AddColumn onAdd={actions.addColumn} /> : null}
          </div>
        </SortableContext>

        <DragOverlay dropAnimation={reduced ? null : DROP_ANIMATION}>
          {dnd.activeTask ? (
            <TaskCardOverlay
              task={dnd.activeTask}
              inDoneLane={activeColumn?.isDone ?? false}
              carried={dnd.activeTask.createdWeekStart < board.week.start}
            />
          ) : null}
        </DragOverlay>
      </DndContext>

      <DeleteColumnDialog
        column={deletingColumn}
        columns={board.columns}
        onConfirm={actions.deleteColumn}
        onClose={() => setDeletingColumnId(null)}
      />
    </>
  );
}
