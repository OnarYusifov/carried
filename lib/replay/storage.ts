import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  HeadBucketCommand,
  S3Client,
  UploadPartCommand,
  type CompletedPart,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  assertReplayBrowserUploadConfigured,
  assertReplayStorageConfigured,
  replayPlatformConfig,
} from "./config";

declare global {
  var carriedReplayS3: S3Client | undefined;
  var carriedReplayBrowserS3: S3Client | undefined;
}

function createStorageClient(endpoint: string | undefined): S3Client {
  return new S3Client({
    region: replayPlatformConfig.s3Region,
    endpoint,
    forcePathStyle: replayPlatformConfig.s3ForcePathStyle,
    credentials: {
      accessKeyId: process.env.REPLAY_S3_ACCESS_KEY_ID!,
      secretAccessKey: process.env.REPLAY_S3_SECRET_ACCESS_KEY!,
    },
  });
}

function storageClient(): S3Client {
  assertReplayStorageConfigured();
  return (globalThis.carriedReplayS3 ||= createStorageClient(replayPlatformConfig.s3Endpoint));
}

function browserUploadClient(): S3Client {
  assertReplayBrowserUploadConfigured();
  if (!replayPlatformConfig.s3PublicEndpoint) return storageClient();
  return (globalThis.carriedReplayBrowserS3 ||= createStorageClient(replayPlatformConfig.s3PublicEndpoint));
}

export interface MultipartUploadGrant {
  uploadId: string;
  objectKey: string;
  partSizeBytes: number;
  parts: Array<{ partNumber: number; url: string }>;
}

export async function createReplayMultipartUpload(
  objectKey: string,
  originalFilename: string,
  sizeBytes: number,
): Promise<MultipartUploadGrant> {
  const client = storageClient();
  const created = await client.send(new CreateMultipartUploadCommand({
    Bucket: replayPlatformConfig.bucket,
    Key: objectKey,
    ContentType: "application/octet-stream",
    Metadata: {
      "original-filename": encodeURIComponent(originalFilename).slice(0, 1024),
      "retention-days": String(replayPlatformConfig.rawRetentionDays),
    },
  }));
  if (!created.UploadId) throw new Error("Object storage did not return a multipart upload id.");

  const partCount = Math.ceil(sizeBytes / replayPlatformConfig.multipartPartBytes);
  try {
    const signingClient = browserUploadClient();
    const parts = await Promise.all(Array.from({ length: partCount }, async (_, index) => {
      const partNumber = index + 1;
      const url = await getSignedUrl(signingClient, new UploadPartCommand({
        Bucket: replayPlatformConfig.bucket,
        Key: objectKey,
        UploadId: created.UploadId,
        PartNumber: partNumber,
      }), { expiresIn: replayPlatformConfig.uploadUrlTtlSeconds });
      return { partNumber, url };
    }));
    return {
      uploadId: created.UploadId,
      objectKey,
      partSizeBytes: replayPlatformConfig.multipartPartBytes,
      parts,
    };
  } catch (error) {
    await abortReplayMultipartUpload(objectKey, created.UploadId).catch(() => {});
    throw error;
  }
}

export async function completeReplayMultipartUpload(
  objectKey: string,
  uploadId: string,
  parts: Array<{ partNumber: number; eTag: string }>,
): Promise<number> {
  const client = storageClient();
  const completedParts: CompletedPart[] = [...parts]
    .sort((a, b) => a.partNumber - b.partNumber)
    .map((part) => ({ ETag: part.eTag, PartNumber: part.partNumber }));
  await client.send(new CompleteMultipartUploadCommand({
    Bucket: replayPlatformConfig.bucket,
    Key: objectKey,
    UploadId: uploadId,
    MultipartUpload: { Parts: completedParts },
  }));
  const head = await client.send(new HeadObjectCommand({
    Bucket: replayPlatformConfig.bucket,
    Key: objectKey,
  }));
  return Number(head.ContentLength || 0);
}

export async function abortReplayMultipartUpload(objectKey: string, uploadId: string): Promise<void> {
  await storageClient().send(new AbortMultipartUploadCommand({
    Bucket: replayPlatformConfig.bucket,
    Key: objectKey,
    UploadId: uploadId,
  }));
}

export async function deleteReplayObject(objectKey: string): Promise<void> {
  await storageClient().send(new DeleteObjectCommand({
    Bucket: replayPlatformConfig.bucket,
    Key: objectKey,
  }));
}

export async function replayStoragePing(): Promise<void> {
  await storageClient().send(new HeadBucketCommand({ Bucket: replayPlatformConfig.bucket }));
}
