import { fromPaise, MAX_REELS_PER_INVOICE, parseMoney, toPaise } from "./breakdown";

/**
 * State and payload of the "cost" part of the New invoice form (pure: no React).
 *  - "same": one price for every selected reel
 *  - "individual": a price typed for each selected reel
 *  - "single": the old behaviour, one amount with no reel breakdown
 */
export type CostMode = "same" | "individual" | "single";

export interface CostFormState {
  mode: CostMode;
  /** "YYYY-MM" to list only reels uploaded that month, "" for all months. */
  month: string;
  /** Reel ids ticked for this invoice. */
  selected: Record<string, boolean>;
  samePrice: string;
  prices: Record<string, string>;
  shoot: string;
  singleAmount: string;
}

export const emptyCostForm = (month = ""): CostFormState => ({
  mode: "same",
  month,
  selected: {},
  samePrice: "",
  prices: {},
  shoot: "",
  singleAmount: "",
});

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** "YYYY-MM" of an ISO timestamp in Indian time, the same clock the invoice PDF uses. */
export const monthOf = (iso: string) => new Date(new Date(iso).getTime() + IST_OFFSET_MS).toISOString().slice(0, 7);

/** The month the form opens on: the newest one that has reels ("" when there are none). */
export const latestReelMonth = (reels: readonly { createdAt: string }[]) => reelMonths(reels)[0] ?? "";

/** The tick map for a month: every reel of that month ticked, everything else not. */
export function selectMonth(reels: readonly { id: string; createdAt: string }[], month: string): Record<string, boolean> {
  return Object.fromEntries(reelsForMonth(reels, month).map((r) => [r.id, true]));
}

/** Position of each ticked reel among the ticked ones: the number it gets on the invoice. */
export function invoicePositions(s: CostFormState, order: readonly string[]): Record<string, number> {
  const out: Record<string, number> = {};
  order.filter((id) => s.selected[id]).forEach((id, i) => { out[id] = i + 1; });
  return out;
}

/** Months (newest first) that have reels, for the month filter. */
export function reelMonths(reels: readonly { createdAt: string }[]): string[] {
  return [...new Set(reels.map((r) => monthOf(r.createdAt)))].sort().reverse();
}

/** The reels shown for the chosen month ("" = all), in billing order. */
export function reelsForMonth<T extends { createdAt: string }>(reels: readonly T[], month: string): T[] {
  return month ? reels.filter((r) => monthOf(r.createdAt) === month) : [...reels];
}

const selectedIds =(s: CostFormState, order: readonly string[]) => order.filter((id) => s.selected[id]);

export interface CostTotals {
  reelCount: number;
  reelTotal: number;
  shoot: number;
  total: number;
}

/** Live totals for the form. Blank or invalid prices count as 0 until they are fixed. */
export function costTotals(s: CostFormState, reelOrder: readonly string[]): CostTotals {
  if (s.mode === "single") {
    const amount = parseMoney(s.singleAmount) ?? 0;
    return { reelCount: 0, reelTotal: 0, shoot: 0, total: amount };
  }
  const ids = selectedIds(s, reelOrder);
  const shootPaise = toPaise(parseMoney(s.shoot) ?? 0);
  const reelPaise = ids.reduce(
    (sum, id) => sum + toPaise(parseMoney(s.mode === "same" ? s.samePrice : s.prices[id]) ?? 0),
    0,
  );
  return {
    reelCount: ids.length,
    reelTotal: fromPaise(reelPaise),
    shoot: fromPaise(shootPaise),
    total: fromPaise(reelPaise + shootPaise),
  };
}

export type CostPayload =
  | { ok: true; body: { amount: number } | { breakdown: Record<string, unknown> } }
  | { ok: false; error: string };

/** The part of the POST /api/invoices body that carries the costs, or what is missing. */
export function costToPayload(s: CostFormState, reelOrder: readonly string[]): CostPayload {
  if (s.mode === "single") {
    const amount = parseMoney(s.singleAmount);
    return amount && amount > 0
      ? { ok: true, body: { amount } }
      : { ok: false, error: "Enter the invoice amount" };
  }

  const ids = selectedIds(s, reelOrder);
  const shoot = s.shoot.trim() === "" ? 0 : parseMoney(s.shoot);
  if (shoot === null) return { ok: false, error: "Enter a valid amount for the shoot expenses" };
  if (ids.length === 0 && shoot === 0) {
    return { ok: false, error: "Select at least one reel or enter the shoot expenses" };
  }
  if (ids.length > MAX_REELS_PER_INVOICE) {
    return { ok: false, error: `At most ${MAX_REELS_PER_INVOICE} reels per invoice: untick ${ids.length - MAX_REELS_PER_INVOICE}` };
  }

  if (s.mode === "same") {
    const price = parseMoney(s.samePrice);
    if (ids.length > 0 && !(price && price > 0)) return { ok: false, error: "Enter the price per reel" };
    return {
      ok: true,
      body: {
        breakdown: {
          pricing: "same",
          reelPrice: price ?? undefined,
          reels: ids.map((reelId) => ({ reelId })),
          shootExpenses: shoot || undefined,
        },
      },
    };
  }

  const reels: { reelId: string; price: number }[] = [];
  for (const [i, reelId] of ids.entries()) {
    const price = parseMoney(s.prices[reelId]);
    if (!(price && price > 0)) return { ok: false, error: `Enter a price for reel ${i + 1}` };
    reels.push({ reelId, price });
  }
  return {
    ok: true,
    body: { breakdown: { pricing: "individual", reels, shootExpenses: shoot || undefined } },
  };
}
