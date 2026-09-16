import { getRedisClient } from "@/lib/pubsub";
import { auth } from "@/lib/auth/config";
import { headers } from "next/headers";
import { jwtVerify } from "jose";
import { getAuthSecretBytes } from "@/lib/auth/jwt-secret";

import { logger } from "@/lib/logger";
/**
 * Cache utility functions.
 * All Redis connections (cache, pub/sub) go through @/lib/pubsub, which handles
 * REDIS_URL, REDIS_PASSWORD, and REDIS_TLS so NOAUTH and TLS errors are fixed in one place.
 *
 * Multi-tenant note: every cache key is automatically prefixed with the current
 * user's organizationId (`t:{orgId}:…`) so that one tenant's cached data can
 * never be served to another. SUPER_ADMIN and unauthenticated contexts share a
 * `t:_global:` namespace.
 */

/**
 * Decode the mobile app's Bearer JWT to recover tenant scope when there is no
 * NextAuth cookie session. Mirrors resolveMobileScope() in
 * @/lib/db/tenant-extension.ts (ARCH-01) — mobile requests never establish a
 * NextAuth session, so this is the only way to scope their cache keys.
 *
 * Fails closed: any missing/invalid/pre-fix token resolves to a dedicated
 * "no tenant" namespace, never to the shared t:_global: one.
 */
async function resolveMobileTenantPrefix(): Promise<string | null> {
  let authHeader: string | null;
  try {
    const headerList = await headers();
    authHeader = headerList.get("authorization");
  } catch {
    return null;
  }

  if (!authHeader?.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7);
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, getAuthSecretBytes());
    if (payload.isSuperAdmin === true) return "t:_global:";
    const organizationId = payload.organizationId;
    if (typeof organizationId !== "string" || !organizationId) {
      return "t:__no_tenant__:";
    }
    return `t:${organizationId}:`;
  } catch (err) {
    logger.error("[cache] mobile JWT verification failed", err);
    return "t:__no_tenant__:";
  }
}

async function resolveTenantPrefix(): Promise<string> {
  try {
    const session = await auth();
    if (session?.user) {
      if (session.user.isSuperAdmin || !session.user.organizationId) {
        return "t:_global:";
      }
      return `t:${session.user.organizationId}:`;
    }
  } catch {
    // `auth()` can throw when called outside a request scope — fall through
    // to the mobile Bearer JWT check below.
  }

  // No NextAuth cookie session — this is either the mobile app (Bearer JWT)
  // or a background/non-request context with no auth at all.
  const mobilePrefix = await resolveMobileTenantPrefix();
  return mobilePrefix ?? "t:_global:";
}

export const CACHE_TTL = {
  DASHBOARD_STATS: 120, // 2 minutes
  CLIENT_LIST: 300, // 5 minutes
  TEAM_LIST: 600, // 10 minutes
  SHOOTS_CALENDAR: 300, // 5 minutes
  ACTIVITY_LOGS: 60, // 1 minute
  USER_DATA: 3600, // 1 hour
  USER_TEAMS: 1800, // 30 minutes
  // New TTLs from Redis caching plan
  DEADLINES_LIST: 120, // 2 min
  ATTENDANCE_MONTH: 60, // 1 min
  ATTENDANCE_STATS: 60, // 1 min
  REELS_LIST: 120, // 2 min
  NOTIFICATIONS: 30, // 30 sec
  TEAM_BY_ID: 300, // 5 min
  CLIENT_BY_ID: 120, // 2 min
  MANAGER_CLIENTS: 120, // 2 min
  DESIGNER_CLIENTS: 120, // 2 min
  POSTING_COUNTER: 60, // 1 min
  LEAVE_REQUESTS: 120, // 2 min
  STAFF_LIST: 60, // 1 min – short TTL; invalidated on every staff mutation
  PIPELINE: 60, // 1 min; invalidated when tasks change
  CALENDAR_EVENTS: 120, // 2 min; invalidated when events change
  TOPICS_BY_SHOOT: 120, // 2 min; invalidated when topics change
  TASKS_LIST: 60, // 1 min; invalidated when tasks change
  POSTING_RECORDS_LIST: 60, // 1 min; invalidated when posting records change
  SHOOT_BY_ID: 120, // 2 min; invalidated when shoot or stages change
  USER_SIDEBAR_PREFERENCES: 3600, // 1 hour; invalidated on update/reset
  CLIENT_ACCOUNTS: 120, // 2 min; invalidated when account created/reset
  ASSETS_LIST: 60, // 1 min; invalidated when assets change
} as const;

/** Max time to wait for Redis get before falling through (avoids blocking all APIs when Redis is slow). */
const CACHE_GET_TIMEOUT_MS = 1500;

/**
 * Get cached value. Returns null on error or if Redis takes longer than CACHE_GET_TIMEOUT_MS.
 */
export async function getCache<T>(key: string): Promise<T | null> {
  if (!isCacheAvailable()) return null;
  try {
    const redis = getRedisClient();
    const prefix = await resolveTenantPrefix();
    const fullKey = prefix + key;
    const cached = await Promise.race([
      redis.get(fullKey),
      new Promise<string | null>((_, reject) =>
        setTimeout(() => reject(new Error("Cache get timeout")), CACHE_GET_TIMEOUT_MS),
      ),
    ]);
    if (cached) {
      return JSON.parse(cached) as T;
    }
    return null;
  } catch (error) {
    if ((error as Error)?.message !== "Cache get timeout") {
      logger.error(`Cache get error for key ${key}:`, error);
    }
    return null;
  }
}

/**
 * Set cached value with TTL. Non-blocking: do not await in hot path if possible.
 */
export async function setCache(
  key: string,
  value: any,
  ttl: number = 300,
): Promise<void> {
  if (!isCacheAvailable()) return;
  try {
    const redis = getRedisClient();
    const prefix = await resolveTenantPrefix();
    const fullKey = prefix + key;
    await Promise.race([
      redis.setex(fullKey, ttl, JSON.stringify(value)),
      new Promise<void>((_, reject) =>
        setTimeout(() => reject(new Error("Cache set timeout")), 2000),
      ),
    ]);
  } catch (error) {
    if ((error as Error)?.message !== "Cache set timeout") {
      logger.error(`Cache set error for key ${key}:`, error);
    }
    // Don't throw - allow app to continue without cache
  }
}

/**
 * Delete cached value
 */
export async function deleteCache(key: string): Promise<void> {
  if (!isCacheAvailable()) return;
  try {
    const redis = getRedisClient();
    const prefix = await resolveTenantPrefix();
    await redis.del(prefix + key);
  } catch (error) {
    logger.error(`Cache delete error for key ${key}:`, error);
  }
}

/**
 * Delete multiple cached values by pattern
 */
export async function deleteCacheByPattern(pattern: string): Promise<void> {
  if (!isCacheAvailable()) return;
  try {
    const redis = getRedisClient();
    const prefix = await resolveTenantPrefix();
    const fullPattern = prefix + pattern;
    const keys = await redis.keys(fullPattern);
    if (keys.length > 0) {
      await redis.del(...keys);
    }
  } catch (error) {
    logger.error(`Cache delete pattern error for ${pattern}:`, error);
  }
}

/**
 * Check if Redis is available
 */
export function isCacheAvailable(): boolean {
  return !!process.env.REDIS_URL;
}
