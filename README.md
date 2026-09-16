# Wynza ERP

Internal ERP system built for **Wynza Digital Marketing** — a full-stack platform to manage clients, shoots, content pipeline, staff, attendance, invoicing, assets, and real-time notifications.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 15 (App Router, Turbopack) |
| Language | TypeScript |
| Styling | Tailwind CSS v4 + shadcn/ui |
| Auth | NextAuth.js v5 |
| Database | PostgreSQL + Prisma ORM |
| Cache | Redis (Upstash) |
| Real-time | Ably (pub/sub) |
| File Storage | AWS S3 (ap-south-1) |
| Email | Resend |
| AI | OpenAI (script generation) |
| Validation | Zod + React Hook Form |

---

## Features

### Core Modules
- **Dashboard** — KPI cards, revenue trend, shoot activity, task completion, attendance overview
- **Clients** — Client profiles, team assignment, billing cycle, posting schedules, client portal
- **Shoots** — Shoot scheduling, stage tracking, shoot pipeline per client
- **Pipeline & Tasks** — Kanban board (drag-and-drop), task detail/edit dialog, due dates, assignee notifications
- **Assets** — S3 file upload, approval workflow, client deliverables portal
- **Invoicing** — Invoice creation, status tracking (Draft → Sent → Paid → Overdue), financial analytics
- **Scripts** — AI-powered script generator (OpenAI), persistent library with View/Edit/Download
- **Analytics** — Revenue trend, invoice status, shoot activity, task completion, attendance breakdown

### Staff & HR
- **Staff Management** — Profiles, roles, hire date, skills, account creation
- **Attendance** — Daily check-in/check-out, WFH, leave, hourly check-ins
- **Leave Requests** — Apply, approve/reject, monthly balance tracking
- **Permission Requests** — Half-day/short leave approval flow

### System
- **Real-time Notifications** — Ably-powered bell notifications (task assigned, asset approved/rejected)
- **Settings** — Profile edit, password change, sidebar customization, system status
- **Logs** — Activity log for all major actions
- **Client Portal** — Separate login for clients to view approved deliverables

### RBAC (6 roles)
`DIRECTOR` · `PROJECT_MANAGER` · `TEAM_MANAGER` · `TEAM_MEMBER` · `ACCOUNTANT` · `CLIENT`

---

## Getting Started

### Prerequisites
- Node.js 18+
- PostgreSQL 14+
- Redis (Upstash or local)

### Installation

```bash
# 1. Clone and install
git clone https://github.com/AravindBaranitharan/Mark-BOT.git
cd Mark-BOT
npm install

# 2. Set up environment variables
cp .env.example .env
# Fill in DATABASE_URL, NEXTAUTH_SECRET, AWS keys, Ably key, Resend key, OpenAI key

# 3. Run database migrations
npx prisma migrate deploy
npx prisma generate

# 4. Seed initial data (optional)
npx prisma db seed

# 5. Start development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000)

---

## Environment Variables

```env
# Database
DATABASE_URL="postgresql://user:password@localhost:5432/wynza_erp"

# Auth
NEXTAUTH_URL="http://localhost:3000"
NEXTAUTH_SECRET="your-secret"

# AWS S3
AWS_ACCESS_KEY_ID=
AWS_SECRET_ACCESS_KEY=
AWS_REGION=ap-south-1
AWS_S3_BUCKET_NAME=

# Redis (Upstash)
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=

# Ably (real-time) — server-only; the browser gets short-lived tokens from /api/ably/token
ABLY_API_KEY=

# Email (Resend)
RESEND_API_KEY=

# AI (OpenAI)
OPENAI_API_KEY=
```

---

## Database

```bash
npx prisma migrate deploy     # Apply migrations
npx prisma generate           # Regenerate client
npx prisma studio             # Open DB GUI
npx prisma db seed            # Seed sample data
```

---

## Scripts

```bash
npm run dev        # Development server (Turbopack)
npm run build      # Production build
npm run start      # Production server
npm run lint       # ESLint
```

---

## Project Structure

```
src/
├── app/
│   ├── api/              # API routes
│   ├── dashboard/        # Dashboard page
│   ├── clients/          # Client management
│   ├── shoots/           # Shoot management
│   ├── pipeline/         # Kanban task board
│   ├── assets/           # Asset manager
│   ├── invoicing/        # Invoicing
│   ├── analytics/        # Analytics & reports
│   ├── scripts/          # AI script generator
│   ├── logs/             # Activity logs
│   ├── settings/         # System settings
│   └── client-portal/    # Client-facing portal
├── components/
│   ├── layout/           # Sidebar, dashboard layout
│   ├── pipeline/         # Kanban board, task dialogs
│   ├── ui/               # shadcn/ui base components
│   └── settings/         # Settings components
├── lib/
│   ├── auth/             # NextAuth config
│   ├── cache/            # Redis cache helpers
│   ├── db/               # Prisma client & services
│   ├── email/            # Resend email templates
│   ├── rbac/             # Role-based access config
│   └── pubsub/           # Ably publish helpers
prisma/
├── schema.prisma         # Database schema (40+ models)
├── migrations/           # Migration history
└── seed.ts               # Seed data
```

---

## License

Private — All rights reserved © Wynza Digital Marketing
