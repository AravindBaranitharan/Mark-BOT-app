import { PrismaClient, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

const SUPER_ADMIN_EMAIL = "abinavsivakumar18@gmail.com";
const SUPER_ADMIN_NAME = "Abinav Sivakumar";
const SUPER_ADMIN_DEFAULT_PASSWORD = process.env.SUPER_ADMIN_PASSWORD || "MarkBot@2026";

async function main() {
  console.log(`[seed] Ensuring SUPER_ADMIN exists: ${SUPER_ADMIN_EMAIL}`);

  const existing = await prisma.user.findUnique({
    where: { email: SUPER_ADMIN_EMAIL },
  });

  if (existing) {
    if (existing.role !== UserRole.SUPER_ADMIN || existing.organizationId !== null) {
      await prisma.user.update({
        where: { email: SUPER_ADMIN_EMAIL },
        data: {
          role: UserRole.SUPER_ADMIN,
          organizationId: null,
          isActive: true,
        },
      });
      console.log("[seed] Existing user promoted to SUPER_ADMIN and detached from any tenant.");
    } else {
      console.log("[seed] SUPER_ADMIN already configured. No changes.");
    }
    return;
  }

  const hashed = await bcrypt.hash(SUPER_ADMIN_DEFAULT_PASSWORD, 12);

  await prisma.user.create({
    data: {
      email: SUPER_ADMIN_EMAIL,
      name: SUPER_ADMIN_NAME,
      password: hashed,
      role: UserRole.SUPER_ADMIN,
      isActive: true,
      requirePasswordChange: true,
      organizationId: null,
    },
  });

  console.log("[seed] Created SUPER_ADMIN user.");
  console.log(`[seed] Login email: ${SUPER_ADMIN_EMAIL}`);
  console.log(`[seed] Temp password: ${SUPER_ADMIN_DEFAULT_PASSWORD} (must change on first login)`);
}

main()
  .catch((e) => {
    console.error("[seed] Failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
