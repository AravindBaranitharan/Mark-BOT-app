import { Prisma } from "@prisma/client";
import { headers } from "next/headers";
import { jwtVerify } from "jose";
import { auth } from "@/lib/auth/config";
import { getAuthSecretBytes } from "@/lib/auth/jwt-secret";
import { logger } from "@/lib/logger";

/**
 * Set of Prisma model names that carry an `organizationId` column.
 * Queries on these models are auto-scoped to the current user's organization.
 *
 * Models NOT in this set (e.g., Organization itself, TeamMembership, InvoiceItem,
 * PipelineItem, etc.) are intentionally excluded because they are either:
 *  - Top-level platform resources (Organization)
 *  - Child rows scoped via their parent (TeamMembership → Team)
 *
 * When adding a new tenant-scoped model, add its name here.
 */
const TENANT_SCOPED_MODELS = new Set<string>([
  "User",
  "Team",
  "Client",
  "ClientAccount",
  "Shoot",
  "Video",
  "Project",
  "Task",
  "Pipeline",
  "Asset",
  "Invoice",
  "SalaryAdvance",
  "SalaryRecord",
  "Comment",
  "Notification",
  "CalendarEvent",
  "FileUpload",
  "Approval",
  "Deadline",
  "ShootStage",
  "DailyTodo",
  "Topic",
  "ClientTopic",
  "Reel",
  "Script",
  "ContentComment",
  "ActivityLog",
  "Attendance",
  "HourlyCheckIn",
  "LeaveRequest",
  "PermissionRequest",
  "DefaulterExcusal",
  "MonthlyLeaveBalance",
  "ClientVoiceProfile",
  "ClientVoiceSample",
  "ClientCaseSheet",
  "ClientOnboardingNote",
  "Lead",
  "ReelQcReview",
  "ClientTopicRevision",
  "ClientFeedback",
  "ShootRescheduleRequest",
  "BoardColumn",
  "BoardTask",
  "BoardTaskComment",
  "StageBreakageFee",
]);

const READ_OPS = new Set([
  "findFirst",
  "findFirstOrThrow",
  "findUnique",
  "findUniqueOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
]);
const WRITE_OPS_WITH_DATA = new Set(["create", "createMany"]);
const WRITE_OPS_WITH_WHERE = new Set([
  "update",
  "updateMany",
  "delete",
  "deleteMany",
  "upsert",
]);

/**
 * Decode the mobile app's Bearer JWT (issued by mobile/login/route.ts) to
 * recover tenant scope when there is no NextAuth cookie session. The mobile
 * app authenticates entirely via this header and never establishes a
 * NextAuth session, so this is the only way its requests get org-scoped.
 *
 * Fails closed: any missing/invalid/pre-fix token (one issued before the
 * organizationId claim existed) resolves to the same "no tenant" sentinel
 * used below, rather than skipping scoping.
 */
async function resolveMobileScope(): Promise<
  null | { skip: true } | { organizationId: string }
> {
  let authHeader: string | null;
  try {
    const headerList = await headers();
    authHeader = headerList.get("authorization");
  } catch {
    // Called outside a request scope (background jobs, seeds) — nothing to read.
    return null;
  }

  if (!authHeader?.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7);
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, getAuthSecretBytes());
    if (payload.isSuperAdmin === true) return { skip: true };
    const organizationId = payload.organizationId;
    if (typeof organizationId !== "string" || !organizationId) {
      return { organizationId: "__no_tenant__" };
    }
    return { organizationId };
  } catch (err) {
    // Invalid/expired/tampered token, or a token issued before this claim
    // existed. Fail closed rather than fall through unscoped.
    logger.error("[tenant-extension] mobile JWT verification failed", err);
    return { organizationId: "__no_tenant__" };
  }
}

/**
 * Resolve the active tenant scope for the current request.
 *
 * Returns:
 *  - `null` when there is no auth context at all (background jobs, seeds, the
 *    login flow itself before authentication completes). The extension falls
 *    through without scoping in this case.
 *  - `{ skip: true }` when the caller is a SUPER_ADMIN. They legitimately see
 *    every tenant's data.
 *  - `{ organizationId }` otherwise.
 *
 * Note: `auth()` is request-cached by NextAuth, so calling it once per query
 * is cheap inside a request.
 */
async function resolveScope(): Promise<
  null | { skip: true } | { organizationId: string }
> {
  try {
    const session = await auth();
    if (session?.user) {
      if (session.user.isSuperAdmin) return { skip: true };
      if (!session.user.organizationId) {
        // User exists in DB but has no tenant — refuse to leak any data.
        // Return a sentinel that filters everything out.
        return { organizationId: "__no_tenant__" };
      }
      return { organizationId: session.user.organizationId };
    }
  } catch (err) {
    // `auth()` can throw when called outside a request scope. Treat as no
    // cookie session and fall through to the mobile JWT check below.
    logger.error("[tenant-extension] resolveScope (cookie) failed", err);
  }

  // No NextAuth cookie session — this is either the mobile app (Bearer JWT)
  // or a background/seed context with no auth at all. resolveMobileScope()
  // distinguishes the two.
  return resolveMobileScope();
}

function mergeWhere<T extends object>(where: T | undefined, organizationId: string): T {
  return { ...(where ?? {}), organizationId } as T;
}

export const tenantExtension = Prisma.defineExtension({
  name: "tenant-scope",
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        if (!model || !TENANT_SCOPED_MODELS.has(model)) {
          return query(args);
        }

        const scope = await resolveScope();
        if (!scope || "skip" in scope) {
          // No auth context (seeds, login lookup) OR SUPER_ADMIN — pass through.
          return query(args);
        }

        const orgId = scope.organizationId;
        const a = args as Record<string, unknown>;

        if (READ_OPS.has(operation) || WRITE_OPS_WITH_WHERE.has(operation)) {
          a.where = mergeWhere(a.where as object | undefined, orgId);
        }

        if (operation === "create") {
          const data = (a.data ?? {}) as Record<string, unknown>;
          if (data.organizationId === undefined) {
            a.data = { ...data, organizationId: orgId };
          }
        }

        if (operation === "createMany") {
          const data = a.data as Array<Record<string, unknown>> | Record<string, unknown> | undefined;
          if (Array.isArray(data)) {
            a.data = data.map((row) =>
              row.organizationId === undefined ? { ...row, organizationId: orgId } : row,
            );
          } else if (data && (data as Record<string, unknown>).organizationId === undefined) {
            a.data = { ...data, organizationId: orgId };
          }
        }

        if (operation === "upsert") {
          const create = (a.create ?? {}) as Record<string, unknown>;
          if (create.organizationId === undefined) {
            a.create = { ...create, organizationId: orgId };
          }
        }

        return query(args);
      },
    },
  },
});
