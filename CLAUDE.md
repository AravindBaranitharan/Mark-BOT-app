# CLAUDE.md

Wynza ERP (package name `markbot`) — a Next.js 15 App Router, multi-tenant B2B platform for clients, shoots, content pipeline, staff/attendance, invoicing and assets. Stack: Prisma/PostgreSQL, NextAuth v5 (JWT), Redis, Ably, S3, Resend, Tailwind v4 + shadcn/ui.

## Rules for Claude

- Never add Claude as a co-author or contributor on a PR (carried over from `AGENTS.md`).
- Commits use lowercase Conventional Commit prefixes: `feat:`, `fix:`, `refactor:`, `chore:`, `build:`, `ci:`.

## Commands

- `npm run dev` (Turbopack) or `npm run dev:managed` (`scripts/dev-supervisor.js`, auto-restarts the dev server), `npm run build` (the `prebuild` hook runs `scripts/pre-build.js` → `prisma generate`), `npm run lint`, `npm run validate` (post-build checks).
- Tests are Playwright only: `npm test`, `npm run test:e2e` (frontend project), `npm run test:api` (api project). Single spec: `npx playwright test tests/e2e/03-clients.spec.ts`. Config expects the app on `localhost:3001`, not 3000, and runs sequentially.
- DB: `npm run db:generate | db:push | db:migrate | db:migrate:deploy | db:studio | db:seed | db:seed:clients | db:seed:staff | db:seed:superadmin`. Production only ever applies migrations (never `db push`), so schema changes need a new folder under `prisma/migrations/`.

## Architecture

- **Tenancy is enforced in the Prisma client, not per query.** `src/lib/db/tenant-extension.ts` auto-filters every model in `TENANT_SCOPED_MODELS` by the caller's `organizationId`. A new model with an `organizationId` column must be added to that set or it leaks across orgs. Child rows scoped via a parent are deliberately left out. Use `src/lib/db/assert-owned.ts` before trusting a client-supplied id as a foreign key.
- **Authorization has two layers.** `middleware.ts` gates routes via `canAccessRoute` in `src/lib/rbac/config.ts`; write-path API routes call `hasPermission`/`ACTION_PERMISSIONS` from `src/lib/rbac/guard.ts`. Roles are the `UserRole` enum in `prisma/schema.prisma` (`SUPER_ADMIN`, `DIRECTOR`, `PROJECT_MANAGER`, `TEAM_MANAGER`, `TEAM_MEMBER`, `ACCOUNTANT`, `CLIENT`, `UNASSIGNED`). API routes get the caller via `getTenantContext()` in `src/lib/auth/tenant.ts`.
- **Work functions sit on top of RBAC, not instead of it.** `src/lib/work-roles/` derives a finer-grained job (sales, script_writer, editing_head, etc.) from `TeamMembership.title` text, scoped to the teams the person belongs to. A work function never grants a route/action the `UserRole` doesn't already allow — it only decides which queue/step a person sees. See `ROLES.md` before adding a role, queue, or permission.
- **Real-time channels are org-namespaced** via `src/lib/realtime/channel-scope.ts`; it is shared by server and client code, so keep it free of Node-only imports. The browser gets scoped Ably tokens from `/api/ably/token` and never sees `ABLY_API_KEY`.
- **Invoices** go out automatically on creation through `src/lib/invoices/dispatch.ts` (PDF + email + notification), with recipients resolved in `recipients.ts`. Overdue marking and reminders run from `POST /api/cron/invoices`, triggered daily by `.github/workflows/invoice-reminders.yml` using `CRON_SECRET`.
- Three audiences share one app: staff (`src/app/*`), `src/app/client-portal/` (the `CLIENT` role), and `src/app/super-admin/`. `src/app/api/mobile/` serves the mobile app.
- `docs/` holds audits, `implementation-plans/`, `changelog/` and `security/` notes. Check them before large changes. `ROLES.md` (role/work-queue mapping) and `TEST_GUIDE.md` (manual test guide) live at the repo root.
- Script generation (`src/app/api/scripts` and the Scripts feature) calls OpenAI (`OPENAI_API_KEY`, `OPENAI_SCRIPT_MODEL`).

## Conventions

- TypeScript is `strict: false` and many ESLint safety rules are off in `eslint.config.mjs` (`no-explicit-any`, `no-unused-vars`, `no-floating-promises`, `no-unsafe-*`). Lint won't flag these, so check them by hand, especially in `src/lib/db/`.
- Path alias `@/*` → `src/*`. shadcn components live in `src/components/ui/` (`components.json`; `.cursor/mcp.json` wires up the shadcn MCP).

## Deployment

Pushing to `main` triggers `.github/workflows/deploy.yml`: SSH to EC2, `git pull`, then `docker compose build` and `up -d`. The `migrate` service (Dockerfile target `migrator`) must complete before `app` starts. The server's `nginx.conf` is edited in place and protected with `skip-worktree`, so don't overwrite it. `vercel.json` also exists (region `sin1`, 30s API max duration).

## Env

Copy `.env.example`. Production uses `.env.production` (see `docker-compose.yml`). Login rate limiting is disabled, not fail-closed, when Redis is unset.
