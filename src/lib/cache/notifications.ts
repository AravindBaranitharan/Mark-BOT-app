import { getCache, setCache, deleteCache, CACHE_TTL } from "./index";

import { logger } from "@/lib/logger";
const key = (userId: string) => `notifications:user:${userId}`;

/**
 * Get cached notifications for user (take 50, same as API)
 */
export async function getCachedNotifications(
  userId: string,
): Promise<any[] | null> {
  return getCache<any[]>(key(userId));
}

/**
 * Cache notifications for user
 */
export async function cacheNotifications(
  userId: string,
  data: any[],
): Promise<void> {
  await setCache(key(userId), data, CACHE_TTL.NOTIFICATIONS);
}

/**
 * Invalidate notifications cache for a user (on create, read-all, or single read)
 */
export async function invalidateNotificationsCache(
  userId: string,
): Promise<void> {
  try {
    await deleteCache(key(userId));
  } catch (error) {
    logger.error("Failed to invalidate notifications cache:", error);
  }
}
