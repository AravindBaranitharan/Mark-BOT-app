import { getCache, setCache, deleteCache, CACHE_TTL } from "./index";
import { logger } from "@/lib/logger";

function key(userId: string): string {
  return `user:sidebar:${userId}`;
}

export async function getCachedSidebarPreferences(
  userId: string,
): Promise<{ itemOrder: Record<string, string[]>; hiddenItems: string[] } | null> {
  return getCache(key(userId));
}

export async function setCachedSidebarPreferences(
  userId: string,
  data: { itemOrder: Record<string, string[]>; hiddenItems: string[] },
): Promise<void> {
  await setCache(key(userId), data, CACHE_TTL.USER_SIDEBAR_PREFERENCES);
}

export async function invalidateSidebarPreferencesCache(
  userId: string,
): Promise<void> {
  try {
    await deleteCache(key(userId));
  } catch (error) {
    logger.error("Failed to invalidate sidebar preferences cache:", error);
  }
}
