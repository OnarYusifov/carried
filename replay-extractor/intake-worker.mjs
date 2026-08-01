import { createHash } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { once } from "node:events";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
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
const parserBin = process.env.PARSER_BIN || "/opt/valorant-parser/CliReader";
const parserCommit = process.env.REPLAY_PARSER_COMMIT || "7106d5acba980c5bdc94a193918f605e43b3c687";
const dataDir = resolve(process.env.DATA_DIR || "/data");
const parseTimeoutMs = positiveInteger(process.env.PARSE_TIMEOUT_MS, 900_000);
const maxUploadBytes = positiveInteger(process.env.MAX_UPLOAD_BYTES, 1_610_612_736);
const rawRetentionDays = positiveInteger(process.env.REPLAY_RAW_RETENTION_DAYS, 365);
const concurrency = positiveInteger(process.env.REPLAY_WORKER_CONCURRENCY, 1);
const healthFile = process.env.REPLAY_WORKER_HEALTH_FILE || "/tmp/carried-replay-worker-health";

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

const worker = new Worker(queueName, processReplayJob, {
  connection: redis,
  concurrency,
  lockDuration: Math.max(60_000, parseTimeoutMs + 300_000),
  stalledInterval: 60_000,
  maxStalledCount: 1,
});

worker.on("completed", (job) => console.log(`Replay intake ${job.id} completed.`));
worker.on("failed", (job, error) => console.error(`Replay intake ${job?.id || "unknown"} failed:`, error));
worker.on("error", (error) => console.error("Replay intake worker error:", error));
await worker.waitUntilReady();
console.log(`Carried milestone-1 intake worker listening on ${queueName}.`);
await writeHealthFile();
setInterval(() => void writeHealthFile(), 30_000);
void cleanupExpiredReplayStorage();
setInterval(() => void cleanupExpiredReplayStorage(), 60 * 60_000);

async function processReplayJob(queueJob) {
  const { jobId, uploadId, objectKey } = queueJob.data || {};
  if (!isUuid(jobId) || !isUuid(uploadId) || typeof objectKey !== "string" || !objectKey.startsWith("raw/")) {
    throw new Error("Replay queue payload is invalid.");
  }
  const durable = await loadDurableSource(jobId, uploadId);
  if (durable.state === "ingested") return { alreadyProcessed: true };
  if (durable.objectKey !== objectKey) {
    throw new IntakeError("queue_source_mismatch", "Queued source does not match its upload record.", "failed");
  }

  const jobDirectory = join(dataDir, "jobs", jobId);
  const inputPath = join(jobDirectory, "input.vrf");
  const outputDirectory = join(jobDirectory, "output");
  const logPath = join(jobDirectory, "parser.log");
  await rm(jobDirectory, { recursive: true, force: true });
  await mkdir(outputDirectory, { recursive: true });

  try {
    await updateJob(jobId, "validating", 0.05, "validating_source");
    const source = await downloadSource(objectKey, inputPath);
    if (source.sizeBytes !== durable.sizeBytes) {
      throw new IntakeError("source_size_mismatch", "Stored replay size differs from the accepted upload.", "failed");
    }

    const reused = await reusableRouting(jobId, source.sha256);
    let route;
    if (reused) {
      route = routeFor(durable.expectedMatchId, reused.matchId);
      route.replayBuild = reused.replayBuild;
      route.gamePatch = reused.gamePatch;
      route.reusedRouting = true;
    } else {
      await updateJob(jobId, "parsing", 0.35, "reading_match_identity");
      const parsed = await runParser(inputPath, outputDirectory, logPath);
      if (parsed.exitCode !== 0) {
        const log = await readFile(logPath, "utf8").catch(() => "");
        const unsupported = /unsupported|InvalidReplayInfo|PayloadTransform|replay version/i.test(log);
        throw new IntakeError(
          unsupported ? "unsupported_replay_version" : "parser_failed",
          unsupported ? "Replay patch is awaiting parser compatibility." : `Parser exited with code ${parsed.exitCode}.`,
          unsupported ? "quarantined" : "failed",
        );
      }
      const manifest = await readManifest(outputDirectory);
      const actualMatchId = await findMatchId(join(outputDirectory, "events.ndjson"));
      route = routeFor(durable.expectedMatchId, actualMatchId);
      route.replayBuild = textOrNull(manifest.replay_build);
      route.gamePatch = patchFromBuild(manifest.replay_build);
      route.parserVersion = textOrNull(manifest.parser_version);
      route.parserExportSchema = Number.isFinite(manifest.export_schema_version)
        ? manifest.export_schema_version
        : null;
      route.reusedRouting = false;
    }

    await persistIngestedSource({ jobId, uploadId, objectKey, source, route });
    return { ingested: true, matchId: route.actualMatchId, routingStatus: route.status };
  } catch (error) {
    const finalAttempt = queueJob.attemptsMade + 1 >= Number(queueJob.opts.attempts || 1);
    const intakeError = error instanceof IntakeError
      ? error
      : new IntakeError("intake_failed", errorMessage(error), finalAttempt ? "failed" : "queued");
    const state = intakeError.terminalState === "quarantined"
      ? "quarantined"
      : finalAttempt ? intakeError.terminalState : "queued";
    await pool.query(
      `UPDATE replay_jobs SET state = $2, error_code = $3, error_detail = $4,
         stage = $5, attempt = attempt + 1,
         finished_at = CASE WHEN $2 IN ('failed','unsupported','quarantined') THEN now() ELSE NULL END
       WHERE id = $1`,
      [jobId, state, intakeError.code, intakeError.message, state === "queued" ? "retry_wait" : "stopped"],
    );
    throw error;
  } finally {
    await rm(jobDirectory, { recursive: true, force: true }).catch(() => {});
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

async function reusableRouting(jobId, sha256) {
  const result = await pool.query(
    `SELECT j.match_id, j.replay_build, j.game_patch
     FROM replay_uploads u JOIN replay_jobs j ON j.upload_id = u.id
     WHERE u.sha256 = $1 AND j.parser_commit = $2 AND j.state = 'ingested'
       AND j.id <> $3 AND j.match_id IS NOT NULL
     ORDER BY j.finished_at DESC LIMIT 1`,
    [sha256, parserCommit, jobId],
  );
  return result.rows[0]
    ? { matchId: result.rows[0].match_id, replayBuild: result.rows[0].replay_build, gamePatch: result.rows[0].game_patch }
    : null;
}

function routeFor(expectedMatchId, actualMatchId) {
  const expected = isUuid(expectedMatchId) ? expectedMatchId.toLowerCase() : null;
  const actual = isUuid(actualMatchId) ? actualMatchId.toLowerCase() : null;
  const status = expected && actual
    ? expected === actual ? "matched" : "redirected"
    : actual ? "organized" : "unassigned";
  return { status, expectedMatchId: expected, actualMatchId: actual };
}

async function persistIngestedSource({ jobId, uploadId, objectKey, source, route }) {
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
      `UPDATE replay_jobs SET state = 'ingested', progress = 1, stage = 'source_routed',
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

async function readManifest(outputDirectory) {
  return JSON.parse(await readFile(join(outputDirectory, "manifest.json"), "utf8"));
}

async function findMatchId(eventsPath) {
  const input = createReadStream(eventsPath, { encoding: "utf8" });
  const lines = createInterface({ input, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      if (!line.includes('"MatchID"') && !line.includes('"MatchId"') && !line.includes('"match_id"')) continue;
      let event;
      try { event = JSON.parse(line); } catch { continue; }
      const value = event?.payload?.MatchID ?? event?.payload?.MatchId ?? event?.payload?.match_id ?? event?.match_id;
      if (isUuid(value)) return value.toLowerCase();
    }
  } finally {
    lines.close();
    input.destroy();
  }
  return null;
}

async function downloadSource(objectKey, destination) {
  const response = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: objectKey }));
  if (!response.Body) throw new Error("Replay object has no body.");
  const output = createWriteStream(destination, { flags: "wx", mode: 0o600 });
  const hash = createHash("sha256");
  let sizeBytes = 0;
  try {
    for await (const rawChunk of response.Body) {
      const chunk = Buffer.from(rawChunk);
      sizeBytes += chunk.length;
      if (sizeBytes > maxUploadBytes) throw new IntakeError("replay_too_large", "Replay exceeds the worker limit.", "failed");
      hash.update(chunk);
      if (!output.write(chunk)) await once(output, "drain");
    }
    output.end();
    await once(output, "finish");
  } catch (error) {
    output.destroy();
    throw error;
  }
  if (!sizeBytes) throw new IntakeError("empty_replay", "Replay object is empty.", "failed");
  return { sha256: hash.digest("hex"), sizeBytes };
}

async function runParser(inputPath, outputDirectory, logPath) {
  const log = createWriteStream(logPath, { flags: "w", mode: 0o600 });
  const child = spawn(parserBin, ["export", inputPath, "--output", outputDirectory, "--profile", "viewer"], {
    shell: false,
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.pipe(log, { end: false });
  child.stderr.pipe(log, { end: false });
  let timedOut = false;
  const timeout = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); }, parseTimeoutMs);
  const result = await new Promise((resolveResult, reject) => {
    child.once("error", reject);
    child.once("close", (exitCode, signal) => resolveResult({ exitCode, signal }));
  });
  clearTimeout(timeout);
  log.end();
  await once(log, "finish");
  if (timedOut) throw new IntakeError("parser_timeout", "Replay identity parsing timed out.", "failed");
  return result;
}

async function updateJob(jobId, state, progress, stage) {
  await pool.query(
    `UPDATE replay_jobs SET state = $2, progress = $3, stage = $4, worker_id = $5,
       started_at = COALESCE(started_at, now()), lease_expires_at = now() + interval '30 minutes'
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

function patchFromBuild(build) {
  return String(build || "").match(/release[-_/](\d+\.\d+)/i)?.[1] || null;
}
function textOrNull(value) { return typeof value === "string" && value ? value : null; }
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
