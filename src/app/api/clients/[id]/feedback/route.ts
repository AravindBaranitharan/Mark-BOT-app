import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/db";
import { createActivityLog } from "@/lib/utils/activity-logger";
import { createFeedbackSchema, listFeedbackQuerySchema } from "@/lib/client-feedback/constants";
import { requireFeedbackAccess, subjectBelongsToClient } from "@/lib/client-feedback/access";

type RouteContext = { params: Promise<{ id: string }> };

const personSelect = { id: true, name: true, email: true } as const;

/** Attach the names of the people who shared / recorded each entry (no relation on the model). */
async function withPeople<
  T extends { sharedById: string | null; recordedById: string | null },
>(rows: T[]) {
  const ids = [
    ...new Set(rows.flatMap((r) => [r.sharedById, r.recordedById]).filter((v): v is string => !!v)),
  ];
  const users = ids.length
    ? await prisma.user.findMany({ where: { id: { in: ids } }, select: personSelect })
    : [];
  const byId = new Map(users.map((u) => [u.id, u]));
  return rows.map(({ sharedById, recordedById, ...row }) => ({
    ...row,
    sharedBy: sharedById ? (byId.get(sharedById) ?? null) : null,
    recordedBy: recordedById ? (byId.get(recordedById) ?? null) : null,
  }));
}

// GET - the client's feedback records, newest first. Optional ?subjectType=&subjectId= filters.
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId } = await context.params;
    const access = await requireFeedbackAccess(clientId);
    if ("error" in access) return access.error;

    const params = new URL(request.url).searchParams;
    const query = listFeedbackQuerySchema.safeParse({
      subjectType: params.get("subjectType") ?? undefined,
      subjectId: params.get("subjectId") ?? undefined,
    });
    if (!query.success) {
      return NextResponse.json(
        { success: false, error: "Invalid filters", details: query.error.issues },
        { status: 400 },
      );
    }

    const rows = await prisma.clientFeedback.findMany({
      where: {
        clientId,
        ...(query.data.subjectType && { subjectType: query.data.subjectType }),
        ...(query.data.subjectId && { subjectId: query.data.subjectId }),
      },
      orderBy: [{ sharedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
      take: 200,
    });

    return NextResponse.json({ success: true, data: await withPeople(rows) });
  } catch (error) {
    logger.error("Get client feedback error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}

// POST - log that a topic / script / reel was shared with the client (response starts as pending)
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId } = await context.params;
    const access = await requireFeedbackAccess(clientId);
    if ("error" in access) return access.error;
    const { ctx } = access;

    const parsed = createFeedbackSchema.safeParse(await request.json().catch(() => undefined));
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Invalid input data", details: parsed.error.issues },
        { status: 400 },
      );
    }
    const data = parsed.data;

    if (!(await subjectBelongsToClient(data.subjectType, data.subjectId, clientId))) {
      return NextResponse.json(
        { success: false, error: `${data.subjectType} not found for this client` },
        { status: 404 },
      );
    }

    const created = await prisma.clientFeedback.create({
      data: {
        clientId,
        subjectType: data.subjectType,
        subjectId: data.subjectId,
        sharedAt: data.sharedAt ?? new Date(),
        sharedById: ctx.userId,
        channel: data.channel ?? null,
        response: "pending",
        recordedById: ctx.userId,
      },
    });

    await createActivityLog({
      userId: ctx.userId,
      action: "created",
      entityType: "client_feedback",
      entityId: created.id,
      description: `Logged ${data.subjectType} shared with the client`,
      metadata: { clientId, subjectType: data.subjectType, subjectId: data.subjectId, channel: created.channel },
    });

    const [row] = await withPeople([created]);
    return NextResponse.json({ success: true, data: row }, { status: 201 });
  } catch (error) {
    logger.error("Create client feedback error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
