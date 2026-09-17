import {
  getCache,
  setCache,
  deleteCacheByPattern,
  CACHE_TTL,
} from "./index";
import { logger } from "@/lib/logger";

function key(assigneeId?: string, projectId?: string, limit?: number): string {
  const a = assigneeId ?? "all";
  const p = projectId ?? "all";
  const l = limit ?? "default";
  return `tasks:list:${a}:${p}:${l}`;
}

export async function getCachedTasksList(
  assigneeId?: string,
  projectId?: string,
  limit?: number,
): Promise<{ data: any[]; total: number } | null> {
  return getCache<{ data: any[]; total: number }>(key(assigneeId, projectId, limit));
}

export async function setCachedTasksList(
  tasks: { data: any[]; total: number },
  assigneeId?: string,
  projectId?: string,
  limit?: number,
): Promise<void> {
  await setCache(key(assigneeId, projectId, limit), tasks, CACHE_TTL.TASKS_LIST);
}

export async function invalidateTasksListCache(): Promise<void> {
  try {
    await deleteCacheByPattern("tasks:list:*");
  } catch (error) {
    logger.error("Failed to invalidate tasks list cache:", error);
  }
}
