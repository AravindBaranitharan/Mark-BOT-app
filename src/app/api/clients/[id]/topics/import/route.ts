import { NextRequest, NextResponse } from "next/server";
import { readSheet } from "read-excel-file/node";
import { logger } from "@/lib/logger";
import { auth } from "@/lib/auth/config";
import { prisma } from "@/lib/db";
import { hasPermission } from "@/lib/rbac/guard";
import { zipDeclaredSize } from "@/lib/uploads/zip-guard";
import { canAccessClientData } from "@/lib/board/access";
import {
  DEFAULT_TOPIC_STATUS,
  MAX_TOPIC_NAME,
  MAX_TOPIC_TYPE,
  MONTH_REGEX,
  parseTopicStatus,
  topicNameKey,
} from "@/lib/client-topics/constants";

type RouteContext = { params: Promise<{ id: string }> };

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 500;
// A real topic sheet inflates to a few hundred KB; this stops zip bombs before they are read
const MAX_UNZIPPED_BYTES = 50 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 500;
// How far down to look for the header row (people put a title above it)
const HEADER_SCAN_ROWS = 6;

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

    // Check the declared size first so an oversized upload is never buffered
    const declared = Number(request.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > MAX_FILE_BYTES + 512 * 1024) {
      return NextResponse.json({ success: false, error: "File is larger than 5 MB" }, { status: 413 });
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

    // Beyond the role, the caller must be assigned to this client (Directors and PMs see all)
    if (!(await canAccessClientData(session.user.id, session.user.role, clientId))) {
      return NextResponse.json({ success: false, error: "Client not found" }, { status: 404 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const zip = zipDeclaredSize(buffer);
    if (!zip) {
      return NextResponse.json(
        { success: false, error: "Could not read that file. Make sure it is a valid .xlsx workbook." },
        { status: 400 },
      );
    }
    if (zip.totalBytes > MAX_UNZIPPED_BYTES || zip.entries > MAX_ZIP_ENTRIES) {
      return NextResponse.json({ success: false, error: "That workbook is too large to import" }, { status: 400 });
    }

    let rows: unknown[][];
    try {
      rows = (await readSheet(buffer)) as unknown[][];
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

    // Locate columns from the header row: the first of the top rows that has a name column
    let col: Partial<Record<keyof typeof HEADER_ALIASES, number>> = {};
    let headerRow = -1;
    for (let r = 0; r < Math.min(rows.length, HEADER_SCAN_ROWS); r++) {
      const cells = rows[r].map((c) => cellText(c).toLowerCase());
      const found: Partial<Record<keyof typeof HEADER_ALIASES, number>> = {};
      for (const key of Object.keys(HEADER_ALIASES) as (keyof typeof HEADER_ALIASES)[]) {
        const idx = cells.findIndex((h) => HEADER_ALIASES[key].includes(h));
        if (idx !== -1) found[key] = idx;
      }
      if (found.name !== undefined) {
        col = found;
        headerRow = r;
        break;
      }
      // Only a title row (at most one filled cell) may sit above the header; anything more
      // is data, so a headerless sheet with a "title" cell lower down isn't mistaken for one
      if (cells.filter((c) => c !== "").length > 1) break;
    }
    let dataRows: unknown[][];
    if (headerRow !== -1) {
      dataRows = rows.slice(headerRow + 1);
    } else {
      col = { name: 0, description: 1, type: 2, status: 3 };
      dataRows = rows;
    }

    if (dataRows.length > MAX_ROWS) {
      return NextResponse.json(
        { success: false, error: `Too many rows (${dataRows.length}). Upload at most ${MAX_ROWS} topics at a time.` },
        { status: 400 },
      );
    }

    const [existingTopics, knownTypes] = await Promise.all([
      prisma.clientTopic.findMany({ where: { clientId, month }, select: { nameKey: true } }),
      prisma.clientTopic.findMany({
        where: { clientId, type: { not: null } },
        distinct: ["type"],
        select: { type: true },
      }),
    ]);
    const seenNames = new Set(existingTopics.map((t) => t.nameKey));
    const typeCasing = new Map(knownTypes.map((t) => [(t.type as string).toLowerCase(), t.type as string]));

    const toCreate: {
      clientId: string;
      month: string;
      name: string;
      nameKey: string;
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
      const key = topicNameKey(name);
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
        nameKey: key,
        description: description || null,
        status: status ?? DEFAULT_TOPIC_STATUS,
        type,
        createdById: session.user.id,
      });
    }

    // skipDuplicates covers a row another request inserted after we looked: the unique index
    // turns it into a skip instead of a failed import
    let created = 0;
    if (toCreate.length > 0) {
      const result = await prisma.clientTopic.createMany({ data: toCreate, skipDuplicates: true });
      created = result.count;
      skippedDuplicates += toCreate.length - created;
    }

    return NextResponse.json({
      success: true,
      data: {
        created,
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
