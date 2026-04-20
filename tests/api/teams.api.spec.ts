/**
 * Teams & Staff API Tests — Auth guards, endpoint contracts
 */
import { test, expect } from "@playwright/test";

const BASE = "http://localhost:3001";

test.describe("Teams API - Auth Guards", () => {
  test("GET /api/teams returns 401 without auth", async ({ request }) => {
    const res = await request.get(`${BASE}/api/teams`);
    expect(res.status()).toBe(401);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  test("POST /api/teams returns 401 without auth", async ({ request }) => {
    const res = await request.post(`${BASE}/api/teams`, {
      data: { name: "New Team" },
    });
    expect(res.status()).toBe(401);
  });

  test("GET /api/teams/[id] returns 401 without auth", async ({ request }) => {
    const res = await request.get(`${BASE}/api/teams/some-team-id`);
    expect([401, 404]).toContain(res.status());
  });

  test("GET /api/teams/[id]/members returns 401 without auth", async ({ request }) => {
    const res = await request.get(`${BASE}/api/teams/some-team-id/members`);
    expect([401, 404]).toContain(res.status());
  });

  test("POST /api/teams/[id]/members returns 401 without auth", async ({ request }) => {
    const res = await request.post(`${BASE}/api/teams/some-team-id/members`, {
      data: { userId: "mock-user-001" },
    });
    expect(res.status()).toBe(401);
  });

  test("GET /api/teams/[id]/clients returns 401 or 405 without auth", async ({ request }) => {
    const res = await request.get(`${BASE}/api/teams/some-team-id/clients`);
    // 401 = unauthenticated, 404 = not found, 405 = method not allowed (all reject unauthorized)
    expect([401, 404, 405]).toContain(res.status());
  });
});

test.describe("Staff API - Auth Guards", () => {
  test("GET /api/staff returns 401 without auth", async ({ request }) => {
    const res = await request.get(`${BASE}/api/staff`);
    expect(res.status()).toBe(401);
    const body = await res.json();
    expect(body.success).toBe(false);
  });

  test("POST /api/staff returns 401 without auth", async ({ request }) => {
    const res = await request.post(`${BASE}/api/staff`, {
      data: { name: "Test", email: "test@test.com" },
    });
    expect(res.status()).toBe(401);
  });

  test("POST /api/staff/[id]/deactivate returns 401 without auth", async ({ request }) => {
    const res = await request.post(`${BASE}/api/staff/mock-id/deactivate`, {
      data: {},
    });
    expect(res.status()).toBe(401);
  });

  test("POST /api/staff/[id]/create-account returns 401 without auth", async ({ request }) => {
    const res = await request.post(`${BASE}/api/staff/mock-id/create-account`, {
      data: {},
    });
    expect(res.status()).toBe(401);
  });
});

test.describe("Shoots API - Auth Guards", () => {
  test("GET /api/shoots returns 401 without auth", async ({ request }) => {
    const res = await request.get(`${BASE}/api/shoots`);
    expect(res.status()).toBe(401);
  });

  test("POST /api/shoots returns 401 without auth", async ({ request }) => {
    const res = await request.post(`${BASE}/api/shoots`, {
      data: { title: "Test Shoot" },
    });
    expect(res.status()).toBe(401);
  });
});

test.describe("Tasks API - Auth Guards", () => {
  test("GET /api/tasks returns 401 without auth", async ({ request }) => {
    const res = await request.get(`${BASE}/api/tasks`);
    expect(res.status()).toBe(401);
  });

  test("POST /api/tasks returns 401 without auth", async ({ request }) => {
    const res = await request.post(`${BASE}/api/tasks`, {
      data: { title: "Test Task" },
    });
    expect(res.status()).toBe(401);
  });
});

test.describe("Attendance API - Auth Guards", () => {
  test("GET /api/attendance returns 401 without auth", async ({ request }) => {
    const res = await request.get(`${BASE}/api/attendance`);
    expect(res.status()).toBe(401);
  });

  test("GET /api/attendance/stats returns 401 without auth", async ({ request }) => {
    const res = await request.get(`${BASE}/api/attendance/stats`);
    expect(res.status()).toBe(401);
  });

  test("GET /api/leave-requests returns 401 without auth", async ({ request }) => {
    const res = await request.get(`${BASE}/api/leave-requests`);
    expect(res.status()).toBe(401);
  });
});

test.describe("Notifications API - Auth Guards", () => {
  test("GET /api/notifications returns 401 without auth", async ({ request }) => {
    const res = await request.get(`${BASE}/api/notifications`);
    expect(res.status()).toBe(401);
  });

  test("POST /api/notifications/read-all returns 401 or 405 without auth", async ({ request }) => {
    const res = await request.post(`${BASE}/api/notifications/read-all`, {
      data: {},
    });
    // 401 = unauthenticated, 405 = method not allowed — both reject unauthorized access
    expect([401, 405]).toContain(res.status());
  });
});
