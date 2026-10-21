/**
 * Settings → Fees (breakage fees) API Tests — auth guards, role restriction, round-trip
 */
import { test, expect } from "@playwright/test";

const BASE = "http://localhost:3001";

// `tests/fixtures/mock-data.ts`'s MOCK_USERS (admin@goaterp.com etc.) don't exist in the
// seeded DB — they silently fail login (NextAuth still 302s with an empty session cookie).
// Use the real `npm run db:seed` accounts (see docs/CREDENTIALS.md §5.2) instead.
const SEED_PASSWORD = "bot@2026";
const DIRECTOR = { email: "aravindbaranitharan@gmail.com", password: SEED_PASSWORD };
const TEAM_MEMBER = { email: "mohan@thebotcompany.in", password: SEED_PASSWORD };

// ── Helper: sign in via NextAuth credentials. Relies on the `request` fixture's
// built-in cookie jar (cookies set here are sent automatically on later calls
// made with the same `request` instance within a test) ──────────────────────
async function signIn(
  request: ReturnType<typeof test["info"]>["project"]["use"] extends never ? never : any,
  email: string,
  password: string
): Promise<void> {
  const csrfRes = await request.get(`${BASE}/api/auth/csrf`);
  const { csrfToken } = await csrfRes.json();

  await request.post(`${BASE}/api/auth/callback/credentials`, {
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    data: `csrfToken=${encodeURIComponent(csrfToken)}&email=${encodeURIComponent(email)}&password=${encodeURIComponent(password)}&redirect=false&json=true`,
    // The server 302s to NEXTAUTH_URL regardless of redirect=false in the body; the
    // session cookie is already set on this response, so don't follow it.
    maxRedirects: 0,
  });
}

test.describe("GET /api/settings/breakage-fees - Auth Guard", () => {
  test("returns 401 without authentication", async ({ request }) => {
    const res = await request.get(`${BASE}/api/settings/breakage-fees`);
    expect(res.status()).toBe(401);
    const body = await res.json();
    expect(body.success).toBe(false);
  });
});

test.describe("PUT /api/settings/breakage-fees - Auth Guard", () => {
  test("returns 401 without authentication", async ({ request }) => {
    const res = await request.put(`${BASE}/api/settings/breakage-fees`, {
      data: { fees: [{ stage: "editing", amount: 500 }] },
    });
    expect(res.status()).toBe(401);
  });
});

test.describe("Settings → Fees - Role restriction", () => {
  test("non-DIRECTOR gets 403 on GET", async ({ request }) => {
    await signIn(request, TEAM_MEMBER.email, TEAM_MEMBER.password);
    const res = await request.get(`${BASE}/api/settings/breakage-fees`);
    expect(res.status()).toBe(403);
  });
});

test.describe("Settings → Fees - DIRECTOR round trip", () => {
  test("GET returns all 6 stages with a numeric amount", async ({ request }) => {
    await signIn(request, DIRECTOR.email, DIRECTOR.password);
    const res = await request.get(`${BASE}/api/settings/breakage-fees`);
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.fees).toHaveLength(6);
    for (const fee of body.data.fees) {
      expect(typeof fee.amount).toBe("number");
    }
  });

  test("PUT persists a new amount, visible on the next GET", async ({ request }) => {
    await signIn(request, DIRECTOR.email, DIRECTOR.password);

    const putRes = await request.put(`${BASE}/api/settings/breakage-fees`, {
      data: { fees: [{ stage: "quality_control", amount: 750 }] },
    });
    expect(putRes.status()).toBe(200);

    const getRes = await request.get(`${BASE}/api/settings/breakage-fees`);
    const body = await getRes.json();
    const fee = body.data.fees.find((f: { stage: string }) => f.stage === "quality_control");
    expect(fee?.amount).toBe(750);
  });

  test("PUT with an unknown stage returns 400", async ({ request }) => {
    await signIn(request, DIRECTOR.email, DIRECTOR.password);
    const res = await request.put(`${BASE}/api/settings/breakage-fees`, {
      data: { fees: [{ stage: "not_a_real_stage", amount: 100 }] },
    });
    expect(res.status()).toBe(400);
  });
});
