# Streaming (SSE) Endpoints on Serverless

## Why `/api/*/stream` Routes Show High Error Rates

The app uses **Server-Sent Events (SSE)** for real-time updates (deadlines, notifications, activity logs, shoots, daily todos, attendance, posting records, pipeline, clients). These endpoints keep an HTTP connection **open indefinitely** and push events over it.

On **serverless platforms** (e.g. Vercel):

1. **Execution time limit**  
   Each function has a maximum duration (e.g. 10s default, 60s or 300s when configured). An SSE handler runs until:
   - the client disconnects, or
   - the platform **kills the function** when the limit is reached.

2. **How the platform counts “errors”**  
   When the function is **terminated by timeout** (or the connection is closed), the platform often records that invocation as **failed** or **errored**, even though:
   - The client did receive the initial payload and any events sent before the timeout.
   - The handler did not throw; it was simply stopped by the runtime.

3. **Result in dashboards**  
   You see **high invocation counts** and **high or 100% error rate** for all `/api/*/stream` routes because:
   - Every connection eventually ends (timeout or client disconnect).
   - Each ended connection is counted as a failed invocation by the platform.

So the “errors” are mostly **timeouts / connection endings**, not application bugs.

## What We Did

- **`maxDuration = 60`**  
  All stream route handlers export `maxDuration = 60` (seconds) so the serverless function is allowed to run up to 60s before being terminated. That:
  - Reduces how often connections are killed by the default (shorter) limit.
  - Gives clients more time to receive initial data and several keepalive/update cycles before a timeout.

- **Client behaviour**  
  Clients open one EventSource per stream when needed, handle `onerror` / closed state, and some use fallbacks (e.g. polling) after repeated failures. Reconnection is not aggressive (e.g. notification bell waits and uses polling after confirmed failure).

## If You Need Lower “Error” Rates or Longer Streams

1. **Increase duration (Vercel)**  
   On Pro you can set `maxDuration = 300` (or higher with Fluid Compute) in each stream route so each invocation can run longer before timeout.

2. **Accept platform metrics**  
   For long-lived SSE on serverless, many invocations will still be reported as errors when they hit the duration limit or when the client disconnects. That is expected and does not necessarily mean the feature is broken.

3. **Alternatives for very long-lived or high-scale real-time**
   - **Vercel Fluid Compute** for longer-running functions.
   - **Dedicated real-time service** (e.g. Pusher, Ably, or a small always-on service) that holds connections and pushes events, with the Next.js app only publishing events to that service.

## Stream Routes (all use `maxDuration = 60`)

- `GET /api/notifications/stream`
- `GET /api/activity-logs/stream`
- `GET /api/deadlines/stream`
- `GET /api/shoots/stream`
- `GET /api/daily-todos/stream`
- `GET /api/attendance/stream`
- `GET /api/posting-records/stream`
- `GET /api/pipeline/stream`
- `GET /api/clients/stream`
