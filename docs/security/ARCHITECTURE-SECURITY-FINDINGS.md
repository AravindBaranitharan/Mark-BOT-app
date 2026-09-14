# Architecture Security Findings — Multi-Tenancy, RBAC & External APIs

Date: 2026-09-13
Scope: Prisma tenant-scoping extension, RBAC/middleware, NextAuth + mobile auth, Redis cache layer, third-party integrations (OpenAI, Ably, AWS S3, Resend), and password change/reset flows.

Each finding follows: **Issue** (what's wrong and where) → **Impact** (what happens as a result) → **Approaches to fix** (2–3 options, roughly cheapest/fastest first).

---

## 1. Mobile API bypasses tenant isolation entirely — 🔴 Critical

**Issue:** The Prisma tenant-scoping extension ([`tenant-extension.ts:86-104`](../../src/lib/db/tenant-extension.ts#L86-L104)) resolves its scope by calling `auth()` — the NextAuth **cookie session**. The mobile app authenticates with a separate Bearer JWT ([`mobile-auth.ts`](../../src/lib/auth/mobile-auth.ts)) that never establishes a NextAuth session. On every `/api/mobile/*` request, `resolveScope()` finds no cookie session, returns `null`, and the extension's documented "no auth context" fallback skips organization filtering entirely.

**Impact:** Any authenticated mobile user from Org A can read — and in the case of task creation, write — data belonging to every organization on the platform. Confirmed concretely in [`mobile/tasks/route.ts:57`](../../src/app/api/mobile/tasks/route.ts#L57): `prisma.task.findMany({ where: whereClause })` runs with no `organizationId` in the filter.

**Approaches to fix:**
1. Embed `organizationId`/`isSuperAdmin` claims in the mobile JWT at issuance ([`mobile/login/route.ts`](../../src/app/api/auth/mobile/login/route.ts)) and make `resolveScope()` verify/decode that Bearer token when there's no cookie session, so both auth paths feed the same scoping logic.
2. Retire the custom mobile JWT and have the mobile app use NextAuth's own session mechanism (e.g. a mobile-compatible cookie/token flow NextAuth already supports), removing the second auth path entirely.
3. As a stop-gap, add an explicit `organizationId` filter to every `/api/mobile/*` handler independent of the extension (defense in depth), while the real fix above is implemented.

---

## 2. Same bypass in the Redis tenant-cache prefix — 🔴 Critical

**Issue:** [`cache/index.ts:16-26`](../../src/lib/cache/index.ts#L16-L26) prefixes every cache key with `t:{organizationId}:` by calling `auth()` — the identical blind spot as finding #1. Mobile requests collapse into the shared `t:_global:` namespace (documented as reserved for SUPER_ADMIN/unauthenticated contexts).

**Impact:** Cached client lists, dashboard stats, and task lists from one org's mobile traffic can be served back to a different org's mobile user within the cache TTL — this persists the leak even after #1 is fixed for live DB reads, since it's a separate code path.

**Approaches to fix:**
1. Fix alongside #1: once the mobile JWT carries `organizationId`, have `resolveTenantPrefix()` use the same fallback decode logic.
2. Make `t:_global:` reject silently instead of caching (i.e. skip caching entirely when no organization can be resolved) so an unresolvable tenant never gets a cache hit or write.
3. Add an automated test that asserts a mobile-only request never produces a `t:_global:` cache write for tenant-scoped data.

---

## 3. Ably real-time key is a full API key shipped to the browser — 🔴 Critical

**Issue:** [`ably-provider.tsx:9-26`](../../src/contexts/ably-provider.tsx#L9-L26) runs `new Ably.Realtime({ key: NEXT_PUBLIC_ABLY_CLIENT_KEY })` in client code. The `NEXT_PUBLIC_` prefix means Next.js inlines this key into the public JS bundle at build time, reachable by anyone who loads the (unauthenticated) login page.

**Impact:** A static shared key cannot express "this connection may only read `notifications:user:<own-id>`" — Ably capability rules are per-key/pattern, not per-connecting-user. Anyone holding the key can subscribe to `notifications:user:*`, `tasks:user:*`, `tasks:created`, etc. across every organization, or publish forged events. No valid account is required.

**Approaches to fix:**
1. Implement Ably Token Auth: a server endpoint (`/api/ably/token`) that mints a short-lived, per-user, channel-scoped token from the authenticated session, and have the client request a token instead of embedding the key.
2. Restrict the underlying Ably key's capabilities in the Ably dashboard to the minimum needed as a stop-gap (does not fully solve it — see finding below on channel naming — but shrinks blast radius immediately).
3. Namespace channels by organization (see Backend Findings doc) so that even a leaked/broad key can't cross tenant boundaries by channel name alone.

---

## 4. RBAC action-permission matrix is dead code — 🟠 High

**Issue:** [`rbac/config.ts:238-266`](../../src/lib/rbac/config.ts#L238-L266) defines `ACTION_PERMISSIONS`, `canPerformAction()`, and `canEditOwnResource()` — a real permission matrix (e.g. only `DIRECTOR` can `DELETE_STAFF`) — but a project-wide search shows they are **never called anywhere outside this file**. `middleware.ts` explicitly excludes all `/api/*` routes from its `canAccessRoute` check ([`middleware.ts:69-91`](../../middleware.ts#L69-L91)), so API-level enforcement is entirely ad hoc per-route.

**Impact:** Enforcement is inconsistent — most routes hand-roll their own role array, but some (e.g. `mobile/tasks/route.ts`) have no role check at all, granting any authenticated role full read/write on a resource the permission table says they shouldn't touch.

**Approaches to fix:**
1. Wire `canPerformAction()` into every write-path API route as a shared middleware/guard function, replacing the hand-rolled role arrays.
2. If the matrix is intentionally superseded by per-route checks, delete the dead code so it stops looking like an enforced control that isn't.
3. Add a lint rule or code-review checklist item requiring every new mutating route to call the shared permission guard, preventing regressions like `mobile/tasks`.

---

## 5. No rate limiting anywhere → brute-force on both login surfaces — 🟠 High

**Issue:** Confirmed via project-wide search: no rate-limiting library, middleware, or config exists anywhere (app code, [`nginx.conf`](../../nginx.conf), [`vercel.json`](../../vercel.json)). Neither the NextAuth `authorize()` callback ([`auth/config.ts`](../../src/lib/auth/config.ts)) nor [`mobile/login/route.ts`](../../src/app/api/auth/mobile/login/route.ts) has a lockout, throttle, or CAPTCHA.

**Impact:** Unlimited credential-stuffing/brute-force attempts against any known email address. The mobile JWT is valid for 30 days with no revocation mechanism beyond deactivating the user record, so a successful guess there stays valid for a month.

**Approaches to fix:**
1. Add Redis-backed rate limiting (e.g. `@upstash/ratelimit`, since Redis is already provisioned) keyed by IP + email on both login routes, with exponential backoff or temporary lockout after N failures.
2. Add CAPTCHA (e.g. hCaptcha/Turnstile) after a few failed attempts as a secondary layer.
3. Shorten the mobile JWT lifetime significantly (e.g. 1–24h) and add a refresh-token flow, reducing the exposure window of any single successful brute-force hit.

---

## 6. No rate limiting → financial abuse of the OpenAI integration — 🟠 High

**Issue:** [`scripts/generate/route.ts:328-333`](../../src/app/api/scripts/generate/route.ts#L328-L333) checks only `session?.user?.id` — no role check despite the UI restricting `/scripts` to DIRECTOR/PM/TEAM_MANAGER — then calls OpenAI directly with no per-user/org quota, cooldown, or daily cap.

**Impact:** Any authenticated account, including one without UI access to this feature, can loop this endpoint and run up unbounded OpenAI billing on the platform's own API key (up to ~3000 tokens per call across the two possible requests per invocation).

**Approaches to fix:**
1. Add the missing role check (align with `ROUTE_PERMISSIONS` for `/scripts`) as an immediate fix.
2. Add a per-organization daily/monthly generation quota tracked in the DB or Redis, returning 429 once exceeded.
3. Add per-user rate limiting (e.g. N generations per minute/hour) using the same Redis rate-limit primitive recommended in finding #5.

---

## 7. No multi-factor authentication anywhere on the platform — 🟠 High

**Issue:** Every account — including `SUPER_ADMIN`, which can see and manage every organization — authenticates with email + password only. No TOTP, email/SMS OTP, or WebAuthn/passkey support exists anywhere (confirmed by project-wide search for `2fa`/`mfa`/`totp`/`otp`/`authenticator` — zero matches).

**Impact:** Combined with finding #5 (no rate limiting/lockout), a single leaked or guessed password is sufficient to fully compromise any account, including the platform's own super-admin.

**Approaches to fix:**
1. Add TOTP-based MFA (e.g. via `otpauth`/`speakeasy`) as an optional-then-mandatory control, prioritizing `DIRECTOR` and `SUPER_ADMIN` roles first given their blast radius.
2. Add WebAuthn/passkey support as a phishing-resistant alternative for the same high-privilege roles.
3. As an interim measure, add email-based OTP confirmation for the highest-risk actions specifically (super-admin org actions, staff/client password resets) even before full account-level MFA ships.

---

## 8. Password-reset flows leak the new plaintext password and never notify the account owner — 🟠 High

**Issue:** [`staff/[id]/reset-password/route.ts:108-115`](../../src/app/api/staff/%5Bid%5D/reset-password/route.ts#L108-L115) and [`clients/[id]/reset-password/route.ts:84-92`](../../src/app/api/clients/%5Bid%5D/reset-password/route.ts#L84-L92) are correctly role-gated (`DIRECTOR` only for staff; `DIRECTOR`/`PROJECT_MANAGER` for clients), but both return the freshly generated **plaintext temporary password directly in the JSON API response** with no automated delivery to the actual account owner (no email call in either handler). No self-service "forgot password" flow exists anywhere in the app either — every recovery goes through these two admin-only endpoints.

**Impact:** The admin performing the reset must relay the password out-of-band themselves. Worse, the account owner is never notified that their password was reset — a malicious or compromised `DIRECTOR`/`PROJECT_MANAGER` account can silently take over any staff or client login with zero signal to the affected user.

**Approaches to fix:**
1. Email the temporary password directly to the account owner (Resend integration already exists — [`src/lib/email/service.ts`](../../src/lib/email/service.ts)) instead of returning it in the API response; return only a success flag to the admin UI.
2. Send a "your password was changed" notification (email + in-app) to the account owner on every reset/change, independent of who triggered it.
3. Build a proper self-service forgot-password flow (signed, time-limited reset token emailed to the user) so admin-triggered resets become the exception rather than the only recovery path.

---

## 9. Forced-password-change flow skips current-password verification — 🟡 Medium

**Issue:** [`change-password/route.ts:53-81`](../../src/app/api/auth/change-password/route.ts#L53-L81) — when `requirePasswordChange` is `true` (set right after any admin reset or on first login), the endpoint does not require the caller to know the current/temp password at all, only an active session.

**Impact:** The one window where a hijacked session is most valuable — immediately after a password reset, before the legitimate user has logged back in — is also the one window where an attacker can set a brand-new password without proving they know the old one. No confirmation email is sent here either.

**Approaches to fix:**
1. Still require the temp password (delivered per finding #8's fix) even during a forced change, removing the bypass entirely.
2. If the UX goal is to avoid re-typing a random temp password, replace it with a short-lived, single-use reset token (delivered via email) instead of trusting session state alone.
3. At minimum, send a "password changed" notification on every change, including forced ones, so the legitimate owner gets an out-of-band signal even if the bypass remains.

---

## 10. Asset upload trusts client-supplied file metadata — 🟡 Medium

**Issue:** [`assets/upload/route.ts:34-57`](../../src/app/api/assets/upload/route.ts#L34-L57) has no server-side MIME allowlist and no explicit file-size cap — only the platform's generic body-size ceiling and a 300s function timeout apply.

**Impact:** Storage-cost abuse and arbitrary file hosting on the S3 bucket. An uploaded HTML/SVG served back with `ResponseContentDisposition: inline` ([`s3.ts:44-55`](../../src/lib/s3.ts#L44)) could execute in a viewer's browser under the S3 bucket's origin.

**Approaches to fix:**
1. Add a server-side MIME allowlist (checked against the actual file bytes via a magic-number sniff, not just the client-reported `Content-Type`) and a max file size, rejecting anything outside policy before the S3 `PutObjectCommand`.
2. Force `Content-Disposition: attachment` for any non-image/video MIME type so uploaded HTML/SVG can never render inline in a browser.
3. Add per-user/per-org daily upload volume limits to bound storage-cost abuse even for allowed file types.

---

## 11. Session/JWT staleness on role change or deactivation — 🟡 Medium

**Issue:** [`auth/config.ts:378`](../../src/lib/auth/config.ts#L378) — role/org are cached in the JWT at sign-in and only refresh on an explicit client `update()` call or the periodic org-status check in the `session` callback.

**Impact:** A demotion or deactivation doesn't revoke an already-issued session/JWT until it expires naturally; the same applies to the 30-day mobile JWT, which has no revocation path short of rotating the shared secret for everyone.

**Approaches to fix:**
1. Add a short server-side session/role check (e.g. a lightweight `lastVerifiedAt` cache with a 1–5 minute TTL) so role/deactivation changes propagate quickly without a DB hit on every request.
2. Maintain a revocation list (Redis) keyed by user id that `resolveScope()`/middleware checks, populated whenever a role changes or an account is deactivated.
3. Shorten the mobile JWT lifetime (see finding #5, approach 3) to reduce the staleness window specifically for that token type.

---

## 12. Temp password returned in HTTP response body — 🟢 Low

**Issue:** [`super-admin/organizations/route.ts:158-162`](../../src/app/api/super-admin/organizations/route.ts#L158-L162) returns the new director's plaintext temp password in the JSON body in addition to emailing it.

**Impact:** Low risk since the endpoint is already `SUPER_ADMIN`-gated, but it's unnecessary exposure of a live credential in logs/devtools/proxies.

**Approaches to fix:**
1. Stop returning the password in the response once the welcome email send succeeds; return it only as a fallback if the email send fails.
2. Mask/redact the field in any request logging middleware regardless.

---

## Tested — SQL injection (2026-09-13, live test against local instance)

**Test performed:** fired 5 payloads at the unauthenticated `POST /api/auth/mobile/login` endpoint (the highest-value target for classic SQLi since a successful auth-bypass there compromises an account with no prior credentials) — `' OR '1'='1' --`, `' OR 1=1 --`, a UNION-based extraction attempt against the `User` table, a `pg_sleep(5)` time-based blind probe, and a plain nonexistent-email baseline for comparison.

**Result:** all 5 returned an identical `401 {"success":false,"error":"Invalid email or password"}` with no timing anomaly (the `pg_sleep(5)` payload did not add ~5s) and no error/schema leakage. **No SQL injection found.** This matches the static finding below — Prisma binds every value as a parameter, so injected SQL syntax is only ever compared as a literal string. Re-grepped project-wide for `$queryRawUnsafe`/`Prisma.raw`/`Prisma.sql` in addition to the `$queryRaw`/`$executeRaw` check already logged — still zero matches, and no second DB driver exists alongside Prisma. There is no live-testable SQL injection surface in this application as currently written; the only way to introduce one would be adding a future raw-query call site.

## What's already solid (verified, not assumed)
- No `$queryRaw`/`$executeRaw` usage anywhere — nothing bypasses the Prisma tenant extension via raw SQL.
- No route lets a client override `organizationId` on `create`.
- `super-admin/*` routes are properly gated with `requireSuperAdmin()`.
- `SUSPENDED`/`CANCELLED`/expired-trial organizations are correctly blocked on both login and every session read.
- S3 filenames are sanitized before becoming object keys ([`s3.ts:21-24`](../../src/lib/s3.ts#L21)) — no path traversal.
- No CORS headers are set, and no raw-header email injection risk was found in the Resend integration.
- `prismaUnscoped` is used only in its two documented, legitimate spots (see Backend Findings doc).
