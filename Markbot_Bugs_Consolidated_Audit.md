# Markbot - Bugs - Consolidated Audit Report

Total Issues Audited: 35

## Overview Table

| ID | Category | Severity | Issue Summary | Audit Status | Resolution Status | Source |
| --- | --- | --- | --- | --- | --- | --- |
| ARCH-01 | Security | Critical | Prisma tenant-scoping extension resolves scope via NextAuth cookie session (auth... | Confirmed | **Completed** | ARCH #1 |
| ARCH-02 | Security | Critical | Redis cache tenant-prefix (resolveTenantPrefix()) also relies on auth(); mobile ... | Confirmed | **Completed** | ARCH #2 |
| ARCH-03 | Security | Critical | Full Ably API key (NEXT_PUBLIC_ABLY_CLIENT_KEY) is inlined into the public brows... | Confirmed | **Completed** | ARCH #3 |
| ARCH-04 | Security | High | The RBAC action-permission matrix (ACTION_PERMISSIONS, canPerformAction, canEdit... | Confirmed | **Completed** | ARCH #4 |
| ARCH-05 | Security | High | No rate-limiting library, middleware, or config exists anywhere (app, nginx, Ver... | Confirmed | **Completed** | ARCH #5 |
| ARCH-06 | Security | High | POST /api/scripts/generate checks only that a session exists - no role check, no... | Confirmed | **Pending** | ARCH #6 |
| ARCH-07 | Security | High | No MFA (TOTP/OTP/WebAuthn) exists anywhere on the platform, including for SUPER_... | Confirmed | **Pending** | ARCH #7 |
| ARCH-08 | Security | High | Admin-triggered password resets (staff & client) return the plaintext temp passw... | Confirmed | **Pending** | ARCH #8 |
| ARCH-09 | Security | Medium | POST /api/auth/change-password skips current/temp-password verification entirely... | Confirmed | **Completed** | ARCH #9 |
| ARCH-10 | Security | Medium | Asset upload has no server-side MIME allowlist or file-size cap; only the generi... | Confirmed | **Completed** | ARCH #10 |
| ARCH-11 | Security | Medium | Role/org claims are cached in the JWT at sign-in and only refresh on explicit cl... | Confirmed | **Completed** | ARCH #11 |
| ARCH-12 | Security | Low | POST /api/super-admin/organizations returns the new director's plaintext temp pa... | Confirmed | **Pending** | ARCH #12 |
| BACK-01 | Security | Critical | publish() sends messages to Redis/Ably on channel names not namespaced by organi... | Confirmed | **Completed** | BACK #1 |
| BACK-02 | Security | Medium | POST /api/tasks accepts projectId/assigneeId from the request body with no check... | Confirmed | **Completed** | BACK #2 |
| BACK-03 | Backend/Scalability | Medium | GET /api/clients, /invoices, /staff, /reels, /salary, /topics, /deadlines, /dail... | Confirmed | **Completed** | BACK #3 |
| BACK-04 | Backend/Scalability | Medium | GET /api/shoots and taskService.findAll cap results via a hard take (500-2000) w... | Confirmed | **Completed** | BACK #4 |
| BACK-05 | Backend/Scalability | Low | GET /api/mobile/dashboard/stats computes aggregates by pulling full row sets int... | Confirmed | **Completed** | BACK #5 |
| FRONT-01 | Security | Critical | Same root cause as ARCH-03 - the raw Ably key is embedded and used directly in a... | Confirmed | **Pending** | FRONT #1 |
| FRONT-02 | Security | Medium | Multiple components gate action buttons behind client-computed role checks (e.g.... | Confirmed | **Pending** | FRONT #2 |
| FRONT-03 | Frontend/Scalability | High | No client-side pagination, infinite scroll, or list virtualization anywhere; Cli... | Confirmed | **Pending** | FRONT #3 |
| FRONT-04 | Frontend/Scalability | Medium | clients/page.tsx re-fetches the entire client list on every clients:created/upda... | Confirmed | **Pending** | FRONT #4 |
| FRONT-05 | Frontend/Scalability | Low | The Kanban board (@dnd-kit) has no virtualization - every task card in every col... | Confirmed | **Pending** | FRONT #5 |
| BIZ-01 | Business Logic | High | leave-requests/[id]/approve/route.ts only checks the caller's role is DIRECTOR/P... | Confirmed (item #11 on QA list) | **Pending** | User QA + code review |
| BIZ-02 | Business Logic | Critical (per reporter) | An organization's access is only cut off when trialEndsAt is set and in the past... | Confirmed as a deliberate code path; business-policy intent needs confirmation | **Completed** | User QA (item #18) + code review |
| REL-01 | Reliability | Medium | settings/page.tsx:59-61 - s3Configured, emailConfigured read a NEXT_PUBLIC_* env... | Confirmed | **Pending** | User QA (item #2) + code review |
| UX-01 | UI/UX | Low | Emoji characters are used in place of icons/labels in various parts of the UI. | Reported | **Completed** | User QA (item #1) |
| UX-02 | UI/UX | Low | next-themes is a dependency but only referenced inside sonner.tsx's internal the... | Confirmed (dependency present, unused) | **Completed** | User QA (item #3) |
| UX-03 | UI/UX (Security-adjacent) | Low-Medium | change-password/route.ts never compares the new password against the current pas... | Confirmed | **Completed** | User QA (item #4) |
| UX-04 | UI/UX (Security-adjacent) | Low | The confirm-password field in Settings has no onPaste/onCopy restriction, so the... | Confirmed | **Completed** | User QA (item #5) |
| UX-05 | UI/UX | Low | Cards on the Teams page (and reportedly others) look interactive but don't respo... | Needs further check (per reporter) | **Completed** | User QA (item #6) |
| UX-06 | UI/UX | Medium | No mobile-responsive sidebar variant exists - no hamburger/drawer pattern or bre... | Confirmed | **Pending** | User QA (item #7) |
| UX-07 | UI/UX | Low | Long dropdown/select lists reportedly lack a visible scrollbar. | Reported | **Pending** | User QA (item #8) |
| FUNC-01 | Functional Bug | Medium | Bulk attendance marking reportedly doesn't visually update after the action comp... | Reported | **Completed** | User QA (item #9) |
| UX-08 | UI/UX | Low | Inconsistent button spacing and coloring at large screen widths. | Reported | **Completed** | User QA (item #17) |
| UX-09 | UI/UX | Low | General UI polish needed in the super-admin panel (no specific components enumer... | Reported | **Pending** | User QA (item #19) |

---

## Detailed Issue Breakdown

### [ARCH-01] Prisma tenant-scoping extension resolves scope via NextAuth cookie session (auth()); mobile app uses a separate Bearer JWT that never creates one, so resolveScope() returns null and org filtering is skipped.

- **Category:** Security
- **Severity:** Critical
- **Audit Status:** Confirmed
- **Resolution Status:** **Completed**
- **Source:** ARCH #1

#### Impact
Any mobile user can read/write every organization's data via /api/mobile/* (confirmed in mobile/tasks/route.ts:57).

#### Mitigation Approaches
1. **Approach 1:** Embed organizationId in the mobile JWT and make resolveScope() decode it when no cookie session exists.
2. **Approach 2:** Retire the custom mobile JWT in favor of NextAuth's own session mechanism.
3. **Approach 3:** Stop-gap: add explicit organizationId filters to every /api/mobile/* handler as defense in depth.

---

### [ARCH-02] Redis cache tenant-prefix (resolveTenantPrefix()) also relies on auth(); mobile requests collapse into the shared t:_global: namespace.

- **Category:** Security
- **Severity:** Critical
- **Audit Status:** Confirmed
- **Resolution Status:** **Completed**
- **Source:** ARCH #2

#### Impact
Cached data from one org's mobile traffic can be served to a different org's mobile user within the cache TTL.

#### Mitigation Approaches
1. **Approach 1:** Fix alongside ARCH-01 once the JWT carries organizationId.
2. **Approach 2:** Skip caching entirely when no organization can be resolved instead of writing to t:_global:.
3. **Approach 3:** Add a test asserting no mobile-only request ever produces a t:_global: write for tenant data.

---

### [ARCH-03] Full Ably API key (NEXT_PUBLIC_ABLY_CLIENT_KEY) is inlined into the public browser bundle and used directly by the client SDK.

- **Category:** Security
- **Severity:** Critical
- **Audit Status:** Confirmed
- **Resolution Status:** **Completed**
- **Source:** ARCH #3

#### Impact
Anyone loading the (unauthenticated) login page can extract the key and subscribe/publish to any channel across every organization.

#### Mitigation Approaches
1. **Approach 1:** Implement Ably Token Auth - a server endpoint mints short-lived, per-user, channel-scoped tokens.
2. **Approach 2:** Restrict the key's capabilities in the Ably dashboard as an immediate stop-gap.
3. **Approach 3:** Namespace channel names by org (see BACK-01) so a leaked/broad key can't cross tenants by name alone.

---

### [ARCH-04] The RBAC action-permission matrix (ACTION_PERMISSIONS, canPerformAction, canEditOwnResource) is defined but never called anywhere; middleware.ts excludes all /api/* from route-permission checks.

- **Category:** Security
- **Severity:** High
- **Audit Status:** Confirmed
- **Resolution Status:** **Completed**
- **Source:** ARCH #4

#### Impact
Enforcement is ad hoc per-route; some routes (e.g. mobile/tasks) have no role check at all.

#### Mitigation Approaches
1. **Approach 1:** Wire canPerformAction() into every write-path route as a shared guard.
2. **Approach 2:** If superseded by per-route checks, delete the dead code.
3. **Approach 3:** Add a lint/review rule requiring the shared guard on new mutating routes.

---

### [ARCH-05] No rate-limiting library, middleware, or config exists anywhere (app, nginx, Vercel); neither login endpoint has lockout/CAPTCHA.

- **Category:** Security
- **Severity:** High
- **Audit Status:** Confirmed
- **Resolution Status:** **Completed**
- **Source:** ARCH #5

#### Impact
Unlimited credential-stuffing/brute-force against any known email; mobile JWT valid 30 days with no revocation.

#### Mitigation Approaches
1. **Approach 1:** Add Redis-backed rate limiting (@upstash/ratelimit) keyed by IP+email on both login routes.
2. **Approach 2:** Add CAPTCHA after N failed attempts.
3. **Approach 3:** Shorten mobile JWT lifetime + add a refresh-token flow.

---

### [ARCH-06] POST /api/scripts/generate checks only that a session exists - no role check, no per-user/org quota - before calling the paid OpenAI API.

- **Category:** Security
- **Severity:** High
- **Audit Status:** Confirmed
- **Resolution Status:** **Pending**
- **Source:** ARCH #6

#### Impact
Any authenticated account (even one without UI access to this feature) can loop the endpoint and run up unbounded OpenAI billing.

#### Mitigation Approaches
1. **Approach 1:** Add the missing role check matching ROUTE_PERMISSIONS.
2. **Approach 2:** Add a per-org daily/monthly generation quota (DB or Redis).
3. **Approach 3:** Add per-user rate limiting via the same Redis primitive as ARCH-05.

---

### [ARCH-07] No MFA (TOTP/OTP/WebAuthn) exists anywhere on the platform, including for SUPER_ADMIN.

- **Category:** Security
- **Severity:** High
- **Audit Status:** Confirmed
- **Resolution Status:** **Pending**
- **Source:** ARCH #7

#### Impact
Combined with ARCH-05, a single leaked/guessed password fully compromises any account, including the platform super-admin.

#### Mitigation Approaches
1. **Approach 1:** Add TOTP-based MFA, prioritizing DIRECTOR/SUPER_ADMIN first.
2. **Approach 2:** Add WebAuthn/passkey support as a phishing-resistant alternative.
3. **Approach 3:** Interim: email OTP confirmation for the highest-risk actions (super-admin org actions, password resets).

---

### [ARCH-08] Admin-triggered password resets (staff & client) return the plaintext temp password in the JSON response instead of emailing it, and send no notification to the account owner; no self-service forgot-password flow exists at all.

- **Category:** Security
- **Severity:** High
- **Audit Status:** Confirmed
- **Resolution Status:** **Pending**
- **Source:** ARCH #8

#### Impact
Admin must relay the password out-of-band; a malicious/compromised Director or PM can silently take over any staff/client account with zero signal to the real owner.

#### Mitigation Approaches
1. **Approach 1:** Email the temp password to the account owner (Resend integration already exists) instead of returning it in the response.
2. **Approach 2:** Send a 'your password was changed' notification (email + in-app) on every reset/change.
3. **Approach 3:** Build a proper self-service forgot-password flow (signed, time-limited token) so admin resets aren't the only recovery path.

---

### [ARCH-09] POST /api/auth/change-password skips current/temp-password verification entirely whenever requirePasswordChange is true - only an active session is required.

- **Category:** Security
- **Severity:** Medium
- **Audit Status:** Confirmed
- **Resolution Status:** **Completed**
- **Source:** ARCH #9

#### Impact
The exact window a hijacked session is most valuable (right after a reset, before the real user logs back in) has no 'prove you know the current secret' check.

#### Mitigation Approaches
1. **Approach 1:** Still require the temp password (once delivered per ARCH-08) even during a forced change.
2. **Approach 2:** Replace the temp-password flow with a short-lived, single-use reset token instead of trusting session state.
3. **Approach 3:** Send a 'password changed' notification on every change, including forced ones.

---

### [ARCH-10] Asset upload has no server-side MIME allowlist or file-size cap; only the generic platform body-size ceiling applies.

- **Category:** Security
- **Severity:** Medium
- **Audit Status:** Confirmed
- **Resolution Status:** **Completed**
- **Source:** ARCH #10

#### Impact
Storage-cost abuse and arbitrary file hosting on S3; an inline-served HTML/SVG could execute under the bucket's origin.

#### Mitigation Approaches
1. **Approach 1:** Add a MIME allowlist checked against actual file bytes (magic-number sniff) plus a max size, before the S3 PutObjectCommand.
2. **Approach 2:** Force Content-Disposition: attachment for any non-image/video type.
3. **Approach 3:** Add per-user/org daily upload volume limits.

---

### [ARCH-11] Role/org claims are cached in the JWT at sign-in and only refresh on explicit client update() or the periodic org-status check.

- **Category:** Security
- **Severity:** Medium
- **Audit Status:** Confirmed
- **Resolution Status:** **Completed**
- **Source:** ARCH #11

#### Impact
A demotion/deactivation doesn't revoke an already-issued session/JWT until it expires naturally (up to 30 days for mobile).

#### Mitigation Approaches
1. **Approach 1:** Add a short-TTL server-side 'last verified' check for role/deactivation state.
2. **Approach 2:** Maintain a Redis revocation list keyed by user id, checked in resolveScope()/middleware.
3. **Approach 3:** Shorten the mobile JWT lifetime (see ARCH-05).

---

### [ARCH-12] POST /api/super-admin/organizations returns the new director's plaintext temp password in the response body in addition to emailing it.

- **Category:** Security
- **Severity:** Low
- **Audit Status:** Confirmed
- **Resolution Status:** **Pending**
- **Source:** ARCH #12

#### Impact
Unnecessary exposure of a live credential in logs/devtools/proxies, though the endpoint is already SUPER_ADMIN-gated.

#### Mitigation Approaches
1. **Approach 1:** Stop returning the password once the welcome email send succeeds; return it only as a fallback if the email fails.
2. **Approach 2:** Redact the field in any request-logging middleware regardless.

---

### [BACK-01] publish() sends messages to Redis/Ably on channel names not namespaced by organizationId, carrying full DB records (e.g. deadlines:created publishes the whole deadline incl. client/assignee names+emails). DeadlinesStreamProvider subscribes to these global channels and applies the raw payload directly into UI state.

- **Category:** Security
- **Severity:** Critical
- **Audit Status:** Confirmed
- **Resolution Status:** **Completed** — publish() now namespaces every Redis/Ably channel as `org:{organizationId}:...`, derived server-side per request (session cookie or mobile JWT), mirroring the ARCH-02 tenant-cache-prefix pattern. The Ably token route grants capability only on the caller's own org-prefixed channels, and the client `useAblyChannel(s)` hooks scope subscriptions the same way — all centralized in `src/lib/realtime/channel-scope.ts`, so no call site changes were needed at the ~100 publish() sites or the 30+ components that subscribe.
- **Source:** BACK #1

#### Impact
Reproducible during normal use with no attacker needed: Org A's open browser tab silently receives and displays Org B's deadline data the moment Org B creates/edits one.

#### Mitigation Approaches
1. **Approach 1:** Namespace every pub/sub channel by organizationId, derived server-side at publish time.
2. **Approach 2:** Audit every useAblyChannel(s) handler that mutates state directly and convert to 'discard payload, refetch scoped data' pattern.
3. **Approach 3:** Move to server-issued per-tenant Ably tokens (complements, doesn't replace, channel namespacing).

---

### [BACK-02] POST /api/tasks accepts projectId/assigneeId from the request body with no check they belong to the caller's own org before creating the Task.

- **Category:** Security
- **Severity:** Medium
- **Audit Status:** Confirmed
- **Resolution Status:** **Completed** — added `isOwnedByCallerOrg()` (`src/lib/db/assert-owned.ts`), which relies on the tenant-scoping Prisma extension to confirm a `project`/`user` id resolves within the caller's org. Wired into `POST /api/tasks` (projectId + assigneeId) and `PATCH /api/tasks/[id]` (assigneeId reassignment); a foreign-org id now returns 400 instead of being trusted as a FK.
- **Source:** BACK #2

#### Impact
If a foreign-org id is obtained (e.g. via BACK-01's leak), a Task's project/assignee relation could resolve into another tenant's data when included in a later query.

#### Mitigation Approaches
1. **Approach 1:** Add a shared assertOwnedByOrg(model, id, organizationId) helper called before create/update on any tenant-scoped FK.
2. **Approach 2:** Use connect: { id, organizationId } so Prisma throws if the id isn't in the caller's org.
3. **Approach 3:** Add an integration test per mutating endpoint asserting cross-org FKs are rejected.

---

### [BACK-03] GET /api/clients, /invoices, /staff, /reels, /salary, /topics, /deadlines, /daily-todos, /pipeline all call findMany() with no take/skip/page/limit.

- **Category:** Backend/Scalability
- **Severity:** Medium
- **Audit Status:** Confirmed
- **Resolution Status:** **Completed** — `/api/clients` already had pagination from a prior fix. Added `limit`/`skip`/`total` (mirroring `/api/activity-logs`) to `/api/invoices` and `/api/staff` (`staffService.findAll` now returns `{data, total}`), and added a bounded `take` cap to `/api/reels`, `/api/salary`, `/api/topics`, `/api/deadlines`, `/api/daily-todos` (all previously fully unbounded). `/api/pipeline` inherits the BACK-04 fix to `taskService.findAll`.
- **Source:** BACK #3

#### Impact
Query cost and response size scale linearly with total row count with no ceiling; degrades badly as an org's data grows.

#### Mitigation Approaches
1. **Approach 1:** Add page/limit to each endpoint, mirroring the pattern already used correctly by /api/activity-logs and /api/mobile/*.
2. **Approach 2:** Move search/filtering server-side alongside pagination.
3. **Approach 3:** Add DB indexes on organizationId + the new orderBy column (e.g. createdAt).

---

### [BACK-04] GET /api/shoots and taskService.findAll cap results via a hard take (500-2000) with no skip/cursor - rows beyond the cap silently never appear.

- **Category:** Backend/Scalability
- **Severity:** Medium
- **Audit Status:** Confirmed
- **Resolution Status:** **Completed** — `/api/shoots` now does real `skip`/`take` pagination plus a `prisma.shoot.count()`, returning a `pagination: {total, limit, offset, hasMore}` block instead of a silent hard cap. `taskService.findAll` gained `skip` support and a new `taskService.count()`; `GET /api/tasks` uses both to expose the same `pagination` metadata.
- **Source:** BACK #4

#### Impact
Data can be silently hidden from calendar views/dashboards/exports once an org exceeds the cap, with no error or indication.

#### Mitigation Approaches
1. **Approach 1:** Replace the hard cap with real skip/take pagination plus a total count.
2. **Approach 2:** Short-term: add a truncated/total field so the UI can surface 'showing 500 of 1,240'.
3. **Approach 3:** Add server-side alerting when a query hits the cap.

---

### [BACK-05] GET /api/mobile/dashboard/stats computes aggregates by pulling full row sets into JS instead of using count()/aggregate()/groupBy() at the DB layer.

- **Category:** Backend/Scalability
- **Severity:** Low
- **Audit Status:** Confirmed
- **Resolution Status:** **Completed** — rewrote `getDirectorStats`, `getProjectManagerStats`, `getTeamMemberStats`, and `getAccountantStats` in `/api/mobile/dashboard/stats` to use `count()`/`aggregate()`/`groupBy()` (via the existing `projectService.getCountsForDashboard()` / `invoiceService.getCountsForDashboard()` / `invoiceService.findRecent()` helpers already used by the web dashboard, plus a new `taskService.count()`) instead of pulling entire projects/clients/invoices/tasks tables into JS just to `.length`/`.reduce()` them. The accountant branch alone dropped from 4 full-table invoice scans to 1 aggregation query.
- **Source:** BACK #5

#### Impact
Unnecessary latency/memory use scaling with row count for an endpoint that only needs a handful of numbers.

#### Mitigation Approaches
1. **Approach 1:** Replace manual reduction with DB-side aggregation calls.
2. **Approach 2:** Cache computed stats (Redis, short TTL) if read more often than data changes.
3. **Approach 3:** Audit the web dashboard-stats equivalent for the same pattern.

---

### [FRONT-01] Same root cause as ARCH-03 - the raw Ably key is embedded and used directly in ably-provider.tsx.

- **Category:** Security
- **Severity:** Critical
- **Audit Status:** Confirmed
- **Resolution Status:** **Pending**
- **Source:** FRONT #1

#### Impact
Any visitor can read the key from the shipped JS and connect to Ably directly.

#### Mitigation Approaches
1. **Approach 1:** See ARCH-03 (server-issued tokens).
2. **Approach 2:** See BACK-01 (channel namespacing).

---

### [FRONT-02] Multiple components gate action buttons behind client-computed role checks (e.g. clients/page.tsx:169) with no guarantee the paired API route independently re-checks the same rule (see ARCH-04).

- **Category:** Security
- **Severity:** Medium
- **Audit Status:** Confirmed
- **Resolution Status:** **Pending**
- **Source:** FRONT #2

#### Impact
A hidden button gives false assurance; a direct API call bypasses UI-only gating on unaudited routes.

#### Mitigation Approaches
1. **Approach 1:** Cross-reference every client-side role flag against its API route during review.
2. **Approach 2:** Centralize role-gating into a shared hook mirroring the backend's ACTION_PERMISSIONS.
3. **Approach 3:** Add automated tests hitting each mutating route as each role, independent of the UI.

---

### [FRONT-03] No client-side pagination, infinite scroll, or list virtualization anywhere; Clients/Staff/Invoicing fetch the entire dataset and .map() every row, filtering client-side over the full array.

- **Category:** Frontend/Scalability
- **Severity:** High
- **Audit Status:** Confirmed
- **Resolution Status:** **Pending**
- **Source:** FRONT #3

#### Impact
Invisible at small scale; degrades to multi-second loads and high memory use at thousands of rows, effectively unusable at tens of thousands.

#### Mitigation Approaches
1. **Approach 1:** Retrofit real pagination using logs/page.tsx as the in-repo template.
2. **Approach 2:** Move search/filtering server-side once paginated.
3. **Approach 3:** Add list virtualization (@tanstack/react-virtual) for lists that can exceed ~200 rows.

---

### [FRONT-04] clients/page.tsx re-fetches the entire client list on every clients:created/updated/deleted Ably event from any org user.

- **Category:** Frontend/Scalability
- **Severity:** Medium
- **Audit Status:** Confirmed
- **Resolution Status:** **Pending**
- **Source:** FRONT #4

#### Impact
Every create/edit/delete anywhere in the org triggers every open tab to re-download and re-render the full list.

#### Mitigation Approaches
1. **Approach 1:** Patch the single changed record into state instead of refetching everything.
2. **Approach 2:** Debounce/coalesce rapid successive events into one refetch.
3. **Approach 3:** Scope the refetch to the current page once pagination (FRONT-03) exists.

---

### [FRONT-05] The Kanban board (@dnd-kit) has no virtualization - every task card in every column is a live DOM node/drag target.

- **Category:** Frontend/Scalability
- **Severity:** Low
- **Audit Status:** Confirmed
- **Resolution Status:** **Pending**
- **Source:** FRONT #5

#### Impact
Hover/drag interactions degrade as card count per column grows.

#### Mitigation Approaches
1. **Approach 1:** Add column-level virtualization alongside @dnd-kit.
2. **Approach 2:** Cap cards per column with a 'load more' affordance.
3. **Approach 3:** Re-evaluate once /api/pipeline pagination ships (may make this unnecessary).

---

### [BIZ-01] leave-requests/[id]/approve/route.ts only checks the caller's role is DIRECTOR/PROJECT_MANAGER - it never checks leaveRequest.userId !== callerId. Directors submit their own leave through the same endpoint everyone else uses.

- **Category:** Business Logic
- **Severity:** High
- **Audit Status:** Confirmed (item #11 on QA list)
- **Resolution Status:** **Pending**
- **Source:** User QA + code review

#### Impact
A Director can submit and then approve their own leave request; no independent oversight of a Director's own time off.

#### Mitigation Approaches
1. **Approach 1:** Reject self-approval and define who approves a Director's leave instead (e.g. another Director).
2. **Approach 2:** For single-Director orgs where this would deadlock, add a visible 'self-requested' flag instead of blocking outright.
3. **Approach 3:** Log self-approval explicitly in the activity trail as an interim compensating control.

---

### [BIZ-02] An organization's access is only cut off when trialEndsAt is set and in the past; per auth/config.ts, an ACTIVE org with trialEndsAt = null is treated as intentionally unlimited and never auto-expires.

- **Category:** Business Logic
- **Severity:** Critical (per reporter)
- **Audit Status:** Confirmed as a deliberate code path; business-policy intent needs confirmation
- **Resolution Status:** **Completed**
- **Source:** User QA (item #18) + code review

#### Impact
If this state is reachable unintentionally (e.g. an admin clears the trial-end-date, or a renewal flow forgets to set one), an org keeps full access indefinitely with no automatic enforcement - a revenue/access-control risk if unintended.

#### Mitigation Approaches
1. **Approach 1:** Confirm the intended policy with product/finance: should 'no expiry' ever be valid? If not, make trialEndsAt mandatory for ACTIVE orgs and backfill nulls.
2. **Approach 2:** If unlimited access is a legitimate contract tier, make it an explicit status/flag rather than an implicit side-effect of a null date.
3. **Approach 3:** Add a scheduled report/alert listing all ACTIVE orgs with no trialEndsAt, so the state is always visible.

---

### [REL-01] settings/page.tsx:59-61 - s3Configured, emailConfigured read a NEXT_PUBLIC_* env var that's never set anywhere (defaulting true via ?? true), and redisConfigured is hardcoded const redisConfigured = true. None of the three actually check the live connection.

- **Category:** Reliability
- **Severity:** Medium
- **Audit Status:** Confirmed
- **Resolution Status:** **Pending**
- **Source:** User QA (item #2) + code review

#### Impact
The 'Connected Services' panel always shows every integration as 'Connected' even during a real outage (wrong S3 credentials, Redis down, invalid Resend key) - directors get false assurance instead of an early warning.

#### Mitigation Approaches
1. **Approach 1:** Add real health-check endpoints (HeadBucketCommand for S3, PING for Redis, a Resend key-validation call) behind a /api/system/health route.
2. **Approach 2:** Cache each check server-side for a short TTL (~60s) to avoid hammering external services on every page load.
3. **Approach 3:** Short-term: replace the hardcoded true with a real env-var-presence check as a cheap interim improvement.

---

### [UX-01] Emoji characters are used in place of icons/labels in various parts of the UI.

- **Category:** UI/UX
- **Severity:** Low
- **Audit Status:** Reported
- **Resolution Status:** **Completed**
- **Source:** User QA (item #1)

#### Impact
Inconsistent, unprofessional visual language for a B2B ERP; emoji rendering varies across OS/browser fonts.

#### Mitigation Approaches
1. **Approach 1:** Replace emoji with the existing lucide-react icon set already used throughout the app.
2. **Approach 2:** If intentional in specific contexts (e.g. notifications), restrict via a style-guide rule rather than ad hoc use.
3. **Approach 3:** Add a review checklist item flagging raw emoji literals in new components.

---

### [UX-02] next-themes is a dependency but only referenced inside sonner.tsx's internal theming - no app-wide ThemeProvider, dark tokens, or toggle exist.

- **Category:** UI/UX
- **Severity:** Low
- **Audit Status:** Confirmed (dependency present, unused)
- **Resolution Status:** **Completed**
- **Source:** User QA (item #3)

#### Impact
No dark mode option for users who need/prefer it; the unused dependency suggests this was planned and dropped.

#### Mitigation Approaches
1. **Approach 1:** Wrap the app in next-themes's ThemeProvider and add a Settings toggle, using Tailwind's dark-mode variants.
2. **Approach 2:** Convert hardcoded light-only hex colors (e.g. #0E0F0C, #6A6C6A in settings/page.tsx) to theme tokens first.
3. **Approach 3:** Ship incrementally - shell/nav + Settings first, then expand page by page.

---

### [UX-03] change-password/route.ts never compares the new password against the current password hash or any history - a user can 'change' their password to the same value.

- **Category:** UI/UX (Security-adjacent)
- **Severity:** Low-Medium
- **Audit Status:** Confirmed
- **Resolution Status:** **Completed**
- **Source:** User QA (item #4)

#### Impact
Weakens forced password changes (e.g. after a suspected compromise), since the new password isn't guaranteed to actually differ.

#### Mitigation Approaches
1. **Approach 1:** Add a bcrypt.compare(newPassword, user.password) check and reject if identical.
2. **Approach 2:** Store a short rolling history (last 3-5 hashes) and reject reuse, if compliance requires it.
3. **Approach 3:** At minimum, reject reuse of the temp password on the forced-change path.

---

### [UX-04] The confirm-password field in Settings has no onPaste/onCopy restriction, so the same clipboard value can be pasted into both password fields.

- **Category:** UI/UX (Security-adjacent)
- **Severity:** Low
- **Audit Status:** Confirmed
- **Resolution Status:** **Completed**
- **Source:** User QA (item #5)

#### Impact
Defeats the purpose of a confirm field (catching typos via independent re-entry) - a mistyped password copy-pasted into both fields passes validation.

#### Mitigation Approaches
1. **Approach 1:** Block paste on the confirm-password field specifically.
2. **Approach 2:** Alternatively, add a 'show password' toggle so users can visually verify instead of blocking paste outright.
3. **Approach 3:** If paste stays allowed, note it as an accepted UX trade-off rather than a silent gap.

---

### [UX-05] Cards on the Teams page (and reportedly others) look interactive but don't respond to clicks.

- **Category:** UI/UX
- **Severity:** Low
- **Audit Status:** Needs further check (per reporter)
- **Resolution Status:** **Completed**
- **Source:** User QA (item #6)

#### Impact
Confusing UX - visual affordance doesn't match behavior; may read as a bug to users.

#### Mitigation Approaches
1. **Approach 1:** Audit card components on flagged pages for missing onClick/<Link> wiring vs. hover/cursor styling.
2. **Approach 2:** Add a shared ClickableCard component requiring an explicit click handler.
3. **Approach 3:** Add an E2E test clicking every card-shaped element on key pages, asserting a resulting state change.

---

### [UX-06] No mobile-responsive sidebar variant exists - no hamburger/drawer pattern or breakpoint-based rendering found in app-sidebar.tsx.

- **Category:** UI/UX
- **Severity:** Medium
- **Audit Status:** Confirmed
- **Resolution Status:** **Pending**
- **Source:** User QA (item #7)

#### Impact
Primary navigation is likely missing/unusable at phone width, blocking mobile web access to the app (separate from the native mobile API surface).

#### Mitigation Approaches
1. **Approach 1:** Add a mobile breakpoint variant using a slide-out Sheet/drawer (shadcn/ui already provides the primitive).
2. **Approach 2:** Audit major list/table pages for horizontal-scroll/reflow at phone width once navigation is fixed.
3. **Approach 3:** If mobile web isn't a target, explicitly redirect narrow viewports to a 'use our mobile app' notice.

---

### [UX-07] Long dropdown/select lists reportedly lack a visible scrollbar.

- **Category:** UI/UX
- **Severity:** Low
- **Audit Status:** Reported
- **Resolution Status:** **Pending**
- **Source:** User QA (item #8)

#### Impact
Users may not discover options further down a long list (e.g. client/staff selectors in large orgs).

#### Mitigation Approaches
1. **Approach 1:** Confirm the affected component (likely the shared Radix/shadcn Select) has max-height/overflow correctly applied.
2. **Approach 2:** Add a visible scroll affordance (thin scrollbar or bottom fade) consistent with the design system.
3. **Approach 3:** Add an in-dropdown search/filter for very long option lists.

---

### [FUNC-01] Bulk attendance marking reportedly doesn't visually update after the action completes.

- **Category:** Functional Bug
- **Severity:** Medium
- **Audit Status:** Reported
- **Resolution Status:** **Completed**
- **Source:** User QA (item #9)

#### Impact
Directors/managers can't confirm a bulk action succeeded, risking duplicate submissions or missed corrections.

#### Mitigation Approaches
1. **Approach 1:** Verify the post-bulk-call state update / cache invalidation actually fires.
2. **Approach 2:** Add an optimistic UI update on submit, reconciled against the server response.
3. **Approach 3:** Add a toast + forced refetch of the affected date range after the bulk action completes.

---

### [UX-08] Inconsistent button spacing and coloring at large screen widths.

- **Category:** UI/UX
- **Severity:** Low
- **Audit Status:** Reported
- **Resolution Status:** **Completed**
- **Source:** User QA (item #17)

#### Impact
Cosmetic polish issue affecting perceived product quality on the desktop setups most office staff use.

#### Mitigation Approaches
1. **Approach 1:** Audit against the existing class-variance-authority (cva) button variants for one source of truth.
2. **Approach 2:** Use Tailwind's container/breakpoint utilities consistently instead of ad hoc spacing values.
3. **Approach 3:** Add Playwright visual-regression screenshots at large breakpoints to catch future regressions.

---

### [UX-09] General UI polish needed in the super-admin panel (no specific components enumerated).

- **Category:** UI/UX
- **Severity:** Low
- **Audit Status:** Reported
- **Resolution Status:** **Pending**
- **Source:** User QA (item #19)

#### Impact
Lower priority - internal/platform-operator surface, not customer-facing - but affects the platform team's own efficiency.

#### Mitigation Approaches
1. **Approach 1:** Run a focused design pass reusing the app's existing design system/components.
2. **Approach 2:** Prioritize the most-used flows first (org list, org detail/edit).
3. **Approach 3:** Use a lighter review cycle (screenshots + written notes) given lower usage volume.

---

