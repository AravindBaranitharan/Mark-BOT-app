/**
 * Per-client monthly video target (Client.monthlyVideoTarget).
 *
 * - Schema validation and the pure helpers run without a server or database.
 * - The HTTP checks only hit the auth guards (no auth => 401, nothing is written).
 *   Persistence of the field needs an authenticated director session and a
 *   disposable database; see the manual checks in the PR notes.
 */
import { test, expect } from "@playwright/test";
import {
  createClientSchema,
  updateClientSchema,
  monthlyVideoTargetSchema,
} from "../../src/lib/validations";
import {
  DEFAULT_MONTHLY_VIDEO_TARGET,
  nextFreeSequenceNumber,
  resolveMonthlyVideoTarget,
} from "../../src/lib/clients/monthly-target";

const BASE = "http://localhost:3001";

const validCreate = {
  name: "Target Client",
  email: "target@client.com",
  niche: "fitness",
  pointsOfContact: [{ name: "Poc", phone: "123" }],
  projectType: "3-months",
  onboardingDate: "2026-10-01",
};

test.describe("monthlyVideoTarget schema", () => {
  const invalid: Array<[string, unknown]> = [
    ["0", 0],
    ["101", 101],
    ["negative", -5],
    ["1.5", 1.5],
    ['"abc"', "abc"],
    ['"15" (string)', "15"],
    ["null", null],
    ["NaN", Number.NaN],
  ];

  for (const [label, value] of invalid) {
    test(`rejects ${label}`, () => {
      expect(monthlyVideoTargetSchema.safeParse(value).success).toBe(false);
      expect(
        createClientSchema.safeParse({ ...validCreate, monthlyVideoTarget: value })
          .success,
      ).toBe(false);
      expect(
        updateClientSchema.safeParse({ monthlyVideoTarget: value }).success,
      ).toBe(false);
    });
  }

  for (const value of [1, 15, 20, 100]) {
    test(`accepts ${value} and keeps it`, () => {
      const created = createClientSchema.parse({
        ...validCreate,
        monthlyVideoTarget: value,
      });
      expect(created.monthlyVideoTarget).toBe(value);
      expect(
        updateClientSchema.parse({ monthlyVideoTarget: value }).monthlyVideoTarget,
      ).toBe(value);
    });
  }

  test("is optional (database default of 15 applies)", () => {
    expect(createClientSchema.parse(validCreate).monthlyVideoTarget).toBeUndefined();
    expect(updateClientSchema.parse({}).monthlyVideoTarget).toBeUndefined();
  });

  test("error message names the problem", () => {
    const r = updateClientSchema.safeParse({ monthlyVideoTarget: 101 });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0].path).toEqual(["monthlyVideoTarget"]);
      expect(r.error.issues[0].message).toMatch(/exceed 100/);
    }
  });
});

test.describe("resolveMonthlyVideoTarget", () => {
  test("passes valid values through", () => {
    expect(resolveMonthlyVideoTarget(1)).toBe(1);
    expect(resolveMonthlyVideoTarget(20)).toBe(20);
    expect(resolveMonthlyVideoTarget(100)).toBe(100);
  });

  test("falls back to 15 for anything unusable", () => {
    expect(DEFAULT_MONTHLY_VIDEO_TARGET).toBe(15);
    for (const v of [undefined, null, 0, 101, 1.5, "20", Number.NaN]) {
      expect(resolveMonthlyVideoTarget(v)).toBe(15);
    }
  });
});

test.describe("nextFreeSequenceNumber", () => {
  test("starts at 1 when nothing is used", () => {
    expect(nextFreeSequenceNumber([], 15)).toBe(1);
  });

  test("fills the first gap", () => {
    expect(nextFreeSequenceNumber([1, 2, 4], 15)).toBe(3);
  });

  test("goes past 15 when the client target is higher", () => {
    const used = Array.from({ length: 15 }, (_, i) => i + 1);
    expect(nextFreeSequenceNumber(used, 20)).toBe(16);
  });

  test("is limited to the client target", () => {
    // Every number up to the cap is taken: falls back to 1 (callers reject at the cap first)
    expect(nextFreeSequenceNumber([1, 2, 3], 3)).toBe(1);
    expect(nextFreeSequenceNumber([1, 2], 3)).toBe(3);
  });
});

test.describe("client write endpoints stay behind auth", () => {
  test("POST /api/clients with monthlyVideoTarget returns 401 without a session", async ({
    request,
  }) => {
    const res = await request.post(`${BASE}/api/clients`, {
      data: { ...validCreate, monthlyVideoTarget: 20 },
    });
    expect(res.status()).toBe(401);
  });

  test("PUT /api/clients/[id] with monthlyVideoTarget returns 401 without a session", async ({
    request,
  }) => {
    const res = await request.put(`${BASE}/api/clients/non-existent-id`, {
      data: { monthlyVideoTarget: 20 },
    });
    expect(res.status()).toBe(401);
  });
});
