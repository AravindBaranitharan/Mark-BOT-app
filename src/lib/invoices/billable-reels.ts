import { prisma } from "@/lib/db";

/**
 * Reels that can go on an invoice: uploaded for the client (a video file, or a legacy link)
 * and not on any invoice yet. Reel is tenant-scoped, so another organization's reels never
 * show up here even with a guessed id.
 */
const billableWhere = (clientId: string) => ({
  clientId,
  invoiceItem: { is: null },
  OR: [{ videoAssetId: { not: null } }, { link: { not: null } }],
});

export interface BillableReel {
  id: string;
  label: string | null;
  videoStatus: string | null;
  createdAt: string;
}

const labelOf = (r: { clientTopic: { name: string } | null; topics: string | null }) =>
  r.clientTopic?.name || r.topics || null;

export async function listBillableReels(clientId: string): Promise<BillableReel[]> {
  const reels = await prisma.reel.findMany({
    where: billableWhere(clientId),
    select: {
      id: true,
      topics: true,
      videoStatus: true,
      createdAt: true,
      clientTopic: { select: { name: true } },
    },
    orderBy: { createdAt: "asc" },
    take: 500,
  });
  return reels.map((r) => ({
    id: r.id,
    label: labelOf(r),
    videoStatus: r.videoStatus,
    createdAt: r.createdAt.toISOString(),
  }));
}

/**
 * The requested reels, only if every one is billable for this client. Returns them in the
 * order requested, or the ids that are not (wrong client, not uploaded, already invoiced).
 */
export async function resolveBillableReels(
  clientId: string,
  reelIds: readonly string[],
): Promise<{ ok: true; reels: { reelId: string; label: string | null }[] } | { ok: false; invalid: string[] }> {
  const found = await prisma.reel.findMany({
    where: { ...billableWhere(clientId), id: { in: [...reelIds] } },
    select: { id: true, topics: true, clientTopic: { select: { name: true } } },
  });
  const byId = new Map(found.map((r) => [r.id, r]));
  const invalid = reelIds.filter((id) => !byId.has(id));
  if (invalid.length > 0) return { ok: false, invalid };
  return { ok: true, reels: reelIds.map((id) => ({ reelId: id, label: labelOf(byId.get(id)!) })) };
}
