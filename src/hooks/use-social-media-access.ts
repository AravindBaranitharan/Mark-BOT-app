import { useState, useEffect, useRef } from "react";
import { logger } from "@/lib/logger";
import { useSession } from "next-auth/react";
import { UserRole } from "@prisma/client";

// Cache to prevent duplicate API calls across multiple hook instances
const accessCache = new Map<string, { hasAccess: boolean; timestamp: number }>();
const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes cache
const pendingRequests = new Map<string, Promise<boolean>>();

/**
 * Hook to check if the current user has access to social media posting actions
 * Returns true if user is:
 * - A Director or Project Manager (can do everything)
 * - A member of the social-media-marketing team
 * 
 * Uses caching to prevent duplicate API calls when multiple components use this hook
 */
export function useSocialMediaAccess() {
  const { data: session } = useSession();
  const [hasAccess, setHasAccess] = useState(false);
  const [loading, setLoading] = useState(true);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const checkAccess = async () => {
      if (!session?.user?.id) {
        setHasAccess(false);
        setLoading(false);
        return;
      }

      const userRole = session.user.role as UserRole;
      const userId = session.user.id;
      
      // Directors and Project Managers have full access - no API call needed
      if (userRole === UserRole.DIRECTOR || userRole === UserRole.PROJECT_MANAGER) {
        setHasAccess(true);
        setLoading(false);
        return;
      }

      // Check cache first
      const cached = accessCache.get(userId);
      if (cached && Date.now() - cached.timestamp < CACHE_DURATION) {
        setHasAccess(cached.hasAccess);
        setLoading(false);
        return;
      }

      // Check if there's already a pending request for this user
      const pendingRequest = pendingRequests.get(userId);
      if (pendingRequest) {
        try {
          const result = await pendingRequest;
          setHasAccess(result);
          setLoading(false);
          return;
        } catch (error) {
          // Fall through to make a new request
        }
      }

      // Create abort controller for cleanup
      abortControllerRef.current = new AbortController();
      const signal = abortControllerRef.current.signal;

      // Create new request promise
      const requestPromise = (async () => {
        try {
          const response = await fetch(`/api/teams`, {
            signal,
          });
          
          if (signal.aborted) {
            return false;
          }

          if (response.ok) {
            const result = await response.json();
            if (result.success && result.data) {
              const teams = result.data;
              const isSocialMediaManager = teams.some((team: any) => {
                const typeMatch = team.description?.match(/\[TYPE:(.+?)\]/);
                const teamTypeId = typeMatch ? typeMatch[1] : null;
                return teamTypeId === "social-media-marketing";
              });
              
              // Cache the result
              accessCache.set(userId, {
                hasAccess: isSocialMediaManager,
                timestamp: Date.now(),
              });
              
              return isSocialMediaManager;
            }
          }
          return false;
        } catch (error) {
          if (error instanceof Error && error.name === 'AbortError') {
            return false;
          }
          logger.error("Failed to check social media access:", error);
          return false;
        } finally {
          pendingRequests.delete(userId);
        }
      })();

      pendingRequests.set(userId, requestPromise);

      try {
        const result = await requestPromise;
        if (!signal.aborted) {
          setHasAccess(result);
        }
      } catch (error) {
        if (!signal.aborted) {
          setHasAccess(false);
        }
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    };

    checkAccess();

    // Cleanup: abort request if component unmounts
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [session?.user?.id, session?.user?.role]);

  return { hasAccess, loading };
}
