/**
 * Auth API Tests — Register endpoint with mock validation
 * Tests HTTP contract: status codes, response shapes, error cases
 */
import { test, expect } from "@playwright/test";

const BASE = "http://localhost:3001";

test.describe("POST /api/auth/register", () => {
  test("returns 400 for missing required fields", async ({ request }) => {
    const res = await request.post(`${BASE}/api/auth/register`, {
      data: {},
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
    expect(body.error).toBeTruthy();
  });

  test("returns 400 for invalid email format", async ({ request }) => {
    const res = await request.post(`${BASE}/api/auth/register`, {
      data: {
        name: "Test User",
        email: "not-an-email",
        password: "password123",
        role: "TEAM_MEMBER",
      },
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  test("returns 400 for short password", async ({ request }) => {
    const res = await request.post(`${BASE}/api/auth/register`, {
      data: {
        name: "Test User",
        email: "test@example.com",
        password: "abc", // too short
        role: "TEAM_MEMBER",
      },
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  test("returns 400 for invalid role", async ({ request }) => {
    const res = await request.post(`${BASE}/api/auth/register`, {
      data: {
        name: "Test User",
        email: "valid@example.com",
        password: "password123",
        role: "INVALID_ROLE",
      },
    });
    expect(res.status()).toBe(400);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  test("response always contains success field", async ({ request }) => {
    const res = await request.post(`${BASE}/api/auth/register`, {
      data: {},
    });
    const body = await res.json();
    expect(typeof body.success).toBe("boolean");
  });
});

test.describe("GET /api/auth/[...nextauth]", () => {
  test("NextAuth session endpoint responds", async ({ request }) => {
    const res = await request.get(`${BASE}/api/auth/session`);
    // Should return a JSON response (200 or 401)
    expect([200, 401]).toContain(res.status());
    const contentType = res.headers()["content-type"];
    expect(contentType).toContain("application/json");
  });

  test("CSRF token endpoint responds", async ({ request }) => {
    const res = await request.get(`${BASE}/api/auth/csrf`);
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.csrfToken).toBeTruthy();
  });

  test("providers endpoint lists credentials provider", async ({ request }) => {
    const res = await request.get(`${BASE}/api/auth/providers`);
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.credentials).toBeTruthy();
  });
});
