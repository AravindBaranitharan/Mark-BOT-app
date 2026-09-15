import { Ratelimit } from "@upstash/ratelimit";
import { getRedisClient, isRedisAvailable } from "@/lib/pubsub";
import { createIoredisRatelimitAdapter } from "./ioredis-adapter";
import { logger } from "@/lib/logger";

// 5 attempts per minute per IP+email pair. Deliberately generous enough that a
// user mistyping their password a couple of times isn't locked out, while still
// making brute-forcing a single account impractical.
const MAX_ATTEMPTS = 5;
const WINDOW = "60 s" as const;

let limiter: Ratelimit | null | undefined;

/** Lazily built so a missing/unreachable REDIS_URL never crashes module load. */
function getLoginRatelimiter(): Ratelimit | null {
  if (limiter !== undefined) return limiter;

  if (!isRedisAvailable()) {
    logger.error(
      "[RateLimit] REDIS_URL not set — login rate limiting is disabled.",
    );
    limiter = null;
    return limiter;
  }

  try {
    const redis = createIoredisRatelimitAdapter(getRedisClient());
    limiter = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(MAX_ATTEMPTS, WINDOW),
      prefix: "ratelimit:login",
      analytics: false,
    });
  } catch (error) {
    logger.error("[RateLimit] Failed to initialize login rate limiter:", error);
    limiter = null;
  }

  return limiter;
}

export interface LoginRateLimitResult {
  success: boolean;
  /** Seconds the caller should wait before retrying (only meaningful when success is false). */
  retryAfterSeconds: number;
}

/**
 * Checks (and consumes) one login attempt for this IP+email pair.
 * Fails open (allows the request) if Redis is unavailable or the check itself
 * errors, so an infra hiccup never locks every user out of login.
 */
export async function checkLoginRateLimit(
  ip: string,
  email: string,
): Promise<LoginRateLimitResult> {
  const ratelimit = getLoginRatelimiter();
  if (!ratelimit) {
    return { success: true, retryAfterSeconds: 0 };
  }

  const identifier = `${ip}:${email.trim().toLowerCase()}`;

  try {
    const { success, reset } = await ratelimit.limit(identifier);
    return {
      success,
      retryAfterSeconds: success ? 0 : Math.max(1, Math.ceil((reset - Date.now()) / 1000)),
    };
  } catch (error) {
    logger.error("[RateLimit] Login rate limit check failed, failing open:", error);
    return { success: true, retryAfterSeconds: 0 };
  }
}

/** Best-effort client IP extraction from a standard Fetch API Headers object. */
export function getClientIp(headers: Headers): string {
  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    return forwardedFor.split(",")[0].trim();
  }
  const realIp = headers.get("x-real-ip");
  if (realIp) {
    return realIp.trim();
  }
  return "unknown";
}
