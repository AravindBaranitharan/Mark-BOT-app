/**
 * Editor workload table of the PM / team-head content dashboard (pure: no database).
 *
 * For each editor: reels assigned to them that are not finished (the "editor queue"
 * statuses, same rule as My Work), their open Tasks-board cards, how many are due this week
 * or overdue, and how long the oldest open item has been waiting.
 */
import { isInEditorQueue } from "../reel-editor/rules";
import { reelIdFromEditKey } from "../board/status-sync";
import { weekEnd, weekStartOf } from "../board/weeks";

const DAY_MS = 86_400_000;
const IST_OFFSET_MS = 330 * 60_000;

export interface EditorInput {
  id: string;
  name: string;
}

export interface EditorReelInput {
  id: string;
  videoEditorId: string | null;
  videoStatus: string | null;
  createdAt: Date | string;
  clientId: string | null;
  clientName?: string | null;
  label?: string | null;
}

export interface EditorTaskInput {
  id: string;
  assigneeId: string | null;
  autoKey: string | null;
  dueDate: Date | string | null;
  createdAt: Date | string;
  title?: string | null;
  clientId?: string | null;
  clientName?: string | null;
}

export interface OldestOpenItem {
  kind: "reel" | "task";
  id: string;
  label: string;
  clientName: string | null;
  ageDays: number;
}

export interface EditorWorkloadRow {
  editorId: string;
  name: string;
  /** Assigned reels not finished (not started, in editing, in QC) */
  reelsOpen: number;
  reelsByStatus: { not_started: number; in_editing: number; in_qc: number };
  /** Open Tasks-board cards of any kind */
  tasksOpen: number;
  /** Open auto "Edit: ..." cards (one per reel being edited) */
  editTasksOpen: number;
  /** Open cards with a due date inside the current Monday to Sunday week (India time), not yet overdue */
  tasksDueThisWeek: number;
  /** Open cards due before today (India time) */
  tasksOverdue: number;
  oldestOpen: OldestOpenItem | null;
}

export interface EditorWorkload {
  editors: EditorWorkloadRow[];
  /** Unfinished reels nobody is assigned to edit */
  unassignedReels: number;
}

const toTime = (d: Date | string | null | undefined): number | null => {
  if (!d) return null;
  const t = (d instanceof Date ? d : new Date(d)).getTime();
  return Number.isNaN(t) ? null : t;
};

/** UTC midnight of the India-time calendar day containing `moment`. */
function istDayStart(moment: Date): number {
  const ist = new Date(moment.getTime() + IST_OFFSET_MS);
  return Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate());
}

/** The India-time calendar day (as UTC midnight) a due date falls on. */
function dueDay(due: Date | string): number | null {
  const t = toTime(due);
  return t === null ? null : istDayStart(new Date(t));
}

const ageDays = (createdAt: number, now: Date) =>
  Math.max(0, Math.floor((now.getTime() - createdAt) / DAY_MS));

export function buildEditorWorkload(input: {
  editors: readonly EditorInput[];
  reels: readonly EditorReelInput[];
  /** Open (not done) board cards; extra assignees are ignored */
  tasks: readonly EditorTaskInput[];
  now?: Date;
}): EditorWorkload {
  const now = input.now ?? new Date();
  const today = istDayStart(now);
  const thisWeekStart = weekStartOf(now).getTime();
  const thisWeekEnd = weekEnd(weekStartOf(now)).getTime();

  const rows = new Map<string, EditorWorkloadRow>();
  const oldest = new Map<string, { time: number; item: OldestOpenItem }>();
  for (const editor of input.editors) {
    rows.set(editor.id, {
      editorId: editor.id,
      name: editor.name,
      reelsOpen: 0,
      reelsByStatus: { not_started: 0, in_editing: 0, in_qc: 0 },
      tasksOpen: 0,
      editTasksOpen: 0,
      tasksDueThisWeek: 0,
      tasksOverdue: 0,
      oldestOpen: null,
    });
  }

  const noteOldest = (editorId: string, time: number | null, item: Omit<OldestOpenItem, "ageDays">) => {
    if (time === null) return;
    const current = oldest.get(editorId);
    if (current && current.time <= time) return;
    oldest.set(editorId, { time, item: { ...item, ageDays: ageDays(time, now) } });
  };

  let unassignedReels = 0;
  for (const reel of input.reels) {
    if (!isInEditorQueue(reel.videoStatus)) continue;
    if (!reel.videoEditorId) {
      unassignedReels++;
      continue;
    }
    const row = rows.get(reel.videoEditorId);
    if (!row) continue;
    row.reelsOpen++;
    const status = (reel.videoStatus ?? "").toLowerCase() as keyof EditorWorkloadRow["reelsByStatus"];
    row.reelsByStatus[status]++;
    noteOldest(reel.videoEditorId, toTime(reel.createdAt), {
      kind: "reel",
      id: reel.id,
      label: reel.label?.trim() || "Untitled reel",
      clientName: reel.clientName ?? null,
    });
  }

  for (const task of input.tasks) {
    if (!task.assigneeId) continue;
    const row = rows.get(task.assigneeId);
    if (!row) continue;
    row.tasksOpen++;
    if (reelIdFromEditKey(task.autoKey)) row.editTasksOpen++;

    const due = task.dueDate ? dueDay(task.dueDate) : null;
    if (due !== null) {
      if (due < today) row.tasksOverdue++;
      else if (due >= thisWeekStart && due <= thisWeekEnd) row.tasksDueThisWeek++;
    }
    noteOldest(task.assigneeId, toTime(task.createdAt), {
      kind: "task",
      id: task.id,
      label: task.title?.trim() || "Untitled task",
      clientName: task.clientName ?? null,
    });
  }

  for (const [editorId, entry] of oldest) {
    const row = rows.get(editorId);
    if (row) row.oldestOpen = entry.item;
  }

  // Most loaded first: overdue work, then everything open, then name
  const editors = [...rows.values()].sort(
    (a, b) =>
      b.tasksOverdue - a.tasksOverdue ||
      b.reelsOpen + b.tasksOpen - (a.reelsOpen + a.tasksOpen) ||
      a.name.localeCompare(b.name),
  );
  return { editors, unassignedReels };
}
