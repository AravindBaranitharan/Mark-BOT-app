# Mark Bot

A multi-tenant B2B ERP for agencies and production teams. It manages clients, shoots, the content pipeline, staff and attendance, invoicing and assets in a single Next.js app, with real-time updates and role-based access.

---

## Features

### Operations
- **Dashboard and analytics**: KPI cards, revenue trend, shoot activity, task completion and attendance overview.
- **Clients**: client profiles, team assignment, billing cycle, posting schedules and monthly client topics.
- **Shoots**: scheduling and stage tracking per client.
- **Content pipeline**: drag-and-drop Kanban board with topic tags, due dates, assignee notifications and a personal "My work" dashboard. Topics flow through script, shoot and reels stages.
- **Scripts**: AI-assisted script generation (OpenAI) with a persistent library.
- **Assets**: S3 uploads, an approval workflow and a deliverables area for clients.

### Finance
- **Invoicing**: invoices are sent automatically on creation (PDF, email and in-app notification). A daily cron endpoint marks overdue invoices and sends reminders.
- **Salary**: salary records with loss-of-pay deductions calculated from leave taken.

### Staff and HR
- **Staff management**: profiles, roles, skills and account creation.
- **Attendance**: daily check-in and check-out, work from home and leave.
- **Leave**: requests, approvals, monthly balances, carry-over and a team leave calendar.
- **Permission requests**: half-day and short-leave approval flow.

### Platform
- **Three audiences, one app**: staff (`src/app/*`), a client portal for the `CLIENT` role (`src/app/client-portal/`) and a super-admin area (`src/app/super-admin/`). `src/app/api/mobile/` serves a mobile app.
- **Real-time notifications** over Ably, with channels namespaced per organization.
- **Activity logs** for major actions.

---

## Architecture

- **Multi-tenancy in the data layer.** A Prisma client extension (`src/lib/db/tenant-extension.ts`) filters every tenant-scoped model by the caller's `organizationId`, so individual queries don't have to. Any new model with an `organizationId` column must be added to `TENANT_SCOPED_MODELS`. Use `src/lib/db/assert-owned.ts` before trusting a client-supplied id as a foreign key.
- **Two-layer authorization.** `middleware.ts` gates routes with `canAccessRoute` (`src/lib/rbac/config.ts`). Write-path API routes check `hasPermission` / `ACTION_PERMISSIONS` (`src/lib/rbac/guard.ts`). Roles are the `UserRole` enum in `prisma/schema.prisma`, including `UNASSIGNED` and `SUPER_ADMIN`.
- **Scoped real-time.** The browser gets short-lived Ably tokens from `/api/ably/token` and never sees `ABLY_API_KEY`.
- **Invoice automation.** `src/lib/invoices/dispatch.ts` handles PDF, email and notification. Overdue marking and reminders run from `POST /api/cron/invoices`, authenticated with `CRON_SECRET`.

---

## Tech stack

| Layer | Technology |
|---|---|
| Framework | Next.js 15 (App Router, Turbopack) |
| Language | TypeScript |
| Styling | Tailwind CSS v4 + shadcn/ui |
| Auth | NextAuth.js v5 (JWT sessions) |
| Database | PostgreSQL + Prisma ORM |
| Cache / rate limiting | Redis |
| Real-time | Ably |
| File storage | AWS S3 |
| Email | Resend |
| AI | OpenAI |
| Validation | Zod + React Hook Form |
| Tests | Playwright |

---

## Getting started

### Prerequisites
- Node.js 18+
- PostgreSQL 14+
- Redis

### Setup

```bash
git clone <your-repo-url>
cd <repo>
npm install

cp .env.example .env        # then fill in the values below

npm run db:migrate:deploy   # apply migrations
npm run db:generate         # generate the Prisma client
npm run db:seed             # optional sample data

npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Environment variables

See `.env.example` for the full list. The main ones:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `AUTH_SECRET`, `AUTH_TRUST_HOST` | NextAuth configuration |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION`, `AWS_S3_BUCKET_NAME` | S3 file storage |
| `REDIS_URL`, `REDIS_PASSWORD`, `REDIS_TLS` | Redis (also backs login rate limiting, which is disabled if unset) |
| `ABLY_API_KEY` | Real-time, server-side only |
| `RESEND_API_KEY` | Transactional email |
| `OPENAI_API_KEY`, `OPENAI_SCRIPT_MODEL` | Script generation |
| `CRON_SECRET` | Bearer token for `/api/cron/*` |
| `SEED_ORGANIZATION_ID` | Optional: org to seed clients and staff into |

---

## Scripts

```bash
npm run dev                 # development server (Turbopack)
npm run build               # production build (runs prisma generate first)
npm run start               # production server
npm run lint                # ESLint
npm run validate            # post-build deployment checks

npm run db:migrate          # create/apply a migration in development
npm run db:migrate:deploy   # apply existing migrations (production)
npm run db:studio           # Prisma Studio
npm run db:seed             # base seed
npm run db:seed:clients     # seed clients
npm run db:seed:staff       # seed staff
npm run db:seed:superadmin  # seed a super-admin user
```

Production only applies migrations (never `db push`), so schema changes need a new folder under `prisma/migrations/`.

### Tests

Tests use Playwright and expect the app on `localhost:3001`.

```bash
npm test                                      # everything
npm run test:e2e                              # frontend project
npm run test:api                              # API project
npx playwright test tests/e2e/03-clients.spec.ts   # a single spec
```

---

## Deployment

- **Docker Compose**: the `migrate` service must finish before `app` starts.
- **Vercel**: `vercel.json` is included (region `sin1`, 30s API max duration).
- **Invoice reminders**: a scheduled job must call `POST /api/cron/invoices` daily with `Authorization: Bearer $CRON_SECRET`. The bundled GitHub Actions workflow (`.github/workflows/invoice-reminders.yml`) does this, and needs `CRON_SECRET` and `APP_URL` repository secrets.

---

## Project structure

```
src/
├── app/            # staff pages, client-portal/, super-admin/, api/
├── components/     # layout, pipeline, settings, ui (shadcn)
└── lib/
    ├── auth/       # NextAuth config, tenant context
    ├── db/         # Prisma client, tenant extension, ownership checks
    ├── invoices/   # dispatch and recipient resolution
    ├── rbac/       # route and action permissions
    └── realtime/   # org-scoped Ably channels
prisma/
├── schema.prisma
├── migrations/
└── seed*.ts
docs/               # audits, implementation plans, changelog
tests/              # Playwright specs
```

---

## License

Released under the [MIT License](LICENSE).
