import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { z } from "zod";
import { replayPlatformConfig } from "./config";
import {
  replayContractVersion,
  type ContributionSource,
  type ReplayBatchDto,
  type ReplayJobDto,
  type ReplayJobPriority,
  type ReplayPrincipal,
} from "./contracts";
import { query, transaction } from "./db";
import { ApiError } from "./http";

export interface UploadRecord {
  id: string;
  objectKey: string;
  multipartUploadId: string;
  sizeBytes: number;
  originalFilename: string;
  batchId: string | null;
  expectedMatchId: string | null;
  contributionSource: ContributionSource;
}

interface UploadRow {
  id: string;
  object_key: string;
  multipart_upload_id: string;
  size_bytes: string;
  original_filename: string;
  batch_id: string | null;
  expected_match_id: string | null;
  contribution_source: ContributionSource;
  state: string;
}

interface JobRow {
  id: string;
  state: ReplayJobDto["state"];
  priority: ReplayJobPriority;
  original_filename: string;
  size_bytes: string;
  progress: string;
  stage: string | null;
  match_id: string | null;
  expected_match_id: string | null;
  routing_status: ReplayJobDto["routingStatus"];
  error_code: string | null;
  error_detail: string | null;
  claim_puuid: string | null;
  claim_game_name: string | null;
  claim_tag_line: string | null;
  claim_region: string | null;
  claim_status: "pending" | "verified" | "rejected" | null;
  created_at: Date;
  updated_at: Date;
}

function principalIds(principal: ReplayPrincipal): [string | null, string | null] {
  return principal.kind === "user" ? [principal.id, null] : [null, principal.id];
}

export async function createBatch(principal: ReplayPrincipal, label?: string): Promise<string> {
  const id = randomUUID();
  const [userId, contributorId] = principalIds(principal);
  await query(
    `INSERT INTO replay_batches(id, user_id, contributor_id, label, source)
     VALUES ($1, $2, $3, $4, 'browser-folder')`,
    [id, userId, contributorId, label?.trim().slice(0, 120) || null],
  );
  return id;
}

export async function createUploadRecord(input: {
  principal: ReplayPrincipal;
  batchId?: string;
  filename: string;
  sizeBytes: number;
  objectKey: string;
  multipartUploadId: string;
  expectedMatchId?: string;
  contributionSource: ContributionSource;
  playerClaim?: { puuid: string; gameName?: string; tagLine?: string };
}): Promise<string> {
  const id = randomUUID();
  const [userId, contributorId] = principalIds(input.principal);
  await transaction(async (client) => {
    await enforceDailyQuota(client, input.principal, input.sizeBytes);
    if (input.batchId) {
      const batch = await client.query(
        `SELECT 1 FROM replay_batches
         WHERE id = $1 AND user_id IS NOT DISTINCT FROM $2
           AND contributor_id IS NOT DISTINCT FROM $3`,
        [input.batchId, userId, contributorId],
      );
      if (!batch.rowCount) throw new ApiError(404, "Replay batch not found.", "batch_not_found");
    }
    await client.query(
      `INSERT INTO replay_uploads(
         id, user_id, contributor_id, batch_id, original_filename, object_key,
         multipart_upload_id, size_bytes, expected_match_id, contribution_source, expires_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
         now() + ($11 * interval '1 hour'))`,
      [
        id,
        userId,
        contributorId,
        input.batchId || null,
        input.filename,
        input.objectKey,
        input.multipartUploadId,
        input.sizeBytes,
        input.expectedMatchId || null,
        input.contributionSource,
        replayPlatformConfig.uploadSessionTtlHours,
      ],
    );
    if (input.playerClaim) {
      await client.query(
        `INSERT INTO replay_player_claims(upload_id, puuid, game_name, tag_line, source, status, created_by)
         VALUES ($1, $2, $3, $4, 'match-context', 'pending', $5)
         ON CONFLICT (upload_id) DO NOTHING`,
        [id, input.playerClaim.puuid, input.playerClaim.gameName || null,
          input.playerClaim.tagLine || null, userId],
      );
    }
  });
  return id;
}

async function enforceDailyQuota(
  client: PoolClient,
  principal: ReplayPrincipal,
  requestedBytes: number,
): Promise<void> {
  const [userId, contributorId] = principalIds(principal);
  const lockKey = `replay-upload:${principal.kind}:${principal.id}`;
  await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [lockKey]);
  const result = await client.query<{ used: string; bytes: string }>(
    `SELECT count(*)::text AS used, COALESCE(sum(size_bytes), 0)::text AS bytes
     FROM replay_uploads
     WHERE user_id IS NOT DISTINCT FROM $1 AND contributor_id IS NOT DISTINCT FROM $2
       AND created_at >= date_trunc('day', now())`,
    [userId, contributorId],
  );
  const row = result.rows[0];
  const limit = principal.kind === "user"
    ? replayPlatformConfig.dailyUserQuota
    : replayPlatformConfig.dailyContributorQuota;
  if (Number(row?.used || 0) >= limit) {
    throw new ApiError(429, "Daily replay upload quota reached.", "daily_quota_reached", { limit });
  }
  if (
    principal.kind === "contributor" &&
    Number(row?.bytes || 0) + requestedBytes > replayPlatformConfig.dailyContributorBytes
  ) {
    throw new ApiError(429, "Daily replay contribution size limit reached.", "daily_bytes_reached", {
      limitBytes: replayPlatformConfig.dailyContributorBytes,
    });
  }
}

export async function ownedUpload(uploadId: string, principal: ReplayPrincipal): Promise<UploadRecord> {
  const [userId, contributorId] = principalIds(principal);
  const result = await query<UploadRow>(
    `SELECT id, object_key, multipart_upload_id, size_bytes, original_filename, batch_id,
            expected_match_id, contribution_source, state
     FROM replay_uploads
     WHERE id = $1 AND user_id IS NOT DISTINCT FROM $2
       AND contributor_id IS NOT DISTINCT FROM $3`,
    [uploadId, userId, contributorId],
  );
  const row = result.rows[0];
  if (!row) throw new ApiError(404, "Replay upload not found.", "upload_not_found");
  if (row.state !== "uploading") throw new ApiError(409, "Replay upload is no longer active.", "upload_not_active");
  return {
    id: row.id,
    objectKey: row.object_key,
    multipartUploadId: row.multipart_upload_id,
    sizeBytes: Number(row.size_bytes),
    originalFilename: row.original_filename,
    batchId: row.batch_id,
    expectedMatchId: row.expected_match_id,
    contributionSource: row.contribution_source,
  };
}

export async function finishUploadAndCreateJob(input: {
  upload: UploadRecord;
  principal: ReplayPrincipal;
  actualSizeBytes: number;
  sha256?: string;
  priority: ReplayJobPriority;
}): Promise<{ jobId: string; targetSchemaVersion: string }> {
  if (input.actualSizeBytes !== input.upload.sizeBytes) {
    throw new ApiError(409, "Uploaded object size does not match the declared replay size.", "upload_size_mismatch", {
      expected: input.upload.sizeBytes,
      actual: input.actualSizeBytes,
    });
  }
  const sha256 = input.sha256 ? z.string().regex(/^[0-9a-f]{64}$/).parse(input.sha256) : null;
  const [userId, contributorId] = principalIds(input.principal);
  const jobId = randomUUID();
  await transaction(async (client) => {
    const completed = await client.query(
      `UPDATE replay_uploads SET state = 'completed', completed_at = now(), sha256 = $1,
         expires_at = now() + ($5 * interval '1 day')
       WHERE id = $2 AND user_id IS NOT DISTINCT FROM $3
         AND contributor_id IS NOT DISTINCT FROM $4 AND state = 'uploading'`,
      [sha256, input.upload.id, userId, contributorId, replayPlatformConfig.rawRetentionDays],
    );
    if (!completed.rowCount) throw new ApiError(409, "Replay upload was already completed.", "upload_already_completed");
    await client.query(
      `INSERT INTO replay_jobs(
         id, upload_id, user_id, contributor_id, priority, state, target_schema_version,
         parser_commit, stage, expected_match_id
       ) VALUES ($1, $2, $3, $4, $5, 'queued', $6, $7, 'waiting_for_worker', $8)`,
      [
        jobId,
        input.upload.id,
        userId,
        contributorId,
        input.priority,
        replayContractVersion,
        replayPlatformConfig.parserCommit,
        input.upload.expectedMatchId,
      ],
    );
  });
  return { jobId, targetSchemaVersion: replayContractVersion };
}

export async function jobForPrincipal(jobId: string, principal: ReplayPrincipal): Promise<ReplayJobDto> {
  const [userId, contributorId] = principalIds(principal);
  const result = await query<JobRow>(
    `${jobSelect}
     WHERE j.id = $1 AND j.user_id IS NOT DISTINCT FROM $2
       AND j.contributor_id IS NOT DISTINCT FROM $3`,
    [jobId, userId, contributorId],
  );
  const row = result.rows[0];
  if (!row) throw new ApiError(404, "Replay job not found.", "job_not_found");
  return jobDto(row);
}

export async function jobsForPrincipal(principal: ReplayPrincipal, limit = 50): Promise<ReplayJobDto[]> {
  const [userId, contributorId] = principalIds(principal);
  const result = await query<JobRow>(
    `${jobSelect}
     WHERE j.user_id IS NOT DISTINCT FROM $1 AND j.contributor_id IS NOT DISTINCT FROM $2
     ORDER BY j.created_at DESC LIMIT $3`,
    [userId, contributorId, Math.min(Math.max(limit, 1), 100)],
  );
  return result.rows.map(jobDto);
}

export async function claimJobForPrincipal(input: {
  jobId: string;
  principal: ReplayPrincipal;
  puuid: string;
  gameName: string;
  tagLine: string;
  region: string;
}): Promise<ReplayJobDto> {
  const [userId, contributorId] = principalIds(input.principal);
  const owned = await query<{ upload_id: string }>(
    `SELECT j.upload_id
     FROM replay_jobs j
     WHERE j.id = $1 AND j.user_id IS NOT DISTINCT FROM $2
       AND j.contributor_id IS NOT DISTINCT FROM $3`,
    [input.jobId, userId, contributorId],
  );
  const uploadId = owned.rows[0]?.upload_id;
  if (!uploadId) throw new ApiError(404, "Replay job not found.", "job_not_found");

  await query(
    `INSERT INTO replay_player_claims(
       upload_id, puuid, game_name, tag_line, region, source, status, created_by
     ) VALUES ($1, $2, $3, $4, $5, 'contributor', 'pending', $6)
     ON CONFLICT (upload_id) DO UPDATE SET
       puuid = EXCLUDED.puuid,
       game_name = EXCLUDED.game_name,
       tag_line = EXCLUDED.tag_line,
       region = EXCLUDED.region,
       source = 'contributor',
       status = 'pending',
       created_by = EXCLUDED.created_by,
       verified_at = NULL`,
    [uploadId, input.puuid, input.gameName, input.tagLine, input.region, userId],
  );
  return jobForPrincipal(input.jobId, input.principal);
}

const jobSelect = `SELECT j.id, j.state, j.priority, u.original_filename, u.size_bytes, j.progress,
  j.stage, j.match_id, j.expected_match_id, j.routing_status, j.error_code, j.error_detail,
  c.puuid AS claim_puuid, c.game_name AS claim_game_name, c.tag_line AS claim_tag_line,
  c.region AS claim_region, c.status AS claim_status,
  j.created_at, j.updated_at
  FROM replay_jobs j
  JOIN replay_uploads u ON u.id = j.upload_id
  LEFT JOIN replay_player_claims c ON c.upload_id = u.id`;

export async function queuedJobsForRecovery(): Promise<Array<{
  jobId: string;
  uploadId: string;
  objectKey: string;
  priority: ReplayJobPriority;
  targetSchemaVersion: string;
}>> {
  const result = await query<{
    job_id: string; upload_id: string; object_key: string; priority: ReplayJobPriority;
    target_schema_version: string;
  }>(
    `SELECT j.id AS job_id, u.id AS upload_id, u.object_key, j.priority, j.target_schema_version
     FROM replay_jobs j JOIN replay_uploads u ON u.id = j.upload_id
     WHERE j.state = 'queued'
     ORDER BY CASE j.priority WHEN 'fresh' THEN 0 WHEN 'reprocess' THEN 1 ELSE 2 END,
              j.created_at`,
  );
  return result.rows.map((row) => ({
    jobId: row.job_id,
    uploadId: row.upload_id,
    objectKey: row.object_key,
    priority: row.priority,
    targetSchemaVersion: row.target_schema_version,
  }));
}

export async function batchForPrincipal(batchId: string, principal: ReplayPrincipal): Promise<ReplayBatchDto> {
  const [userId, contributorId] = principalIds(principal);
  const result = await query<{
    id: string; created_at: Date; files: string; ingested: string; ready: string; failed: string; active: string;
  }>(
    `SELECT b.id, b.created_at,
            count(u.id)::text AS files,
            count(j.id) FILTER (WHERE j.state = 'ingested')::text AS ingested,
            count(j.id) FILTER (WHERE j.state = 'ready')::text AS ready,
            count(j.id) FILTER (WHERE j.state IN ('failed', 'unsupported', 'quarantined'))::text AS failed,
            count(j.id) FILTER (WHERE j.state NOT IN ('ingested', 'ready', 'failed', 'unsupported', 'quarantined', 'expired'))::text AS active
     FROM replay_batches b
     LEFT JOIN replay_uploads u ON u.batch_id = b.id
     LEFT JOIN replay_jobs j ON j.upload_id = u.id
     WHERE b.id = $1 AND b.user_id IS NOT DISTINCT FROM $2
       AND b.contributor_id IS NOT DISTINCT FROM $3
     GROUP BY b.id`,
    [batchId, userId, contributorId],
  );
  const row = result.rows[0];
  if (!row) throw new ApiError(404, "Replay batch not found.", "batch_not_found");
  return {
    id: row.id,
    files: Number(row.files),
    ingested: Number(row.ingested),
    ready: Number(row.ready),
    failed: Number(row.failed),
    active: Number(row.active),
    createdAt: row.created_at.toISOString(),
  };
}

export async function expireUpload(uploadId: string, principal: ReplayPrincipal): Promise<void> {
  const [userId, contributorId] = principalIds(principal);
  await query(
    `UPDATE replay_uploads SET state = 'expired', expires_at = LEAST(expires_at, now())
     WHERE id = $1 AND user_id IS NOT DISTINCT FROM $2
       AND contributor_id IS NOT DISTINCT FROM $3 AND state IN ('uploading', 'completed')`,
    [uploadId, userId, contributorId],
  );
}

function jobDto(row: JobRow): ReplayJobDto {
  return {
    id: row.id,
    state: row.state,
    priority: row.priority,
    originalFilename: row.original_filename,
    sizeBytes: Number(row.size_bytes),
    progress: Number(row.progress),
    stage: row.stage,
    matchId: row.match_id,
    expectedMatchId: row.expected_match_id,
    routingStatus: row.routing_status,
    errorCode: row.error_code,
    error: row.error_detail,
    playerClaim: row.claim_puuid && row.claim_game_name && row.claim_tag_line && row.claim_status
      ? {
          puuid: row.claim_puuid,
          riot: `${row.claim_game_name}#${row.claim_tag_line}`,
          region: row.claim_region,
          status: row.claim_status,
        }
      : null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export function safeReplayFilename(value: string): string {
  const filename = value.trim().replace(/[\\/\0\r\n]/g, "_").slice(0, 240);
  if (!filename.toLowerCase().endsWith(".vrf")) {
    throw new ApiError(400, "Replay filename must end in .vrf.", "invalid_replay_filename");
  }
  return filename;
}
