import {
  getCache,
  setCache,
  deleteCacheByPattern,
  CACHE_TTL,
} from "./index";
import { logger } from "@/lib/logger";

function userKey(userId: string): string {
  return `pipeline:user:${userId}`;
}

function clientKey(clientId: string): string {
  return `pipeline:client:${clientId}`;
}

/**
 * Get cached pipeline/tasks for a user.
 */
export async function getCachedPipelineByUser(
  userId: string,
): Promise<any | null> {
  return getCache(userKey(userId));
}

/**
 * Cache pipeline/tasks for a user.
 */
export async function setCachedPipelineByUser(
  userId: string,
  data: any,
): Promise<void> {
  await setCache(userKey(userId), data, CACHE_TTL.PIPELINE);
}

/**
 * Get cached pipeline for a client.
 */
export async function getCachedPipelineByClient(
  clientId: string,
): Promise<any | null> {
  return getCache(clientKey(clientId));
}

/**
 * Cache pipeline for a client.
 */
export async function setCachedPipelineByClient(
  clientId: string,
  data: any,
): Promise<void> {
  await setCache(clientKey(clientId), data, CACHE_TTL.PIPELINE);
}

/**
 * Invalidate all pipeline cache (call when tasks are created/updated/deleted).
 */
export async function invalidatePipelineCache(): Promise<void> {
  try {
    await deleteCacheByPattern("pipeline:*");
  } catch (error) {
    logger.error("Failed to invalidate pipeline cache:", error);
  }
}
