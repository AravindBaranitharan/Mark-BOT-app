import type {
  BoardColumnDTO,
  BoardCommentDTO,
  BoardReelRef,
  BoardShootRef,
  BoardTaskDTO,
  BoardTopicRef,
  BoardUser,
} from "@/lib/board/types";
import { isPastWeek, weekKey, weekStartOf } from "@/lib/board/weeks";

/** Prisma `include`/`select` that yields everything serializeTask needs. */
export const boardTaskInclude = {
  assignee: {
    select: { id: true, name: true, email: true, avatar: true, role: true },
  },
  creator: { select: { id: true, name: true } },
  _count: { select: { comments: true } },
  shoots: {
    select: { id: true, title: true, date: true, status: true },
    orderBy: { date: "desc" },
  },
  reels: {
    select: {
      id: true,
      topics: true,
      topic: { select: { name: true } },
      videoStatus: true,
      shootDate: true,
    },
    orderBy: { createdAt: "desc" },
  },
  topics: {
    select: { id: true, name: true, month: true, status: true },
    orderBy: { month: "desc" },
  },
  // Needed to tell whether a past-week task is finished (and so read-only)
  column: { select: { isDone: true } },
} as const;

type ReelRow = {
  id: string;
  topics: string | null;
  topic: { name: string } | null;
  videoStatus: string | null;
  shootDate: Date | null;
};

export const boardReelSelect = {
  id: true,
  topics: true,
  topic: { select: { name: true } },
  videoStatus: true,
  shootDate: true,
} as const;

export function serializeReel(r: ReelRow): BoardReelRef {
  return {
    id: r.id,
    title: r.topic?.name || r.topics || "Untitled reel",
    status: r.videoStatus,
    shootDate: r.shootDate ? r.shootDate.toISOString() : null,
  };
}

type TopicRow = { id: string; name: string; month: string; status: string };

export const boardTopicSelect = {
  id: true,
  name: true,
  month: true,
  status: true,
} as const;

export function serializeTopic(t: TopicRow): BoardTopicRef {
  return { id: t.id, title: t.name, month: t.month, status: t.status };
}

type ShootRow = { id: string; title: string; date: Date; status: string };

export const boardShootSelect = {
  id: true,
  title: true,
  date: true,
  status: true,
} as const;

export function serializeShoot(s: ShootRow): BoardShootRef {
  return {
    id: s.id,
    title: s.title,
    date: s.date.toISOString(),
    status: s.status,
  };
}

type TaskRow = {
  id: string;
  title: string;
  description: string | null;
  priority: string;
  dueDate: Date | null;
  position: number;
  completedAt: Date | null;
  columnId: string;
  clientId: string;
  createdAt: Date;
  updatedAt: Date;
  assignee: {
    id: string;
    name: string | null;
    email: string;
    avatar: string | null;
    role: string;
  } | null;
  creator: { id: string; name: string | null } | null;
  _count?: { comments: number };
  shoots?: ShootRow[];
  reels?: ReelRow[];
  topics?: TopicRow[];
  weekStart: Date;
  column?: { isDone: boolean } | null;
};

export function toBoardUser(u: {
  id: string;
  name: string | null;
  email: string;
  avatar: string | null;
  role: string;
}): BoardUser {
  return {
    id: u.id,
    name: u.name || u.email,
    email: u.email,
    avatar: u.avatar,
    role: u.role,
  };
}

export function serializeTask(t: TaskRow): BoardTaskDTO {
  return {
    id: t.id,
    title: t.title,
    description: t.description,
    priority: t.priority as BoardTaskDTO["priority"],
    dueDate: t.dueDate ? t.dueDate.toISOString() : null,
    position: t.position,
    completedAt: t.completedAt ? t.completedAt.toISOString() : null,
    columnId: t.columnId,
    clientId: t.clientId,
    assignee: t.assignee ? toBoardUser(t.assignee) : null,
    creator: t.creator
      ? { id: t.creator.id, name: t.creator.name || "Unknown" }
      : null,
    shoots: (t.shoots ?? []).map(serializeShoot),
    reels: (t.reels ?? []).map(serializeReel),
    // Newest month first; same-month topics by title so the order is stable between fetches
    topics: (t.topics ?? [])
      .map(serializeTopic)
      .sort((a, b) => b.month.localeCompare(a.month) || a.title.localeCompare(b.title)),
    weekStart: weekKey(t.weekStart),
    createdWeekStart: weekKey(weekStartOf(t.createdAt)),
    locked: Boolean(t.column?.isDone) && isPastWeek(t.weekStart),
    commentCount: t._count?.comments ?? 0,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
  };
}

export const boardCommentInclude = {
  author: {
    select: { id: true, name: true, email: true, avatar: true, role: true },
  },
} as const;

export function serializeComment(c: {
  id: string;
  taskId: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
  author: {
    id: string;
    name: string | null;
    email: string;
    avatar: string | null;
    role: string;
  } | null;
}): BoardCommentDTO {
  return {
    id: c.id,
    taskId: c.taskId,
    body: c.body,
    author: c.author ? toBoardUser(c.author) : null,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
    // updatedAt is bumped on edit; allow a second of slack for the create write
    edited: c.updatedAt.getTime() - c.createdAt.getTime() > 1000,
  };
}

export function serializeColumn(
  c: {
    id: string;
    name: string;
    color: string | null;
    position: number;
    isDone: boolean;
  },
  tasks: BoardTaskDTO[] = [],
): BoardColumnDTO {
  return {
    id: c.id,
    name: c.name,
    color: c.color,
    position: c.position,
    isDone: c.isDone,
    tasks,
  };
}
