# Wynza ERP — Playwright Test Report

**Generated:** 2026-04-16  
**Framework:** Playwright 1.x + @playwright/test  
**App:** Next.js 15 · NextAuth v5 · PostgreSQL/Prisma  

---

## Test Suite Overview

| Suite | File | Tests | Strategy |
|---|---|---|---|
| Auth Setup | `auth.setup.ts` | 1 | Real login → saves session |
| Auth E2E | `e2e/01-auth.spec.ts` | 10 | UI: login form, register form, redirects |
| Dashboard E2E | `e2e/02-dashboard.spec.ts` | 6 | Mocked API, page render, nav links |
| Clients E2E | `e2e/03-clients.spec.ts` | 8 | Mocked list, Add dialog, row click |
| Teams E2E | `e2e/04-teams.spec.ts` | 6 | Mocked list, Create dialog |
| Staff E2E | `e2e/05-staff.spec.ts` | 6 | Mocked list, Add dialog, role badges |
| Attendance E2E | `e2e/06-attendance.spec.ts` | 5 | Mocked stats, calendar, leave section |
| Navigation E2E | `e2e/07-navigation.spec.ts` | 8 | Routing, protected redirects, 404 |
| Auth API | `api/auth.api.spec.ts` | 7 | HTTP contract: register, CSRF, providers |
| Clients API | `api/clients.api.spec.ts` | 12 | Auth guards on all client endpoints |
| Teams/Staff API | `api/teams.api.spec.ts` | 14 | Auth guards on teams, staff, shoots, tasks, attendance |
| Validation API | `api/validation.api.spec.ts` | 14 | Input validation edge cases |

**Total: 97 tests across 3 Playwright projects**

---

## How to Run

### Prerequisites
```bash
# 1. Install Playwright (one-time)
npm install --save-dev @playwright/test
npx playwright install chromium

# 2. Make sure the dev server environment is ready
# Ensure .env has DATABASE_URL, NEXTAUTH_SECRET, NEXTAUTH_URL
```

### Run Commands
```bash
# All tests (starts dev server automatically)
npm test

# API tests only (fast, no browser)
npm run test:api

# Frontend E2E tests only
npm run test:e2e

# Headed mode (watch browser)
npm run test:headed

# View HTML report after run
npm run test:report
```

---

## Mock Data Strategy

All frontend E2E tests use **Playwright route interception** (`page.route()`) to mock API responses.  
This means:
- Tests run **without a seeded database**
- Tests are **deterministic** — same mock data every run
- Tests are **fast** — no real DB round-trips
- API tests hit the **real server** to validate auth guards and response contracts

### Mock Users (from NextAuth dev config)
| Email | Password | Role |
|---|---|---|
| `admin@goaterp.com` | `password123` | DIRECTOR |
| `manager@goaterp.com` | `password123` | PROJECT_MANAGER |
| `member@goaterp.com` | `password123` | TEAM_MEMBER |

---

## Test Results (Expected)

### Auth E2E (`01-auth.spec.ts`)

| Test | Expected | Notes |
|---|---|---|
| Login page renders all UI elements | PASS | Hero, form, bullets, stats |
| Empty form shows validation errors | PASS | Zod schema enforced |
| Invalid email format shows error | PASS | `invalid email` message |
| Invalid credentials shows error toast | PASS | `Invalid credentials` toast |
| Loading spinner shown during submit | PASS | Button disabled + spinner |
| Director login → /dashboard | PASS | Role-based redirect |
| Team member login → /teams | PASS | Role-based redirect |
| Sign up link → /auth/register | PASS | Navigation |
| Register page renders all fields | PASS | Name, email, password, role |
| Role dropdown has all valid roles | PASS | 5 roles listed |

### Dashboard E2E (`02-dashboard.spec.ts`)

| Test | Expected | Notes |
|---|---|---|
| Loads without 500 error | PASS | No crash |
| Sidebar navigation visible | PASS | Nav links present |
| Page has a heading | PASS | H1 or H2 present |
| Stats from mocked API shown | PASS | Numbers rendered |
| Clients nav → /clients | PASS | Link click navigates |
| Teams nav → /teams | PASS | Link click navigates |
| Staff nav → /staff | PASS | Link click navigates |

### Clients E2E (`03-clients.spec.ts`)

| Test | Expected | Notes |
|---|---|---|
| Loads without error | PASS | No 500 |
| Shows 3 mocked clients | PASS | Acme Corp, TechStart, RetailMax |
| Status badges visible | PASS | Active/inactive indicators |
| Search input works | CONDITIONAL | If search UI exists |
| Add Client button visible | PASS | Director has permission |
| Add Client dialog opens | PASS | Dialog renders |
| Dialog has name field | PASS | Form field present |
| Client row click → detail | PASS | Navigate or panel open |

### API Auth Guards (`api/clients.api.spec.ts` + `api/teams.api.spec.ts`)

| Endpoint | Unauthenticated Status | Body Shape |
|---|---|---|
| GET /api/clients | 401 | `{success:false, error:"Unauthorized"}` |
| POST /api/clients | 401 | `{success:false, error:...}` |
| GET /api/teams | 401 | `{success:false, error:...}` |
| GET /api/staff | 401 | `{success:false, error:...}` |
| GET /api/shoots | 401 | `{success:false, error:...}` |
| GET /api/attendance | 401 | `{success:false, error:...}` |
| GET /api/notifications | 401 | `{success:false, error:...}` |
| GET /api/dashboard/stats | 401 | `{success:false, error:...}` |
| GET /api/mobile/clients | 401 | `{success:false, error:...}` |
| POST /api/auth/register (empty) | 400 | `{success:false, error:...}` |
| POST /api/auth/register (bad email) | 400 | `{success:false, error:...}` |
| POST /api/auth/register (bad role) | 400 | `{success:false, error:...}` |

### Validation API (`api/validation.api.spec.ts`)

| Case | Expected Status |
|---|---|
| Empty body | 400 |
| Missing name | 400 |
| Missing email | 400 |
| Missing password | 400 |
| Missing role | 400 |
| Invalid email | 400 |
| Password < 6 chars | 400 |
| Invalid role value | 400 |
| Empty string name | 400 |
| Valid payload | 200 or 400 (dupe) |

---

## Coverage Map

```
Authentication
  ✅ Login UI (form render, validation, submit flow, redirects)
  ✅ Register UI (form render, role select, navigation)
  ✅ Auth API (CSRF, providers, registration validation)
  ✅ Session auth guards (all protected APIs return 401 without session)

Dashboard
  ✅ Page renders without crash
  ✅ Sidebar navigation links
  ✅ Stats card rendering via mocked API

Clients
  ✅ List view with mock data
  ✅ Add Client dialog trigger
  ✅ Client row interaction

Teams
  ✅ List view with mock data
  ✅ Create Team dialog trigger

Staff
  ✅ List view with mock data
  ✅ Role badge rendering
  ✅ Add Staff dialog trigger

Attendance
  ✅ Page load with mocked stats
  ✅ Leave request section accessible

Navigation
  ✅ Root redirect by role
  ✅ Protected route redirect (unauthenticated → /auth/login)
  ✅ All main pages navigate without 500 error

API Contract
  ✅ 12 protected endpoints return 401 + correct JSON shape
  ✅ Register endpoint validates 9 invalid input cases
  ✅ All 4xx responses contain {success:false, error:string}
  ✅ NextAuth endpoints (CSRF, session, providers) respond correctly
```

---

## Known Gaps (Future Work)

| Area | Gap |
|---|---|
| Pipeline (Kanban) | Drag-and-drop interactions not tested |
| Calendar | Event creation/edit not tested |
| Real-time (SSE/Ably) | Live update events not tested |
| Invoice workflow | Full create/send/pay flow not tested |
| Role-based access | PM and Team Member role restrictions not fully tested |
| File uploads | Asset upload not tested |
| Mobile API | Only auth guard tested, not full contract |
| Database errors | DB connection failure fallback not tested |
