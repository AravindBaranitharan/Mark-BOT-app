"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import {
  closestCenter,
  getFirstCollision,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  rectIntersection,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import type { UiBoard, UiTask } from "./board-types";
import type { BoardActions } from "./use-board";

/** columnId -> ids of the cards currently shown in that column, in order */
export type LaneItems = Record<string, string[]>;

const COLUMN_PREFIX = "col:";
const isColumnId = (id: UniqueIdentifier) => String(id).startsWith(COLUMN_PREFIX);
const stripColumnPrefix = (id: UniqueIdentifier) =>
  String(id).slice(COLUMN_PREFIX.length);

function findLane(items: LaneItems, id: UniqueIdentifier): string | null {
  const key = String(id);
  if (key in items) return key;
  return Object.keys(items).find((lane) => items[lane].includes(key)) ?? null;
}

/**
 * Translate a position in the (possibly filtered) lane the user dropped into
 * to the `index` the move endpoint expects.
 *
 * The endpoint takes a slot in the FULL column order with the moved task
 * already taken out. Hidden (filtered-out) cards still exist, so the visible
 * neighbours are mapped back onto the full list:
 *  - a visible card follows the dropped one: land right before it
 *  - otherwise a visible card precedes it: land right after it
 *  - otherwise (nothing visible in the lane): append to the column
 * With no filter active this reduces to the plain list index.
 */
export function computeFullIndex(
  fullColumnIds: string[],
  visibleLane: string[],
  taskId: string,
): number {
  const full = fullColumnIds.filter((id) => id !== taskId);
  const at = visibleLane.indexOf(taskId);
  const next = at >= 0 ? visibleLane[at + 1] : undefined;
  const prev = at > 0 ? visibleLane[at - 1] : undefined;
  if (next !== undefined) {
    const i = full.indexOf(next);
    if (i >= 0) return i;
  }
  if (prev !== undefined) {
    const i = full.indexOf(prev);
    if (i >= 0) return i + 1;
  }
  return full.length;
}

interface UseBoardDndOptions {
  board: UiBoard;
  /** Cards matching the filters, per column */
  visibleItems: LaneItems;
  taskById: Map<string, UiTask>;
  actions: BoardActions;
  dragLockRef: MutableRefObject<boolean>;
  /** Past week: nothing can be picked up */
  readOnly?: boolean;
}

export function useBoardDnd({
  board,
  visibleItems,
  taskById,
  actions,
  dragLockRef,
  readOnly,
}: UseBoardDndOptions) {
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [activeColumnId, setActiveColumnId] = useState<string | null>(null);
  /** Live preview of where cards sit while a drag is in progress */
  const [dragItems, setDragItems] = useState<LaneItems | null>(null);

  const items = dragItems ?? visibleItems;
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const boardRef = useRef(board);
  boardRef.current = board;
  const taskByIdRef = useRef(taskById);
  taskByIdRef.current = taskById;

  const lastOverId = useRef<UniqueIdentifier | null>(null);
  const recentlyMovedLane = useRef(false);

  useEffect(() => {
    recentlyMovedLane.current = true;
    const frame = requestAnimationFrame(() => {
      recentlyMovedLane.current = false;
    });
    return () => cancelAnimationFrame(frame);
  }, [dragItems]);

  // Mouse (6px threshold so a click still opens the card), touch (press and
  // hold, so scrolling still works) and keyboard (Space lifts, Enter is left
  // free for "open").
  const mouse = useSensor(MouseSensor, {
    activationConstraint: { distance: 6 },
  });
  const touch = useSensor(TouchSensor, {
    activationConstraint: { delay: 200, tolerance: 8 },
  });
  const keyboard = useSensor(KeyboardSensor, {
    coordinateGetter: sortableKeyboardCoordinates,
    keyboardCodes: {
      start: ["Space"],
      cancel: ["Escape"],
      end: ["Space"],
    },
  });
  // No sensors at all in a read-only week: nothing can start a drag
  const sensors = useSensors(...(readOnly ? [] : [mouse, touch, keyboard]));

  const collisionDetection: CollisionDetection = useCallback((args) => {
    if (args.active.data.current?.type === "column") {
      return closestCenter({
        ...args,
        droppableContainers: args.droppableContainers.filter(
          (c) => c.data.current?.type === "column",
        ),
      });
    }

    const containers = args.droppableContainers.filter(
      (c) => c.data.current?.type !== "column",
    );
    const scoped = { ...args, droppableContainers: containers };
    const pointerHits = pointerWithin(scoped);
    const hits = pointerHits.length > 0 ? pointerHits : rectIntersection(scoped);
    let overId = getFirstCollision(hits, "id");

    if (overId != null) {
      const lanes = itemsRef.current;
      if (String(overId) in lanes) {
        // Over a lane's empty space: snap to its nearest card, if any
        const laneIds = lanes[String(overId)];
        if (laneIds.length > 0) {
          const nearest = closestCenter({
            ...scoped,
            droppableContainers: containers.filter(
              (c) => c.id !== overId && laneIds.includes(String(c.id)),
            ),
          })[0]?.id;
          if (nearest != null) overId = nearest;
        }
      }
      lastOverId.current = overId;
      return [{ id: overId }];
    }

    // Right after a card changed lanes the layout is mid-shift: keep the
    // dragged card as the target to avoid flicker between lanes
    if (recentlyMovedLane.current) lastOverId.current = args.active.id;
    return lastOverId.current != null ? [{ id: lastOverId.current }] : [];
  }, []);

  const reset = useCallback(() => {
    setActiveTaskId(null);
    setActiveColumnId(null);
    setDragItems(null);
    lastOverId.current = null;
    dragLockRef.current = false;
  }, [dragLockRef]);

  const onDragStart = useCallback(
    ({ active }: DragStartEvent) => {
      dragLockRef.current = true;
      if (active.data.current?.type === "column") {
        setActiveColumnId(stripColumnPrefix(active.id));
      } else {
        setActiveTaskId(String(active.id));
        setDragItems(
          Object.fromEntries(
            Object.entries(visibleItems).map(([lane, ids]) => [lane, [...ids]]),
          ),
        );
      }
    },
    [dragLockRef, visibleItems],
  );

  const onDragOver = useCallback(({ active, over }: DragOverEvent) => {
    if (!over || active.data.current?.type === "column") return;
    const overId = String(over.id);
    const activeId = String(active.id);

    setDragItems((prev) => {
      if (!prev) return prev;
      const from = findLane(prev, activeId);
      const to = findLane(prev, overId);
      if (!from || !to || from === to) return prev;

      const target = prev[to];
      let index: number;
      if (overId in prev) {
        index = target.length;
      } else {
        const translated = active.rect.current.translated;
        const below =
          translated != null &&
          translated.top > over.rect.top + over.rect.height / 2;
        index = target.indexOf(overId) + (below ? 1 : 0);
      }
      return {
        ...prev,
        [from]: prev[from].filter((id) => id !== activeId),
        [to]: [...target.slice(0, index), activeId, ...target.slice(index)],
      };
    });
  }, []);

  const onDragEnd = useCallback(
    ({ active, over }: DragEndEvent) => {
      const currentBoard = boardRef.current;

      if (active.data.current?.type === "column") {
        reset();
        if (!over || !isColumnId(over.id)) return;
        const ids = currentBoard.columns.map((c) => c.id);
        const from = ids.indexOf(stripColumnPrefix(active.id));
        const to = ids.indexOf(stripColumnPrefix(over.id));
        if (from < 0 || to < 0 || from === to) return;
        void actions.reorderColumns(arrayMove(ids, from, to));
        return;
      }

      const taskId = String(active.id);
      let lanes = itemsRef.current;
      if (over) {
        const overId = String(over.id);
        const lane = findLane(lanes, taskId);
        // Same-lane reorder is applied here; cross-lane moves already
        // happened in onDragOver
        if (lane && lane === findLane(lanes, overId) && overId !== taskId && !(overId in lanes)) {
          const oldIndex = lanes[lane].indexOf(taskId);
          const newIndex = lanes[lane].indexOf(overId);
          if (oldIndex !== newIndex) {
            lanes = { ...lanes, [lane]: arrayMove(lanes[lane], oldIndex, newIndex) };
          }
        }
      }

      const targetColumnId = findLane(lanes, taskId);
      const source = currentBoard.columns.find((c) =>
        c.tasks.some((t) => t.id === taskId),
      );
      const target = currentBoard.columns.find((c) => c.id === targetColumnId);
      reset();
      if (!over || !source || !target || !targetColumnId) return;

      const index = computeFullIndex(
        target.tasks.map((t) => t.id),
        lanes[targetColumnId],
        taskId,
      );
      const currentIndex = source.tasks.findIndex((t) => t.id === taskId);
      if (source.id === target.id && index === currentIndex) return;

      void actions.moveTask(taskId, target.id, index);
    },
    [actions, reset],
  );

  // ---- screen reader announcements -------------------------------------

  const describe = useCallback((id: UniqueIdentifier): string => {
    if (isColumnId(id)) {
      const column = boardRef.current.columns.find(
        (c) => c.id === stripColumnPrefix(id),
      );
      return `column ${column?.name ?? ""}`.trim();
    }
    return `task "${taskByIdRef.current.get(String(id))?.title ?? "Untitled"}"`;
  }, []);

  const where = useCallback((id: UniqueIdentifier): string => {
    const lanes = itemsRef.current;
    const lane = findLane(lanes, id);
    const column = boardRef.current.columns.find((c) => c.id === lane);
    if (!lane || !column) return "";
    const index = lanes[lane].indexOf(String(id));
    return index >= 0
      ? `${column.name}, position ${index + 1} of ${lanes[lane].length}`
      : `${column.name}, at the end`;
  }, []);

  const accessibility = useMemo(() => {
    const announcements: Announcements = {
      onDragStart({ active }) {
        return isColumnId(active.id)
          ? `Picked up ${describe(active.id)}. Use the left and right arrow keys to move it.`
          : `Picked up ${describe(active.id)} from ${where(active.id)}.`;
      },
      onDragOver({ active, over }) {
        if (!over) return `${describe(active.id)} is not over a column.`;
        if (isColumnId(active.id)) {
          const ids = boardRef.current.columns.map((c) => c.id);
          const index = ids.indexOf(stripColumnPrefix(over.id));
          return `${describe(active.id)} is over position ${index + 1} of ${ids.length}.`;
        }
        return `${describe(active.id)} is over ${where(over.id)}.`;
      },
      onDragEnd({ active, over }) {
        if (!over) return `${describe(active.id)} was dropped.`;
        if (isColumnId(active.id)) {
          const ids = boardRef.current.columns.map((c) => c.id);
          const index = ids.indexOf(stripColumnPrefix(over.id));
          return `${describe(active.id)} was moved to position ${index + 1} of ${ids.length}.`;
        }
        return `${describe(active.id)} was dropped in ${where(active.id)}.`;
      },
      onDragCancel({ active }) {
        return `Dragging cancelled. ${describe(active.id)} was not moved.`;
      },
    };
    return {
      announcements,
      screenReaderInstructions: {
        draggable:
          "To pick up an item, press the space bar. Use the arrow keys to move it between columns and positions, press space again to drop it, or press escape to cancel. On a task card, press Enter to open it instead.",
      },
    };
  }, [describe, where]);

  const activeTask = activeTaskId ? (taskById.get(activeTaskId) ?? null) : null;
  const activeLaneId = activeTaskId ? findLane(items, activeTaskId) : null;

  return {
    sensors,
    collisionDetection,
    accessibility,
    items,
    activeTask,
    activeColumnId,
    /** Column the dragged card currently hovers (lane highlight) */
    dropLaneId: activeLaneId,
    handlers: {
      onDragStart,
      onDragOver,
      onDragEnd,
      onDragCancel: reset,
    },
  };
}
