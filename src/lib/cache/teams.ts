import { getCache, setCache, deleteCache, CACHE_TTL } from "./index";

import { logger } from "@/lib/logger";
/**
 * Get cached team list
 */
export async function getCachedTeams(
  activeOnly: boolean = true,
): Promise<any[] | null> {
  const cacheKey = activeOnly ? "teams:list:active" : "teams:list:all";
  return getCache<any[]>(cacheKey);
}

/**
 * Cache team list
 */
export async function cacheTeams(
  teams: any[],
  activeOnly: boolean = true,
): Promise<void> {
  const cacheKey = activeOnly ? "teams:list:active" : "teams:list:all";
  await setCache(cacheKey, teams, CACHE_TTL.TEAM_LIST);
}

const teamByIdKey = (id: string) => `teams:byid:${id}`;

/**
 * Get cached team by ID
 */
export async function getCachedTeam(teamId: string): Promise<any | null> {
  return getCache<any>(teamByIdKey(teamId));
}

/**
 * Cache team by ID
 */
export async function cacheTeam(teamId: string, data: any): Promise<void> {
  await setCache(teamByIdKey(teamId), data, CACHE_TTL.TEAM_BY_ID);
}

/**
 * Invalidate team cache (list and optionally single team by ID)
 */
export async function invalidateTeamCache(teamId?: string): Promise<void> {
  try {
    if (teamId) {
      await deleteCache(teamByIdKey(teamId));
    }
    await deleteCache("teams:list:active");
    await deleteCache("teams:list:all");
  } catch (error) {
    logger.error("Failed to invalidate team cache:", error);
  }
}
