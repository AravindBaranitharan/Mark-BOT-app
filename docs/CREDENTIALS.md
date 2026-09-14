# Project Credentials & Environment Configuration Guide

Wynza ERP is a multi-tenant Next.js 15 (App Router) platform backed by PostgreSQL (Prisma ORM), Redis (Upstash) caching, Ably real-time pub/sub, AWS S3 object storage, Resend email service, OpenAI generative AI, and Microsoft Clarity analytics.

---

## 1. Tiers of Necessity: What Is Actually Needed to Run?

To run the project, credentials fall into three distinct tiers:

```
┌─────────────────────────────────────────────────────────────┐
│ Tier 1: Strictly Required (App will NOT boot or login)     │
│ • DATABASE_URL                                              │
│ • NEXTAUTH_SECRET (or AUTH_SECRET)                          │
│ • NEXTAUTH_URL                                              │
│ • Initial Seed / User Login Credentials                     │
└──────────────────────────────┬──────────────────────────────┘
                               │
┌──────────────────────────────▼──────────────────────────────┐
│ Tier 2: Core Platform Services (Graceful degradation)       │
│ • ABLY_API_KEY, server-only (Live sync)                     │
│ • REDIS_URL (Query caching & invalidation)                  │
│ • AWS S3 Keys (File & media uploads)                        │
└──────────────────────────────┬──────────────────────────────┘
                               │
┌──────────────────────────────▼──────────────────────────────┐
│ Tier 3: Feature-Specific Add-Ons (Isolated modules)         │
│ • RESEND_API_KEY (System email notifications)               │
│ • OPENAI_API_KEY (AI script generation & voice profiles)    │
│ • NEXT_PUBLIC_CLARITY_PROJECT_ID (Session recordings)       │
│ • UPSTASH_REDIS_REST_* (Edge rate limiting)                 │
└─────────────────────────────────────────────────────────────┘
```

---

## 2. Tier 1: Strictly Required Credentials (The Bare Minimum)

Without these three credentials, the application cannot connect to storage, run migrations, or authenticate sessions.

| Environment Variable | Scope | Description & Use Case |
|---|---|---|
| `DATABASE_URL` | Server | **PostgreSQL Connection URI** (`postgresql://user:password@localhost:5432/wynza_erp`). Required for Prisma Client to connect to the database, apply migrations (`prisma migrate deploy`), run seeds, and execute all tenant-scoped queries. |
| `NEXTAUTH_SECRET` / `AUTH_SECRET` | Server | **Session Encryption Secret**. A strong random 32+ character secret used by NextAuth v5 to encrypt and sign JWT tokens, cookies, and mobile Bearer tokens. |
| `NEXTAUTH_URL` / `AUTH_URL` | Server | **Application Base URL** (e.g., `http://localhost:3000` in dev or `https://app.yourdomain.com` in prod). Required for NextAuth callback redirect resolution and absolute URLs. |

### Minimum Development Setup

Create a `.env.local` file containing at least:
```env
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/wynza_erp"
NEXTAUTH_SECRET="a-very-secure-and-random-secret-key-at-least-32-chars-long"
NEXTAUTH_URL="http://localhost:3000"
AUTH_TRUST_HOST="true"
```

---

## 3. Tier 2: Core Platform Services (Recommended for Full Functionality)

The application handles missing Tier 2 variables with defensive fallbacks (no-ops or disabled states), but major workflows will be degraded:

### 3.1 Real-Time Synchronization (Ably)
*Used across Calendar shoots, task pipeline kanban, deadlines, attendance, notifications, reels, and clients list.*

- `ABLY_API_KEY` *(Server only)*: Root API key. Used in `src/lib/realtime.ts` to publish events when data mutates, and in `src/app/api/ably/token/route.ts` to mint short-lived, per-user, channel-scoped tokens for the browser. **Never** put this (or any Ably key) in a `NEXT_PUBLIC_*` variable — the browser authenticates via `authUrl: "/api/ably/token"` (Ably Token Auth), which requires a valid NextAuth session and returns a capability-limited token, not the raw key. If `ABLY_API_KEY` is missing, both publish and the token endpoint are a no-op/503 and the UI falls back to manual refresh.

### 3.2 Cache Layer (Redis / Upstash)
*Used for caching dashboard metrics, client lists, teams, calendar shoots, and attendance.*

- `REDIS_URL` *(Server)*: Redis connection string (`redis://...`).
- `REDIS_PASSWORD` *(Server, Optional)*: Password if Redis requires authentication.
- `REDIS_TLS` *(Server, Optional)*: Set `"false"` if connecting to local non-TLS Redis.
- *Fallback behavior:* If `REDIS_URL` is omitted, `isCacheAvailable()` returns `false` and all requests query PostgreSQL directly.

### 3.3 Media & Deliverables Storage (AWS S3)
*Used in Assets manager, shoot deliverables, and client portal.*

- `AWS_ACCESS_KEY_ID` *(Server)*: IAM access key.
- `AWS_SECRET_ACCESS_KEY` *(Server)*: IAM secret key.
- `AWS_REGION` *(Server)*: S3 bucket region (defaults to `ap-south-1`).
- `AWS_S3_BUCKET_NAME` / `AWS_S3_BUCKET` *(Server)*: Bucket name.
- *Fallback behavior:* If missing, asset upload APIs (`/api/assets/upload`) will return an error when a user tries to upload files.

---

## 4. Tier 3: Feature-Specific Add-Ons

These are only needed if you are using specific submodules:

### 4.1 Transactional Email (Resend)
- `RESEND_API_KEY` *(Server)*: API key for sending emails via `src/lib/email/service.ts`.
- `EMAIL_FROM` *(Server, Optional)*: Custom sender identity (defaults to `"Mark Bot ERP <noreply@wynza.in>"`).
- *Use Case:* Shoot booking alerts, asset approval/rejection notifications, account invitation emails.

### 4.2 Generative AI (OpenAI)
- `OPENAI_API_KEY` *(Server)*: API key for OpenAI.
- `OPENAI_SCRIPT_MODEL` *(Server, Optional)*: Model override (defaults to `"gpt-4o-mini"`).
- *Use Case:* AI Video Script Generator (`/scripts`) and client Voice Profile training.

### 4.3 Behavioral Analytics (Microsoft Clarity)
- `NEXT_PUBLIC_CLARITY_PROJECT_ID` *(Client)*: Clarity project identifier.
- *Use Case:* Client session recording, heatmaps, and frontend behavioral analytics.

### 4.4 Edge Rate Limiting (Upstash REST)
- `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` *(Server)*: REST credentials for `@upstash/ratelimit`.
- *Use Case:* Sliding-window rate limiting on edge/serverless API routes.

---

## 5. System User Accounts & Seed Credentials

### 5.1 Super Admin (Platform Owner)
Created via `npm run db:seed:superadmin`:
- **Email:** `abinavsivakumar18@gmail.com`
- **Password:** Configured via `SUPER_ADMIN_PASSWORD` (defaults to `MarkBot@2026`).
- **Use Case:** Access to `/super-admin` console to manage organizations, subscription tiers, and system health.

### 5.2 Development Seed Users (7 RBAC Roles)
Created via `npm run db:seed`:
- **Default Password for all seeded accounts:** `bot@2026`

| Role | Email | Use Case |
|---|---|---|
| `DIRECTOR` | `aravindbaranitharan@gmail.com` | Full organizational administrative rights, finance, client management, team allocations. |
| `PROJECT_MANAGER` | `bot@thebotcompany.in` | Production workflows, shoot scheduling, task delegations, Kanban pipeline. |
| `TEAM_MANAGER` | `tharun@thebotcompany.in` | Managing team-specific deadlines, team members, daily postings. |
| `ACCOUNTANT` | `madhan@thebotcompany.in` | Invoices, revenue tracking, billing cycle status. |
| `TEAM_MEMBER` | `mohan@thebotcompany.in` | Daily todos, attendance check-in/out, assigned deadline execution. |
| `CLIENT` | `rahul@fitlifestudio.in` | Client Portal login to review deliverables and approve/reject assets. |

### 5.3 Automated E2E Testing (Playwright)
Defined in `tests/fixtures/mock-data.ts`:
- **Password:** `password123`
- `admin@goaterp.com` (`DIRECTOR`)
- `manager@goaterp.com` (`PROJECT_MANAGER`)
- `member@goaterp.com` (`TEAM_MEMBER`)

---

## 6. Security Rules

1. **Client Isolation:** Never expose server secrets (`DATABASE_URL`, `REDIS_*`, `AWS_SECRET_ACCESS_KEY`, `RESEND_API_KEY`, `ABLY_API_KEY`, `OPENAI_API_KEY`, `NEXTAUTH_SECRET`) in `NEXT_PUBLIC_*` variables.
2. **Environment Files:** Keep `.env` and `.env.local` in `.gitignore` to prevent leaking credentials to git history.
