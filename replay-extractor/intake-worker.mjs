import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import {
  AbortMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { Worker } from "bullmq";
import Redis from "ioredis";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl && !process.env.PGHOST) {
  throw new Error("DATABASE_URL or PostgreSQL PG* connection variables are required.");
}
if (required("REPLAY_ACTIVE_MILESTONE") !== "1") {
  throw new Error("This worker release is locked to replay milestone 1.");
}

const redisUrl = required("REDIS_URL");
const bucket = required("REPLAY_S3_BUCKET");
const queueName = process.env.REPLAY_QUEUE_NAME || "carried-replay-processing";
const parserCommit = process.env.REPLAY_PARSER_COMMIT || "7106d5acba980c5bdc94a193918f605e43b3c687";
const maxUploadBytes = positiveInteger(process.env.MAX_UPLOAD_BYTES, 1_610_612_736);
const rawRetentionDays = positiveInteger(process.env.REPLAY_RAW_RETENTION_DAYS, 3650);
const concurrency = positiveInteger(process.env.REPLAY_WORKER_CONCURRENCY, 2);
const healthFile = process.env.REPLAY_WORKER_HEALTH_FILE || "/tmp/replay-intake-worker-health";

const pool = new pg.Pool({ ...(databaseUrl ? { connectionString: databaseUrl } : {}), max: concurrency + 2 });
const redis = new Redis(redisUrl, { maxRetriesPerRequest: null, enableReadyCheck: true });
const s3 = new S3Client({
  region: process.env.REPLAY_S3_REGION || "auto",
  endpoint: process.env.REPLAY_S3_ENDPOINT || undefined,
  forcePathStyle: process.env.REPLAY_S3_FORCE_PATH_STYLE === "true",
  credentials: {
    accessKeyId: required("REPLAY_S3_ACCESS_KEY_ID"),
    secretAccessKey: required("REPLAY_S3_SECRET_ACCESS_KEY"),
  },
});

const worker = new Worker(queueName, retainReplaySource, {
  connection: redis,
  concurrency,
  lockDuration: 15 * 60_000,
  stalledInterval: 60_000,
  maxStalledCount: 1,
});

worker.on("completed", (job) => console.log(`Replay intake ${job.id} retained.`));
worker.on("failed", (job, error) => console.error(`Replay intake ${job?.id || "unknown"} failed:`, error));
worker.on("error", (error) => console.error("Replay intake worker error:", error));
await worker.waitUntilReady();
console.log(`Milestone-1 raw replay intake listening on ${queueName}.`);
await writeHealthFile();
setInterval(() => void writeHealthFile(), 30_000);
void cleanupExpiredReplayStorage();
setInterval(() => void cleanupExpiredReplayStorage(), 60 * 60_000);

async function retainReplaySource(queueJob) {
  const { jobId, uploadId, objectKey } = queueJob.data || {};
  if (!isUuid(jobId) || !isUuid(uploadId) || typeof objectKey !== "string" || !objectKey.startsWith("raw/")) {
    throw new Error("Replay queue payload is invalid.");
  }
  const durable = await loadDurableSource(jobId, uploadId);
  if (durable.state === "ingested") return { alreadyProcessed: true };
  if (durable.objectKey !== objectKey) {
    throw new IntakeError("queue_source_mismatch", "Queued source does not match its upload record.", "failed");
  }

  try {
    await updateJob(jobId, "validating", 0.1, "verifying_raw_source");
    const source = await inspectStoredSource(objectKey);
    if (source.sizeBytes !== durable.sizeBytes) {
      throw new IntakeError("source_size_mismatch", "Stored replay size differs from the accepted upload.", "failed");
    }

    const reused = await reusableVerifiedRouting(jobId, source.sha256);
    const route = reused
      ? routeFromVerifiedDuplicate(durable.expectedMatchId, reused)
      : routeWithoutExtraction(durable.expectedMatchId);
    await persistRetainedSource({ jobId, uploadId, objectKey, source, route });
    return { retained: true, matchId: route.actualMatchId, routingStatus: route.status };
  } catch (error) {
    const finalAttempt = queueJob.attemptsMade + 1 >= Number(queueJob.opts.attempts || 1);
    const intakeError = error instanceof IntakeError
      ? error
      : new IntakeError("intake_failed", errorMessage(error), finalAttempt ? "failed" : "queued");
    const state = finalAttempt ? intakeError.terminalState : "queued";
    await pool.query(
      `UPDATE replay_jobs SET state = $2, error_code = $3, error_detail = $4,
         stage = $5, attempt = attempt + 1,
         finished_at = CASE WHEN $2 = 'failed' THEN now() ELSE NULL END
       WHERE id = $1`,
      [jobId, state, intakeError.code, intakeError.message, state === "queued" ? "retry_wait" : "stopped"],
    );
    throw error;
  }
}

async function loadDurableSource(jobId, uploadId) {
  const result = await pool.query(
    `SELECT j.state, j.expected_match_id, u.object_key, u.size_bytes
     FROM replay_jobs j JOIN replay_uploads u ON u.id = j.upload_id
     WHERE j.id = $1 AND j.upload_id = $2 AND u.state = 'completed'`,
    [jobId, uploadId],
  );
  const row = result.rows[0];
  if (!row) throw new IntakeError("durable_source_unavailable", "Durable upload is missing or incomplete.", "failed");
  return {
    state: row.state,
    expectedMatchId: row.expected_match_id,
    objectKey: row.object_key,
    sizeBytes: Number(row.size_bytes),
  };
}

async function reusableVerifiedRouting(jobId, sha256) {
  const result = await pool.query(
    `SELECT j.match_id, j.replay_build, j.game_patch
     FROM replay_uploads u JOIN replay_jobs j ON j.upload_id = u.id
     WHERE u.sha256 = $1 AND j.parser_commit = $2 AND j.state = 'ingested'
       AND j.id <> $3 AND j.match_id IS NOT NULL
       AND j.routing_manifest->>'verification' IN ('parser', 'replay-verified', 'reused-verified-sha256')
     ORDER BY j.finished_at DESC LIMIT 1`,
    [sha256, parserCommit, jobId],
  );
  return result.rows[0] || null;
}

function routeFromVerifiedDuplicate(expectedMatchId, reused) {
  const expected = isUuid(expectedMatchId) ? expectedMatchId.toLowerCase() : null;
  const actual = reused.match_id.toLowerCase();
  return {
    status: expected ? expected === actual ? "matched" : "redirected" : "organized",
    expectedMatchId: expected,
    actualMatchId: actual,
    replayBuild: reused.replay_build,
    gamePatch: reused.game_patch,
    verification: "reused-verified-sha256",
    extraction: "deferred",
  };
}

function routeWithoutExtraction(expectedMatchId) {
  const expected = isUuid(expectedMatchId) ? expectedMatchId.toLowerCase() : null;
  return {
    status: expected ? "organized" : "unassigned",
    expectedMatchId: expected,
    actualMatchId: expected,
    replayBuild: null,
    gamePatch: null,
    verification: "deferred",
    association: expected ? "match-upload-context" : "raw-corpus",
    extraction: "deferred",
  };
}

async function persistRetainedSource({ jobId, uploadId, objectKey, source, route }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO replay_artifacts(job_id, kind, schema_version, object_key, sha256, size_bytes, expires_at)
       VALUES ($1, 'source', NULL, $2, $3, $4, now() + ($5 * interval '1 day'))
       ON CONFLICT (job_id, kind, schema_version) DO UPDATE SET
         object_key = EXCLUDED.object_key, sha256 = EXCLUDED.sha256,
         size_bytes = EXCLUDED.size_bytes, expires_at = EXCLUDED.expires_at`,
      [jobId, objectKey, source.sha256, source.sizeBytes, rawRetentionDays],
    );
    await client.query(
      `UPDATE replay_uploads SET sha256 = $2, expires_at = now() + ($3 * interval '1 day')
       WHERE id = $1`,
      [uploadId, source.sha256, rawRetentionDays],
    );
    await client.query(
      `UPDATE replay_jobs SET state = 'ingested', progress = 1, stage = 'raw_retained',
         match_id = $2, routing_status = $3, routing_manifest = $4,
         replay_build = $5, game_patch = $6, finished_at = now(), lease_expires_at = NULL,
         error_code = NULL, error_detail = NULL
       WHERE id = $1`,
      [jobId, route.actualMatchId, route.status, JSON.stringify(route), route.replayBuild, route.gamePatch],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function inspectStoredSource(objectKey) {
  const response = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: objectKey }));
  if (!response.Body) throw new Error("Replay object has no body.");
  const hash = createHash("sha256");
  let sizeBytes = 0;
  for await (const rawChunk of response.Body) {
    const chunk = Buffer.from(rawChunk);
    sizeBytes += chunk.length;
    if (sizeBytes > maxUploadBytes) throw new IntakeError("replay_too_large", "Replay exceeds the technical worker guard.", "failed");
    hash.update(chunk);
  }
  if (!sizeBytes) throw new IntakeError("empty_replay", "Replay object is empty.", "failed");
  return { sha256: hash.digest("hex"), sizeBytes };
}

async function updateJob(jobId, state, progress, stage) {
  await pool.query(
    `UPDATE replay_jobs SET state = $2, progress = $3, stage = $4, worker_id = $5,
       started_at = COALESCE(started_at, now()), lease_expires_at = now() + interval '15 minutes'
     WHERE id = $1`,
    [jobId, state, progress, stage, process.env.HOSTNAME || `worker-${process.pid}`],
  );
}

async function cleanupExpiredReplayStorage() {
  try {
    const stale = await pool.query(
      `SELECT id, object_key, multipart_upload_id FROM replay_uploads
       WHERE state = 'uploading' AND expires_at <= now() ORDER BY expires_at LIMIT 100`,
    );
    for (const upload of stale.rows) {
      try {
        await s3.send(new AbortMultipartUploadCommand({
          Bucket: bucket, Key: upload.object_key, UploadId: upload.multipart_upload_id,
        }));
      } catch (error) {
        if (error?.name !== "NoSuchUpload") throw error;
      }
      await pool.query("UPDATE replay_uploads SET state = 'expired' WHERE id = $1 AND state = 'uploading'", [upload.id]);
    }
    const expired = await pool.query(
      `SELECT a.id, a.object_key, j.upload_id FROM replay_artifacts a
       JOIN replay_jobs j ON j.id = a.job_id
       WHERE a.kind = 'source' AND a.expires_at <= now() ORDER BY a.expires_at LIMIT 100`,
    );
    for (const artifact of expired.rows) {
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: artifact.object_key }));
      await pool.query("DELETE FROM replay_artifacts WHERE id = $1 AND expires_at <= now()", [artifact.id]);
      await pool.query("UPDATE replay_uploads SET state = 'expired' WHERE id = $1 AND state = 'completed'", [artifact.upload_id]);
    }
  } catch (error) {
    console.error("Replay retention cleanup failed:", error);
  }
}

async function writeHealthFile() {
  await writeFile(healthFile, `${new Date().toISOString()}\n`, { mode: 0o600 }).catch((error) => {
    console.error("Could not update replay worker health file:", error);
  });
}

function isUuid(value) { return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value); }
function errorMessage(error) { return error instanceof Error ? error.message : String(error); }
function positiveInteger(value, fallback) { const parsed = Number(value); return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback; }
function required(name) { const value = process.env[name]; if (!value) throw new Error(`${name} is required.`); return value; }

class IntakeError extends Error {
  constructor(code, message, terminalState) { super(message); this.code = code; this.terminalState = terminalState; }
}

async function shutdown(signal) {
  console.log(`Received ${signal}; closing replay intake worker.`);
  await worker.close();
  await redis.quit();
  await pool.end();
  process.exit(0);
}
process.once("SIGTERM", () => void shutdown("SIGTERM"));
process.once("SIGINT", () => void shutdown("SIGINT"));
