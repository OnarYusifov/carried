import { ApiError } from "./http";

const gibibyte = 1024 ** 3;

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export const replayPlatformConfig = Object.freeze({
  maxUploadBytes: positiveInteger(process.env.REPLAY_MAX_UPLOAD_BYTES, Math.floor(1.5 * gibibyte)),
  multipartPartBytes: positiveInteger(process.env.REPLAY_MULTIPART_PART_BYTES, 64 * 1024 * 1024),
  uploadUrlTtlSeconds: positiveInteger(process.env.REPLAY_UPLOAD_URL_TTL_SECONDS, 60 * 60),
  uploadSessionTtlHours: positiveInteger(process.env.REPLAY_UPLOAD_SESSION_TTL_HOURS, 24),
  dailyUserQuota: positiveInteger(process.env.REPLAY_DAILY_USER_QUOTA, 1000),
  dailyContributorQuota: positiveInteger(process.env.REPLAY_DAILY_CONTRIBUTOR_QUOTA, 250),
  dailyContributorBytes: positiveInteger(process.env.REPLAY_DAILY_CONTRIBUTOR_BYTES, 100 * gibibyte),
  rawRetentionDays: positiveInteger(process.env.REPLAY_RAW_RETENTION_DAYS, 3650),
  parserCommit: process.env.REPLAY_PARSER_COMMIT || "7106d5acba980c5bdc94a193918f605e43b3c687",
  queueName: process.env.REPLAY_QUEUE_NAME || "carried-replay-processing",
  bucket: process.env.REPLAY_S3_BUCKET || "",
  s3Region: process.env.REPLAY_S3_REGION || "auto",
  s3Endpoint: process.env.REPLAY_S3_ENDPOINT || undefined,
  s3ForcePathStyle: process.env.REPLAY_S3_FORCE_PATH_STYLE === "true",
});

export function assertReplayStorageConfigured(): void {
  if (!replayPlatformConfig.bucket) throw new ApiError(503, "Replay contribution storage is not configured yet.", "storage_unavailable");
  if (!process.env.REPLAY_S3_ACCESS_KEY_ID || !process.env.REPLAY_S3_SECRET_ACCESS_KEY) {
    throw new ApiError(503, "Replay contribution storage is not configured yet.", "storage_unavailable");
  }
}
