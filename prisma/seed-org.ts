import type { PrismaClient } from "@prisma/client";

/**
 * The org that holds the showcase/demo workspace. It is also the org the
 * multitenancy migration backfills legacy data into, so the id is fixed.
 */
export const SHOWCASE_ORG_ID = "org_markbot_internal";

// trialEndsAt is required for every org (see prisma/schema.prisma), so the
// showcase workspace gets a far-future date. Someone should still renew it.
const TEN_YEARS_MS = 10 * 365 * 86_400_000;

/**
 * Returns the organization id that seeded tenant data must be attached to.
 * Seeds run with no signed-in user, so the tenant extension does NOT stamp
 * organizationId for them — every seed has to set it explicitly.
 *
 * Defaults to the showcase org (created here if missing). Set
 * SEED_ORGANIZATION_ID to seed into an existing org instead.
 */
export async function resolveSeedOrgId(prisma: PrismaClient): Promise<string> {
  const requested = process.env.SEED_ORGANIZATION_ID || SHOWCASE_ORG_ID;

  if (requested === SHOWCASE_ORG_ID) {
    await prisma.organization.upsert({
      where: { id: SHOWCASE_ORG_ID },
      update: {},
      create: {
        id: SHOWCASE_ORG_ID,
        name: "Markbot Internal",
        slug: "markbot-internal",
        status: "ACTIVE",
        plan: "ENTERPRISE",
        seatLimit: 100,
        trialEndsAt: new Date(Date.now() + TEN_YEARS_MS),
      },
    });
    return SHOWCASE_ORG_ID;
  }

  const org = await prisma.organization.findUnique({
    where: { id: requested },
    select: { id: true },
  });
  if (!org) {
    throw new Error(`SEED_ORGANIZATION_ID "${requested}" does not match any organization.`);
  }
  return org.id;
}
