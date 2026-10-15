/**
 * Test data for the leave carry-over rule (unused paid sick/casual days roll into
 * later months of the same year, reset every January).
 *
 *   npx tsx prisma/seed-leave-carryover.ts --yes            seed + verify
 *   npx tsx prisma/seed-leave-carryover.ts --verify         verify only (read-only, no --yes needed)
 *   npx tsx prisma/seed-leave-carryover.ts --cleanup --yes  remove what this script added
 *   npx tsx prisma/seed-leave-carryover.ts --rest-of-year --yes
 *       seed, and also give working hours to the weekdays from today to Dec 31
 *       (future days; without this flag hours stop at yesterday)
 *
 * Options:
 *   --yes             required for anything that writes (seed, --rest-of-year, --cleanup).
 *                     Without it the script prints the target database host and email,
 *                     then exits without touching the database.
 *   --email <address> user to seed (default mohan@thebotcompany.in)
 *
 * DATABASE_URL decides which database is written to; check the printed host first.
 * Writes only for the target user. Every request it creates has an id starting
 * with "carryover-test-" and a reason tagged "[carry-over test]", so cleanup is exact.
 * It also gives every weekday from Jan 1 to the day before today that has no attendance
 * record and no leave request a PRESENT row with check-in / check-out times (working
 * hours); those rows carry the note "[carry-over test] working hours".
 * Mohan's existing approved Apr 22-23 casual leave (lr-1) had no attendance rows; the
 * seed adds them (what approving it would have done), and cleanup removes them again.
 */
import { PrismaClient } from "@prisma/client";
import { getMonthAllowance } from "../src/lib/leave/allowance";
import { rebuildMonthlyBalance } from "../src/lib/leave/balance";

const prisma = new PrismaClient();

const DEFAULT_EMAIL = "mohan@thebotcompany.in";
const KNOWN_FLAGS = ["--verify", "--cleanup", "--rest-of-year", "--yes", "--email"];

const args = process.argv.slice(2);
const emailIdx = args.indexOf("--email");
const EMAIL = emailIdx >= 0 ? (args[emailIdx + 1] ?? "") : DEFAULT_EMAIL;
const YEAR = 2026;
const TAG = "[carry-over test]";
const ID_PREFIX = "carryover-test-";
const LEGACY_REQUEST_ID = "lr-1"; // approved casual leave Apr 22-23, no attendance rows
const HOURS_NOTE = `${TAG} working hours`;

type Seed = {
  id: string;
  month: number; // 1-12
  days: number[]; // day-of-month, weekdays
  type: "SICK_LEAVE" | "CASUAL_LEAVE";
};

// Paid days used per month are chosen so the carry is easy to check by hand.
const SEEDS: Seed[] = [
  { id: `${ID_PREFIX}2026-01`, month: 1, days: [12, 13], type: "SICK_LEAVE" },
  // Feb: nothing taken -> 2 carry into March
  { id: `${ID_PREFIX}2026-03`, month: 3, days: [10], type: "CASUAL_LEAVE" },
  // Apr: the existing approved request lr-1 (Apr 22-23) gets its attendance rows
  // May: nothing taken
  { id: `${ID_PREFIX}2026-06`, month: 6, days: [8, 9, 10, 11], type: "CASUAL_LEAVE" },
  { id: `${ID_PREFIX}2026-07`, month: 7, days: [14, 15], type: "SICK_LEAVE" },
  { id: `${ID_PREFIX}2026-08`, month: 8, days: [18, 19, 20], type: "CASUAL_LEAVE" },
  { id: `${ID_PREFIX}2026-09`, month: 9, days: [15, 16], type: "SICK_LEAVE" },
];

// What the app should report, worked out by hand: [carriedIn, allowance, used, remaining]
const EXPECTED: Record<number, [number, number, number, number]> = {
  1: [0, 2, 2, 0],
  2: [0, 2, 0, 2],
  3: [2, 4, 1, 3],
  4: [3, 5, 2, 3],
  5: [3, 5, 0, 5],
  6: [5, 7, 4, 3],
  7: [3, 5, 2, 3],
  8: [3, 5, 3, 2],
  9: [2, 4, 2, 2],
  // October already holds Mohan's approved sick leave Oct 5-9 (3 paid days)
  10: [2, 4, 3, 1],
  // November has no leave yet; October's 1 unused day carries over
  11: [1, 3, 0, 3],
};

const dayStart = (m: number, d: number) => new Date(YEAR, m - 1, d, 0, 0, 0, 0);
const dayEnd = (m: number, d: number) => new Date(YEAR, m - 1, d, 23, 59, 59, 999);

async function findUser() {
  const user = await prisma.user.findFirst({
    where: { email: { equals: EMAIL, mode: "insensitive" } },
    select: { id: true, organizationId: true, name: true },
  });
  if (!user) throw new Error(`User ${EMAIL} not found`);
  return user;
}

async function rebuildBalances(userId: string) {
  for (let month = 1; month <= 12; month++) {
    // Only touch months that have, or had, a balance row or leave rows
    await rebuildMonthlyBalance(prisma as any, userId, YEAR, month);
  }
}

async function seed(user: { id: string; organizationId: string | null }) {
  const approver = await prisma.user.findFirst({
    where: { role: "DIRECTOR", organizationId: user.organizationId },
    select: { id: true },
  });

  for (const s of SEEDS) {
    const first = s.days[0];
    const last = s.days[s.days.length - 1];
    await prisma.leaveRequest.upsert({
      where: { id: s.id },
      update: {},
      create: {
        id: s.id,
        userId: user.id,
        organizationId: user.organizationId,
        startDate: dayStart(s.month, first),
        endDate: dayEnd(s.month, last),
        leaveType: s.type,
        reason: `${TAG} ${s.days.length} paid day(s) in month ${s.month}`,
        status: "APPROVED",
        approvedBy: approver?.id ?? null,
        approvedAt: new Date(),
      },
    });
    for (const d of s.days) {
      await upsertLeaveDay(user, dayStart(s.month, d), s.id);
    }
  }

  // The legacy approved request gets the attendance rows approval would have made
  const legacy = await prisma.leaveRequest.findUnique({ where: { id: LEGACY_REQUEST_ID } });
  if (legacy && legacy.userId === user.id && legacy.status === "APPROVED") {
    for (const d of [22, 23]) await upsertLeaveDay(user, dayStart(4, d), legacy.id);
  } else {
    console.warn(`! ${LEGACY_REQUEST_ID} not found/approved for this user - April left empty`);
  }

  await rebuildBalances(user.id);
  await seedWorkingHours(user);
}

/**
 * PRESENT rows with check-in / check-out times for every weekday that has neither an
 * attendance record nor a leave request. Existing rows are never touched
 * (createMany + skipDuplicates). Times are deterministic per date, around 09:30-09:55
 * in and 18:15-18:45 out (local time), so re-runs produce identical data.
 */
async function seedWorkingHours(user: { id: string; organizationId: string | null }) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  // Normally stops before today; --rest-of-year runs through Dec 31 of the seed year
  const until = process.argv.includes("--rest-of-year") ? dayStart(12, 31) : null;
  const stop = until ? new Date(until.getFullYear(), 11, 32) : today;

  const [existing, requests] = await Promise.all([
    prisma.attendance.findMany({
      where: { userId: user.id, date: { gte: dayStart(1, 1), lt: stop } },
      select: { date: true },
    }),
    prisma.leaveRequest.findMany({
      where: { userId: user.id, status: { in: ["PENDING", "APPROVED"] } },
      select: { startDate: true, endDate: true },
    }),
  ]);
  const taken = new Set(existing.map((a) => a.date.getTime()));

  const data: any[] = [];
  for (let d = dayStart(1, 1); d < stop; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    const dow = d.getDay();
    if (dow === 0 || dow === 6) continue;
    if (taken.has(d.getTime())) continue;
    const dEnd = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
    if (requests.some((r) => r.startDate <= dEnd && r.endDate >= d)) continue;

    const n = (d.getMonth() + 1) * 31 + d.getDate();
    data.push({
      userId: user.id,
      organizationId: user.organizationId,
      date: d,
      status: "PRESENT",
      checkInTime: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 9, 30 + (n % 6) * 5),
      checkOutTime: new Date(d.getFullYear(), d.getMonth(), d.getDate(), 18, 15 + ((n * 7) % 7) * 5),
      notes: HOURS_NOTE,
    });
  }
  const res = await prisma.attendance.createMany({ data, skipDuplicates: true });
  console.log(`Working hours: added ${res.count} PRESENT rows (${data.length} candidate days)`);
}

async function upsertLeaveDay(
  user: { id: string; organizationId: string | null },
  date: Date,
  leaveRequestId: string,
) {
  const existing = await prisma.attendance.findUnique({
    where: { userId_date: { userId: user.id, date } },
    select: { status: true, leaveRequestId: true },
  });
  if (existing && existing.leaveRequestId !== leaveRequestId) {
    throw new Error(
      `Attendance already exists for ${date.toDateString()} (status ${existing.status}); not overwriting`,
    );
  }
  await prisma.attendance.upsert({
    where: { userId_date: { userId: user.id, date } },
    update: { status: "ABSENT", leaveRequestId },
    create: {
      userId: user.id,
      organizationId: user.organizationId,
      date,
      status: "ABSENT",
      leaveRequestId,
    },
  });
}

async function cleanup(user: { id: string }) {
  const ids = (
    await prisma.leaveRequest.findMany({
      where: { userId: user.id, id: { startsWith: ID_PREFIX } },
      select: { id: true },
    })
  ).map((r) => r.id);

  const rows = await prisma.attendance.deleteMany({
    where: { userId: user.id, leaveRequestId: { in: [...ids, LEGACY_REQUEST_ID] } },
  });
  const hours = await prisma.attendance.deleteMany({
    where: { userId: user.id, notes: HOURS_NOTE },
  });
  const reqs = await prisma.leaveRequest.deleteMany({ where: { id: { in: ids } } });
  console.log(
    `Removed ${rows.count} leave attendance rows, ${hours.count} working-hours rows and ${reqs.count} test requests`,
  );
  await rebuildBalances(user.id);
}

async function verify(userId: string) {
  let failures = 0;
  console.log("\nMonth | carried in | allowance | used | left  (expected -> actual)");
  for (const [m, want] of Object.entries(EXPECTED)) {
    const month = Number(m);
    const a = await getMonthAllowance(prisma as any, userId, YEAR, month);
    const got = [a.carriedOver, a.allowance, a.used, a.remaining];
    const ok = JSON.stringify(got) === JSON.stringify(want);
    if (!ok) failures++;
    console.log(
      `${ok ? "PASS" : "FAIL"}  ${String(month).padStart(2)}   want [${want.join(", ")}]  got [${got.join(", ")}]`,
    );
  }

  // Working hours (check-out minus check-in) on the rows this script added
  const hourRows = await prisma.attendance.findMany({
    where: { userId, notes: HOURS_NOTE },
    select: { date: true, checkInTime: true, checkOutTime: true, status: true, leaveRequestId: true },
  });
  const mins = hourRows.map((r) => (r.checkOutTime!.getTime() - r.checkInTime!.getTime()) / 60000);
  const bad = hourRows.filter(
    (r) => !r.checkInTime || !r.checkOutTime || r.checkOutTime <= r.checkInTime || r.status !== "PRESENT" || r.leaveRequestId,
  );
  const fmt = (m: number) => `${Math.floor(m / 60)}h ${Math.round(m % 60)}m`;
  console.log(
    `
Working hours: ${hourRows.length} PRESENT rows, ` +
      (mins.length ? `min ${fmt(Math.min(...mins))}, max ${fmt(Math.max(...mins))}, avg ${fmt(mins.reduce((a, b) => a + b, 0) / mins.length)}` : "none"),
  );
  if (bad.length) {
    failures++;
    console.log(`FAIL  ${bad.length} working-hours rows are invalid`);
  } else if (hourRows.length) {
    console.log("PASS  every working-hours row has check-in before check-out and no leave link");
  }
  return failures;
}

/** Database host[:port] only; never the user or password. */
function databaseHost() {
  const url = process.env.DATABASE_URL || "";
  if (!url) return "unknown (DATABASE_URL not set)";
  try {
    const u = new URL(url);
    return `${u.hostname}${u.port ? `:${u.port}` : ""}`;
  } catch {
    // Unparseable URL: keep only what follows the last "@", up to the first / ? or #
    return url.slice(url.lastIndexOf("@") + 1).split(/[/?#]/)[0] || "unknown";
  }
}

(async () => {
  const verifyOnly = args.includes("--verify");
  const doCleanup = args.includes("--cleanup");
  const writes = !verifyOnly;

  const unknown = args.filter((a, i) => a.startsWith("--") && !KNOWN_FLAGS.includes(a) && !(emailIdx >= 0 && i === emailIdx + 1));
  if (unknown.length) throw new Error(`Unknown option(s): ${unknown.join(" ")}`);
  if (verifyOnly && doCleanup) throw new Error("--verify and --cleanup cannot be combined");
  if (emailIdx >= 0 && (!EMAIL || EMAIL.startsWith("--"))) throw new Error("--email needs an address");

  const host = databaseHost();
  console.log(`Database host: ${host}`);
  console.log(`Target email:  ${EMAIL}`);

  if (writes && !args.includes("--yes")) {
    const action = doCleanup ? "delete data from" : "write leave and attendance data to";
    console.error(`\nRefusing to run: this would ${action} the database above.`);
    console.error("Check the host and email, then re-run with --yes:");
    console.error(`  npx tsx prisma/seed-leave-carryover.ts ${[...args, "--yes"].join(" ")}`);
    process.exitCode = 1;
    return;
  }

  const user = await findUser();
  console.log(`User: ${user.name} (${user.id}), org ${user.organizationId}`);

  if (doCleanup) {
    await cleanup(user);
    return;
  }
  if (!verifyOnly) {
    await seed(user);
    console.log("Seeded.");
  }
  const failures = await verify(user.id);
  console.log(failures === 0 ? "\nALL PASS" : `\n${failures} MISMATCH(ES)`);
  process.exitCode = failures ? 1 : 0;
})()
  .catch((e) => {
    console.error("ERROR:", e.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
