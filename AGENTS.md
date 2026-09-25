# Repository Guidelines

Wynza ERP — a Next.js 15 (App Router) multi-tenant B2B platform for managing clients, shoots, content pipeline, staff, attendance, invoicing, and assets.
- Claude must not co-author the PR. Any PR created or updated by Claude must not include Claude as a co-author or contributor in the

## Project Structure & Module Organization

- `src/app/` — routes and colocated pages; `src/app/api/*` holds one folder per REST resource (clients, shoots, invoices, etc.); `src/app/super-admin/` is the platform-owner console; `src/app/client-portal/` is the client-facing surface.
- `src/lib/db/` — Prisma access layer. `tenant-extension.ts` auto-scopes every query on `TENANT_SCOPED_MODELS` to the signed-in user's `organizationId` — when adding a model that carries `organizationId`, register it in that set or it will leak across tenants.
- `src/lib/rbac/config.ts` — route/permission matrix for the 7 roles (`SUPER_ADMIN`, `DIRECTOR`, `PROJECT_MANAGER`, `TEAM_MANAGER`, `TEAM_MEMBER`, `ACCOUNTANT`, `CLIENT`); `middleware.ts` enforces it on every request via `canAccessRoute`.
- `src/lib/pubsub/` — Ably real-time publish helpers; `src/lib/cache/` — Redis (Upstash) cache helpers; `src/lib/email/` — Resend templates.
- `prisma/schema.prisma` — 45 models / 11 enums; `prisma/seed*.ts` seed superadmin, staff, and client data separately.
- `docs/` — architecture notes, phased implementation plans, and per-version changelogs; check `docs/changelog/` and `docs/implementation-plans/` before large changes to avoid redoing prior analysis.

## Build, Test, and Development Commands

- `npm run dev` — dev server with Turbopack.
- `npm run build` — runs `scripts/pre-build.js` then `next build`.
- `npm run lint` — ESLint (`next/core-web-vitals`, `next/typescript`).
- `npm test` — full Playwright suite; `npm run test:e2e` (frontend project only), `npm run test:api` (API project only), `npm run test:headed`, `npm run test:report`. Run a single spec with `npx playwright test tests/e2e/03-clients.spec.ts`.
- `npm run validate` — post-build deployment sanity checks (`scripts/validate-deployment.js`).
- Database: `npm run db:generate`, `db:push`, `db:migrate`, `db:migrate:deploy`, `db:studio`, `db:seed`, `db:seed:clients`, `db:seed:staff`, `db:seed:superadmin`.

## Coding Style & Naming Conventions

- TypeScript with `strict: false` and `noImplicitAny: false` (see `tsconfig.json`); path alias `@/*` → `src/*`.
- ESLint has `@typescript-eslint/no-explicit-any`, `no-unused-vars`, `no-non-null-assertion`, `ban-ts-comment`, and several `no-unsafe-*` rules turned **off** — the linter won't catch these; keep type-safety discipline manually, especially in `src/lib/db/`.
- UI built on shadcn/ui + Tailwind CSS v4; components generated via `components.json` live under `src/components/ui/`.

## Testing Guidelines

- Playwright, split into `frontend` (E2E, browser-based, depends on the `setup` project which authenticates via `tests/auth.setup.ts` and stores session state in `tests/.auth/`) and `api` (JSON-only) projects.
- Frontend E2E specs live in `tests/e2e/NN-name.spec.ts` (numbered by flow order); API specs in `tests/api/*.api.spec.ts`.
- Tests run sequentially (`fullyParallel: false`) against `http://localhost:3001` to avoid session/port conflicts; the Playwright config will reuse an already-running dev server or start one via `npm run dev`.

## Commit & Pull Request Guidelines

- Recent history favors Conventional Commit prefixes — `feat:`, `fix:` — with a concise, present-tense, lowercase summary (e.g. `feat: enforce access expiry for TRIAL and ACTIVE organizations`). Follow this format for new commits.
- No PR template is present in `.github/`; the only workflow is `.github/workflows/deploy.yml`.
 PR metadata.
