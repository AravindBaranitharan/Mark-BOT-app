import { prisma } from "@/lib/db";
import { getPresignedDownloadUrl } from "@/lib/s3";
import { logger } from "@/lib/logger";
import { invalidatePostingRecordsListCache } from "@/lib/cache/posting-records-list";
import type { PostingDetailsDto } from "./constants";
import type { PostingRecordAccess } from "./access";

type DetailsRecord = Pick<
  PostingRecordAccess["record"],
  | "id"
  | "status"
  | "scheduledDate"
  | "platform"
  | "scheduledTime"
  | "caption"
  | "hashtags"
  | "thumbnailAssetId"
>;

/** Build the API object, including a short-lived inline URL for the thumbnail image. */
export async function toPostingDetailsDto(record: DetailsRecord): Promise<PostingDetailsDto> {
  let thumbnail: PostingDetailsDto["thumbnail"] = null;
  if (record.thumbnailAssetId) {
    const asset = await prisma.asset.findUnique({
      where: { id: record.thumbnailAssetId },
      select: { id: true, name: true, s3Key: true },
    });
    if (asset) {
      try {
        thumbnail = {
          id: asset.id,
          name: asset.name,
          downloadUrl: await getPresignedDownloadUrl(asset.s3Key, 3600, asset.name, true),
        };
      } catch (error) {
        logger.error("Failed to sign posting thumbnail URL:", error);
      }
    }
  }
  return {
    recordId: record.id,
    status: record.status,
    scheduledDate: record.scheduledDate.toISOString(),
    platform: record.platform,
    scheduledTime: record.scheduledTime,
    caption: record.caption,
    hashtags: record.hashtags,
    thumbnail,
  };
}

/** The posting-records list endpoint caches rows, which now include these fields. */
export async function refreshPostingRecordCaches(clientId: string): Promise<void> {
  try {
    await invalidatePostingRecordsListCache(clientId);
  } catch (error) {
    logger.error("Failed to invalidate posting records cache:", error);
  }
}
