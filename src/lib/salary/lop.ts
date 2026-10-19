/**
 * Loss-of-Pay (LOP) salary maths.
 *
 * Pure functions with no imports so the salary page and the API route share one
 * implementation (keep it free of Node-only imports).
 *
 * Rule (SRD "LOP Calculation"):
 *   per-day salary = monthly salary ÷ 31   (always 31, whatever the month length)
 *   LOP deduction  = per-day salary × LOP days
 *   net salary     = monthly salary − LOP deduction − advances − other deductions
 *
 * Which days count as LOP is decided by the leave policy (src/lib/leave/policy.ts),
 * not here: leave beyond the monthly paid allowance is stored as `LEAVE` attendance.
 */

/** Salary is always divided by 31, even for 28/29/30-day months. */
export const LOP_DAYS_IN_MONTH = 31;

/**
 * Round to 2 decimals (paise), halves away from zero.
 *
 * Decimal fractions such as 1.005 or 2.675 are stored a hair below the real
 * value (1.00499999999999989...), so a plain `Math.round(x * 100)` rounds them
 * down. `Number.EPSILON` is no help above ~2 because it is an absolute step at
 * 1.0. A *relative* nudge of 1e-14 (about 45x the double rounding error, and
 * under 0.001 paise even for a 1e9 amount) fixes the representation error
 * without moving any genuine value across a half-paise boundary.
 */
export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return value;
  const sign = value < 0 ? -1 : 1;
  const cents = Math.round(Math.abs(value) * 100 * (1 + 1e-14));
  // `|| 0` avoids returning -0
  return (sign * cents) / 100 || 0;
}

/**
 * True when year/month (month 1-12) is after the current month in India
 * (Asia/Kolkata, UTC+05:30, no DST). A salary record for a future month would
 * snapshot zero attendance, so the API refuses it. The current month is allowed.
 *
 * Done with plain arithmetic (shift the instant by the fixed IST offset and read
 * the UTC fields) so it has no Intl/Node dependency.
 */
export function isFutureMonth(
  year: number,
  month: number,
  now: Date = new Date(),
): boolean {
  const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const currentYear = ist.getUTCFullYear();
  const currentMonth = ist.getUTCMonth() + 1;
  return year * 12 + month > currentYear * 12 + currentMonth;
}

/**
 * Parse a salary typed into free text (`User.salary` is a string), e.g.
 * "30000", "30,000", "₹ 30,000.50", "Rs. 30000/-".
 *
 * Only currency decoration is stripped. Anything else ("10 lakh", "-500",
 * "30000 or 35000") returns null so the caller asks for the amount instead of
 * guessing a wrong figure for payroll.
 */
export function parseSalaryAmount(
  raw: string | number | null | undefined,
): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw >= 0 ? raw : null;
  }
  const cleaned = raw
    .toLowerCase()
    .replace(/₹|rs\.?|inr/g, "")
    .replace(/\/-\s*$/, "")
    .replace(/[,\s]/g, "");
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const n = parseFloat(cleaned);
  return Number.isFinite(n) ? n : null;
}

/**
 * Absent days with no leave request use the paid allowance like any other leave day.
 * `allowanceUsed` counts approved capped leave AND every unapproved Absent day this
 * month; unapproved days take whatever allowance the approved ones left, the rest are LOP.
 */
export function splitUnapprovedAbsent(
  allowance: number,
  allowanceUsed: number,
  unapprovedAbsentDays: number,
): { paid: number; lop: number } {
  const unapproved = Math.max(0, unapprovedAbsentDays);
  const approvedUsed = Math.max(0, allowanceUsed - unapproved);
  const paid = Math.min(unapproved, Math.max(0, allowance - approvedUsed));
  return { paid, lop: unapproved - paid };
}

export interface LopInput {
  monthlySalary: number;
  /** Leave days beyond the paid allowance (Loss of Pay). */
  lopDays: number;
  /** Salary advances recovered this month. */
  advances?: number;
  /** Any other manual deductions. */
  otherDeductions?: number;
}

export interface LopBreakdown {
  monthlySalary: number;
  perDaySalary: number;
  lopDays: number;
  lopDeduction: number;
  advances: number;
  otherDeductions: number;
  /** LOP deduction + other deductions (what `SalaryRecord.deductions` stores). */
  totalDeductions: number;
  netSalary: number;
}

const nonNegative = (n: number | undefined) =>
  typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0;

export function computeLop(input: LopInput): LopBreakdown {
  // Round the money inputs first so every figure returned adds up to the paisa
  const monthlySalary = roundMoney(nonNegative(input.monthlySalary));
  // A month cannot have more LOP days than the divisor
  const lopDays = Math.min(nonNegative(input.lopDays), LOP_DAYS_IN_MONTH);
  const advances = roundMoney(nonNegative(input.advances));
  const otherDeductions = roundMoney(nonNegative(input.otherDeductions));

  // Multiply before rounding so the paise error of ÷31 is not repeated per day
  // (`perDaySalary` below is for display only)
  const lopDeduction = roundMoney(
    Math.min(monthlySalary, (monthlySalary * lopDays) / LOP_DAYS_IN_MONTH),
  );
  const totalDeductions = roundMoney(lopDeduction + otherDeductions);

  return {
    monthlySalary,
    perDaySalary: roundMoney(monthlySalary / LOP_DAYS_IN_MONTH),
    lopDays,
    lopDeduction,
    advances,
    otherDeductions,
    totalDeductions,
    netSalary: roundMoney(monthlySalary - totalDeductions - advances),
  };
}
