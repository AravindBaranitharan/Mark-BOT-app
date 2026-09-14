import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  console.log("Linking seeded data to default organization 'org_markbot_internal'...");

  // Ensure default organization exists
  // trialEndsAt is required for every org, TRIAL or ACTIVE — there is no
  // "unlimited access" state (see prisma/schema.prisma). This is the
  // platform's own internal workspace, so it gets a far-future date rather
  // than a real subscription term; someone should still notice and renew it
  // well before then.
  const TEN_YEARS_FROM_NOW = new Date(Date.now() + 10 * 365 * 86_400_000);
  const org = await prisma.organization.upsert({
    where: { id: "org_markbot_internal" },
    update: {},
    create: {
      id: "org_markbot_internal",
      name: "Markbot Internal",
      slug: "markbot-internal",
      status: "ACTIVE",
      plan: "ENTERPRISE",
      seatLimit: 100,
      trialEndsAt: TEN_YEARS_FROM_NOW,
    },
  });
  console.log("Default org verified:", org.id);

  // Update non-superadmin users
  const users = await prisma.$executeRawUnsafe(
    `UPDATE "users" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL AND "role"::text != 'SUPER_ADMIN'`
  );
  console.log("Users assigned to org:", users);

  const tables = [
    "teams",
    "clients",
    "client_accounts",
    "shoots",
    "videos",
    "projects",
    "tasks",
    "pipelines",
    "assets",
    "invoices",
    "salary_advances",
    "salary_records",
    "comments",
    "notifications",
    "calendar_events",
    "file_uploads",
    "approvals",
    "deadlines",
    "shoot_stages",
    "daily_todos",
    "topics",
    "reels",
    "activity_logs",
    "attendances",
    "hourly_check_ins",
    "leave_requests",
    "permission_requests",
    "defaulter_excusals",
    "monthly_leave_balances",
    "scripts",
    "content_comments",
  ];

  for (const table of tables) {
    try {
      const res = await prisma.$executeRawUnsafe(
        `UPDATE "${table}" SET "organizationId" = 'org_markbot_internal' WHERE "organizationId" IS NULL`
      );
      if (res > 0) {
        console.log(`Updated ${res} records in "${table}"`);
      }
    } catch (e: any) {
      console.error(`Error on "${table}":`, e.message);
    }
  }

  console.log("✅ Backfill complete! All seeded records are now linked to 'org_markbot_internal'.");
}

main()
  .catch((e) => {
    console.error("Backfill failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
