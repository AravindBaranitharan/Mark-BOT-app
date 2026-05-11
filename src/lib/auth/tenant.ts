import { auth } from "./config";
import { NextResponse } from "next/server";
import { UserRole } from "@prisma/client";

export type TenantContext = {
  userId: string;
  email: string;
  role: UserRole;
  organizationId: string | null;
  isSuperAdmin: boolean;
};

/**
 * Get the current tenant context from the auth session.
 * Returns null if the user is not authenticated.
 *
 * Use this in API routes to scope queries to the user's organization.
 *
 * Usage:
 *   const ctx = await getTenantContext();
 *   if (!ctx) return new NextResponse("Unauthorized", { status: 401 });
 *   const clients = await prisma.client.findMany({ where: tenantFilter(ctx) });
 */
export async function getTenantContext(): Promise<TenantContext | null> {
  const session = await auth();
  if (!session?.user?.id) return null;

  return {
    userId: session.user.id,
    email: session.user.email,
    role: session.user.role,
    organizationId: session.user.organizationId ?? null,
    isSuperAdmin: Boolean(session.user.isSuperAdmin),
  };
}

/**
 * Returns a Prisma `where` filter that scopes a query to the user's organization.
 *
 * For SUPER_ADMIN users, returns an empty filter (sees everything across all tenants).
 * For tenant users, returns `{ organizationId: ctx.organizationId }`.
 *
 * Usage:
 *   prisma.client.findMany({ where: { ...tenantFilter(ctx), isActive: true } });
 */
export function tenantFilter(ctx: TenantContext): { organizationId?: string } {
  if (ctx.isSuperAdmin) return {};
  return { organizationId: ctx.organizationId ?? "__none__" };
}

/**
 * Returns the organizationId that should be written when creating new tenant-scoped rows.
 *
 * SUPER_ADMIN users acting on behalf of an org must pass an explicit override.
 * Throws if a non-super-admin user has no organizationId (shouldn't happen — tenant users must belong to an org).
 */
export function tenantWriteId(ctx: TenantContext, override?: string): string {
  if (ctx.isSuperAdmin) {
    if (!override) {
      throw new Error(
        "SUPER_ADMIN must specify an explicit organizationId override when writing tenant-scoped rows.",
      );
    }
    return override;
  }
  if (!ctx.organizationId) {
    throw new Error(`User ${ctx.userId} has no organizationId — cannot write tenant-scoped row.`);
  }
  return ctx.organizationId;
}

/**
 * Guard helper for API routes that require an authenticated tenant user
 * (i.e., not a SUPER_ADMIN platform user). Returns a NextResponse on failure, or TenantContext on success.
 *
 * Usage:
 *   const result = await requireTenantUser();
 *   if (result instanceof NextResponse) return result;
 *   const ctx = result; // narrowed to TenantContext
 */
export async function requireTenantUser(): Promise<TenantContext | NextResponse> {
  const ctx = await getTenantContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (ctx.isSuperAdmin) {
    return NextResponse.json(
      { error: "SUPER_ADMIN cannot access tenant endpoints directly." },
      { status: 403 },
    );
  }
  if (!ctx.organizationId) {
    return NextResponse.json(
      { error: "User has no organization. Contact support." },
      { status: 403 },
    );
  }
  return ctx;
}

/**
 * Guard helper for SUPER_ADMIN-only endpoints (e.g., /api/super-admin/*).
 */
export async function requireSuperAdmin(): Promise<TenantContext | NextResponse> {
  const ctx = await getTenantContext();
  if (!ctx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!ctx.isSuperAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return ctx;
}
