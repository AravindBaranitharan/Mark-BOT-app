import { prisma } from "@/lib/db";

/**
 * A portal client may touch an asset only if it belongs to their client AND is
 * either an approved deliverable or something they uploaded themselves.
 */
export async function canClientAccessAsset(
  userId: string,
  asset: {
    clientId: string | null;
    uploadedById: string;
    status: string;
    isDeliverable: boolean;
  },
): Promise<boolean> {
  if (!asset.clientId) return false;
  const account = await prisma.clientAccount.findFirst({
    where: { userId },
    select: { clientId: true },
  });
  if (!account || account.clientId !== asset.clientId) return false;
  const isOwnUpload = asset.uploadedById === userId;
  const isDeliverable = asset.status === "approved" && asset.isDeliverable;
  return isOwnUpload || isDeliverable;
}
