import { getCache, setCache, deleteCache, CACHE_TTL } from "./index";

import { logger } from "@/lib/logger";
/**
 * Get cached user by email
 */
export async function getCachedUserByEmail(email: string): Promise<any | null> {
  const cacheKey = `user:email:${email}`;
  return getCache(cacheKey);
}

/**
 * Cache user by email
 */
export async function cacheUserByEmail(email: string, user: any): Promise<void> {
  const cacheKey = `user:email:${email}`;
  await setCache(cacheKey, user, CACHE_TTL.USER_DATA);
}

/**
 * Get cached user teams
 */
export async function getCachedUserTeams(userId: string): Promise<any[] | null> {
  const cacheKey = `user:${userId}:teams`;
  return getCache<any[]>(cacheKey);
}

/**
 * Cache user teams
 */
export async function cacheUserTeams(userId: string, teams: any[]): Promise<void> {
  const cacheKey = `user:${userId}:teams`;
  await setCache(cacheKey, teams, CACHE_TTL.USER_TEAMS);
}

/**
 * Invalidate user cache
 */
export async function invalidateUserCache(userId?: string, email?: string): Promise<void> {
  try {
    if (userId) {
      await deleteCache(`user:${userId}:teams`);
    }
    if (email) {
      await deleteCache(`user:email:${email}`);
    }
  } catch (error) {
    logger.error("Failed to invalidate user cache:", error);
  }
}

