import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import pg from "pg";
import { compactReplayExport } from "./compact-analysis.mjs";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl && !process.env.PGHOST) throw new Error("DATABASE_URL or PostgreSQL PG* connection variables are required.");
const bucket = required("REPLAY_S3_BUCKET");
const parserExecutable = process.env.REPLAY_PARSER_EXECUTABLE || "/opt/replay-parser/CliReader";
const parserCommit = process.env.REPLAY_PARSER_COMMIT || "7106d5acba980c5bdc94a193918f605e43b3c687";
const pollMs = positiveInteger(process.env.REPLAY_ANALYSIS_POLL_MS, 5_000);
const pool = new pg.Pool({ ...(databaseUrl ? { connectionString: databaseUrl } : {}), max: 3 });
const s3 = new S3Client({
  region: process.env.REPLAY_S3_REGION || "auto",
  endpoint: process.env.REPLAY_S3_ENDPOINT || undefined,
  forcePathStyle: process.env.REPLAY_S3_FORCE_PATH_STYLE === "true",
  credentials: { accessKeyId: required("REPLAY_S3_ACCESS_KEY_ID"), secretAccessKey: required("REPLAY_S3_SECRET_ACCESS_KEY") },
});

console.log("Compact replay analysis worker started.");
let closing = false;
while (!closing) {
  const job = await claimJob();
  if (!job) { await delay(pollMs); continue; }
  await analyze(job).catch(async (error) => {
    console.error(`Replay analysis ${job.id} failed:`, error);
    await pool.query(
      `UPDATE replay_jobs SET state = $2, stage = 'analysis_stopped', error_code = $3,
         error_detail = $4, finished_at = now() WHERE id = $1`,
      [job.id, String(error?.message || "").includes("not supported") ? "unsupported" : "failed", "analysis_failed", errorMessage(error).slice(0, 4_000)],
    );
  });
}

async function claimJob() {
  const result = await pool.query(
    `WITH candidate AS (
       SELECT j.id, j.upload_id, COALESCE(j.match_id, j.expected_match_id) AS match_id, a.object_key
       FROM replay_jobs j
       JOIN replay_artifacts a ON a.job_id = j.id AND a.kind = 'source'
       LEFT JOIN replay_reports r ON r.job_id = j.id
       WHERE j.state = 'ingested' AND r.id IS NULL
         AND COALESCE(j.match_id, j.expected_match_id) IS NOT NULL
       ORDER BY j.created_at
       FOR UPDATE OF j SKIP LOCKED LIMIT 1
     )
     UPDATE replay_jobs j SET state = 'parsing', progress = 0.1, stage = 'downloading_source',
       worker_id = $1, started_at = COALESCE(j.started_at, now()), lease_expires_at = now() + interval '30 minutes'
     FROM candidate WHERE j.id = candidate.id
     RETURNING j.id, j.upload_id, candidate.match_id, candidate.object_key`,
    [process.env.HOSTNAME || `analysis-${process.pid}`],
  );
  return result.rows[0] || null;
}

async function analyze(job) {
  const work = await mkdtemp(join(tmpdir(), "carried-replay-"));
  try {
    const input = join(work, "input.vrf");
    const output = join(work, "export");
    const source = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: job.object_key }));
    if (!source.Body) throw new Error("Replay source object has no body.");
    await pipeline(source.Body, createWriteStream(input, { mode: 0o600 }));
    await update(job.id, "parsing", 0.25, "exporting_supported_replay_events");
    await runParser(input, output);
    await update(job.id, "normalizing", 0.62, "compacting_temporary_export");
    const report = await compactReplayExport(output, { stoppedVelocityThreshold: process.env.REPLAY_STOPPED_VELOCITY_THRESHOLD });
    report.match = { id: job.match_id };
    const artifactKey = `analysis/${job.id}/analysis.json`;
    const artifactPath = join(work, "analysis.json");
    await writeFile(artifactPath, JSON.stringify(report));
    const artifact = await readFile(artifactPath);
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: artifactKey, Body: artifact, ContentType: "application/json" }));
    await update(job.id, "analyzing", 0.82, "persisting_metric_catalog");
    await persist(job, report, artifactKey, artifact.length);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

async function runParser(input, output) {
  await new Promise((resolve, reject) => {
    const child = spawn(parserExecutable, ["export", input, "--output", output], { stdio: ["ignore", "inherit", "inherit"] });
    child.once("error", reject);
    child.once("exit", (code, signal) => code === 0 ? resolve() : reject(new Error(`Replay parser exited with ${signal || code}.`)));
  });
}

async function persist(job, report, artifactKey, sizeBytes) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query(
      `INSERT INTO replay_reports(job_id, match_id, schema_version, parser_commit, game_patch, quality_status, capabilities, report, generated_at)
       VALUES ($1,$2,'carried.replay.v1',$3,$4,'limited',$5,$6,now())
       ON CONFLICT(job_id) DO UPDATE SET capabilities = EXCLUDED.capabilities, report = EXCLUDED.report,
         quality_status = EXCLUDED.quality_status, generated_at = EXCLUDED.generated_at
       RETURNING id`,
      [job.id, job.match_id, parserCommit, report.source.replayVersion, JSON.stringify(report.capabilities), JSON.stringify(report)],
    );
    await client.query(
      `INSERT INTO replay_artifacts(job_id, kind, schema_version, object_key, size_bytes)
       VALUES ($1,'report','carried.replay.v1',$2,$3)
       ON CONFLICT(job_id, kind, schema_version) DO UPDATE SET object_key = EXCLUDED.object_key, size_bytes = EXCLUDED.size_bytes`,
      [job.id, artifactKey, sizeBytes],
    );
    await client.query(
      `UPDATE replay_jobs SET state = 'ready', progress = 1, stage = 'compact_report_ready',
         replay_build = $2, game_patch = $3, finished_at = now(), lease_expires_at = NULL,
         error_code = NULL, error_detail = NULL WHERE id = $1`,
      [job.id, report.source.replayBuild, report.source.replayVersion],
    );
    if (!inserted.rows[0]?.id) throw new Error("Replay report was not persisted.");
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

async function update(id, state, progress, stage) { await pool.query("UPDATE replay_jobs SET state=$2, progress=$3, stage=$4, lease_expires_at=now()+interval '30 minutes' WHERE id=$1", [id, state, progress, stage]); }
function delay(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
function required(name) { const value = process.env[name]; if (!value) throw new Error(`${name} is required.`); return value; }
function positiveInteger(value, fallback) { const parsed = Number(value); return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback; }
function errorMessage(error) { return error instanceof Error ? error.message : String(error); }
for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => { closing = true; void pool.end(); });
