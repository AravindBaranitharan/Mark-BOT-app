import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { currentWeekStart, isPastWeek } from "@/lib/board/weeks";

/** Shown when someone tries to change a finished task from a past week. */
export const LOCKED_TASK_MESSAGE =
  "This task is from a past week and can't be changed";

/**
 * A finished task from a past week is read-only (comments are still allowed).
 * Open tasks are never locked: they belong to the current week.
 */
export function isTaskLocked(task: {
  weekStart: Date;
  column: { isDone: boolean };
}): boolean {
  return task.column.isDone && isPastWeek(task.weekStart);
}

/**
 * Carry a client's unfinished tasks into the current week.
 *
 * Every task sits in exactly one week. When a new week starts, anything that
 * is not in a "done" column moves forward to it, and keeps moving each week
 * until it is finished. Finished tasks stay in the week they were finished, so
 * a past week reads as "what got done that week".
 *
 * Runs when a client's current-week board is opened, so no scheduled job is
 * needed. It is idempotent and safe to run concurrently. Raw SQL is used so
 * the move does not bump each task's `updatedAt`. The caller has already
 * checked access to `clientId`.
 */
export async function rollOverOpenTasks(clientId: string): Promise<number> {
  const thisWeek = currentWeekStart();
  return prisma.$executeRaw(Prisma.sql`
    UPDATE "board_tasks"
    SET "weekStart" = ${thisWeek}::date
    WHERE "clientId" = ${clientId}
      AND "weekStart" < ${thisWeek}::date
      AND "columnId" IN (
        SELECT "id" FROM "board_columns"
        WHERE "clientId" = ${clientId} AND "isDone" = false
      )
  `);
}
