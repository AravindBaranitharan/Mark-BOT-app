import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  HeadBucketCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const s3 = new S3Client({
  region: process.env.AWS_REGION || "ap-south-1",
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
});

export const AWS_S3_BUCKET =
  process.env.AWS_S3_BUCKET || process.env.AWS_S3_BUCKET_NAME || "";

export function getS3Key(folder: string, filename: string): string {
  const timestamp = Date.now();
  const safe = filename.replace(/[^a-zA-Z0-9._-]/g, "_");
  return `${folder}/${timestamp}_${safe}`;
}

export async function getPresignedUploadUrl(
  s3Key: string,
  mimeType: string,
  expiresIn = 300,
): Promise<string> {
  const command = new PutObjectCommand({
    Bucket: AWS_S3_BUCKET,
    Key: s3Key,
    ContentType: mimeType,
  });
  return getSignedUrl(s3, command, { expiresIn });
}

export async function getPresignedDownloadUrl(
  s3Key: string,
  expiresIn = 3600,
  filename?: string,
  inline = false,
): Promise<string> {
  const command = new GetObjectCommand({
    Bucket: AWS_S3_BUCKET,
    Key: s3Key,
    ResponseContentDisposition: inline
      ? "inline"
      : filename
        ? `attachment; filename="${filename.replace(/"/g, '\\"')}"`
        : "attachment",
  });
  return getSignedUrl(s3, command, { expiresIn });
}

export async function deleteS3Object(s3Key: string): Promise<void> {
  const command = new DeleteObjectCommand({ Bucket: AWS_S3_BUCKET, Key: s3Key });
  await s3.send(command);
}

export async function s3ObjectExists(s3Key: string): Promise<boolean> {
  try {
    await s3.send(new HeadObjectCommand({ Bucket: AWS_S3_BUCKET, Key: s3Key }));
    return true;
  } catch {
    return false;
  }
}

/**
 * Connectivity probe for the settings status panel: verifies the credentials
 * are accepted and the configured bucket is reachable. Throws on failure.
 */
export async function checkS3Bucket(): Promise<void> {
  await s3.send(new HeadBucketCommand({ Bucket: AWS_S3_BUCKET }));
}
