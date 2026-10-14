import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";
import { canAccessClientData } from "@/lib/board/access";
import {
  DEFAULT_TOPIC_STATUS,
  MAX_TOPIC_NAME,
  MAX_TOPIC_TYPE,
  MONTH_REGEX,
  TOPIC_STATUS_VALUES,
  topicNameKey,
} from "@/lib/client-topics/constants";

type RouteContext = { params: Promise<{ id: string }> };

const createTopicSchema = z.object({
  month: z.string().regex(MONTH_REGEX, "Month must be YYYY-MM"),
  name: z.string().trim().min(1, "Topic name is required").max(MAX_TOPIC_NAME),
  description: z.string().trim().max(5000).optional().nullable(),
  status: z.enum(TOPIC_STATUS_VALUES).optional(),
  type: z.string().trim().max(MAX_TOPIC_TYPE).optional().nullable(),
});

// GET - topics for one client and month, plus the client's known topic types
export async function GET(request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId } = await context.params;
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (!hasPermission(session.user.role, "VIEW_CLIENTS")) {
      return NextResponse.json({ success: false, error: "Insufficient permissions" }, { status: 403 });
    }

    const month = new URL(request.url).searchParams.get("month") ?? "";
    if (!MONTH_REGEX.test(month)) {
      return NextResponse.json({ success: false, error: "Month must be YYYY-MM" }, { status: 400 });
    }

    // Beyond the role, the caller must be assigned to this client (Directors and PMs see all)
    if (!(await canAccessClientData(session.user.id, session.user.role, clientId))) {
      return NextResponse.json({ success: false, error: "Client not found" }, { status: 404 });
    }

    const [topics, typeRows] = await Promise.all([
      prisma.clientTopic.findMany({
        where: { clientId, month },
        orderBy: { createdAt: "asc" },
        take: 1000,
        include: {
          scriptWriter: { select: { id: true, name: true, email: true, avatar: true } },
          _count: { select: { reels: { where: { videoAssetId: { not: null } } } } },
        },
      }),
      prisma.clientTopic.findMany({
        where: { clientId, type: { not: null } },
        distinct: ["type"],
        select: { type: true },
        orderBy: { type: "asc" },
      }),
    ]);

    return NextResponse.json({
      success: true,
      data: {
        // Script text stays out of the list; the flow page loads it. Progress flags are enough here.
        topics: topics.map(({ script, _count, ...topic }) => ({
          ...topic,
          hasScript: !!script?.trim(),
          reelCount: _count.reels,
        })),
        // Types differing only by case (legacy "Educational" / "educational") count once
        types: [
          ...new Map(typeRows.map((r) => [(r.type as string).toLowerCase(), r.type as string])).values(),
        ],
      },
    });
  } catch (error) {
    logger.error("Get client topics error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}

// POST - create one topic
export async function POST(request: NextRequest, context: RouteContext) {
  try {
    const { id: clientId } = await context.params;
    const session = await auth();
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
    }
    if (!hasPermission(session.user.role, "CREATE_TOPIC")) {
      return NextResponse.json({ success: false, error: "Insufficient permissions" }, { status: 403 });
    }

    const parsed = createTopicSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Invalid input data", details: parsed.error.issues },
        { status: 400 },
      );
    }
    const data = parsed.data;

    // Beyond the role, the caller must be assigned to this client (Directors and PMs see all)
    if (!(await canAccessClientData(session.user.id, session.user.role, clientId))) {
      return NextResponse.json({ success: false, error: "Client not found" }, { status: 404 });
    }

    const nameKey = topicNameKey(data.name);
    const duplicate = await prisma.clientTopic.findFirst({
      where: { clientId, month: data.month, nameKey },
      select: { id: true },
    });
    if (duplicate) {
      return NextResponse.json(
        { success: false, error: "A topic with this name already exists for this month" },
        { status: 409 },
      );
    }

    // Reuse the stored casing if this type already exists for the client
    let type: string | null = data.type || null;
    if (type) {
      const existing = await prisma.clientTopic.findFirst({
        where: { clientId, type: { equals: type, mode: "insensitive" } },
        select: { type: true },
      });
      if (existing?.type) type = existing.type;
    }

    const topic = await prisma.clientTopic.create({
      data: {
        clientId,
        month: data.month,
        name: data.name,
        nameKey,
        description: data.description || null,
        status: data.status ?? DEFAULT_TOPIC_STATUS,
        type,
        createdById: session.user.id,
      },
    });

    return NextResponse.json({ success: true, data: topic }, { status: 201 });
  } catch (error) {
    // Two requests with the same name at once both pass the check above; the unique index catches the loser
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return NextResponse.json(
        { success: false, error: "A topic with this name already exists for this month" },
        { status: 409 },
      );
    }
    logger.error("Create client topic error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
