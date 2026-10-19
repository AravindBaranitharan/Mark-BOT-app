"use client";

import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  costTotals, invoicePositions, reelMonths, reelsForMonth, selectMonth, type CostFormState, type CostMode,
} from "@/lib/invoices/cost-form";
import { MAX_REELS_PER_INVOICE } from "@/lib/invoices/breakdown";

export interface BillableReelRow {
  id: string;
  label: string | null;
  createdAt: string;
}

const ALL_MONTHS = "__all__";
const rupees = (n: number) => `Rs. ${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const monthLabel = (m: string) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

const MODES: { value: CostMode; label: string }[] = [
  { value: "same", label: "Same price per reel" },
  { value: "individual", label: "Price each reel" },
  { value: "single", label: "One amount" },
];

const inputClass = "h-10 rounded-xl border-[rgba(14,15,12,0.15)]";

interface Props {
  state: CostFormState;
  onChange: (next: CostFormState) => void;
  reels: BillableReelRow[];
  loading: boolean;
  /** The reel list could not be loaded (as opposed to the client having none). */
  loadFailed: boolean;
  clientSelected: boolean;
}

/** The cost part of the New invoice form: reels and their prices, shoot expenses, live total. */
export function InvoiceCostFields({ state, onChange, reels, loading, loadFailed, clientSelected }: Props) {
  const set = (patch: Partial<CostFormState>) => onChange({ ...state, ...patch });
  const visible = reelsForMonth(reels, state.month);
  const totals = costTotals(state, visible.map((r) => r.id));
  const months = reelMonths(reels);
  const allTicked = visible.length > 0 && visible.every((r) => state.selected[r.id]);
  const position = invoicePositions(state, visible.map((r) => r.id));

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <span id="invoice-pricing-label" className="text-sm font-medium text-[#454745]">How is this invoice priced?</span>
        <div role="group" aria-labelledby="invoice-pricing-label" className="grid grid-cols-3 gap-1 rounded-xl bg-[#F2F4F2] p-1">
          {MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              aria-pressed={state.mode === m.value}
              onClick={() => set({ mode: m.value })}
              className={`rounded-lg px-2 py-2 text-xs font-medium transition-colors ${
                state.mode === m.value ? "bg-white text-[#163300] shadow-sm" : "text-[#6A6C6A] hover:text-[#163300]"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {state.mode === "single" ? (
        <div className="space-y-1.5">
          <label htmlFor="invoice-single-amount" className="text-sm font-medium text-[#454745]">Amount (₹)</label>
          <Input
            id="invoice-single-amount"
            type="number"
            min="0"
            step="0.01"
            placeholder="e.g. 25000"
            value={state.singleAmount}
            onChange={(e) => set({ singleAmount: e.target.value })}
            className={inputClass}
          />
        </div>
      ) : (
        <>
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-sm font-medium text-[#454745]">
                Uploaded reels{visible.length > 0 ? ` (${visible.length})` : ""}
              </label>
              {months.length > 1 && (
                <Select
                  value={state.month || ALL_MONTHS}
                  onValueChange={(v) => {
                    const month = v === ALL_MONTHS ? "" : v;
                    // Tick exactly the reels of the month now shown, so none stay ticked out of sight
                    set({ month, selected: selectMonth(reels, month) });
                  }}
                >
                  <SelectTrigger className="h-8 w-40 rounded-lg text-xs border-[rgba(14,15,12,0.15)]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_MONTHS}>All months</SelectItem>
                    {months.map((m) => (
                      <SelectItem key={m} value={m}>{monthLabel(m)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            {!clientSelected ? (
              <p className="rounded-xl border border-dashed border-[rgba(14,15,12,0.15)] p-3 text-xs text-[#6A6C6A]">
                Select a client to see their uploaded reels.
              </p>
            ) : loadFailed ? (
              <p role="alert" className="rounded-xl border border-dashed border-red-300 p-3 text-xs text-red-700">
                Could not load this client&apos;s reels. Close and reopen the form, or pick the client again.
              </p>
            ) : loading ? (
              <p role="status" className="rounded-xl border border-dashed border-[rgba(14,15,12,0.15)] p-3 text-xs text-[#6A6C6A]">
                Loading reels…
              </p>
            ) : visible.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[rgba(14,15,12,0.15)] p-3 text-xs text-[#6A6C6A]">
                No uploaded reels waiting to be invoiced. You can still bill the shoot expenses below.
              </p>
            ) : (
              <div className="rounded-xl border border-[rgba(14,15,12,0.15)]">
                <label className="flex items-center gap-2 border-b border-[rgba(14,15,12,0.08)] px-3 py-2 text-xs font-medium text-[#454745]">
                  <input
                    type="checkbox"
                    checked={allTicked}
                    onChange={(e) => {
                      const selected = { ...state.selected };
                      visible.forEach((r) => { selected[r.id] = e.target.checked; });
                      set({ selected });
                    }}
                  />
                  Select all
                </label>
                <div className="max-h-44 divide-y divide-[rgba(14,15,12,0.06)] overflow-y-auto">
                  {visible.map((r) => (
                    <div key={r.id} className="flex items-center gap-2 px-3 py-1.5">
                      <label className="flex min-w-0 flex-1 items-center gap-2 text-sm text-[#0E0F0C]">
                        <input
                          type="checkbox"
                          checked={!!state.selected[r.id]}
                          onChange={(e) => set({ selected: { ...state.selected, [r.id]: e.target.checked } })}
                        />
                        <span className="truncate">
                          <span className="text-[#6A6C6A]">{position[r.id] ? `Reel ${position[r.id]}` : "Not billed"}</span>
                          {r.label ? ` · ${r.label}` : ""}
                        </span>
                      </label>
                      {state.mode === "individual" && (
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="₹ price"
                          aria-label={`Price for ${position[r.id] ? `reel ${position[r.id]}` : "reel"}${r.label ? `, ${r.label}` : ""}`}
                          disabled={!state.selected[r.id]}
                          value={state.prices[r.id] ?? ""}
                          onChange={(e) => set({ prices: { ...state.prices, [r.id]: e.target.value } })}
                          className="h-8 w-28 rounded-lg text-sm"
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {state.mode === "same" && (
            <div className="space-y-1.5">
              <label htmlFor="invoice-same-price" className="text-sm font-medium text-[#454745]">Price per reel (₹)</label>
              <Input
                id="invoice-same-price"
                type="number"
                min="0"
                step="0.01"
                placeholder="e.g. 2000"
                value={state.samePrice}
                onChange={(e) => set({ samePrice: e.target.value })}
                className={inputClass}
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="invoice-shoot" className="text-sm font-medium text-[#454745]">Shoot expenses (₹)</label>
            <Input
              id="invoice-shoot"
              type="number"
              min="0"
              step="0.01"
              placeholder="Leave blank if none"
              value={state.shoot}
              onChange={(e) => set({ shoot: e.target.value })}
              className={inputClass}
            />
          </div>

          {totals.reelCount > MAX_REELS_PER_INVOICE && (
            <p role="alert" className="text-xs text-red-700">
              {totals.reelCount} reels ticked. An invoice can bill at most {MAX_REELS_PER_INVOICE}: untick {totals.reelCount - MAX_REELS_PER_INVOICE}.
            </p>
          )}
          <div className="space-y-1 rounded-xl bg-[#F2F4F2] p-3 text-sm text-[#454745]">
            <div className="flex justify-between">
              <span>Monthly cost for {totals.reelCount} reel{totals.reelCount === 1 ? "" : "s"}</span>
              <span>{rupees(totals.reelTotal)}</span>
            </div>
            <div className="flex justify-between">
              <span>Shoot expenses cost</span>
              <span>{rupees(totals.shoot)}</span>
            </div>
            <div className="flex justify-between border-t border-[rgba(14,15,12,0.1)] pt-1 font-semibold text-[#163300]">
              <span>Total cost</span>
              <span>{rupees(totals.total)}</span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
