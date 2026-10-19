/**
 * LOP (Loss of Pay) calculation — pure unit tests for src/lib/salary/lop.ts
 * No server or database is needed: the module has no imports.
 *
 * Rule (SRD "LOP Calculation"):
 *   per-day salary = monthly salary / 31 (always 31)
 *   LOP deduction  = per-day salary x LOP days
 *   net salary     = monthly salary - LOP deduction - advances - other deductions
 */
import { test, expect } from "@playwright/test";
import {
  LOP_DAYS_IN_MONTH,
  computeLop,
  isFutureMonth,
  parseSalaryAmount,
  roundMoney,
  splitUnapprovedAbsent,
} from "../../src/lib/salary/lop";

test.describe("LOP — SRD example", () => {
  // The leave policy (which days become LOP) lives in src/lib/leave and is not
  // re-derived here: this is the maths for 4 leave days - 2 allowed = 2 LOP days.
  test("30000 salary with 2 LOP days", () => {
    const r = computeLop({ monthlySalary: 30000, lopDays: 2 });

    expect(r.monthlySalary).toBe(30000);
    expect(r.lopDays).toBe(2);
    expect(r.perDaySalary).toBe(967.74);
    expect(r.lopDeduction).toBe(1935.48);
    expect(r.totalDeductions).toBe(1935.48);
    expect(r.advances).toBe(0);
    expect(r.otherDeductions).toBe(0);
    expect(r.netSalary).toBe(28064.52);
  });
});

test.describe("LOP — zero LOP days", () => {
  test("no deduction, net equals salary", () => {
    const r = computeLop({ monthlySalary: 30000, lopDays: 0 });
    expect(r.lopDeduction).toBe(0);
    expect(r.totalDeductions).toBe(0);
    expect(r.netSalary).toBe(30000);
  });

  test("net = salary - advances - other deductions", () => {
    const r = computeLop({
      monthlySalary: 30000,
      lopDays: 0,
      advances: 2000,
      otherDeductions: 500,
    });
    expect(r.lopDeduction).toBe(0);
    expect(r.totalDeductions).toBe(500);
    expect(r.netSalary).toBe(27500);
  });
});

test.describe("LOP — advances and other deductions", () => {
  test("subtract after LOP; totalDeductions = lopDeduction + otherDeductions", () => {
    const r = computeLop({
      monthlySalary: 30000,
      lopDays: 2,
      advances: 1000,
      otherDeductions: 250,
    });
    expect(r.lopDeduction).toBe(1935.48);
    expect(r.otherDeductions).toBe(250);
    expect(r.advances).toBe(1000);
    // totalDeductions excludes advances (they are tracked separately)
    expect(r.totalDeductions).toBe(2185.48);
    expect(r.netSalary).toBe(26814.52);
  });
});

test.describe("LOP — divisor is always 31", () => {
  test("LOP_DAYS_IN_MONTH is 31", () => {
    expect(LOP_DAYS_IN_MONTH).toBe(31);
  });

  test("per-day salary uses 31 regardless of month length (e.g. 28-day February)", () => {
    // computeLop has no month input, so a 28-day month gets the same divisor
    const r = computeLop({ monthlySalary: 31000, lopDays: 1 });
    expect(r.perDaySalary).toBe(1000);
    expect(r.lopDeduction).toBe(1000);
    expect(r.netSalary).toBe(30000);

    // Not 31000 / 28 = 1107.14
    expect(r.perDaySalary).not.toBe(1107.14);
  });
});

test.describe("LOP — caps and invalid input", () => {
  test("lopDays is capped at 31", () => {
    const r = computeLop({ monthlySalary: 31000, lopDays: 100 });
    expect(r.lopDays).toBe(31);
  });

  test("lopDeduction never exceeds the monthly salary", () => {
    const r = computeLop({ monthlySalary: 30000, lopDays: 100 });
    expect(r.lopDeduction).toBe(30000);
    expect(r.lopDeduction).toBeLessThanOrEqual(r.monthlySalary);
    expect(r.netSalary).toBe(0);
  });

  test("negative inputs are treated as 0", () => {
    const r = computeLop({
      monthlySalary: 30000,
      lopDays: -3,
      advances: -100,
      otherDeductions: -50,
    });
    expect(r.lopDays).toBe(0);
    expect(r.lopDeduction).toBe(0);
    expect(r.advances).toBe(0);
    expect(r.otherDeductions).toBe(0);
    expect(r.totalDeductions).toBe(0);
    expect(r.netSalary).toBe(30000);
  });

  test("NaN inputs are treated as 0", () => {
    const r = computeLop({
      monthlySalary: 30000,
      lopDays: NaN,
      advances: NaN,
      otherDeductions: NaN,
    });
    expect(r.lopDays).toBe(0);
    expect(r.lopDeduction).toBe(0);
    expect(r.advances).toBe(0);
    expect(r.otherDeductions).toBe(0);
    expect(r.netSalary).toBe(30000);
  });

  test("negative or NaN monthly salary is treated as 0", () => {
    for (const monthlySalary of [-5000, NaN]) {
      const r = computeLop({ monthlySalary, lopDays: 2 });
      expect(r.monthlySalary).toBe(0);
      expect(r.perDaySalary).toBe(0);
      expect(r.lopDeduction).toBe(0);
      expect(r.netSalary).toBe(0);
    }
  });
});

test.describe("LOP — rounding to 2 decimals", () => {
  test("10000 salary, 1 LOP day => 322.58", () => {
    const r = computeLop({ monthlySalary: 10000, lopDays: 1 });
    expect(r.perDaySalary).toBe(322.58);
    expect(r.lopDeduction).toBe(322.58);
    expect(r.netSalary).toBe(9677.42);
  });

  test("deduction is computed before rounding (no per-day paise error)", () => {
    // 10000 * 10 / 31 = 3225.806... => 3225.81 (rounded per-day 322.58 * 10 would be 3225.80)
    const r = computeLop({ monthlySalary: 10000, lopDays: 10 });
    expect(r.perDaySalary).toBe(322.58);
    expect(r.lopDeduction).toBe(3225.81);
  });

  test("roundMoney rounds to 2 decimals", () => {
    expect(roundMoney(1.005)).toBe(1.01);
    expect(roundMoney(322.5806451)).toBe(322.58);
    expect(roundMoney(0)).toBe(0);
  });
});

test.describe("roundMoney — half-paise values", () => {
  // Each of these is stored just below the real decimal in binary floating point,
  // so a plain Math.round(x * 100) (or + Number.EPSILON, which only helps near 1)
  // rounds them down. Expected values are round-half-up to 2 decimals.
  const halfPaise: Array<[number, number]> = [
    [1.005, 1.01],
    [2.675, 2.68],
    [8.345, 8.35],
    [10.075, 10.08],
    [100.125, 100.13],
    [1234.565, 1234.57],
    [5000.005, 5000.01],
    [29999.995, 30000],
    [999999999.995, 1000000000],
  ];
  for (const [input, expected] of halfPaise) {
    test(`roundMoney(${input}) => ${expected}`, () => {
      expect(roundMoney(input)).toBe(expected);
    });
  }

  test("values below the half-paise stay rounded down", () => {
    expect(roundMoney(2.674)).toBe(2.67);
    expect(roundMoney(1234.5649)).toBe(1234.56);
    expect(roundMoney(0.004)).toBe(0);
  });

  test("rounds half away from zero for negatives, never returns -0", () => {
    expect(roundMoney(-2.675)).toBe(-2.68);
    expect(roundMoney(-1.005)).toBe(-1.01);
    expect(roundMoney(-0.001)).toBe(0);
  });

  test("whole and already-rounded values are unchanged", () => {
    expect(roundMoney(30000)).toBe(30000);
    expect(roundMoney(967.74)).toBe(967.74);
    expect(roundMoney(0.01)).toBe(0.01);
  });

  test("non-finite values are passed through", () => {
    expect(roundMoney(NaN)).toBeNaN();
    expect(roundMoney(Infinity)).toBe(Infinity);
  });

  test("known SRD figures still round as before", () => {
    expect(roundMoney((30000 * 2) / 31)).toBe(1935.48);
    expect(roundMoney((10000 * 10) / 31)).toBe(3225.81);
  });
});

test.describe("LOP — zero LOP and clamping", () => {
  test("zero LOP days and zero salary => all zeros", () => {
    const r = computeLop({ monthlySalary: 0, lopDays: 0 });
    expect(r).toEqual({
      monthlySalary: 0,
      perDaySalary: 0,
      lopDays: 0,
      lopDeduction: 0,
      advances: 0,
      otherDeductions: 0,
      totalDeductions: 0,
      netSalary: 0,
    });
  });

  test("exactly 31 LOP days deducts the whole salary", () => {
    const r = computeLop({ monthlySalary: 31000, lopDays: 31 });
    expect(r.lopDays).toBe(31);
    expect(r.lopDeduction).toBe(31000);
    expect(r.netSalary).toBe(0);
  });

  test("more than 31 LOP days is clamped to 31 (32 and 45)", () => {
    for (const lopDays of [32, 45]) {
      const r = computeLop({ monthlySalary: 31000, lopDays });
      expect(r.lopDays).toBe(31);
      expect(r.lopDeduction).toBe(31000);
      expect(r.totalDeductions).toBe(31000);
      expect(r.netSalary).toBe(0);
    }
  });

  test("31.5 LOP days is clamped to exactly 31", () => {
    const r = computeLop({ monthlySalary: 30000, lopDays: 31.5 });
    expect(r.lopDays).toBe(31);
    expect(r.lopDeduction).toBe(30000);
  });

  test("a half LOP day is supported: 30000 x 0.5 / 31 = 483.87", () => {
    const r = computeLop({ monthlySalary: 30000, lopDays: 0.5 });
    expect(r.lopDays).toBe(0.5);
    expect(r.lopDeduction).toBe(483.87);
    expect(r.netSalary).toBe(29516.13);
  });
});

test.describe("LOP — deductions add up", () => {
  test("LOP + other deductions form totalDeductions; advances come off net only", () => {
    // 31000 / 31 = 1000 per day => 2 LOP days = 2000
    const r = computeLop({
      monthlySalary: 31000,
      lopDays: 2,
      advances: 700,
      otherDeductions: 300,
    });
    expect(r.lopDeduction).toBe(2000);
    expect(r.otherDeductions).toBe(300);
    expect(r.advances).toBe(700);
    expect(r.totalDeductions).toBe(2300);
    expect(r.netSalary).toBe(28000);
    // the identity the salary record relies on
    expect(r.netSalary).toBe(r.monthlySalary - r.totalDeductions - r.advances);
  });

  test("paise in every input still add up to the paisa", () => {
    const r = computeLop({
      monthlySalary: 10000.5,
      lopDays: 1,
      advances: 100.25,
      otherDeductions: 50.1,
    });
    // 10000.5 / 31 = 322.5967... => 322.6
    expect(r.lopDeduction).toBe(322.6);
    expect(r.totalDeductions).toBe(372.7);
    expect(r.netSalary).toBe(9527.55);
  });
});

test.describe("LOP — negative net (not clamped by computeLop)", () => {
  // computeLop reports a negative net as-is; the salary API rejects it with a 400
  test("advances plus other deductions above the salary => negative net", () => {
    const r = computeLop({
      monthlySalary: 10000,
      lopDays: 0,
      advances: 8000,
      otherDeductions: 3000,
    });
    expect(r.totalDeductions).toBe(3000);
    expect(r.netSalary).toBe(-1000);
  });

  test("full-month LOP plus any advance => negative net", () => {
    const r = computeLop({ monthlySalary: 31000, lopDays: 31, advances: 500 });
    expect(r.lopDeduction).toBe(31000);
    expect(r.netSalary).toBe(-500);
  });

  test("net of exactly zero is not negative", () => {
    const r = computeLop({ monthlySalary: 10000, lopDays: 0, advances: 10000 });
    expect(r.netSalary).toBe(0);
  });
});

test.describe("isFutureMonth — India time (Asia/Kolkata, UTC+05:30)", () => {
  const now = new Date("2026-10-15T06:00:00Z");

  test("current month is allowed, later months are future, earlier are not", () => {
    expect(isFutureMonth(2026, 10, now)).toBe(false);
    expect(isFutureMonth(2026, 11, now)).toBe(true);
    expect(isFutureMonth(2026, 12, now)).toBe(true);
    expect(isFutureMonth(2026, 9, now)).toBe(false);
    expect(isFutureMonth(2026, 1, now)).toBe(false);
  });

  test("other years", () => {
    expect(isFutureMonth(2027, 1, now)).toBe(true);
    expect(isFutureMonth(2025, 12, now)).toBe(false);
    expect(isFutureMonth(2100, 12, now)).toBe(true);
    expect(isFutureMonth(2000, 1, now)).toBe(false);
  });

  test("31 Dec 18:30 UTC is already 1 Jan in India", () => {
    const newYearIst = new Date("2026-12-31T18:30:00Z");
    expect(isFutureMonth(2026, 12, newYearIst)).toBe(false);
    expect(isFutureMonth(2027, 1, newYearIst)).toBe(false); // current month in India
    expect(isFutureMonth(2027, 2, newYearIst)).toBe(true);
  });

  test("31 Dec 18:29:59.999 UTC is still 31 Dec in India", () => {
    const lastInstant = new Date("2026-12-31T18:29:59.999Z");
    expect(isFutureMonth(2026, 12, lastInstant)).toBe(false);
    expect(isFutureMonth(2027, 1, lastInstant)).toBe(true);
  });

  test("month-end rollover: 30 Sep 18:30 UTC is 1 Oct in India", () => {
    const octIst = new Date("2026-09-30T18:30:00Z");
    expect(isFutureMonth(2026, 10, octIst)).toBe(false);
    expect(isFutureMonth(2026, 11, octIst)).toBe(true);

    const stillSep = new Date("2026-09-30T18:29:00Z");
    expect(isFutureMonth(2026, 10, stillSep)).toBe(true);
    expect(isFutureMonth(2026, 9, stillSep)).toBe(false);
  });

  test("leap day and February", () => {
    const leap = new Date("2028-02-29T20:00:00Z"); // 1 Mar 01:30 IST
    expect(isFutureMonth(2028, 2, leap)).toBe(false);
    expect(isFutureMonth(2028, 3, leap)).toBe(false);
    expect(isFutureMonth(2028, 4, leap)).toBe(true);
  });

  test("defaults to the real clock", () => {
    expect(isFutureMonth(2000, 1)).toBe(false);
    expect(isFutureMonth(2100, 12)).toBe(true);
  });
});

test.describe("parseSalaryAmount", () => {
  test("plain numeric string", () => {
    expect(parseSalaryAmount("30000")).toBe(30000);
  });

  test("thousands separators", () => {
    expect(parseSalaryAmount("30,000")).toBe(30000);
  });

  test("currency symbol and decimals", () => {
    expect(parseSalaryAmount("₹ 30,000.50")).toBe(30000.5);
  });

  test("Rs. prefix and /- suffix", () => {
    expect(parseSalaryAmount("Rs. 30000/-")).toBe(30000);
  });

  test("empty, null and undefined => null", () => {
    expect(parseSalaryAmount("")).toBeNull();
    expect(parseSalaryAmount(null)).toBeNull();
    expect(parseSalaryAmount(undefined)).toBeNull();
  });

  test("non-numeric text => null", () => {
    expect(parseSalaryAmount("abc")).toBeNull();
  });

  test("ambiguous or signed text is rejected rather than guessed", () => {
    expect(parseSalaryAmount("-500")).toBeNull();
    expect(parseSalaryAmount("10 lakh")).toBeNull();
    expect(parseSalaryAmount("1.2.3")).toBeNull();
    expect(parseSalaryAmount("30000 or 35000")).toBeNull();
  });

  test("number inputs are returned as-is", () => {
    expect(parseSalaryAmount(30000)).toBe(30000);
    expect(parseSalaryAmount(1234.56)).toBe(1234.56);
    expect(parseSalaryAmount(0)).toBe(0);
  });

  test("negative number and non-finite numbers => null", () => {
    expect(parseSalaryAmount(-100)).toBeNull();
    expect(parseSalaryAmount(NaN)).toBeNull();
    expect(parseSalaryAmount(Infinity)).toBeNull();
  });
});

test.describe("LOP — Absent days use the paid allowance", () => {
  test("two Absent days inside a 2-day allowance are paid", () => {
    expect(splitUnapprovedAbsent(2, 2, 2)).toEqual({ paid: 2, lop: 0 });
  });

  test("Absent days past the allowance are LOP (SRD: 2 LOP days on Rs 30,000)", () => {
    const { paid, lop } = splitUnapprovedAbsent(2, 4, 4);
    expect({ paid, lop }).toEqual({ paid: 2, lop: 2 });
    expect(computeLop({ monthlySalary: 30000, lopDays: lop }).netSalary).toBe(28064.52);
  });

  test("approved leave uses the allowance first", () => {
    // 1 approved + 2 unapproved Absent = 3 used of 2 -> only 1 unapproved day is paid
    expect(splitUnapprovedAbsent(2, 3, 2)).toEqual({ paid: 1, lop: 1 });
  });

  test("carry-over widens the allowance", () => {
    expect(splitUnapprovedAbsent(6, 4, 4)).toEqual({ paid: 4, lop: 0 });
  });

  test("no unapproved days, or an exhausted allowance", () => {
    expect(splitUnapprovedAbsent(2, 0, 0)).toEqual({ paid: 0, lop: 0 });
    expect(splitUnapprovedAbsent(2, 4, 1)).toEqual({ paid: 0, lop: 1 });
  });
});
