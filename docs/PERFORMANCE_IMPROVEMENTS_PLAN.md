# Performance Improvements & Optimization Plan

## Date: 2025-01-XX

## Overview

This document outlines comprehensive performance improvements and optimizations for the Social Media Marketing features and the entire application, focusing on:

1. Optimistic Updates for instant UI feedback
2. Server-Sent Events (SSE) for real-time updates
3. Caching strategies
4. Request deduplication
5. Database query optimization
6. Component optimization

---

## 🚀 Immediate Improvements (High Priority)

### 1. Optimistic Updates for Posting Records ⚡

**Current Issue**: Action buttons (Posted/Missed/Plan) wait for API response before updating UI, causing delay.

**Solution**: Implement optimistic updates with rollback mechanism.

**Files to Update**:

- `src/components/social-media/client-posting-records-table.tsx`
- `src/components/social-media/daily-posting-list-table.tsx`

**Implementation Pattern**:

```typescript
const handleStatusChange = async (
  recordId: string,
  status: "posted" | "missed"
) => {
  // 1. Store previous state for rollback
  const previousRecords = [...records];

  // 2. Optimistic update - update UI immediately
  setRecords((prev) =>
    prev.map((r) =>
      r.id === recordId
        ? { ...r, status, updatedAt: new Date().toISOString() }
        : r
    )
  );

  try {
    const response = await fetch(`/api/posting-records/${recordId}/status`, {
      method: "POST",
      body: JSON.stringify({ status }),
    });

    const result = await response.json();

    if (!result.success) {
      // Rollback on error
      setRecords(previousRecords);
      toast.error(result.error || "Failed to update status");
      return;
    }

    // Update with actual server data (includes plannedDate, postedDate, etc.)
    setRecords((prev) =>
      prev.map((r) => (r.id === recordId ? result.data : r))
    );

    toast.success("Status updated successfully");
  } catch (error) {
    // Rollback on network error
    setRecords(previousRecords);
    toast.error("Failed to update status");
  }
};
```

**Benefits**:

- ⚡ Instant UI feedback (0ms perceived delay)
- ✅ Better user experience
- 🔄 Automatic rollback on errors
- 📊 Uses actual server data after confirmation

---

### 2. SSE for Posting Records & Calendar 🔴

**Current Issue**: Posting records and calendar don't update in real-time. Changes from other users require manual refresh.

**Solution**: Implement SSE streams for:

- Posting records updates (`/api/posting-records/stream`)
- Posting calendar updates (`/api/posting-calendar/stream`)

**New API Routes Needed**:

- `src/app/api/posting-records/stream/route.ts`
- `src/app/api/posting-calendar/stream/route.ts`

**Implementation**:

```typescript
// src/app/api/posting-records/stream/route.ts
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const clientId = searchParams.get("clientId");
  const month = searchParams.get("month"); // YYYY-MM

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();

      // Send initial records
      const records = await getPostingRecords(clientId, month);
      controller.enqueue(
        encoder.encode(
          `data: ${JSON.stringify({ type: "initial", records })}\n\n`
        )
      );

      // Subscribe to updates
      const channels = [
        "posting-records:created",
        "posting-records:updated",
        "posting-records:deleted",
        "posting-records:status-changed",
      ];

      if (clientId) {
        channels.push(`posting-records:client:${clientId}`);
      }

      const unsubscribe = await subscribe(channels, (channel, message) => {
        const update = JSON.parse(message);
        controller.enqueue(
          encoder.encode(
            `data: ${JSON.stringify({ type: "update", ...update })}\n\n`
          )
        );
      });

      request.signal.addEventListener("abort", () => {
        unsubscribe();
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

**Backend Updates**:

- Update `src/app/api/posting-records/[id]/status/route.ts` to publish events
- Update `src/app/api/posting-records/generate-month/route.ts` to publish events
- Update `src/app/api/clients/[id]/posting-schedule/route.ts` to publish events

**Frontend Updates**:

- `src/components/social-media/client-posting-calendar-view.tsx` - Add SSE
- `src/components/social-media/client-posting-records-table.tsx` - Add SSE
- `src/components/social-media/daily-posting-list-table.tsx` - Add SSE
- `src/components/social-media/posting-calendar-view.tsx` - Add SSE (for manager view)

**Benefits**:

- 🔴 Real-time updates across all clients
- 📉 Reduced server load (no polling)
- ✅ Multi-user collaboration support
- 🎯 Instant calendar color updates

---

### 3. Request Deduplication & Caching 💾

**Current Issue**: Multiple components might fetch same data simultaneously, causing duplicate requests.

**Solution**: Implement request deduplication using a cache manager.

**New Utility**:

```typescript
// src/lib/utils/request-deduplication.ts
const pendingRequests = new Map<string, Promise<any>>();
const cache = new Map<string, { data: any; timestamp: number }>();

const CACHE_TTL = 30000; // 30 seconds

export async function fetchWithDedup<T>(
  key: string,
  fetcher: () => Promise<T>,
  options?: { ttl?: number }
): Promise<T> {
  const ttl = options?.ttl || CACHE_TTL;
  const cached = cache.get(key);

  // Return cached data if still valid
  if (cached && Date.now() - cached.timestamp < ttl) {
    return cached.data;
  }

  // Return existing pending request if available
  if (pendingRequests.has(key)) {
    return pendingRequests.get(key)!;
  }

  // Create new request
  const request = fetcher()
    .then((data) => {
      cache.set(key, { data, timestamp: Date.now() });
      pendingRequests.delete(key);
      return data;
    })
    .catch((error) => {
      pendingRequests.delete(key);
      throw error;
    });

  pendingRequests.set(key, request);
  return request;
}

export function invalidateCache(key: string | string[]) {
  const keys = Array.isArray(key) ? key : [key];
  keys.forEach((k) => cache.delete(k));
}
```

**Usage**:

```typescript
const fetchRecords = async () => {
  const monthParam = format(startOfMonth(month), "yyyy-MM");
  const cacheKey = `posting-records:${clientId}:${monthParam}`;

  const result = await fetchWithDedup(cacheKey, async () => {
    const response = await fetch(
      `/api/clients/${clientId}/posting-records?month=${monthParam}`
    );
    return response.json();
  });

  setRecords(result.data || []);
};

// Invalidate cache after update
const handleStatusChange = async (recordId: string, status: string) => {
  // ... update logic ...
  invalidateCache(`posting-records:${clientId}:*`); // Invalidate all months for this client
};
```

**Benefits**:

- 📉 Reduced duplicate requests
- ⚡ Faster subsequent loads (cached)
- 💰 Lower server costs
- 🎯 Consistent data across components

---

## 🎯 Medium Priority Improvements

### 4. Database Query Optimization 🔍

**Current Issues**:

1. Multiple queries for calendar data
2. No indexing on frequently queried fields
3. N+1 query problems

**Optimizations**:

#### 4.1 Add Database Indexes

```prisma
// prisma/schema.prisma
model ClientPostingRecord {
  // ... existing fields ...

  @@index([clientId, scheduledDate, status]) // For calendar queries
  @@index([scheduleId, status]) // For status-based queries
  @@index([scheduledDate, status]) // For date range queries
}
```

#### 4.2 Batch Calendar Queries

Instead of fetching records per client, fetch all at once:

```typescript
// Instead of:
for (const clientId of clientIds) {
  const records = await prisma.clientPostingRecord.findMany({
    where: { clientId },
  });
}

// Do:
const records = await prisma.clientPostingRecord.findMany({
  where: {
    clientId: { in: clientIds },
    scheduledDate: { gte: monthStart, lte: monthEnd },
  },
  include: { client: true }, // Single query with join
});
```

#### 4.3 Use Aggregations for Calendar Data

```typescript
// Instead of fetching all records and grouping in memory:
const records = await prisma.clientPostingRecord.groupBy({
  by: ["scheduledDate", "status"],
  where: {
    clientId: { in: clientIds },
    scheduledDate: { gte: monthStart, lte: monthEnd },
  },
  _count: true,
});
```

**Benefits**:

- ⚡ 50-90% faster queries
- 📉 Reduced database load
- 💰 Lower hosting costs
- 🎯 Better scalability

---

### 5. Component Memoization & Virtualization 📊

**Current Issues**:

1. Re-rendering entire tables on single row update
2. No virtualization for large lists

**Optimizations**:

#### 5.1 Memoize Expensive Calculations

```typescript
// src/components/social-media/client-posting-calendar-view.tsx
const modifiers = useMemo(() => {
  const posted: Date[] = [];
  const missed: Date[] = [];
  const planned: Date[] = [];

  records.forEach((r) => {
    const date = new Date(r.scheduledDate);
    if (r.status === "posted") posted.push(date);
    else if (r.status === "missed") missed.push(date);
    else if (r.status === "planned") planned.push(date);
  });

  return { posted, missed, planned };
}, [records]);

const modifiersClassNames = useMemo(
  () => ({
    posted: "bg-green-500/30 border-green-500/50 rounded-md",
    missed: "bg-red-500/30 border-red-500/50 rounded-md",
    planned: "bg-yellow-500/30 border-yellow-500/50 rounded-md",
  }),
  []
);
```

#### 5.2 Virtualize Long Lists

For tables with many rows (>50), use `react-window` or `react-virtuoso`:

```typescript
import { useVirtualizer } from "@tanstack/react-virtual";

const parentRef = useRef<HTMLDivElement>(null);

const virtualizer = useVirtualizer({
  count: records.length,
  getScrollElement: () => parentRef.current,
  estimateSize: () => 60, // Row height
  overscan: 5,
});
```

**Benefits**:

- ⚡ Faster rendering (only visible rows)
- 💾 Lower memory usage
- 🎯 Smooth scrolling for large datasets

---

### 6. API Response Compression 📦

**Current Issue**: Large JSON responses (especially calendar data) can be slow.

**Solution**: Enable gzip/brotli compression in Next.js API routes.

**Next.js Configuration**:

```typescript
// next.config.js
module.exports = {
  compress: true, // Enable gzip
  // ... other config
};
```

**Benefits**:

- 📉 60-80% smaller payloads
- ⚡ Faster network transfers
- 💰 Lower bandwidth costs

---

## 🔮 Long-term Improvements

### 7. React Query / SWR Integration 📚

**Benefits**:

- Automatic caching
- Request deduplication
- Background refetching
- Optimistic updates built-in
- Devtools for debugging

**Implementation**:

```typescript
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

// In component
const { data: records, isLoading } = useQuery({
  queryKey: ["posting-records", clientId, month],
  queryFn: () => fetchPostingRecords(clientId, month),
  staleTime: 30000, // 30 seconds
  cacheTime: 5 * 60 * 1000, // 5 minutes
});

const mutation = useMutation({
  mutationFn: (data: { recordId: string; status: string }) =>
    updatePostingRecordStatus(data.recordId, data.status),
  onMutate: async (newData) => {
    // Optimistic update
    await queryClient.cancelQueries(["posting-records"]);
    const previous = queryClient.getQueryData(["posting-records"]);
    queryClient.setQueryData(["posting-records"], (old: any) =>
      old.map((r: any) =>
        r.id === newData.recordId ? { ...r, status: newData.status } : r
      )
    );
    return { previous };
  },
  onError: (err, newData, context) => {
    // Rollback
    queryClient.setQueryData(["posting-records"], context?.previous);
  },
  onSuccess: () => {
    // Invalidate and refetch
    queryClient.invalidateQueries(["posting-records"]);
  },
});
```

---

### 8. Incremental Static Regeneration (ISR) 🏗️

**For**: Dashboard, Analytics, Reports

**Benefits**:

- Pre-rendered pages served instantly
- Background updates
- Reduced server load
- Better SEO

---

### 9. Database Read Replicas 🔄

**For**: Heavy read operations (dashboards, reports, analytics)

**Benefits**:

- Distribute read load
- Better scalability
- Lower latency
- Main database focuses on writes

---

## 📋 Implementation Priority

### Phase 1 (This Week) - Critical UX Improvements

1. ✅ Optimistic updates for posting records
2. ✅ SSE for posting records and calendar
3. ✅ Request deduplication utility

### Phase 2 (Next Week) - Performance Boost

4. ✅ Database indexes
5. ✅ Query optimization
6. ✅ Component memoization

### Phase 3 (Next Month) - Scaling

7. ⏳ React Query integration
8. ⏳ Virtualization for large lists
9. ⏳ API compression

### Phase 4 (Future) - Infrastructure

10. ⏳ ISR for static pages
11. ⏳ Database read replicas
12. ⏳ CDN for static assets

---

## 📊 Expected Performance Gains

| Improvement            | Current        | After     | Gain           |
| ---------------------- | -------------- | --------- | -------------- |
| Action Button Response | 300-800ms      | 0ms       | ⚡ Instant     |
| Calendar Updates       | Manual refresh | Real-time | 🔴 Live        |
| Duplicate Requests     | 100%           | 0%        | 📉 Eliminated  |
| Database Query Time    | 200-500ms      | 50-100ms  | ⚡ 75% faster  |
| API Response Size      | 100KB          | 20KB      | 📉 80% smaller |
| Page Load Time         | 1.5s           | 0.8s      | ⚡ 47% faster  |

---

## 🎯 Success Metrics

- **Action button response**: < 50ms perceived delay
- **Calendar update latency**: < 200ms
- **Duplicate requests**: 0%
- **Database query time**: < 100ms (p95)
- **API response time**: < 200ms (p95)
- **Page load time**: < 1s (p95)

---

## 🔧 Testing Strategy

1. **Performance Testing**: Measure before/after metrics
2. **Load Testing**: Test with multiple concurrent users
3. **Error Handling**: Verify rollback on failures
4. **SSE Reliability**: Test connection drops and reconnections
5. **Cache Invalidation**: Verify data consistency

---

## 📝 Notes

- All improvements maintain backward compatibility
- Gradual rollout recommended
- Monitor error rates and performance metrics
- Have rollback plan ready
