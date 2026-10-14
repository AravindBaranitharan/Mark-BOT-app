import { NextRequest, NextResponse } from "next/server";
import { readSheet } from "read-excel-file/node";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";
import {
  DEFAULT_TOPIC_STATUS,
  MAX_TOPIC_NAME,
  MAX_TOPIC_TYPE,
  MONTH_REGEX,
  parseTopicStatus,
} from "@/lib/client-topics/constants";

type RouteContext = { params: Promise<{ id: string }> };

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 500;

const HEADER_ALIASES: Record<"name" | "description" | "type" | "status", string[]> = {
  name: ["name", "topic", "topic name", "title"],
  description: ["description", "details", "notes", "brief"],
  type: ["type", "topic type", "category"],
  status: ["status"],
};

const cellText = (value: unknown) =>
  value == null ? "" : String(value).replace(/\s+/g, " ").trim();

// POST (multipart: file, month) - bulk-create topics from an .xlsx sheet.
// Columns are matched by header (Name/Topic/Title, Description, Type, Status).
// Without a recognisable header row, columns are read as Name, Description, Type, Status.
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

    const form = await request.formData();
    const file = form.get("file");
    const month = String(form.get("month") ?? "");
    if (!MONTH_REGEX.test(month)) {
      return NextResponse.json({ success: false, error: "Month must be YYYY-MM" }, { status: 400 });
    }
    if (!(file instanceof File)) {
      return NextResponse.json({ success: false, error: "Please attach an Excel (.xlsx) file" }, { status: 400 });
    }
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      return NextResponse.json(
        { success: false, error: "Only .xlsx files are supported. Re-save older .xls or .csv files as .xlsx." },
        { status: 400 },
      );
    }
    if (file.size > MAX_FILE_BYTES) {
      return NextResponse.json({ success: false, error: "File is larger than 5 MB" }, { status: 400 });
    }

    const client = await prisma.client.findUnique({
      where: { id: clientId },
      select: { id: true },
    });
    if (!client) {
      return NextResponse.json({ success: false, error: "Client not found" }, { status: 404 });
    }

    let rows: unknown[][];
    try {
      rows = (await readSheet(Buffer.from(await file.arrayBuffer()))) as unknown[][];
    } catch (err) {
      logger.error("Client topics import: could not read workbook", err);
      return NextResponse.json(
        { success: false, error: "Could not read that file. Make sure it is a valid .xlsx workbook." },
        { status: 400 },
      );
    }

    rows = rows.filter((r) => r.some((c) => cellText(c) !== ""));
    if (rows.length === 0) {
      return NextResponse.json({ success: false, error: "The sheet is empty" }, { status: 400 });
    }

    // Locate columns from the header row, if there is one
    const col: Partial<Record<keyof typeof HEADER_ALIASES, number>> = {};
    const headerCells = rows[0].map((c) => cellText(c).toLowerCase());
    for (const key of Object.keys(HEADER_ALIASES) as (keyof typeof HEADER_ALIASES)[]) {
      const idx = headerCells.findIndex((h) => HEADER_ALIASES[key].includes(h));
      if (idx !== -1) col[key] = idx;
    }
    let dataRows: unknown[][];
    if (col.name !== undefined) {
      dataRows = rows.slice(1);
    } else {
      col.name = 0;
      col.description = 1;
      col.type = 2;
      col.status = 3;
      dataRows = rows;
    }

    if (dataRows.length > MAX_ROWS) {
      return NextResponse.json(
        { success: false, error: `Too many rows (${dataRows.length}). Upload at most ${MAX_ROWS} topics at a time.` },
        { status: 400 },
      );
    }

    const [existingTopics, knownTypes] = await Promise.all([
      prisma.clientTopic.findMany({ where: { clientId, month }, select: { name: true } }),
      prisma.clientTopic.findMany({
        where: { clientId, type: { not: null } },
        distinct: ["type"],
        select: { type: true },
      }),
    ]);
    const seenNames = new Set(existingTopics.map((t) => t.name.toLowerCase()));
    const typeCasing = new Map(knownTypes.map((t) => [(t.type as string).toLowerCase(), t.type as string]));

    const toCreate: {
      clientId: string;
      month: string;
      name: string;
      description: string | null;
      status: string;
      type: string | null;
      createdById: string;
    }[] = [];
    let skippedDuplicates = 0;
    let skippedInvalid = 0;
    let unknownStatuses = 0;

    for (const row of dataRows) {
      const name = cellText(row[col.name!]);
      if (!name || name.length > MAX_TOPIC_NAME) {
        skippedInvalid++;
        continue;
      }
      const key = name.toLowerCase();
      if (seenNames.has(key)) {
        skippedDuplicates++;
        continue;
      }
      seenNames.add(key);

      const description =
        col.description !== undefined && row[col.description] != null
          ? String(row[col.description]).trim().slice(0, 5000)
          : "";

      let type: string | null = null;
      const rawType = col.type !== undefined ? cellText(row[col.type]).slice(0, MAX_TOPIC_TYPE) : "";
      if (rawType) {
        type = typeCasing.get(rawType.toLowerCase()) ?? rawType;
        typeCasing.set(type.toLowerCase(), type);
      }

      const rawStatus = col.status !== undefined ? cellText(row[col.status]) : "";
      const status = parseTopicStatus(rawStatus);
      if (rawStatus && !status) unknownStatuses++;

      toCreate.push({
        clientId,
        month,
        name,
        description: description || null,
        status: status ?? DEFAULT_TOPIC_STATUS,
        type,
        createdById: session.user.id,
      });
    }

    if (toCreate.length > 0) {
      await prisma.clientTopic.createMany({ data: toCreate });
    }

    return NextResponse.json({
      success: true,
      data: {
        created: toCreate.length,
        skippedDuplicates,
        skippedInvalid,
        unknownStatuses,
      },
    });
  } catch (error) {
    logger.error("Import client topics error:", error);
    return NextResponse.json({ success: false, error: "Internal server error" }, { status: 500 });
  }
}
