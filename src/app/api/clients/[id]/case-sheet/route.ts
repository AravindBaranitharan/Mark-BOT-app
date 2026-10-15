import { NextRequest, NextResponse } from "next/server";
import { Prisma, UserRole } from "@prisma/client";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";
import { createActivityLog } from "@/lib/utils/activity-logger";
import {
  buildCaseSheetSchema,
  normalizeStoredData,
  CASE_SHEET_FIELDS,
  type CaseSheetData,
} from "@/lib/case-sheet/fields";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{
    id: string;
  }>;
};

const caseSheetSchema = buildCaseSheetSchema();

/** Directors and Project Managers see every client in their organization. */
const ORG_WIDE_ROLES: UserRole[] = [UserRole.DIRECTOR, UserRole.PROJECT_MANAGER];

/**
 * Whether this user may open the client. The Prisma client already scopes
 * `client` lookups to the caller's organization; on top of that, team
 * managers and members must be assigned to the client (same assignment rules
 * as the Tasks board, but closed or inactive clients stay readable).
 */
async function canAccessClientData(
  userId: string,
  role: UserRole,
  clientId: string,
): Promise<{ id: string; name: string; organizationId: string | null } | null> {
  const where: Prisma.ClientWhereInput = ORG_WIDE_ROLES.includes(role)
    ? { id: clientId }
    : {
        id: clientId,
        OR: [
          { team: { members: { some: { userId } } } },
          { socialMediaManagerAssignment: { managerId: userId } },
          { designerAssignment: { designerId: userId } },
          { boardTasks: { some: { assigneeId: userId } } },
        ],
      };
  return prisma.client.findFirst({
    where,
    select: { id: true, name: true, organizationId: true },
  });
}

async function serializeSheet(sheet: {
  data: unknown;
  updatedAt: Date;
  updatedById: string | null;
}) {
  const updatedBy = sheet.updatedById
    ? await prisma.user.findUnique({
        where: { id: sheet.updatedById },
        select: { id: true, name: true },
      })
    : null;
  return {
    data: normalizeStoredData(sheet.data),
    updatedAt: sheet.updatedAt,
    updatedBy: updatedBy ? { id: updatedBy.id, name: updatedBy.name } : null,
  };
}

// GET: the client's sales case sheet (null data when none has been filled in yet)
export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    if (!hasPermission(session.user.role, "VIEW_CLIENTS")) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 },
      );
    }

    const client = await canAccessClientData(
      session.user.id,
      session.user.role,
      clientId,
    );
    if (!client) {
      return NextResponse.json(
        { success: false, error: "Client not found" },
        { status: 404 },
      );
    }

    const sheet = await prisma.clientCaseSheet.findUnique({
      where: { clientId },
      select: { data: true, updatedAt: true, updatedById: true },
    });

    return NextResponse.json({
      success: true,
      data: sheet ? await serializeSheet(sheet) : null,
    });
  } catch (error) {
    logger.error("Get case sheet error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch case sheet" },
      { status: 500 },
    );
  }
}

// PUT: replace the client's case sheet with the submitted answers
export async function PUT(request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId } = await context.params;
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 },
      );
    }

    if (!hasPermission(session.user.role, "UPDATE_CLIENT")) {
      return NextResponse.json(
        { success: false, error: "Insufficient permissions" },
        { status: 403 },
      );
    }

    const client = await canAccessClientData(
      session.user.id,
      session.user.role,
      clientId,
    );
    if (!client) {
      return NextResponse.json(
        { success: false, error: "Client not found" },
        { status: 404 },
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid JSON body" },
        { status: 400 },
      );
    }

    // Accept either the bare answers object or { data: {...} }.
    const payload =
      body && typeof body === "object" && !Array.isArray(body) && "data" in body
        ? (body as { data: unknown }).data
        : body;

    const parsed = caseSheetSchema.safeParse(payload);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          error: "Validation failed",
          details: parsed.error.issues.map((issue) => ({
            field: issue.path.join("."),
            message: issue.message,
          })),
        },
        { status: 400 },
      );
    }
    const data: CaseSheetData = parsed.data;

    const existing = await prisma.clientCaseSheet.findUnique({
      where: { clientId },
      select: { data: true },
    });
    const before = normalizeStoredData(existing?.data);

    const saved = await prisma.clientCaseSheet.upsert({
      where: { clientId },
      create: {
        clientId,
        data: data as Prisma.InputJsonObject,
        updatedById: session.user.id,
        organizationId: client.organizationId,
      },
      update: {
        data: data as Prisma.InputJsonObject,
        updatedById: session.user.id,
      },
      select: { data: true, updatedAt: true, updatedById: true },
    });

    // Log which questions changed, not the answers themselves (they hold
    // prospect contact details and pricing).
    const changedFields = CASE_SHEET_FIELDS.filter(
      (f) => before[f.key] !== data[f.key],
    ).map((f) => f.key);
    await createActivityLog({
      userId: session.user.id,
      action: existing ? "updated" : "created",
      entityType: "client",
      entityId: clientId,
      description: `${existing ? "Updated" : "Filled in"} the sales case sheet for "${client.name}"`,
      metadata: { clientId, caseSheet: true, changedFields },
    });

    return NextResponse.json({
      success: true,
      data: await serializeSheet(saved),
    });
  } catch (error) {
    logger.error("Save case sheet error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to save case sheet" },
      { status: 500 },
    );
  }
}
