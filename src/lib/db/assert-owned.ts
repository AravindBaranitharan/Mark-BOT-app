import { prisma } from "@/lib/db";

/**
 * Verify a tenant-scoped row is visible to the caller's own organization
 * before its id is trusted as a foreign key on another tenant-scoped record
 * (BACK-02). Relies on the Prisma tenant-scoping extension (see
 * @/lib/db/tenant-extension.ts) to auto-filter the lookup by the caller's
 * organizationId — a foreign-org id (or one that doesn't exist at all)
 * simply won't be found here.
 */
export async function isOwnedByCallerOrg(
  model: "project" | "user",
  id: string,
): Promise<boolean> {
  if (!id) return false;
  const row =
    model === "project"
      ? await prisma.project.findUnique({ where: { id }, select: { id: true } })
      : await prisma.user.findUnique({ where: { id }, select: { id: true } });
  return row != null;
}
