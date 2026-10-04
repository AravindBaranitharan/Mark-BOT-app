import type {
  BoardColumnDTO,
  BoardCommentDTO,
  BoardShootRef,
  BoardTaskDTO,
  BoardUser,
} from "@/lib/board/types";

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
} as const;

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
