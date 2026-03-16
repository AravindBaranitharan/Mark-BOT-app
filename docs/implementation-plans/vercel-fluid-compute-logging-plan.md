# Vercel Fluid Compute & Production Logging Plan

**Goal:** Lower Vercel fluid memory and CPU usage while keeping good app performance. Focus: **reduce logging overhead in production** (including `console.error`) and align with your existing SSE/API optimizations.

**Related:** [VERCEL_FLUID_COMPUTE_SPIKE_ANALYSIS.md](../VERCEL_FLUID_COMPUTE_SPIKE_ANALYSIS.md), [phase-2-performance.md](./phase-2-performance.md), [v2.63 changelog](../changelog/v2.63.md) (console.log/warn cleanup).

---

## 1. Why logging affects fluid compute

On Vercel (and serverless in general):

| Factor            | Effect                                                                                                                                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **I/O**           | Every `console.log` / `console.warn` / `console.error` writes to stdout/stderr. The runtime captures and forwards this. More writes → more CPU and memory for serialization and log handling.                  |
| **Volume**        | You have **many** `console.error` calls across API routes, SSE stream handlers, auth, cache, and components. In hot paths (e.g. every SSE message, every API request that hits an error branch), this adds up. |
| **Serialization** | Logging objects (e.g. `console.error("...", err, context)`) forces stringification and stack traces. Large objects or deep stacks increase CPU and memory per log line.                                        |
| **Concurrency**   | With 11 SSE stream routes and many API routes, even a small amount of logging per request/connection can multiply across concurrent invocations.                                                               |

So: **reducing or removing production console output** (including `console.error`) is a direct way to reduce fluid compute, especially in hot paths.

---

## 2. What you have today (after v2.63)

- **`console.log` / `console.warn`** – Already removed or gated for production (see v2.63). `devLog`/`devWarn` in `src/lib/logger.ts` no-op in production.
- **`console.error`** – Still used in **many** places (~150+ call sites across API routes, streams, auth, cache, components). Every unexpected error, validation failure, or DB error currently logs to stderr in production.
- **Request tracking** – Logs only when `NODE_ENV === "development"`; no production cost.

So the main remaining logging cost in production is **`console.error`**.

---

## 3. Recommended approach: production-safe logger

Use a **single logger** that in production either:

- **A) No-op for all levels** – No console output in production. Easiest; maximum compute savings; you rely on Vercel’s own error reporting or external monitoring for critical issues.
- **B) Only “critical” in production** – Log only a small set of severe errors (e.g. uncaught, 500s, auth failure) and optionally send those to a log drain / external service instead of (or in addition to) console.
- **C) Sampled** – In production, log only a fraction of errors (e.g. 1% or first N per minute) to cap volume while keeping some signal.

Recommendation for **your use case** (high fluid compute, you said you don’t need these console errors in production): **Option A** first. If you later need production visibility, add Option B with a single “critical” channel (e.g. Vercel Log Drains, Axiom, Datadog).

---

## 4. Implementation plan

### Step 1: Extend the app logger (no-op in production)

**File:** `src/lib/logger.ts`

- Add an **`error`** method that in **production** does nothing (or, later, forwards only “critical” to an external API).
- Keep existing `devLog` / `devWarn` as-is (they already no-op in production).
- Optionally support a **log level** via env (e.g. `LOG_LEVEL=error` in production to force no-op for everything if you prefer).

**Example shape:**

```ts
// src/lib/logger.ts
const isDev = typeof process !== "undefined" && process.env.NODE_ENV !== "production";

export const devLog = { ... }; // unchanged

export const logger = {
  error: (...args: unknown[]) => {
    if (isDev) {
      console.error(...args);
    }
    // Optional: in production, send to Vercel Log Drain / external service only for "critical"
  },
};
```

Then you **replace** `console.error` with `logger.error` across the codebase (see Step 2). In production, `logger.error` becomes a no-op → no console I/O → less CPU/memory.

---

### Step 2: Replace console.error with logger.error (in waves)

**Scope:** All files that currently call `console.error` (API routes, stream routes, auth, cache, components).

**Strategy:**

1. **Wave 1 – Hot paths (highest impact)**  
   Replace in:
   - All **SSE/stream** route handlers (`api/*/stream/*`, `api/*/user-stream/*`).
   - **Auth** (`lib/auth/config.ts`, `lib/auth/mobile-auth.ts`).
   - **High-traffic API routes** (e.g. attendance, daily-todos, notifications, tasks, clients, dashboard).

2. **Wave 2 – Rest of API and lib**  
   Replace in remaining API routes, `lib/db`, `lib/cache`, and any shared utilities.

3. **Wave 3 – Components**  
   Replace in React components (client-side errors; fewer invocations per user than API/SSE, but still useful for consistency and future-proofing).

**Mechanical change:**

- Add: `import { logger } from "@/lib/logger";`
- Replace: `console.error(...)` → `logger.error(...)`

No change to behavior in development; in production, no console output.

---

### Step 3: Optional – Critical-only production logging

If you want **some** production visibility without the cost of logging every error:

- Define a **“critical”** subset: e.g. uncaught exceptions, 500 responses, DB connection failure, auth provider failure.
- In `logger.error`, in production, only call an external endpoint or Vercel Log Drain when the message/context is tagged as critical (e.g. `logger.error.critical(...)` or a second function `logger.critical(...)`).
- Keep normal `logger.error` as no-op in production.

This way you get minimal compute impact while still having a path to alert on real outages.

---

### Step 4: Avoid logging in hot paths (good habits)

Even with a no-op logger, avoid doing **expensive work** only for logging:

- **Don’t build large log payloads** in hot paths if they’re only passed to a no-op (e.g. `logger.error("msg", expensiveSerialization())`). Either use a lazy message (function) or keep the payload small.
- In **SSE handlers**, prefer returning/breaking over logging when you’re handling “expected” cases (e.g. wrong user, skip message). Reserve logging for truly unexpected failures.

You can add a one-line guideline in your contributing/README: “In production-hot paths, log only what’s necessary; use `logger.error` and keep payloads small.”

---

## 5. Other levers (already partly in place)

These complement the logging work and help keep fluid compute and performance in a good state:

| Lever                    | What to do                                                                                                                                                                       | Reference                                   |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| **SSE connection count** | You already have 11 stream routes. Ensure streams are opened only when the relevant UI is visible and closed on navigate away; avoid opening streams on dashboard if not needed. | VERCEL_FLUID_COMPUTE_SPIKE_ANALYSIS.md §4.1 |
| **Polling fallback**     | When SSE fails, use a longer interval (e.g. 60s) and poll only when tab is visible.                                                                                              | phase-2-performance.md §2.2                 |
| **Caching**              | Keep using Redis/cache for heavy GETs so cache hits don’t run heavy DB work.                                                                                                     | REDIS_CACHING_PLAN, phase-2                 |
| **No stray console**     | Ensure no new `console.log`/`warn`/`error` slip in; use `logger` and `devLog` only.                                                                                              | v2.63                                       |

---

## 6. Summary checklist

- [x] **Step 1:** Extend `src/lib/logger.ts` with `logger.error` that no-ops in production (and optionally a `critical` path for future use).
- [x] **Step 2 (Wave 1):** Replace `console.error` with `logger.error` in all stream routes, auth, and high-traffic API routes.
- [x] **Step 2 (Wave 2):** Replace in remaining API routes and lib (db, cache, utils).
- [x] **Step 2 (Wave 3):** Replace in components (optional but recommended).
- [ ] **Step 3 (optional):** Add `logger.critical` and wire to Vercel Log Drain or external service for severe errors only.
- [x] **Step 4:** Document: use `logger` in hot paths; avoid expensive payloads for logging.
- [ ] Re-deploy and **monitor fluid compute** on Vercel; compare before/after.

---

## 7. Expected outcome

- **Less CPU/memory from logging:** No console output in production from your app (except any you explicitly add for critical-only). Fewer serialization and I/O costs in every invocation.
- **Good performance:** No change to app logic; only logging is gated. Caching and SSE behavior stay as they are.
- **Dev unchanged:** In development, `logger.error` and `devLog`/`devWarn` still print to the console so you can debug as today.
- **Optional observability:** If you add critical-only logging to a drain or external service, you keep visibility on real failures without the volume that drives fluid compute up.

You can implement Step 1 and Wave 1 first, deploy, and then decide whether to do Waves 2–3 and Step 3 based on how much fluid compute drops and whether you need production error visibility.
