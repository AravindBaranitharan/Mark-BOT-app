/**
 * API Validation Tests — Input validation for public-facing endpoints
 * Tests that the API rejects malformed payloads correctly
 */
import { test, expect } from "@playwright/test";

const BASE = "http://localhost:3001";

test.describe("POST /api/auth/register — Input Validation", () => {
  const cases = [
    {
      label: "empty body",
      data: {},
      expectedStatus: 400,
    },
    {
      label: "missing name",
      data: { email: "test@example.com", password: "password123", role: "TEAM_MEMBER" },
      expectedStatus: 400,
    },
    {
      label: "missing email",
      data: { name: "Test", password: "password123", role: "TEAM_MEMBER" },
      expectedStatus: 400,
    },
    {
      label: "missing password",
      data: { name: "Test", email: "test@example.com", role: "TEAM_MEMBER" },
      expectedStatus: 400,
    },
    {
      label: "missing role",
      data: { name: "Test", email: "test@example.com", password: "password123" },
      expectedStatus: 400,
    },
    {
      label: "invalid email",
      data: {
        name: "Test",
        email: "not-an-email",
        password: "password123",
        role: "TEAM_MEMBER",
      },
      expectedStatus: 400,
    },
    {
      label: "password too short (< 6 chars)",
      data: {
        name: "Test",
        email: "test@example.com",
        password: "abc",
        role: "TEAM_MEMBER",
      },
      expectedStatus: 400,
    },
    {
      label: "invalid role value",
      data: {
        name: "Test",
        email: "test@example.com",
        password: "password123",
        role: "SUPER_ADMIN",
      },
      expectedStatus: 400,
    },
    {
      label: "empty string name",
      data: {
        name: "",
        email: "test@example.com",
        password: "password123",
        role: "TEAM_MEMBER",
      },
      expectedStatus: 400,
    },
  ];

  for (const { label, data, expectedStatus } of cases) {
    test(`returns ${expectedStatus} for ${label}`, async ({ request }) => {
      const res = await request.post(`${BASE}/api/auth/register`, { data });
      expect(res.status()).toBe(expectedStatus);
      const body = await res.json();
      expect(body.success).toBe(false);
      expect(typeof body.error).toBe("string");
    });
  }

  test("accepts valid registration payload (may fail on duplicate)", async ({ request }) => {
    const uniqueEmail = `test_${Date.now()}@playwright.com`;
    const res = await request.post(`${BASE}/api/auth/register`, {
      data: {
        name: "Playwright Test User",
        email: uniqueEmail,
        password: "SecurePass123",
        role: "TEAM_MEMBER",
      },
    });
    // Either 200 (success) or 400 (duplicate) — not 500
    expect([200, 400]).toContain(res.status());
    const body = await res.json();
    expect(typeof body.success).toBe("boolean");
  });
});

test.describe("API Error Response Contract", () => {
  test("all 4xx errors return JSON with success:false and error string", async ({ request }) => {
    const endpoints = [
      { method: "POST", path: "/api/auth/register", data: {} },
      { method: "GET", path: "/api/clients" },
      { method: "GET", path: "/api/teams" },
      { method: "GET", path: "/api/staff" },
    ];

    for (const ep of endpoints) {
      const res =
        ep.method === "GET"
          ? await request.get(`${BASE}${ep.path}`)
          : await request.post(`${BASE}${ep.path}`, { data: ep.data ?? {} });

      const status = res.status();
      if (status >= 400 && status < 500) {
        const body = await res.json();
        expect(body).toHaveProperty("success");
        expect(body.success).toBe(false);
        expect(body).toHaveProperty("error");
        expect(typeof body.error).toBe("string");
      }
    }
  });

  test("API returns proper Content-Type for all error responses", async ({ request }) => {
    const res = await request.get(`${BASE}/api/clients`);
    const ct = res.headers()["content-type"];
    expect(ct).toContain("application/json");
  });
});

test.describe("Mobile API - Auth Guards", () => {
  test("GET /api/mobile/clients returns 401 without auth", async ({ request }) => {
    const res = await request.get(`${BASE}/api/mobile/clients`);
    expect(res.status()).toBe(401);
  });

  test("GET /api/mobile/shoots returns 401 without auth", async ({ request }) => {
    const res = await request.get(`${BASE}/api/mobile/shoots`);
    expect(res.status()).toBe(401);
  });

  test("GET /api/mobile/dashboard/stats returns 401 without auth", async ({ request }) => {
    const res = await request.get(`${BASE}/api/mobile/dashboard/stats`);
    expect(res.status()).toBe(401);
  });
});
