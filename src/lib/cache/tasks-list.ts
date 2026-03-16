import {
  getCache,
  setCache,
  deleteCacheByPattern,
  CACHE_TTL,
} from "./index";
import { logger } from "@/lib/logger";

function key(assigneeId?: string, projectId?: string): string {
  const a = assigneeId ?? "all";
  const p = projectId ?? "all";
  return `tasks:list:${a}:${p}`;
}

export async function getCachedTasksList(
  assigneeId?: string,
  projectId?: string,
): Promise<any[] | null> {
  return getCache<any[]>(key(assigneeId, projectId));
}

export async function setCachedTasksList(
  tasks: any[],
  assigneeId?: string,
  projectId?: string,
): Promise<void> {
  await setCache(key(assigneeId, projectId), tasks, CACHE_TTL.TASKS_LIST);
}

export async function invalidateTasksListCache(): Promise<void> {
  try {
    await deleteCacheByPattern("tasks:list:*");
  } catch (error) {
    logger.error("Failed to invalidate tasks list cache:", error);
  }
}
