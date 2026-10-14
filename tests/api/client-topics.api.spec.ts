/**
 * Client topics: pure unit tests for the shared helpers. No server or database needed.
 *   - src/lib/client-topics/constants.ts  (status parsing, name key, month label, writer rules)
 *   - src/lib/uploads/zip-guard.ts        (pre-check for zip bombs in .xlsx uploads)
 */
import { test, expect } from "@playwright/test";
import {
  MONTH_REGEX,
  WRITER_EDITABLE_SCRIPT_STATUSES,
  WRITER_SCRIPT_STATUSES,
  formatMonthKey,
  getTopicStatus,
  parseTopicStatus,
  topicNameKey,
} from "../../src/lib/client-topics/constants";
import { zipDeclaredSize } from "../../src/lib/uploads/zip-guard";

test.describe("parseTopicStatus", () => {
  test("accepts the exact values", () => {
    for (const v of ["draft", "in_review", "approved", "changes_requested", "rejected", "on_hold"]) {
      expect(parseTopicStatus(v)).toBe(v);
    }
  });

  test("is forgiving about case, spaces and hyphens", () => {
    expect(parseTopicStatus("In-Review")).toBe("in_review");
    expect(parseTopicStatus("  APPROVED ")).toBe("approved");
    expect(parseTopicStatus("Changes Requested")).toBe("changes_requested");
    expect(parseTopicStatus("on hold")).toBe("on_hold");
  });

  test("maps spoken-word aliases", () => {
    expect(parseTopicStatus("request to be changed")).toBe("changes_requested");
    expect(parseTopicStatus("Change requested")).toBe("changes_requested");
    expect(parseTopicStatus("pending")).toBe("in_review");
    expect(parseTopicStatus("approve")).toBe("approved");
    expect(parseTopicStatus("reject")).toBe("rejected");
    expect(parseTopicStatus("not approved")).toBe("rejected");
    expect(parseTopicStatus("declined")).toBe("rejected");
  });

  test("returns null for blanks, non-strings and unknown words", () => {
    expect(parseTopicStatus("")).toBeNull();
    expect(parseTopicStatus("   ")).toBeNull();
    expect(parseTopicStatus(42)).toBeNull();
    expect(parseTopicStatus(undefined)).toBeNull();
    expect(parseTopicStatus("whatever")).toBeNull();
  });
});

test.describe("getTopicStatus", () => {
  test("falls back to Draft for unknown values", () => {
    expect(getTopicStatus("approved").label).toBe("Approved");
    expect(getTopicStatus("nonsense").value).toBe("draft");
    expect(getTopicStatus(null).value).toBe("draft");
  });
});

test.describe("topicNameKey", () => {
  test("ignores case and surrounding or repeated whitespace", () => {
    expect(topicNameKey("  5 Myths  About   Skin Care ")).toBe("5 myths about skin care");
    expect(topicNameKey("5 myths about skin care")).toBe(topicNameKey("5 MYTHS ABOUT SKIN CARE"));
  });

  test("keeps genuinely different names apart", () => {
    expect(topicNameKey("Skin care")).not.toBe(topicNameKey("Skincare"));
  });
});

test.describe("formatMonthKey", () => {
  test("long and short forms", () => {
    expect(formatMonthKey("2026-10")).toBe("October 2026");
    expect(formatMonthKey("2026-10", "short")).toBe("Oct 2026");
    expect(formatMonthKey("2027-01")).toBe("January 2027");
  });

  test("returns the raw key when it isn't a month", () => {
    expect(formatMonthKey("nope")).toBe("nope");
    expect(formatMonthKey("")).toBe("");
  });
});

test.describe("MONTH_REGEX", () => {
  test("accepts real months only", () => {
    expect(MONTH_REGEX.test("2026-01")).toBe(true);
    expect(MONTH_REGEX.test("2026-12")).toBe(true);
    expect(MONTH_REGEX.test("2026-00")).toBe(false);
    expect(MONTH_REGEX.test("2026-13")).toBe(false);
    expect(MONTH_REGEX.test("2026-1")).toBe(false);
    expect(MONTH_REGEX.test("26-10")).toBe(false);
  });
});

test.describe("script writer rules", () => {
  test("a writer can only set draft or in review", () => {
    expect([...WRITER_SCRIPT_STATUSES].sort()).toEqual(["draft", "in_review"]);
  });

  test("approved, rejected and on-hold scripts are locked for the writer", () => {
    for (const locked of ["approved", "rejected", "on_hold"]) {
      expect(WRITER_EDITABLE_SCRIPT_STATUSES).not.toContain(locked);
    }
  });

  test("a script sent back for changes reopens for the writer", () => {
    expect(WRITER_EDITABLE_SCRIPT_STATUSES).toContain("changes_requested");
  });

  test("every status the writer may set is also one they may edit in", () => {
    for (const s of WRITER_SCRIPT_STATUSES) expect(WRITER_EDITABLE_SCRIPT_STATUSES).toContain(s);
  });
});

/** Build a minimal zip with stored (uncompressed) entries so the central directory is real. */
function buildZip(entries: { name: string; declaredSize: number }[]): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = Buffer.from(e.name);
    const local = Buffer.alloc(30 + name.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(name.length, 26);
    name.copy(local, 30);
    const central = Buffer.alloc(46 + name.length);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt32LE(e.declaredSize, 24); // uncompressed size
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    name.copy(central, 46);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const cd = Buffer.concat(centrals);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, eocd]);
}

test.describe("zipDeclaredSize", () => {
  test("sums the declared uncompressed sizes and counts entries", () => {
    const zip = buildZip([
      { name: "xl/workbook.xml", declaredSize: 1000 },
      { name: "xl/sheets/sheet1.xml", declaredSize: 4000 },
    ]);
    expect(zipDeclaredSize(zip)).toEqual({ entries: 2, totalBytes: 5000 });
  });

  test("reports a bomb's huge declared size so the route can refuse it", () => {
    const zip = buildZip([{ name: "xl/sheets/sheet1.xml", declaredSize: 900 * 1024 * 1024 }]);
    expect(zipDeclaredSize(zip)?.totalBytes).toBe(900 * 1024 * 1024);
  });

  test("returns null for data that isn't a zip", () => {
    expect(zipDeclaredSize(Buffer.from("plain text, definitely not a zip file at all"))).toBeNull();
    expect(zipDeclaredSize(Buffer.alloc(0))).toBeNull();
    expect(zipDeclaredSize(Buffer.alloc(10))).toBeNull();
  });

  test("returns null for a truncated zip instead of reading past the end", () => {
    const zip = buildZip([{ name: "a.xml", declaredSize: 10 }]);
    expect(zipDeclaredSize(zip.subarray(0, zip.length - 5))).toBeNull();
  });

  test("returns null when the central directory points outside the file", () => {
    const zip = buildZip([{ name: "a.xml", declaredSize: 10 }]);
    zip.writeUInt32LE(0x7fffffff, zip.length - 22 + 16); // bogus central-directory offset
    expect(zipDeclaredSize(zip)).toBeNull();
  });
});
