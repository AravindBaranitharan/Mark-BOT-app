/**
 * New Invoice + all 6 breakage fees — end-to-end API flow.
 *
 * Mirrors exactly what `src/app/invoicing/page.tsx`'s New Invoice dialog does:
 * set fee amounts (Settings → Fees), list a client's fee-eligible completed stages,
 * create the invoice, then post the base item + one item per selected stage.
 */
import { test, expect } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { SHOOT_STAGES } from "../../src/lib/constants/shoot-stages";

const BASE = "http://localhost:3001";
const SEED_PASSWORD = "bot@2026";
const DIRECTOR = { email: "aravindbaranitharan@gmail.com", password: SEED_PASSWORD };

// A completed shoot for this seeded client — looked up at runtime since actual shoot ids
// are app-generated cuids, not the hand-written ids in prisma/seed.ts.
const CLIENT_ID = "client-fitlife";

const FEE_AMOUNTS: Record<string, number> = {
  script_planning: 500,
  script_writing: 750,
  shooting: 1000,
  editing: 1250,
  quality_control: 1500,
  delivery: 1750,
};

const prisma = new PrismaClient();

async function signIn(request: any, email: string, password: string): Promise<void> {
  const csrfRes = await request.get(`${BASE}/api/auth/csrf`);
  const { csrfToken } = await csrfRes.json();
  await request.post(`${BASE}/api/auth/callback/credentials`, {
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    data: `csrfToken=${encodeURIComponent(csrfToken)}&email=${encodeURIComponent(email)}&password=${encodeURIComponent(password)}&redirect=false&json=true`,
    maxRedirects: 0,
  });
}

const testStageId = (stage: string) => `test-bf-${stage}`;

test.describe("New Invoice — all 6 breakage fees, end to end", () => {
  test.beforeAll(async () => {
    const shoot = await prisma.shoot.findFirst({
      where: { clientId: CLIENT_ID, status: "completed" },
    });
    if (!shoot) throw new Error(`No completed shoot found for client ${CLIENT_ID}`);

    const client = await prisma.client.findUnique({ where: { id: CLIENT_ID } });
    if (!client?.organizationId) throw new Error(`Client ${CLIENT_ID} has no organizationId`);

    const now = new Date();
    for (const s of SHOOT_STAGES) {
      await prisma.shootStage.upsert({
        where: { id: testStageId(s.value) },
        update: { status: "completed", completedAt: now },
        create: {
          id: testStageId(s.value),
          shootId: shoot.id,
          stage: s.value,
          status: "completed",
          completedAt: now,
          dueDate: now,
          blockers: [],
          // The raw (non-tenant-extended) client doesn't auto-fill this — ShootStage
          // is a tenant-scoped model, so the GET route's query filters on it.
          organizationId: client.organizationId,
        },
      });
    }
  });

  test.afterAll(async () => {
    await prisma.shootStage.deleteMany({
      where: { id: { in: SHOOT_STAGES.map((s) => testStageId(s.value)) } },
    });
    await prisma.$disconnect();
  });

  test("set all 6 fees, create invoice, attach all 6 breakage fee items", async ({ request }) => {
    await signIn(request, DIRECTOR.email, DIRECTOR.password);

    // 1. Set a distinct amount for every stage (Settings → Fees)
    const putRes = await request.put(`${BASE}/api/settings/breakage-fees`, {
      data: {
        fees: SHOOT_STAGES.map((s) => ({ stage: s.value, amount: FEE_AMOUNTS[s.value] })),
      },
    });
    expect(putRes.status(), await putRes.text()).toBe(200);

    // 2. List this client's fee-eligible completed stages (New Invoice toggle)
    const optionsRes = await request.get(
      `${BASE}/api/invoices/breakage-fees?clientId=${CLIENT_ID}`,
    );
    expect(optionsRes.status(), await optionsRes.text()).toBe(200);
    const optionsBody = await optionsRes.json();
    const options = optionsBody.data.options as Array<{
      shootStageId: string;
      stage: string;
      label: string;
      amount: number;
    }>;
    const testOptions = options.filter((o) => o.shootStageId.startsWith("test-bf-"));
    expect(testOptions).toHaveLength(6);

    // 3. Create the invoice (base amount)
    const baseAmount = 10000;
    const createRes = await request.post(`${BASE}/api/invoices`, {
      data: {
        clientId: CLIENT_ID,
        amount: baseAmount,
        dueDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      },
    });
    expect(createRes.status(), await createRes.text()).toBe(201);
    const { invoice } = await createRes.json();

    try {
      // 4. Base line item + one item per breakage fee, exactly as the New Invoice dialog does
      await request.post(`${BASE}/api/invoices/${invoice.id}/items`, {
        data: { description: "Digital Marketing Services", amount: baseAmount },
      });
      for (const o of testOptions) {
        const itemRes = await request.post(`${BASE}/api/invoices/${invoice.id}/items`, {
          data: {
            description: `Breakage fee — ${o.label} (ref:${o.shootStageId})`,
            amount: o.amount,
          },
        });
        expect(itemRes.status(), await itemRes.text()).toBe(201);
      }

      // 5. Verify the final invoice
      const finalRes = await request.get(`${BASE}/api/invoices/${invoice.id}`);
      expect(finalRes.status()).toBe(200);
      const finalBody = await finalRes.json();

      const expectedTotal =
        baseAmount + Object.values(FEE_AMOUNTS).reduce((a, b) => a + b, 0);
      expect(Number(finalBody.invoice.amount)).toBe(expectedTotal);

      const itemsRes = await request.get(`${BASE}/api/invoices/${invoice.id}/items`);
      const itemsBody = await itemsRes.json();
      expect(itemsBody.items).toHaveLength(7);
      for (const s of SHOOT_STAGES) {
        expect(
          itemsBody.items.some((i: any) => i.description.includes(s.label)),
        ).toBe(true);
      }
    } finally {
      // Cleanup: remove the test invoice so repeated runs don't pile up
      await prisma.invoiceItem.deleteMany({ where: { invoiceId: invoice.id } });
      await prisma.invoice.delete({ where: { id: invoice.id } });
    }
  });
});
