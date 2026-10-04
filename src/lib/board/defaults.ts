import { prisma } from "@/lib/db";

/** Lanes every client board starts with. Leads can change them afterwards. */
export const DEFAULT_BOARD_COLUMNS = [
  { name: "To Do", color: "#64748B", isDone: false },
  { name: "In Progress", color: "#3B82F6", isDone: false },
  { name: "In Review", color: "#F59E0B", isDone: false },
  { name: "Done", color: "#16A34A", isDone: true },
] as const;

/**
 * Create the default columns the first time a client's board is opened.
 * Safe under concurrent opens: (clientId, name) is unique and duplicates skip.
 */
export async function ensureBoardColumns(clientId: string): Promise<void> {
  const existing = await prisma.boardColumn.count({ where: { clientId } });
  if (existing > 0) return;

  await prisma.boardColumn.createMany({
    data: DEFAULT_BOARD_COLUMNS.map((col, index) => ({
      clientId,
      name: col.name,
      color: col.color,
      isDone: col.isDone,
      position: index,
    })),
    skipDuplicates: true,
  });
}
