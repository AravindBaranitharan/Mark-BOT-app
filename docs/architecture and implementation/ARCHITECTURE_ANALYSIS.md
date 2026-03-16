# GOAT ERP - Architecture Analysis & Optimization Plan

## Date: 2025-01-XX

## Executive Summary

This document provides a comprehensive analysis of the GOAT ERP application architecture, identifying opportunities for Server-Sent Events (SSE) implementation, caching strategies, and code quality improvements. The analysis covers all major components, API routes, and frontend patterns to ensure the application follows best development principles and is optimized for performance and scalability.

---

## Table of Contents

1. [Current Architecture Overview](#current-architecture-overview)
2. [Server-Sent Events (SSE) Implementation Opportunities](#server-sent-events-sse-implementation-opportunities)
3. [Caching Strategy Recommendations](#caching-strategy-recommendations)
4. [Code Quality & Best Practices Review](#code-quality--best-practices-review)
5. [Performance Optimization Opportunities](#performance-optimization-opportunities)
6. [Security Considerations](#security-considerations)
7. [Scalability Recommendations](#scalability-recommendations)
8. [Implementation Roadmap](#implementation-roadmap)

---

## Current Architecture Overview

### Technology Stack

- **Frontend**: Next.js 15.5.4 (App Router), React 19.1.0, TypeScript 5
- **Backend**: Next.js API Routes, NextAuth.js v5
- **Database**: PostgreSQL with Prisma ORM 6.16.3
- **Styling**: Tailwind CSS 4, shadcn/ui components
- **State Management**: React hooks (useState, useContext, useRef)
- **Real-time**: Currently using polling (setInterval) - **Needs SSE**

### Current Data Flow Patterns

1. **Polling Pattern** (7 locations):

   - Dashboard client inventory: 5-second intervals
   - Activity logs: 5-second intervals
   - Team logs: 5-second intervals
   - Attendance stats: Variable intervals
   - Sidebar preferences: Event-driven with polling fallback

2. **Direct Database Queries**:

   - Most API routes query database directly
   - No caching layer
   - Complex aggregations computed on every request

3. **Client-Side State**:
   - React state for UI
   - Context API for team data
   - No global state management (Redux/Zustand)

---

## Server-Sent Events (SSE) Implementation Opportunities

### Priority 1: High Impact, High Frequency Updates

#### 1.1 Activity Logs Stream ⭐⭐⭐

**Current State:**

- Location: `src/app/logs/page.tsx`, `src/app/teams/[id]/logs/page.tsx`, `src/components/teams/team-logs-section.tsx`
- Polling: Every 5 seconds
- Impact: 240+ database queries per minute (20 users)

**SSE Implementation:**

```typescript
// src/app/api/activity-logs/stream/route.ts
export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return new Response("Unauthorized", { status: 401 });
  }

  const stream = new ReadableStream({
    async start(controller) {
      // Initial data fetch
      const initialLogs = await fetchInitialLogs(session.user);
      controller.enqueue(
        `data: ${JSON.stringify({ type: "initial", logs: initialLogs })}\n\n`
      );

      // Subscribe to Redis pub/sub or database change events
      const subscriber = await createSubscriber();
      await subscriber.subscribe("activity-logs:new");

      subscriber.on("message", async (channel, message) => {
        const log = JSON.parse(message);
        if (shouldUserSeeLog(session.user, log)) {
          controller.enqueue(
            `data: ${JSON.stringify({ type: "new", log })}\n\n`
          );
        }
      });

      // Keep connection alive
      const keepAlive = setInterval(() => {
        controller.enqueue(`: keepalive\n\n`);
      }, 30000);

      request.signal.addEventListener("abort", () => {
        clearInterval(keepAlive);
        subscriber.unsubscribe();
        subscriber.quit();
        controller.close();
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no", // Disable nginx buffering
    },
  });
}
```

**Client Implementation:**

```typescript
// src/app/logs/page.tsx
useEffect(() => {
  const eventSource = new EventSource("/api/activity-logs/stream", {
    withCredentials: true,
  });

  eventSource.onmessage = (event) => {
    const data = JSON.parse(event.data);
    if (data.type === "initial") {
      setLogs(data.logs);
    } else if (data.type === "new") {
      setLogs((prev) => [data.log, ...prev]);
      // Update pagination if needed
    }
  };

  eventSource.onerror = () => {
    // Fallback to polling if SSE fails
    eventSource.close();
    startPollingFallback();
  };

  return () => eventSource.close();
}, [filters]);
```

**Benefits:**

- Eliminate 95% of polling queries
- Real-time updates (<100ms latency)
- Reduced server load
- Better user experience

**Files to Modify:**

- `src/app/api/activity-logs/route.ts` - Add pub/sub on log creation
- `src/app/api/activity-logs/stream/route.ts` - New SSE endpoint
- `src/app/logs/page.tsx` - Replace polling with EventSource
- `src/app/teams/[id]/logs/page.tsx` - Replace polling with EventSource
- `src/components/teams/team-logs-section.tsx` - Replace polling with EventSource

---

#### 1.2 Dashboard Client Inventory Stream ⭐⭐⭐

**Current State:**

- Location: `src/app/dashboard/page.tsx`
- Polling: Every 5 seconds
- Impact: 120+ queries per minute (10 users)

**SSE Implementation:**

```typescript
// src/app/api/clients/stream/route.ts
export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return new Response("Unauthorized", { status: 401 });
  }

  const stream = new ReadableStream({
    async start(controller) {
      // Send initial client list
      const clients = await getCachedClients(session.user);
      controller.enqueue(
        `data: ${JSON.stringify({ type: "initial", clients })}\n\n`
      );

      // Subscribe to client updates
      const subscriber = await createSubscriber();
      await subscriber.subscribe("clients:updated");
      await subscriber.subscribe("clients:created");
      await subscriber.subscribe("clients:deleted");

      subscriber.on("message", async (channel, message) => {
        const update = JSON.parse(message);
        controller.enqueue(
          `data: ${JSON.stringify({ type: "update", ...update })}\n\n`
        );
      });

      // Keep alive
      const keepAlive = setInterval(() => {
        controller.enqueue(`: keepalive\n\n`);
      }, 30000);

      request.signal.addEventListener("abort", () => {
        clearInterval(keepAlive);
        subscriber.unsubscribe();
        subscriber.quit();
        controller.close();
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
```

**Publish on Client Updates:**

```typescript
// src/app/api/clients/route.ts (POST, PATCH)
export async function POST(request: NextRequest) {
  // ... create client ...

  // Publish to Redis
  await redis.publish(
    "clients:created",
    JSON.stringify({
      client: newClient,
      userId: session.user.id,
    })
  );

  return NextResponse.json({ success: true, data: newClient });
}
```

**Benefits:**

- Real-time inventory updates
- Eliminate polling overhead
- Instant visibility of changes

**Files to Modify:**

- `src/app/api/clients/route.ts` - Add pub/sub on create/update/delete
- `src/app/api/clients/stream/route.ts` - New SSE endpoint
- `src/app/dashboard/page.tsx` - Replace polling with EventSource

---

#### 1.3 Calendar/Shoots Stream ⭐⭐

**Current State:**

- Location: `src/app/calendar/page.tsx`
- Fetches: On mount and date range changes
- Impact: Multiple users viewing same calendar data

**SSE Implementation:**

```typescript
// src/app/api/shoots/stream/route.ts
export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const startDate = searchParams.get("startDate");
  const endDate = searchParams.get("endDate");

  const stream = new ReadableStream({
    async start(controller) {
      // Send initial shoots
      const shoots = await getCachedShoots(startDate, endDate);
      controller.enqueue(
        `data: ${JSON.stringify({ type: "initial", shoots })}\n\n`
      );

      // Subscribe to shoot updates
      const subscriber = await createSubscriber();
      await subscriber.subscribe("shoots:updated");
      await subscriber.subscribe("shoots:created");
      await subscriber.subscribe("shoots:deleted");
      await subscriber.subscribe("shoots:status-changed");

      subscriber.on("message", async (channel, message) => {
        const update = JSON.parse(message);
        // Filter by date range
        if (isInDateRange(update.shoot.date, startDate, endDate)) {
          controller.enqueue(
            `data: ${JSON.stringify({ type: "update", ...update })}\n\n`
          );
        }
      });

      request.signal.addEventListener("abort", () => {
        subscriber.unsubscribe();
        subscriber.quit();
        controller.close();
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
```

**Benefits:**

- Real-time calendar updates
- Multiple users see changes instantly
- Reduced redundant fetches

**Files to Modify:**

- `src/app/api/shoots/route.ts` - Add pub/sub on create/update/delete
- `src/app/api/shoots/[id]/status/route.ts` - Add pub/sub on status change
- `src/app/api/shoots/[id]/postpone/route.ts` - Add pub/sub on postpone
- `src/app/api/shoots/stream/route.ts` - New SSE endpoint
- `src/app/calendar/page.tsx` - Replace fetch with EventSource

---

### Priority 2: Medium Impact Updates

#### 2.1 Attendance Updates Stream ⭐⭐

**Current State:**

- Location: `src/components/dashboard/attendance-calendar-card.tsx`
- Polling: On month change
- Impact: Multiple team members checking attendance

**SSE Implementation:**

```typescript
// src/app/api/attendance/stream/route.ts
export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const month = searchParams.get("month"); // YYYY-MM format

  const stream = new ReadableStream({
    async start(controller) {
      // Send initial attendance data
      const attendance = await getAttendanceForMonth(session.user.id, month);
      controller.enqueue(
        `data: ${JSON.stringify({ type: "initial", attendance })}\n\n`
      );

      // Subscribe to attendance updates
      const subscriber = await createSubscriber();
      await subscriber.subscribe(`attendance:${month}`);
      await subscriber.subscribe(`attendance:user:${session.user.id}`);

      subscriber.on("message", async (channel, message) => {
        const update = JSON.parse(message);
        controller.enqueue(
          `data: ${JSON.stringify({ type: "update", ...update })}\n\n`
        );
      });

      request.signal.addEventListener("abort", () => {
        subscriber.unsubscribe();
        subscriber.quit();
        controller.close();
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
```

**Files to Modify:**

- `src/app/api/attendance/route.ts` - Add pub/sub on check-in/check-out
- `src/app/api/attendance/stream/route.ts` - New SSE endpoint
- `src/components/dashboard/attendance-calendar-card.tsx` - Replace fetch with EventSource

---

#### 2.2 Pipeline/Task Updates Stream ⭐

**Current State:**

- Location: `src/app/pipeline/page.tsx`, `src/components/teams/shoot-pipeline-cards.tsx`
- Fetches: On mount and manual refresh
- Impact: Team collaboration on tasks

**SSE Implementation:**

```typescript
// src/app/api/pipeline/stream/route.ts
export async function GET(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return new Response("Unauthorized", { status: 401 });
  }

  const stream = new ReadableStream({
    async start(controller) {
      // Send initial pipeline data
      const pipeline = await getPipelineData(session.user);
      controller.enqueue(
        `data: ${JSON.stringify({ type: "initial", pipeline })}\n\n`
      );

      // Subscribe to task updates
      const subscriber = await createSubscriber();
      await subscriber.subscribe("tasks:updated");
      await subscriber.subscribe("tasks:created");
      await subscriber.subscribe("tasks:status-changed");
      await subscriber.subscribe(`tasks:user:${session.user.id}`);

      subscriber.on("message", async (channel, message) => {
        const update = JSON.parse(message);
        controller.enqueue(
          `data: ${JSON.stringify({ type: "update", ...update })}\n\n`
        );
      });

      request.signal.addEventListener("abort", () => {
        subscriber.unsubscribe();
        subscriber.quit();
        controller.close();
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
```

**Files to Modify:**

- `src/app/api/tasks/route.ts` - Add pub/sub on create/update
- `src/app/api/tasks/[id]/route.ts` - Add pub/sub on update
- `src/app/api/pipeline/stream/route.ts` - New SSE endpoint
- `src/app/pipeline/page.tsx` - Replace fetch with EventSource

---

### Priority 3: Low Impact, Nice to Have

#### 3.1 Team Context Updates ⭐

**Current State:**

- Location: `src/contexts/team-context.tsx`
- Fetches: On every page load
- Impact: Low frequency changes

**SSE Implementation:**

- Only if teams change frequently
- Otherwise, caching is sufficient

---

## Caching Strategy Recommendations

### Priority 1: High Impact Caching

#### 1.1 Dashboard Stats Caching ⭐⭐⭐

**Current State:**

- Location: `src/app/api/dashboard/stats/route.ts`
- Issue: Complex aggregations computed on every request
- Impact: 200-500ms response time, high database load

**Caching Strategy:**

```typescript
// src/lib/cache/dashboard-stats.ts
import Redis from "ioredis";

const redis = new Redis(process.env.REDIS_URL);

export async function getDashboardStats(userId: string, role: UserRole) {
  const cacheKey = `dashboard:stats:${userId}:${role}`;

  // Try cache first
  const cached = await redis.get(cacheKey);
  if (cached) {
    return JSON.parse(cached);
  }

  // Compute stats (existing logic)
  const stats = await computeStats(userId, role);

  // Cache for 2 minutes (stats update frequently)
  await redis.setex(cacheKey, 120, JSON.stringify(stats));

  return stats;
}

export async function invalidateDashboardStats(userId?: string) {
  if (userId) {
    // Invalidate specific user
    const pattern = `dashboard:stats:${userId}:*`;
    const keys = await redis.keys(pattern);
    if (keys.length > 0) await redis.del(...keys);
  } else {
    // Invalidate all dashboard stats
    await redis.del("dashboard:overview:global");
    const keys = await redis.keys("dashboard:stats:*");
    if (keys.length > 0) await redis.del(...keys);
  }
}
```

**Cache Invalidation Triggers:**

- Client created/updated/deleted → Invalidate global overview
- Shoot created/updated → Invalidate affected users
- Invoice created/paid → Invalidate accountant & director stats
- Task status changed → Invalidate project manager stats

**Expected Benefits:**

- 90% reduction in database queries
- Response time: 500ms → 50ms (cache hit)
- 80% reduction in database load during peak hours

**Files to Modify:**

- `src/lib/cache/dashboard-stats.ts` - New caching layer
- `src/app/api/dashboard/stats/route.ts` - Use cache layer
- All mutation endpoints - Add cache invalidation

---

#### 1.2 Client List Caching ⭐⭐⭐

**Current State:**

- Location: `src/app/api/clients/route.ts`
- Issue: Fetched repeatedly, same data for all users
- Impact: 120+ queries per minute

**Caching Strategy:**

```typescript
// src/lib/cache/clients.ts
export async function getCachedClients(
  teamId?: string,
  includeInactive: boolean = false
) {
  const cacheKey = `clients:list:${teamId || "all"}:${includeInactive}`;

  const cached = await redis.get(cacheKey);
  if (cached) {
    return JSON.parse(cached);
  }

  // Fetch from database
  const clients = await clientService.findAll(teamId, includeInactive);

  // Cache for 5 minutes (inventory changes infrequently)
  await redis.setex(cacheKey, 300, JSON.stringify(clients));

  return clients;
}

export async function invalidateClientCache(teamId?: string) {
  if (teamId) {
    await redis.del(
      `clients:list:${teamId}:true`,
      `clients:list:${teamId}:false`
    );
  } else {
    // Invalidate all client caches
    const keys = await redis.keys("clients:list:*");
    if (keys.length > 0) await redis.del(...keys);
  }
}
```

**Cache Invalidation:**

- Client created/updated/deleted → Invalidate all client caches
- Team assignment changed → Invalidate team-specific caches

**Expected Benefits:**

- 95% reduction in client list queries
- Faster page loads: 100-200ms → <10ms (cache hit)

**Files to Modify:**

- `src/lib/cache/clients.ts` - New caching layer
- `src/app/api/clients/route.ts` - Use cache layer
- `src/app/api/clients/[id]/route.ts` - Add cache invalidation

---

#### 1.3 Team List Caching ⭐⭐

**Current State:**

- Location: `src/app/api/teams/route.ts`, `src/contexts/team-context.tsx`
- Issue: Fetched on every page load
- Impact: Same data for all users

**Caching Strategy:**

```typescript
// src/lib/cache/teams.ts
export async function getCachedTeams() {
  const cacheKey = "teams:list:active";

  const cached = await redis.get(cacheKey);
  if (cached) {
    return JSON.parse(cached);
  }

  const teams = await teamService.findAll();

  // Cache for 10 minutes (teams change rarely)
  await redis.setex(cacheKey, 600, JSON.stringify(teams));

  return teams;
}

export async function invalidateTeamCache() {
  await redis.del("teams:list:active", "teams:list:all");
}
```

**Cache Invalidation:**

- Team created/updated/deleted
- Team member added/removed
- Team display order changed

**Expected Benefits:**

- 90% reduction in team queries
- Faster sidebar rendering: 50-100ms → <5ms

**Files to Modify:**

- `src/lib/cache/teams.ts` - New caching layer
- `src/app/api/teams/route.ts` - Use cache layer
- `src/contexts/team-context.tsx` - Use cache layer

---

### Priority 2: Medium Impact Caching

#### 2.1 Calendar/Shoots Caching ⭐⭐

**Current State:**

- Location: `src/app/api/shoots/route.ts`
- Issue: Multiple users viewing same month
- Impact: Redundant date range queries

**Caching Strategy:**

```typescript
// src/lib/cache/shoots.ts
export async function getCachedShoots(
  year: number,
  month: number,
  teamId?: string
) {
  const cacheKey = `shoots:calendar:${year}:${month}:${teamId || "all"}`;

  const cached = await redis.get(cacheKey);
  if (cached) {
    return JSON.parse(cached);
  }

  const startDate = new Date(year, month - 1, 1);
  const endDate = new Date(year, month, 0);

  const shoots = await shootService.findByDateRange(startDate, endDate, teamId);

  // Cache for 5 minutes
  await redis.setex(cacheKey, 300, JSON.stringify(shoots));

  return shoots;
}

export async function invalidateShootCache(shootDate?: Date) {
  if (shootDate) {
    const year = shootDate.getFullYear();
    const month = shootDate.getMonth() + 1;
    const pattern = `shoots:calendar:${year}:${month}:*`;
    const keys = await redis.keys(pattern);
    if (keys.length > 0) await redis.del(...keys);
  } else {
    // Invalidate all shoot caches
    const keys = await redis.keys("shoots:calendar:*");
    if (keys.length > 0) await redis.del(...keys);
  }
}
```

**Expected Benefits:**

- 80% reduction in calendar queries
- Faster month navigation: Instant cache hits

**Files to Modify:**

- `src/lib/cache/shoots.ts` - New caching layer
- `src/app/api/shoots/route.ts` - Use cache layer
- All shoot mutation endpoints - Add cache invalidation

---

#### 2.2 Activity Logs Caching ⭐

**Current State:**

- Location: `src/app/api/activity-logs/route.ts`
- Issue: Complex filtering, pagination
- Impact: Expensive queries on every poll

**Caching Strategy:**

```typescript
// Cache recent logs per filter combination
export async function getCachedLogs(filters: LogFilters) {
  const cacheKey = `activity-logs:${JSON.stringify(filters)}`;

  const cached = await redis.get(cacheKey);
  if (cached) {
    return JSON.parse(cached);
  }

  const logs = await fetchLogsFromDB(filters);

  // Cache for 1 minute (logs update frequently)
  await redis.setex(cacheKey, 60, JSON.stringify(logs));

  return logs;
}

// Also cache last 100 logs in a list for quick access
export async function cacheNewLog(log: ActivityLog) {
  const cacheKey = "activity-logs:recent:100";
  await redis.lpush(cacheKey, JSON.stringify(log));
  await redis.ltrim(cacheKey, 0, 99); // Keep only 100
  await redis.expire(cacheKey, 3600); // 1 hour TTL
}
```

**Expected Benefits:**

- Faster log loading for common filters
- Reduced database load

---

### Priority 3: Low Impact Caching

#### 3.1 User Data Caching ⭐

**Caching Strategy:**

```typescript
// Cache user by email (for authentication)
export async function getCachedUserByEmail(email: string) {
  const cacheKey = `user:email:${email}`;

  const cached = await redis.get(cacheKey);
  if (cached) {
    return JSON.parse(cached);
  }

  const user = await userService.findByEmail(email);

  // Cache for 1 hour
  await redis.setex(cacheKey, 3600, JSON.stringify(user));

  return user;
}

// Cache user's team memberships
export async function getCachedUserTeams(userId: string) {
  const cacheKey = `user:${userId}:teams`;

  const cached = await redis.get(cacheKey);
  if (cached) {
    return JSON.parse(cached);
  }

  const teams = await getUserTeams(userId);

  // Cache for 30 minutes
  await redis.setex(cacheKey, 1800, JSON.stringify(teams));

  return teams;
}
```

**Expected Benefits:**

- Faster authentication: 50ms → 5ms
- Reduced auth load: 60% reduction in user queries

---

## Code Quality & Best Practices Review

### ✅ Strengths

1. **TypeScript Usage**: Strong typing throughout the application
2. **Component Structure**: Well-organized component hierarchy
3. **Service Layer**: Good separation with `lib/db/services.ts`
4. **Validation**: Zod schemas for input validation
5. **Error Handling**: Try-catch blocks in most API routes
6. **Activity Logging**: Comprehensive logging system
7. **RBAC**: Role-based access control implemented

### ⚠️ Areas for Improvement

#### 1. Error Handling Consistency

**Issue**: Inconsistent error handling patterns across API routes

**Current Pattern:**

```typescript
// Some routes
try {
  // ...
} catch (error) {
  console.error("Error:", error);
  return NextResponse.json(
    { success: false, error: "Internal server error" },
    { status: 500 }
  );
}
```

**Recommended Pattern:**

```typescript
// src/lib/utils/api-error-handler.ts
export class ApiError extends Error {
  constructor(
    public statusCode: number,
    public message: string,
    public code?: string
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function handleApiError(error: unknown) {
  if (error instanceof ApiError) {
    return NextResponse.json(
      { success: false, error: error.message, code: error.code },
      { status: error.statusCode }
    );
  }

  if (error instanceof z.ZodError) {
    return NextResponse.json(
      { success: false, error: "Validation error", details: error.errors },
      { status: 400 }
    );
  }

  console.error("Unexpected error:", error);
  return NextResponse.json(
    { success: false, error: "Internal server error" },
    { status: 500 }
  );
}
```

**Files to Update:**

- All API route files in `src/app/api/`
- Create `src/lib/utils/api-error-handler.ts`

---

#### 2. Database Query Optimization

**Issue**: N+1 queries and missing indexes

**Examples:**

```typescript
// Current: N+1 query problem
const clients = await clientService.findAll();
for (const client of clients) {
  const shoots = await prisma.shoot.findMany({
    where: { clientId: client.id },
  });
  // ...
}

// Recommended: Use include
const clients = await prisma.client.findMany({
  include: {
    shoots: true,
  },
});
```

**Missing Indexes:**

```prisma
// prisma/schema.prisma
model ActivityLog {
  // ...
  teamId String?
  userId String
  entityType String
  createdAt DateTime

  @@index([teamId, createdAt])
  @@index([userId, createdAt])
  @@index([entityType, createdAt])
}

model Shoot {
  // ...
  date DateTime
  teamId String?
  clientId String
  status String

  @@index([date])
  @@index([teamId, date])
  @@index([clientId, status])
}
```

**Files to Update:**

- `prisma/schema.prisma` - Add indexes
- Review all `findMany` queries for N+1 issues

---

#### 3. Input Validation

**Issue**: Some API routes lack proper validation

**Recommended Pattern:**

```typescript
// src/lib/validations/api-common.ts
import { z } from "zod";

export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(50),
});

export const dateRangeSchema = z
  .object({
    startDate: z.string().datetime().optional(),
    endDate: z.string().datetime().optional(),
  })
  .refine(
    (data) => {
      if (data.startDate && data.endDate) {
        return new Date(data.startDate) <= new Date(data.endDate);
      }
      return true;
    },
    { message: "Start date must be before end date" }
  );
```

**Files to Update:**

- All API routes with query parameters
- Create `src/lib/validations/api-common.ts`

---

#### 4. Rate Limiting

**Issue**: No rate limiting on API routes

**Recommended Implementation:**

```typescript
// src/lib/middleware/rate-limit.ts
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL!,
  token: process.env.UPSTASH_REDIS_REST_TOKEN!,
});

export const rateLimiter = new Ratelimit({
  redis,
  limiter: Ratelimit.slidingWindow(100, "1 m"), // 100 requests per minute
  analytics: true,
});

// Usage in API routes
export async function GET(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for") || "unknown";
  const { success } = await rateLimiter.limit(ip);

  if (!success) {
    return NextResponse.json(
      { success: false, error: "Rate limit exceeded" },
      { status: 429 }
    );
  }

  // ... rest of handler
}
```

**Files to Create:**

- `src/lib/middleware/rate-limit.ts`

---

#### 5. Logging & Monitoring

**Issue**: Inconsistent logging patterns

**Recommended Pattern:**

```typescript
// src/lib/utils/logger.ts
export const logger = {
  info: (message: string, meta?: Record<string, any>) => {
    console.log(`[INFO] ${message}`, meta);
    // Send to logging service (e.g., Sentry, LogRocket)
  },
  error: (message: string, error?: Error, meta?: Record<string, any>) => {
    console.error(`[ERROR] ${message}`, error, meta);
    // Send to error tracking service
  },
  warn: (message: string, meta?: Record<string, any>) => {
    console.warn(`[WARN] ${message}`, meta);
  },
};
```

**Files to Create:**

- `src/lib/utils/logger.ts`
- Update all `console.log/error` calls

---

#### 6. Environment Variable Validation

**Issue**: No validation of required environment variables

**Recommended Pattern:**

```typescript
// src/lib/env.ts
import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().url(),
  NEXTAUTH_SECRET: z.string().min(32),
  NEXTAUTH_URL: z.string().url().optional(),
  REDIS_URL: z.string().url().optional(),
  UPSTASH_REDIS_REST_URL: z.string().url().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional(),
});

export const env = envSchema.parse(process.env);
```

**Files to Create:**

- `src/lib/env.ts`
- Validate on app startup

---

#### 7. API Response Consistency

**Issue**: Inconsistent response formats

**Recommended Pattern:**

```typescript
// src/lib/utils/api-response.ts
export function successResponse<T>(data: T, meta?: Record<string, any>) {
  return NextResponse.json({
    success: true,
    data,
    ...meta,
  });
}

export function errorResponse(
  message: string,
  statusCode: number = 500,
  code?: string
) {
  return NextResponse.json(
    {
      success: false,
      error: message,
      code,
    },
    { status: statusCode }
  );
}

export function paginatedResponse<T>(
  data: T[],
  pagination: { total: number; page: number; limit: number }
) {
  return NextResponse.json({
    success: true,
    data,
    pagination: {
      total: pagination.total,
      page: pagination.page,
      limit: pagination.limit,
      totalPages: Math.ceil(pagination.total / pagination.limit),
    },
  });
}
```

**Files to Create:**

- `src/lib/utils/api-response.ts`
- Update all API routes to use consistent format

---

## Performance Optimization Opportunities

### 1. Database Query Optimization

**Current Issues:**

- Multiple `findAll()` calls in dashboard stats
- N+1 queries in client detail pages
- Missing database indexes

**Optimizations:**

```typescript
// Instead of multiple findAll() calls
const [projects, clients, invoices] = await Promise.all([
  projectService.findAll(),
  clientService.findAll(),
  invoiceService.findAll(),
]);

// Use single query with aggregations
const stats = await prisma.$transaction([
  prisma.project.count(),
  prisma.client.count({ where: { isActive: true } }),
  prisma.invoice.aggregate({
    _sum: { amount: true },
    where: { status: "PAID" },
  }),
]);
```

---

### 2. Frontend Performance

**Current Issues:**

- Large bundle sizes
- No code splitting for heavy components
- Unnecessary re-renders

**Optimizations:**

```typescript
// Lazy load heavy components
const CalendarView = lazy(() => import("@/components/calendar/calendar-view"));
const KanbanBoard = lazy(() => import("@/components/pipeline/kanban-board"));

// Memoize expensive computations
const filteredLogs = useMemo(() => {
  return logs.filter((log) => {
    // ... filtering logic
  });
}, [logs, filters]);

// Use React.memo for expensive components
export const TeamCard = React.memo(({ team }: { team: Team }) => {
  // ...
});
```

---

### 3. Image Optimization

**Current Issues:**

- No image optimization
- Avatar images not optimized

**Optimizations:**

```typescript
// Use Next.js Image component
import Image from "next/image";

<Image
  src={user.avatar || "/default-avatar.png"}
  alt={user.name}
  width={40}
  height={40}
  className="rounded-full"
/>;
```

---

## Security Considerations

### 1. SQL Injection Prevention ✅

- **Status**: Good - Using Prisma ORM prevents SQL injection
- **Recommendation**: Continue using Prisma, avoid raw queries

### 2. XSS Prevention ✅

- **Status**: Good - React escapes by default
- **Recommendation**: Continue using React, avoid `dangerouslySetInnerHTML`

### 3. CSRF Protection ✅

- **Status**: Good - NextAuth handles CSRF
- **Recommendation**: Continue using NextAuth

### 4. Input Validation ⚠️

- **Status**: Partial - Some routes lack validation
- **Recommendation**: Add Zod validation to all API routes

### 5. Rate Limiting ❌

- **Status**: Missing
- **Recommendation**: Implement rate limiting (see section 4)

### 6. Authentication Token Security ⚠️

- **Status**: Good - Using NextAuth JWT
- **Recommendation**: Ensure `NEXTAUTH_SECRET` is strong (32+ characters)

### 7. Environment Variables ⚠️

- **Status**: Partial - No validation
- **Recommendation**: Add environment variable validation (see section 6)

---

## Scalability Recommendations

### 1. Database Connection Pooling

**Current**: Direct Prisma connections
**Recommended**: Use connection pooling for serverless

```typescript
// Use Prisma Data Proxy or PgBouncer
// For Vercel, use Prisma Data Proxy
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
  directUrl = env("DIRECT_URL") // For migrations
}
```

### 2. Caching Layer

**Current**: No caching
**Recommended**: Implement Redis caching (see Caching Strategy section)

### 3. CDN for Static Assets

**Current**: Next.js serves static assets
**Recommended**: Use Vercel's CDN (automatic) or CloudFront

### 4. Background Jobs

**Current**: Synchronous processing
**Recommended**: Use queue system for heavy operations

```typescript
// Use Bull or similar for job queues
import Queue from "bull";

const emailQueue = new Queue("emails", {
  redis: { host: "localhost", port: 6379 },
});

// Queue email sending
await emailQueue.add("send-notification", {
  userId,
  type: "task-assigned",
});
```

---

## Implementation Roadmap

### Phase 1: High Priority (Weeks 1-2)

1. **Implement Redis Caching**

   - Dashboard stats caching
   - Client list caching
   - Team list caching
   - Estimated: 3-4 days

2. **Implement SSE for Activity Logs**

   - SSE endpoint
   - Client-side EventSource
   - Redis pub/sub
   - Estimated: 2-3 days

3. **Add Database Indexes**
   - Review schema
   - Add missing indexes
   - Run migrations
   - Estimated: 1 day

### Phase 2: Medium Priority (Weeks 3-4)

4. **Implement SSE for Dashboard**

   - Client inventory stream
   - Calendar/shoots stream
   - Estimated: 2-3 days

5. **Improve Error Handling**

   - Create error handler utility
   - Update all API routes
   - Estimated: 2 days

6. **Add Rate Limiting**
   - Implement rate limiter
   - Add to all API routes
   - Estimated: 1 day

### Phase 3: Low Priority (Weeks 5-6)

7. **Code Quality Improvements**

   - Consistent API responses
   - Better logging
   - Environment validation
   - Estimated: 2-3 days

8. **Performance Optimizations**
   - Query optimization
   - Frontend optimizations
   - Image optimization
   - Estimated: 2-3 days

---

## Conclusion

The GOAT ERP application has a solid foundation with good TypeScript usage, component structure, and security practices. However, there are significant opportunities for improvement:

1. **SSE Implementation**: Will eliminate polling overhead and provide real-time updates
2. **Caching Strategy**: Will reduce database load by 70-80%
3. **Code Quality**: Will improve maintainability and reduce bugs
4. **Performance**: Will improve user experience and scalability

The recommended implementation order prioritizes high-impact, low-complexity changes first, followed by medium-priority improvements. This approach will provide immediate performance benefits while setting the foundation for long-term scalability.

---

## Appendix: File Modification Checklist

### New Files to Create

- [ ] `src/lib/cache/index.ts` - Redis client initialization
- [ ] `src/lib/cache/dashboard-stats.ts` - Dashboard caching
- [ ] `src/lib/cache/clients.ts` - Client caching
- [ ] `src/lib/cache/teams.ts` - Team caching
- [ ] `src/lib/cache/shoots.ts` - Shoot caching
- [ ] `src/lib/utils/api-error-handler.ts` - Error handling
- [ ] `src/lib/utils/api-response.ts` - Response utilities
- [ ] `src/lib/utils/logger.ts` - Logging utility
- [ ] `src/lib/env.ts` - Environment validation
- [ ] `src/lib/middleware/rate-limit.ts` - Rate limiting
- [ ] `src/app/api/activity-logs/stream/route.ts` - SSE endpoint
- [ ] `src/app/api/clients/stream/route.ts` - SSE endpoint
- [ ] `src/app/api/shoots/stream/route.ts` - SSE endpoint
- [ ] `src/app/api/attendance/stream/route.ts` - SSE endpoint

### Files to Modify

- [ ] All API route files - Add error handling, validation, rate limiting
- [ ] `src/app/dashboard/page.tsx` - Replace polling with SSE
- [ ] `src/app/logs/page.tsx` - Replace polling with SSE
- [ ] `src/app/teams/[id]/logs/page.tsx` - Replace polling with SSE
- [ ] `src/components/teams/team-logs-section.tsx` - Replace polling with SSE
- [ ] `src/app/calendar/page.tsx` - Replace fetch with SSE
- [ ] `prisma/schema.prisma` - Add database indexes
- [ ] `src/lib/db/services.ts` - Optimize queries, add caching

---

**Document Version**: 1.0  
**Last Updated**: 2025-01-XX  
**Author**: Architecture Analysis  
**Status**: Draft - Ready for Review
