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
  parseSalaryAmount,
  roundMoney,
} from "../../src/lib/salary/lop";

test.describe("LOP — SRD example", () => {
  test("30000 salary, 4 leave days with 2 allowed => 2 LOP days", () => {
    const allowed = 2;
    const leaveDays = 4;
    const lopDays = leaveDays - allowed;

    const r = computeLop({ monthlySalary: 30000, lopDays });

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
