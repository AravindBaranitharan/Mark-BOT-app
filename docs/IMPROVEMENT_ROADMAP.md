# Application Improvement Roadmap

This document is the **index** for application improvements. Detailed, phase-by-phase implementation plans are in **`docs/implementation-plans/`**. Each phase has its own doc with checklists, verified codebase references, and acceptance criteria.

**Last verified against codebase:** January 2026

---

## Phased implementation plans

| Phase | Document                                                                                    | Focus                                                                              |
| ----- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **1** | [phase-1-reliability-errors.md](./implementation-plans/phase-1-reliability-errors.md)       | Error boundaries, consistent API errors, safe `response.json()`, date/array guards |
| **2** | [phase-2-performance.md](./implementation-plans/phase-2-performance.md)                     | Dashboard stats, serverless/SSE/polling, DB indexes, Redis                         |
| **3** | [phase-3-frontend-quality.md](./implementation-plans/phase-3-frontend-quality.md)           | ESLint/viewport, `fetchJson` helper, large component splits                        |
| **4** | [phase-4-sse-realtime.md](./implementation-plans/phase-4-sse-realtime.md)                   | SSE incremental updates, remove redundant refresh triggers                         |
| **5** | [phase-5-testing-observability.md](./implementation-plans/phase-5-testing-observability.md) | Vitest, API/utility tests, logging, health endpoint                                |
| **6** | [phase-6-ux-accessibility.md](./implementation-plans/phase-6-ux-accessibility.md)           | Loading/empty states, Lighthouse/axe, a11y fixes                                   |
| **7** | [phase-7-security.md](./implementation-plans/phase-7-security.md)                           | Env/secrets, RBAC on mutations, Zod validation                                     |

Start with **Phase 1** for quick impact on reliability; Phases 2–7 can be done in any order or in parallel.

---

## Related audit documents

These were used to build the roadmap and phases. Verification notes are in each phase doc.

| Document                                                               | Purpose                                                                                                                                  |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| [SERVERLESS_OPTIMIZATION_AUDIT.md](./SERVERLESS_OPTIMIZATION_AUDIT.md) | SSE, polling, Redis, serverless usage. **Note:** Stream count is 11 (includes `teams/[id]/stream`).                                      |
| [PERFORMANCE_AUDIT.md](./PERFORMANCE_AUDIT.md)                         | Dashboard stats, client list, DB indexes. **Note:** GET /api/clients already uses lightweight `findAllForList()`.                        |
| [COMPREHENSIVE_APP_AUDIT.md](./COMPREHENSIVE_APP_AUDIT.md)             | SSE vs refresh, posting records, dashboard. **Note:** Dashboard clients SSE **already** does incremental updates (see Phase 4 doc).      |
| [CLIENT_SIDE_ERRORS.md](./CLIENT_SIDE_ERRORS.md)                       | Hydration, session, invalid dates, non-array. Still accurate.                                                                            |
| [REDIS_CACHING_PLAN.md](./REDIS_CACHING_PLAN.md)                       | Cache keys, TTLs, gaps. **Note:** Notifications **are** cached (`getCachedNotifications`); “Gaps” section is outdated for notifications. |

---

## Quick reference: prioritized quick wins

From the original roadmap; details are in the phase docs.

| Priority | Item                                                        | Phase |
| -------- | ----------------------------------------------------------- | ----- |
| 1        | Add `error.tsx` (and optional `global-error.tsx`)           | 1     |
| 2        | Standardize API error responses (JSON + helper)             | 1     |
| 3        | Extend safe `response.json()` to attendance + clients pages | 1     |
| 4        | Fix ESLint exhaustive-deps / viewport in key files          | 3     |
| 5        | Add `fetchJson` helper and use in 2–3 components            | 3     |
| 6        | Dashboard: single bootstrap or lighter stats queries        | 2     |
| 7        | Add Vitest + a few API/utility tests                        | 5     |
| 8        | Lazy-open SSE (only when page visible)                      | 2     |

---

## Summary

Improvements are split into **reliability** (Phase 1), **performance** (Phase 2), **frontend quality** (Phase 3), **SSE/real-time** (Phase 4), **testing & observability** (Phase 5), **UX & accessibility** (Phase 6), and **security** (Phase 7). Each phase doc has:

- Verified references to the current codebase
- Concrete tasks with file paths and acceptance criteria
- Notes where an older audit doc is outdated

Use **Phase 1** first for stability and clearer errors; then pick phases by priority and capacity.
