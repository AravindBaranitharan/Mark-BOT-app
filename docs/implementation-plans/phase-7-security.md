# Phase 7: Security & Config

**Goal:** Ensure secrets and env are safe; confirm RBAC and validation on mutations.

**Depends on:** None. Can run in parallel with other phases.

**Related:** [IMPROVEMENT_ROADMAP.md §7](../IMPROVEMENT_ROADMAP.md)

---

## 7.1 Environment and secrets

- [ ] **Audit env usage**
  - Grep for `NEXT_PUBLIC_` and confirm only non-sensitive config is exposed (e.g. app name, feature flags). No API keys, DB URLs, or secrets in `NEXT_PUBLIC_*`.
  - Ensure `DATABASE_URL`, `REDIS_*`, auth secrets, etc. are server-only (not imported in client components or in code that gets bundled for the client).

- [ ] **Rotate if needed**
  - If any secret has ever been committed (even in history), rotate it and update env in deployment.

**Acceptance:** No secrets in client bundle; env vars documented (e.g. in README or .env.example) as public vs server-only.

---

## 7.2 RBAC and validation

- [ ] **Mutation routes**
  - List all API routes that mutate data (POST, PATCH, PUT, DELETE). For each, confirm:
    - Session is checked (e.g. `getServerSession` or equivalent).
    - Role/permission is checked (e.g. your RBAC helper) where required.
  - Spot-check: daily-todos PATCH/DELETE, attendance POST, clients POST/PATCH, leave-requests approve, teams members add/remove.

- [ ] **Request body validation**
  - For high-value routes (auth, client updates, payments if any), validate request body with **Zod** (or similar) before using in DB. Reject with 400 and clear error message when invalid.
  - Start with 2–3 routes (e.g. register, client create/update, daily-todo create).

**Acceptance:** Every mutation route checked for session + role; at least 2–3 routes use Zod (or equivalent) for body validation.

---

## Phase 7 completion checklist

- [ ] Env/secrets audit done; no secrets in client.
- [ ] Mutation routes spot-checked for auth and RBAC.
- [ ] Zod (or similar) added to at least 2–3 mutation routes.
