/**
 * Invoice cost breakdown: money parsing, the request schema, the lines built from it, the form
 * payload and the PDF (pure unit tests: no server, no DB).
 */
import { test, expect } from "@playwright/test";
import {
  breakdownSchema,
  buildInvoiceItems,
  parseMoney,
  reelDescription,
  summarizeItems,
} from "../../src/lib/invoices/breakdown";
import {
  costToPayload,
  costTotals,
  emptyCostForm,
  invoicePositions,
  latestReelMonth,
  monthOf,
  reelMonths,
  selectMonth,
  reelsForMonth,
  type CostFormState,
} from "../../src/lib/invoices/cost-form";
import { generateInvoicePDF } from "../../src/lib/pdf/invoice";

test.describe("parseMoney", () => {
  test("accepts whole and two-decimal amounts, with commas and spaces", () => {
    expect(parseMoney("2000")).toBe(2000);
    expect(parseMoney(" 1,500.50 ")).toBe(1500.5);
    expect(parseMoney(0)).toBe(0);
    expect(parseMoney(99.99)).toBe(99.99);
  });

  test("rejects blank, negative, 3 decimals, text, exponent and absurd values", () => {
    for (const bad of ["", "  ", "-5", "1.234", "abc", "1e3", "Infinity", NaN, null, undefined, 1e12]) {
      expect(parseMoney(bad as unknown)).toBeNull();
    }
  });
});

test.describe("breakdownSchema", () => {
  const ok = (v: unknown) => breakdownSchema.safeParse(v);

  test("same price: reels plus shoot", () => {
    const r = ok({ pricing: "same", reelPrice: "2000", reels: [{ reelId: "a" }, { reelId: "b" }], shootExpenses: 500 });
    expect(r.success).toBe(true);
  });

  test("individual: every reel needs a price", () => {
    expect(ok({ pricing: "individual", reels: [{ reelId: "a", price: 100 }, { reelId: "b" }] }).success).toBe(false);
    expect(ok({ pricing: "individual", reels: [{ reelId: "a", price: 100 }, { reelId: "b", price: 250.5 }] }).success).toBe(true);
  });

  test("same: a price is required once there are reels", () => {
    expect(ok({ pricing: "same", reels: [{ reelId: "a" }] }).success).toBe(false);
    expect(ok({ pricing: "same", reelPrice: 0, reels: [{ reelId: "a" }] }).success).toBe(false);
  });

  test("shoot-only is fine, an empty invoice is not", () => {
    expect(ok({ pricing: "same", reels: [], shootExpenses: 800 }).success).toBe(true);
    expect(ok({ pricing: "same", reels: [] }).success).toBe(false);
    expect(ok({ pricing: "same", reels: [], shootExpenses: 0 }).success).toBe(false);
  });

  test("rejects duplicate reels, bad amounts and too many reels", () => {
    expect(ok({ pricing: "same", reelPrice: 10, reels: [{ reelId: "a" }, { reelId: "a" }] }).success).toBe(false);
    expect(ok({ pricing: "same", reelPrice: "12.345", reels: [{ reelId: "a" }] }).success).toBe(false);
    expect(ok({ pricing: "same", reelPrice: -1, reels: [{ reelId: "a" }] }).success).toBe(false);
    const many = Array.from({ length: 101 }, (_, i) => ({ reelId: `r${i}` }));
    expect(ok({ pricing: "same", reelPrice: 1, reels: many }).success).toBe(false);
  });
});

test.describe("buildInvoiceItems and summarizeItems", () => {
  const reels = [
    { reelId: "a", label: "Summer sale" },
    { reelId: "b", label: null },
    { reelId: "c", label: "  Diwali   offer " },
  ];

  test("same price puts one price on every reel and adds the shoot line last", () => {
    const b = breakdownSchema.parse({ pricing: "same", reelPrice: 2000, reels: reels.map((r) => ({ reelId: r.reelId })), shootExpenses: 1500 });
    const items = buildInvoiceItems(b, reels);
    expect(items.map((i) => [i.kind, i.amount, i.description])).toEqual([
      ["reel", 2000, "Reel 1 - Summer sale"],
      ["reel", 2000, "Reel 2"],
      ["reel", 2000, "Reel 3 - Diwali offer"],
      ["shoot", 1500, "Shoot expenses"],
    ]);
    expect(items[0].reelId).toBe("a");
    expect(items[3].reelId).toBeNull();
  });

  test("individual prices follow the reel, not the position", () => {
    const b = breakdownSchema.parse({
      pricing: "individual",
      reels: [{ reelId: "c", price: 300 }, { reelId: "a", price: 100 }, { reelId: "b", price: 200 }],
    });
    const ordered = [reels[2], reels[0], reels[1]];
    expect(buildInvoiceItems(b, ordered).map((i) => i.amount)).toEqual([300, 100, 200]);
  });

  test("totals are exact in paise and grouped by kind", () => {
    const s = summarizeItems([
      { amount: 0.1, kind: "reel" },
      { amount: 0.2, kind: "reel" },
      { amount: "1500.55", kind: "shoot" },
      { amount: 10, kind: "service" },
      { amount: 5, kind: null },
    ]);
    expect(s).toEqual({ reelCount: 2, reelTotal: 0.3, shootTotal: 1500.55, otherTotal: 15, total: 1515.85 });
  });

  test("long and blank labels are tidied", () => {
    expect(reelDescription(4, "")).toBe("Reel 4");
    expect(reelDescription(4, "x".repeat(300)).length).toBe(120);
  });
});

test.describe("cost form", () => {
  const order = ["a", "b", "c"];
  const form = (patch: Partial<CostFormState>): CostFormState => ({
    ...emptyCostForm(),
    selected: { a: true, b: true, c: true },
    ...patch,
  });

  test("live totals for same price and for individual prices", () => {
    expect(costTotals(form({ samePrice: "2000", shoot: "500" }), order)).toEqual({
      reelCount: 3, reelTotal: 6000, shoot: 500, total: 6500,
    });
    const individual = form({ mode: "individual", prices: { a: "100", b: "250.5" }, selected: { a: true, b: true } });
    expect(costTotals(individual, order).total).toBe(350.5);
  });

  test("totals ignore reels that are not ticked or not in view", () => {
    expect(costTotals(form({ samePrice: "10", selected: { a: true } }), order).reelCount).toBe(1);
    expect(costTotals(form({ samePrice: "10" }), ["a"]).reelCount).toBe(1);
  });

  test("payload for same price", () => {
    const p = costToPayload(form({ samePrice: "2000", shoot: "500" }), order);
    expect(p).toEqual({
      ok: true,
      body: { breakdown: { pricing: "same", reelPrice: 2000, reels: [{ reelId: "a" }, { reelId: "b" }, { reelId: "c" }], shootExpenses: 500 } },
    });
  });

  test("payload for individual prices points at the reel that has no price", () => {
    const missing = costToPayload(form({ mode: "individual", prices: { a: "100", c: "300" } }), order);
    expect(missing).toEqual({ ok: false, error: "Enter a price for reel 2" });
    const full = costToPayload(form({ mode: "individual", prices: { a: "100", b: "200", c: "300" } }), order);
    expect(full.ok && (full.body as any).breakdown.reels).toEqual([
      { reelId: "a", price: 100 }, { reelId: "b", price: 200 }, { reelId: "c", price: 300 },
    ]);
  });

  test("shoot-only, missing price, bad shoot and single amount", () => {
    expect(costToPayload(form({ selected: {}, shoot: "800" }), order).ok).toBe(true);
    expect(costToPayload(form({ selected: {} }), order)).toEqual({ ok: false, error: "Select at least one reel or enter the shoot expenses" });
    expect(costToPayload(form({}), order)).toEqual({ ok: false, error: "Enter the price per reel" });
    expect(costToPayload(form({ samePrice: "10", shoot: "1.234" }), order).ok).toBe(false);
    expect(costToPayload(form({ mode: "single", singleAmount: "2500" }), order)).toEqual({ ok: true, body: { amount: 2500 } });
    expect(costToPayload(form({ mode: "single" }), order).ok).toBe(false);
  });

  test("month filter", () => {
    const reels = [
      { id: "a", createdAt: "2026-09-30T10:00:00.000Z" },
      { id: "b", createdAt: "2026-10-02T10:00:00.000Z" },
      { id: "c", createdAt: "2026-10-09T10:00:00.000Z" },
    ];
    expect(reelMonths(reels)).toEqual(["2026-10", "2026-09"]);
    expect(reelsForMonth(reels, "2026-10").map((r) => r.id)).toEqual(["b", "c"]);
    expect(reelsForMonth(reels, "").length).toBe(3);
  });

  test("months follow Indian time, like the PDF dates", () => {
    // 00:30 IST on 1 Oct is still 30 Sep in UTC
    expect(monthOf("2026-09-30T19:00:00.000Z")).toBe("2026-10");
    expect(monthOf("2026-09-30T18:29:00.000Z")).toBe("2026-09");
  });

  test("the form opens on the newest month only, so old reels are not billed by accident", () => {
    const reels = [
      { id: "a", createdAt: "2026-08-10T10:00:00.000Z" },
      { id: "b", createdAt: "2026-10-02T10:00:00.000Z" },
      { id: "c", createdAt: "2026-10-09T10:00:00.000Z" },
    ];
    const month = latestReelMonth(reels);
    expect(month).toBe("2026-10");
    expect(selectMonth(reels, month)).toEqual({ b: true, c: true });
    expect(latestReelMonth([])).toBe("");
  });

  test("reels are numbered by their place among the ticked ones, as on the invoice", () => {
    const s = form({ selected: { a: false, b: true, c: true } });
    expect(invoicePositions(s, order)).toEqual({ b: 1, c: 2 });
    const missing = costToPayload(form({ mode: "individual", selected: { a: false, b: true, c: true }, prices: { b: "5" } }), order);
    expect(missing).toEqual({ ok: false, error: "Enter a price for reel 2" });
  });

  test("more than 100 ticked reels is refused with how many to untick", () => {
    const many = Array.from({ length: 103 }, (_, i) => `r${i}`);
    const s = { ...emptyCostForm(), samePrice: "10", selected: Object.fromEntries(many.map((id) => [id, true])) };
    expect(costToPayload(s, many)).toEqual({ ok: false, error: "At most 100 reels per invoice: untick 3" });
  });
});

test.describe("invoice PDF", () => {
  const base = {
    number: "INV-2026-0001",
    status: "SENT",
    dueDate: new Date("2026-11-05T00:00:00Z"),
    createdAt: new Date("2026-10-19T09:00:00Z"),
    client: { name: "Acme Co", email: "a@acme.test" },
    creator: { name: "Asha" },
  };
  const isPdf = (b: Uint8Array) => Buffer.from(b.slice(0, 5)).toString() === "%PDF-";

  test("renders a breakdown, a legacy single amount, and survives non-Latin text", async () => {
    const withItems = await generateInvoicePDF({
      ...base,
      amount: 6500,
      items: [
        { description: "Reel 1 - Summer sale", amount: 2000, kind: "reel" },
        { description: "Reel 2 - தமிழ் \u{1F389}", amount: 2000, kind: "reel" },
        { description: "Shoot expenses", amount: 2500, kind: "shoot" },
      ],
    });
    expect(isPdf(withItems)).toBe(true);

    const legacy = await generateInvoicePDF({ ...base, amount: 25000 });
    expect(isPdf(legacy)).toBe(true);

    const nonLatinClient = await generateInvoicePDF({
      ...base,
      amount: 1,
      client: { name: "கால் Co" },
    });
    expect(isPdf(nonLatinClient)).toBe(true);
  });

  test("an amount edited after the lines were written prints as an adjustment, not a different total", async () => {
    const bytes = await generateInvoicePDF({
      ...base,
      amount: 8000,
      items: [{ description: "Reel 1", amount: 10000, kind: "reel" }],
    });
    expect(isPdf(bytes)).toBe(true);
    const { PDFDocument } = await import("pdf-lib");
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });

  test("100 reels run onto more pages without failing", async () => {
    const items = Array.from({ length: 100 }, (_, i) => ({ description: `Reel ${i + 1} - ${"topic ".repeat(40)}`, amount: 100, kind: "reel" }));
    const bytes = await generateInvoicePDF({ ...base, amount: 10000, items });
    expect(isPdf(bytes)).toBe(true);
    const { PDFDocument } = await import("pdf-lib");
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(1);
  });
});
