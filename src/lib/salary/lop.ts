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

/** Round to 2 decimals (paise). */
export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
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
