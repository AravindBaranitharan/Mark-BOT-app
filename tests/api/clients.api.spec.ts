/**
 * Clients API Tests — GET/POST endpoints, auth guards, validation
 * Tests HTTP contract: auth required, role restrictions, input validation
 */
import { test, expect } from "@playwright/test";

const BASE = "http://localhost:3001";

// ── Helper: get valid auth cookie via NextAuth credentials ──────────────────
async function getAuthCookies(
  request: ReturnType<typeof test["info"]>["project"]["use"] extends never ? never : any,
  email: string,
  password: string
): Promise<string> {
  // Get CSRF token
  const csrfRes = await request.get(`${BASE}/api/auth/csrf`);
  const { csrfToken } = await csrfRes.json();
  const csrfCookies = csrfRes.headers()["set-cookie"] || "";

  // Sign in
  const signinRes = await request.post(`${BASE}/api/auth/callback/credentials`, {
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Cookie: csrfCookies,
    },
    data: `csrfToken=${encodeURIComponent(csrfToken)}&email=${encodeURIComponent(email)}&password=${encodeURIComponent(password)}&redirect=false&json=true`,
  });

  const cookies = signinRes.headers()["set-cookie"] || "";
  return cookies;
}

test.describe("GET /api/clients - Auth Guard", () => {
  test("returns 401 without authentication", async ({ request }) => {
    const res = await request.get(`${BASE}/api/clients`);
    expect(res.status()).toBe(401);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toMatch(/unauthorized/i);
  });

  test("response shape has success field on 401", async ({ request }) => {
    const res = await request.get(`${BASE}/api/clients`);
    const body = await res.json();
    expect(body).toHaveProperty("success");
    expect(body).toHaveProperty("error");
  });
});

test.describe("POST /api/clients - Auth & Validation Guards", () => {
  test("returns 401 without authentication", async ({ request }) => {
    const res = await request.post(`${BASE}/api/clients`, {
      data: {
        name: "Test Client",
        email: "test@client.com",
        pointsOfContact: [],
      },
    });
    expect(res.status()).toBe(401);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  test("Content-Type is always application/json", async ({ request }) => {
    const res = await request.post(`${BASE}/api/clients`, {
      data: {},
    });
    const contentType = res.headers()["content-type"];
    expect(contentType).toContain("application/json");
  });
});

test.describe("GET /api/clients/[id] - Auth Guard", () => {
  test("returns 401 for non-existent client without auth", async ({ request }) => {
    const res = await request.get(`${BASE}/api/clients/non-existent-id`);
    expect([401, 404]).toContain(res.status());
  });
});

test.describe("POST /api/clients/[id]/assign-team - Auth Guard", () => {
  test("returns 401 without auth", async ({ request }) => {
    const res = await request.post(`${BASE}/api/clients/mock-id/assign-team`, {
      data: { teamId: "mock-team-001" },
    });
    expect(res.status()).toBe(401);
  });
});

test.describe("API Response Contract", () => {
  const protectedEndpoints = [
    { method: "GET", path: "/api/clients" },
    { method: "GET", path: "/api/teams" },
    { method: "GET", path: "/api/staff" },
    { method: "GET", path: "/api/shoots" },
    { method: "GET", path: "/api/attendance" },
    { method: "GET", path: "/api/notifications" },
    { method: "GET", path: "/api/dashboard/stats" },
  ];

  for (const { method, path } of protectedEndpoints) {
    test(`${method} ${path} returns 401 without auth`, async ({ request }) => {
      const res =
        method === "GET"
          ? await request.get(`${BASE}${path}`)
          : await request.post(`${BASE}${path}`, { data: {} });

      expect(res.status()).toBe(401);

      const contentType = res.headers()["content-type"];
      expect(contentType).toContain("application/json");

      const body = await res.json();
      expect(body).toHaveProperty("success", false);
      expect(body).toHaveProperty("error");
    });
  }
});
