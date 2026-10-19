import { z } from "zod";

/**
 * Cost breakdown of an invoice: one line per reel plus the shoot expenses, as on the
 * invoice template ("monthly cost for N reels", "shoot expenses cost", "total cost").
 * Pure: no database, safe to import from client code. All sums are done in paise so the
 * total never drifts by a fraction.
 */

export const MAX_REELS_PER_INVOICE = 100;
export const MAX_AMOUNT = 100_000_000; // Rs. 10 crore per line, far above any real invoice

export type InvoiceItemKind = "reel" | "shoot" | "service";

export interface DraftInvoiceItem {
  description: string;
  /** Rupees, at most two decimals. */
  amount: number;
  kind: InvoiceItemKind;
  reelId?: string | null;
}

export const toPaise = (rupees: number) => Math.round(rupees * 100);
export const fromPaise = (paise: number) => paise / 100;

/**
 * A rupee amount typed by a person: a number or numeric text, finite, not negative, at most
 * two decimals. Returns null when it is blank or not acceptable.
 */
export function parseMoney(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const text = typeof value === "number" ? String(value) : String(value).trim().replace(/,/g, "");
  if (text === "" || !/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) && n <= MAX_AMOUNT ? n : null;
}

const money = z
  .union([z.number(), z.string()])
  .transform((v, ctx) => {
    const n = parseMoney(v);
    if (n === null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Enter a valid amount (up to 2 decimals)" });
      return z.NEVER;
    }
    return n;
  });

/** What the "New invoice" form sends when it has a reel breakdown. */
export const breakdownSchema = z
  .object({
    pricing: z.enum(["same", "individual"]),
    /** The price of every reel, when pricing is "same". */
    reelPrice: money.optional(),
    reels: z
      .array(
        z.object({
          reelId: z.string().min(1),
          /** The price of this reel, when pricing is "individual". */
          price: money.optional(),
        }),
      )
      .max(MAX_REELS_PER_INVOICE, `At most ${MAX_REELS_PER_INVOICE} reels per invoice`),
    /** Shoot expenses; blank or 0 means none. */
    shootExpenses: money.optional(),
  })
  .superRefine((b, ctx) => {
    const ids = b.reels.map((r) => r.reelId);
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "A reel is listed twice", path: ["reels"] });
    }
    if (b.reels.length === 0 && !(b.shootExpenses && b.shootExpenses > 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Select at least one reel or enter the shoot expenses",
        path: ["reels"],
      });
    }
    if (b.reels.length > 0 && b.pricing === "same" && !(b.reelPrice && b.reelPrice > 0)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Enter the price per reel", path: ["reelPrice"] });
    }
    if (b.pricing === "individual") {
      b.reels.forEach((r, i) => {
        if (!(r.price && r.price > 0)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Enter a price for reel ${i + 1}`,
            path: ["reels", i, "price"],
          });
        }
      });
    }
  });

export type InvoiceBreakdown = z.infer<typeof breakdownSchema>;

/** The text of a reel's invoice line: "Reel 3 - <topic>", kept short enough for the PDF. */
export function reelDescription(position: number, label: string | null | undefined): string {
  const clean = (label ?? "").replace(/\s+/g, " ").trim();
  const base = `Reel ${position}`;
  return clean ? `${base} - ${clean}`.slice(0, 120) : base;
}

/**
 * The invoice lines for a breakdown. `reels` are the validated reels in billing order with
 * a label each; their price comes from the breakdown (one shared price or one per reel).
 */
export function buildInvoiceItems(
  breakdown: InvoiceBreakdown,
  reels: readonly { reelId: string; label: string | null | undefined }[],
): DraftInvoiceItem[] {
  const priceById = new Map(breakdown.reels.map((r) => [r.reelId, r.price]));
  const items: DraftInvoiceItem[] = reels.map((reel, i) => ({
    description: reelDescription(i + 1, reel.label),
    amount: (breakdown.pricing === "same" ? breakdown.reelPrice : priceById.get(reel.reelId)) ?? 0,
    kind: "reel",
    reelId: reel.reelId,
  }));
  if (breakdown.shootExpenses && breakdown.shootExpenses > 0) {
    items.push({ description: "Shoot expenses", amount: breakdown.shootExpenses, kind: "shoot", reelId: null });
  }
  return items;
}

export interface ItemSummary {
  reelCount: number;
  reelTotal: number;
  shootTotal: number;
  otherTotal: number;
  total: number;
}

/** Totals per group, as printed under the table. */
export function summarizeItems(items: readonly { amount: number | string; kind?: string | null }[]): ItemSummary {
  let reelCount = 0;
  let reel = 0;
  let shoot = 0;
  let other = 0;
  for (const item of items) {
    const paise = toPaise(Number(item.amount));
    if (item.kind === "reel") {
      reelCount += 1;
      reel += paise;
    } else if (item.kind === "shoot") {
      shoot += paise;
    } else {
      other += paise;
    }
  }
  return {
    reelCount,
    reelTotal: fromPaise(reel),
    shootTotal: fromPaise(shoot),
    otherTotal: fromPaise(other),
    total: fromPaise(reel + shoot + other),
  };
}
