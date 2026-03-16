# Vercel Fluid CPU & Memory – Stream Timeout Analysis

This document analyses the **Function Call Details** from Vercel Observability (Functions tab) and explains why **Fluid memory and Fluid CPU costs** are high. It identifies the root cause (SSE stream routes timing out) and provides a basis for a fix plan.

---

## 1. What the Observability data shows

### 1.1 Summary metrics (Last 12 hours)

| Metric | Value | Implication |
|--------|--------|--------------|
| **Total invocations** | 13K | High volume. |
| **Error rate** | 0% | No application-level errors. |
| **Timeout rate** | **87.4%** | Critical. Most invocations are terminated by the platform (timeout), not by the app. |
| **Compute model** | **Fluid** | Billing is for actual CPU time and memory used until the function exits or is killed. |
| **Active CPU (P75)** | 736 ms | Across all functions; non-stream routes are short. |
| **Memory usage (P75)** | 319 MB / 2.05 GB | Significant allocation; timeouts still consume this until kill. |
| **Cold start (P75)** | 1.2% | Low; not the main issue. |

The timeout rate graph rises to **100%** in the last hour: almost every invocation is ending in a **timeout**, not a normal response.

### 1.2 Function-level breakdown (problem routes)

All **stream** routes show **100% error rate** (timeouts) and **high Active CPU** per invocation:

| Route | Invocations | Active CPU (per inv.) | Error / Timeout |
|-------|-------------|------------------------|-----------------|
| **`/api/shoots/stream`** | **13,000** | **7 s** | **100%** |
| `/api/deadlines/stream` | 78 | **59 s** | 100% |
| `/api/attendance/stream` | 12 | 8 s | 100% |
| `/api/daily-todos/user-stream` | 20 | 8 s | 100% |

Non-stream routes are healthy:

| Route | Invocations | Active CPU | Error rate |
|-------|-------------|------------|------------|
| `/api/daily-todos` | 65 | 1.62 s | 0% |
| `/api/teams` | 25 | 1.44 s | 0% |
| `/api/attendance` | 36 | 1.38 s | 0% |

So the problem is **concentrated in the four stream endpoints** above (and any other `*stream` routes that behave the same way).

---

## 2. Root cause: long-lived SSE vs serverless timeout

### 2.1 How the stream routes work

Each stream route (e.g. `src/app/api/shoots/stream/route.ts`):

1. **Authenticates** the user.
2. **Fetches initial data** from the DB (shoots, deadlines, attendance, todos).
3. **Returns an SSE (Server-Sent Events) response** that:
   - Sends the initial payload as the first event.
   - **Subscribes to Redis pub/sub** for live updates (e.g. `shoots:created`, `shoots:updated`).
   - Sends a **keepalive** every **30 seconds** (`: keepalive\n\n`) to keep the connection open.
   - Stays open until the **client disconnects** or the **request is aborted**.

So the handler is designed to keep the **serverless function running for the full lifetime of the connection** (minutes or more).

### 2.2 What Vercel does

- **Max duration:** In `vercel.json`, all API routes have `maxDuration: 30` seconds. Individual stream routes also set `export const maxDuration = 60` in code; depending on plan and config, the effective limit is typically **30–60 seconds**.
- After that time, **Vercel terminates the function** and closes the connection. From the platform’s perspective, the invocation **did not complete successfully** → it is reported as a **timeout** (and often as an “error” in the Functions table).
- **Fluid billing:** You are charged for **CPU time and memory** from start until the function exits or is killed. So every stream invocation runs for up to 30–60 seconds, consumes CPU (and the 2.05 GB allocation), then **times out**. You pay for that full run even though the “response” is a timeout.

### 2.3 Why this produces 100% timeout and high cost

1. **Every stream connection is killed by the platform** after `maxDuration` (30 or 60 s). None of these connections “finish” normally; they all end in timeout.
2. **Clients often reconnect:** When `EventSource` sees the connection close (timeout or network drop), many clients run `onerror` and either reopen the same stream or fall back to polling. Each reconnect = **another invocation** that will again run for 30–60 s and then timeout.
3. **Volume amplifies cost:**  
   - **`/api/shoots/stream`**: 13K invocations × ~7 s Active CPU (and up to 30–60 s wall-clock each) → very large total CPU and memory duration.  
   - **`/api/deadlines/stream`**: 59 s Active CPU per invocation → almost the full 60 s limit per call.  
   So a large share of your Fluid CPU and memory cost is from **stream invocations that run until timeout and then disappear**, with no successful “completed” response.

### 2.4 Why non-stream routes are fine

Routes like `/api/daily-todos`, `/api/teams`, `/api/attendance` do a **single** DB (and cache) read and return a **short-lived response**. They finish in ~1–2 s and return 200. No long-lived connection, no timeout → 0% error, low CPU per request.

---

## 3. Problem summary (for Fluid costing)

| Factor | Effect |
|--------|--------|
| **SSE design** | Streams are long-lived (keepalive every 30 s); the function is meant to run indefinitely. |
| **Platform limit** | `maxDuration` (30–60 s) forces every stream to be killed after a short time. |
| **100% timeout on streams** | Every stream invocation ends in timeout → reported as error/timeout and no “successful” completion. |
| **Reconnects** | Clients reopening streams after timeout create more invocations, each again running until timeout. |
| **High volume** | `/api/shoots/stream` alone has 13K invocations; each consumes CPU and memory until timeout. |
| **Fluid billing** | You pay for **all** of that CPU and memory time, including the portion that “runs until timeout.” |

So: **long-lived SSE on Vercel serverless is structurally incompatible with the platform’s execution limit.** The result is a high timeout rate and **elevated Fluid memory and Fluid CPU cost** for work that never completes from the platform’s point of view.

---

## 4. Which routes are affected

From the codebase, these **stream** routes all use the same pattern (initial data + pub/sub + keepalive until disconnect):

- `/api/shoots/stream` ← **highest impact** (13K invocations in the screenshot)
- `/api/deadlines/stream`
- `/api/attendance/stream`
- `/api/daily-todos/user-stream`
- `/api/daily-todos/stream`
- `/api/clients/stream`
- `/api/pipeline/stream`
- `/api/posting-records/stream`
- `/api/activity-logs/stream`
- `/api/teams/[id]/stream`
- `/api/notifications/stream` (if still used as SSE)

Any of these that stay open until timeout will contribute to the same pattern: **high Active CPU, 100% timeout, and high Fluid cost.**

---

## 5. What we need to fix (direction for the plan)

1. **Stop relying on long-lived SSE for these use cases** where the function would otherwise run until `maxDuration` and timeout. Prefer **short GET + polling** (or similar) so each invocation is quick and returns 200.
2. **Replace stream usage in the frontend** with:
   - **GET on mount** (and when params change, e.g. month).
   - **Periodic refetch** (e.g. every 2–5 min) when the tab is visible (`document.visibilityState`).
   - Optional: one-time refetch on `visibilitychange` when the user comes back to the tab.
3. **Use existing caches** (e.g. Redis) for these GETs so DB load and response time stay low.
4. **Keep real-time only where it’s essential**; for most lists (shoots, deadlines, attendance, todos), 2–5 min freshness is acceptable and avoids long-held connections.

This aligns with the existing [PERFORMANCE_AND_VERCEL_EFFICIENCY.md](./PERFORMANCE_AND_VERCEL_EFFICIENCY.md) and [SSE_REFRESH_ANALYSIS.md](./SSE_REFRESH_ANALYSIS.md).

**Next step:** Create a **fix plan** that defines the order of migration (which stream to replace first), the exact frontend and API changes per route, and how to validate that timeouts and Fluid cost drop. Use this analysis as the problem statement for that plan.

---

## 6. Low-latency updates without high Fluid cost

If you want data to **reflect quickly** on the frontend (near real-time or real-time) without paying for long-lived serverless connections that timeout, these approaches work well.

### 6.1 Recommended: Short-lived SSE (bounded duration, then close)

**Idea:** Keep SSE, but **close the connection after a fixed, short duration** (e.g. **15–25 seconds**), well under `maxDuration`. The server sends initial data, forwards any Redis pub/sub updates that arrive in that window, then **closes the stream** and sends a custom event like `reconnect-in: 5`. The client reconnects after 5s. No timeout; each invocation **completes successfully**.

| Aspect | Detail |
|--------|--------|
| **Latency** | Updates that arrive while the connection is open are pushed **immediately**. Otherwise, at most ~15–25s + 5s reconnect (typically **&lt; 30s**). |
| **Fluid cost** | Each run is 15–25s and **ends with 200**, so no timeout billing spike. More invocations (reconnects) but each is short and predictable. Net: usually **lower** than long-lived + 100% timeout, and no “run until kill” waste. |
| **Changes** | (1) In each stream route: add a `setTimeout` (e.g. 20s) that calls cleanup and closes the stream; send one last event `data: {"type":"reconnect","in":5}\n\n` before closing. (2) Client: on `reconnect` event, call `eventSource.close()` and open a new `EventSource` after `in` seconds. No new infra. |
| **Backend** | Reuse existing Redis pub/sub; no new services. |

**Trade-off:** Not true “instant” for events that land in the 5s gap between close and reconnect, but typically **&lt; 30s** end-to-end and feels responsive for lists (shoots, deadlines, todos, attendance).

---

### 6.2 Alternative: Push service (Pusher, Ably, Supabase Realtime)

**Idea:** Move the **long-lived connection** to a third-party real-time service. Your backend does **short GETs** for initial data and **publishes** to the push service on create/update/delete. The frontend subscribes to a channel on Pusher/Ably/Supabase and receives updates with **low latency**. No SSE (or long connection) on Vercel.

| Aspect | Detail |
|--------|--------|
| **Latency** | **Real-time** (sub-second) for all updates. |
| **Fluid cost** | **Minimal.** Only short GET requests run on Vercel; no long-held streams. |
| **Changes** | (1) Backend: after each mutation (create/update/delete), call Pusher/Ably/Supabase API to publish the event to the right channel (e.g. by teamId, or global). (2) Frontend: replace `EventSource` with the provider’s client; subscribe to channel; on event, merge into state or refetch. (3) You can keep publishing to Redis for cache invalidation and have a small webhook or serverless that forwards Redis → push service, or publish from API routes directly. |
| **Cost** | Push service free tier (e.g. 200k messages/day) or paid plan; your Vercel bill drops. |

**Trade-off:** Extra dependency and (usually small) monthly cost; best when you want **true** real-time and are fine adding one service.

---

### 6.3 Alternative: Dedicated small server for SSE

**Idea:** Run a **single always-on** Node (or similar) server (e.g. Railway, Fly.io, Render) that holds SSE connections and subscribes to your **existing Redis pub/sub**. The frontend connects to this server for the stream; **Next.js on Vercel only does short GETs** for initial load or fallback.

| Aspect | Detail |
|--------|--------|
| **Latency** | **Real-time** while the TCP connection to your server is open. |
| **Fluid cost** | **None** for the stream; Vercel only runs short GETs. |
| **Changes** | (1) Deploy a small SSE server that accepts GET, subscribes to Redis channels (same as today), streams events to the client. (2) Frontend: point `EventSource` to that server’s URL (CORS and auth need to be handled). (3) Optional: keep GET on Vercel for initial data or when the dedicated server is unreachable. |
| **Cost** | ~\$5–15/mo for the small server; Vercel cost drops. |

**Trade-off:** You operate another service and handle auth/HTTPS; good if you want full control and no third-party push provider.

---

### 6.4 Not recommended for “immediate” feel: Long polling only

**GET every 15–30s** when the tab is visible gives “fresh” data but **15–30s latency**. Cheap on Fluid, but not low-latency. Use this for screens where near real-time is not important, or combine with one of the options above for screens that need it.

---

### 6.5 Summary

- For **low latency without new infra and with minimal Fluid cost:** use **short-lived SSE** (§6.1): cap connection at ~15–25s, close gracefully, client reconnects after a few seconds. You keep “immediate” updates when the connection is open and avoid timeouts.
- For **true real-time and lowest Vercel cost:** use a **push service** (§6.2) or a **dedicated SSE server** (§6.3); Vercel only runs short GETs.
