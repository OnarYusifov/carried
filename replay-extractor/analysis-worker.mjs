import { createHash } from "node:crypto";
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import pg from "pg";
import {
  compactMetricDefinitions,
  compactReplayExport,
  ReplayExportContractError,
} from "./compact-analysis.mjs";
import { replayUuid, verifiedReplayRoute } from "./replay-routing.mjs";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl && !process.env.PGHOST) throw new Error("DATABASE_URL or PostgreSQL PG* connection variables are required.");
const bucket = required("REPLAY_S3_BUCKET");
const parserExecutable = process.env.REPLAY_PARSER_EXECUTABLE || "/opt/replay-parser/CliReader";
const parserCommit = process.env.REPLAY_PARSER_COMMIT || "7106d5acba980c5bdc94a193918f605e43b3c687";
const parserCommitFile = process.env.REPLAY_PARSER_COMMIT_FILE || "/opt/replay-parser/PARSER_COMMIT";
const parserBuildCommit = (await readFile(parserCommitFile, "utf8").catch(() => parserCommit)).trim();
if (parserBuildCommit !== parserCommit) {
  throw new Error(`Parser image commit ${parserBuildCommit} does not match REPLAY_PARSER_COMMIT ${parserCommit}.`);
}

const mode = analysisMode(process.env.REPLAY_ANALYSIS_MODE || "paused");
const canaryJobIds = uuidList(process.env.REPLAY_ANALYSIS_CANARY_JOB_IDS || "");
if (mode === "canary" && canaryJobIds.length === 0) throw new Error("Canary mode requires REPLAY_ANALYSIS_CANARY_JOB_IDS.");
const pollMs = positiveInteger(process.env.REPLAY_ANALYSIS_POLL_MS, 5_000);
const leaseMinutes = positiveInteger(process.env.REPLAY_ANALYSIS_LEASE_MINUTES, 30);
const maxAttempts = positiveInteger(process.env.REPLAY_ANALYSIS_MAX_ATTEMPTS, 2);
const healthFile = process.env.REPLAY_ANALYSIS_HEALTH_FILE || "/tmp/replay-analysis-worker-health";
const pool = new pg.Pool({ ...(databaseUrl ? { connectionString: databaseUrl } : {}), max: 3 });
const s3 = new S3Client({
  region: process.env.REPLAY_S3_REGION || "auto",
  endpoint: process.env.REPLAY_S3_ENDPOINT || undefined,
  forcePathStyle: process.env.REPLAY_S3_FORCE_PATH_STYLE === "true",
  credentials: { accessKeyId: required("REPLAY_S3_ACCESS_KEY_ID"), secretAccessKey: required("REPLAY_S3_SECRET_ACCESS_KEY") },
});

console.log(`Compact replay analysis worker started in ${mode} mode at parser ${parserBuildCommit}.`);
let closing = false;
for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => { closing = true; });
await cleanupStaleWorkDirectories();
await writeHealthFile();
const healthTimer = setInterval(() => { void writeHealthFile(); }, 20_000);
healthTimer.unref();

while (!closing) {
  await writeHealthFile();
  if (mode === "paused") {
    await delay(pollMs);
    continue;
  }
  const job = await claimJob();
  if (!job) {
    await delay(pollMs);
    continue;
  }
  await analyze(job).catch((error) => handleAnalysisFailure(job, error));
}

await pool.end();

async function claimJob() {
  const result = await pool.query(
    `WITH candidate AS (
       SELECT j.id, j.upload_id, j.expected_match_id, j.match_id, a.object_key
       FROM replay_jobs j
       JOIN replay_artifacts a ON a.job_id = j.id AND a.kind = 'source'
       LEFT JOIN replay_reports r ON r.job_id = j.id
       WHERE r.id IS NULL AND j.attempt < $4
         AND (
           j.state = 'ingested'
           OR (j.state IN ('parsing','normalizing','analyzing','reconciling')
               AND (j.lease_expires_at IS NULL OR j.lease_expires_at <= now()))
         )
         AND ($2 = 'active' OR j.id = ANY($3::uuid[]))
       ORDER BY CASE j.priority WHEN 'fresh' THEN 0 WHEN 'reprocess' THEN 1 ELSE 2 END, j.created_at
       FOR UPDATE OF j SKIP LOCKED LIMIT 1
     )
     UPDATE replay_jobs j SET state = 'parsing', progress = 0.1, stage = 'downloading_source',
       worker_id = $1, started_at = COALESCE(j.started_at, now()),
       lease_expires_at = now() + ($5 * interval '1 minute'), attempt = j.attempt + 1,
       finished_at = NULL, error_code = NULL, error_detail = NULL
     FROM candidate WHERE j.id = candidate.id
     RETURNING j.id, j.upload_id, j.expected_match_id, j.match_id,
       candidate.object_key, j.attempt`,
    [process.env.HOSTNAME || `analysis-${process.pid}`, mode, canaryJobIds, maxAttempts, leaseMinutes],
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
    const route = verifiedRoute(job.expected_match_id, report.source.matchId);
    await update(job.id, "reconciling", 0.74, "validating_match_and_player_subjects");
    const artifactKey = `analysis/${job.id}/analysis.json`;
    const artifact = Buffer.from(JSON.stringify(report));
    const artifactSha256 = createHash("sha256").update(artifact).digest("hex");
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: artifactKey, Body: artifact, ContentType: "application/json" }));
    await update(job.id, "analyzing", 0.86, "persisting_metric_catalog");
    await persist(job, report, route, artifactKey, artifact.length, artifactSha256);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

async function runParser(input, output) {
  await new Promise((resolve, reject) => {
    const child = spawn(parserExecutable, ["export", input, "--output", output], { stdio: ["ignore", "inherit", "pipe"] });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      const rendered = String(chunk);
      process.stderr.write(rendered);
      if (stderr.length < 131_072) stderr += rendered.slice(0, 131_072 - stderr.length);
    });
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (code === 0) resolve();
      else reject(new ParserProcessError(code, signal, stderr));
    });
  });
}

async function persist(job, report, route, artifactKey, sizeBytes, artifactSha256) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const definition of compactMetricDefinitions) {
      await client.query(
        `INSERT INTO replay_metric_definitions(
           metric_id, definition_version, registry_version, domain, unit,
           release_gate, aggregation, definition
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT(metric_id, definition_version) DO UPDATE SET
           registry_version=EXCLUDED.registry_version, domain=EXCLUDED.domain,
           unit=EXCLUDED.unit, release_gate=EXCLUDED.release_gate,
           aggregation=EXCLUDED.aggregation, definition=EXCLUDED.definition,
           active=true`,
        [definition.id, definition.version, definition.registryVersion, definition.domain,
          definition.unit, definition.releaseGate, definition.aggregation, JSON.stringify(definition)],
      );
    }
    const inserted = await client.query(
      `INSERT INTO replay_reports(job_id, match_id, schema_version, parser_commit, game_patch, quality_status, capabilities, report, generated_at)
       VALUES ($1,$2,'carried.replay.v1',$3,$4,'limited',$5,$6,now())
       ON CONFLICT(job_id) DO UPDATE SET match_id=EXCLUDED.match_id, parser_commit=EXCLUDED.parser_commit,
         game_patch=EXCLUDED.game_patch, capabilities=EXCLUDED.capabilities, report=EXCLUDED.report,
         quality_status=EXCLUDED.quality_status, generated_at=EXCLUDED.generated_at
       RETURNING id`,
      [job.id, route.actualMatchId, parserBuildCommit, report.source.replayVersion,
        JSON.stringify(report.capabilities), JSON.stringify(report)],
    );
    const reportId = inserted.rows[0]?.id;
    if (!reportId) throw new Error("Replay report was not persisted.");
    await client.query("DELETE FROM replay_metric_results WHERE report_id = $1", [reportId]);
    await client.query("DELETE FROM replay_player_identities WHERE report_id = $1", [reportId]);
    for (const [index, player] of report.players.entries()) {
      const playerPuuid = replayUuid(player.subject);
      await client.query(
        `INSERT INTO replay_player_identities(report_id, subject, puuid, opted_in, match_alias)
         VALUES ($1,$2,$3,false,$4)`,
        [reportId, player.subject, playerPuuid, player.matchAlias || `Replay player ${index + 1}`],
      );
      for (const metricResult of Object.values(player.metrics || {})) {
        await client.query(
          `INSERT INTO replay_metric_results(
             report_id, metric_id, definition_version, scope, subject, status, value,
             numerator, denominator, sample_size, coverage, confidence, reason_code, reason, evidence_ids
           ) VALUES ($1,$2,$3,'match.player',$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
          [reportId, metricResult.metricId, metricResult.definitionVersion, player.subject,
            metricResult.status, metricResult.value, metricResult.numerator, metricResult.denominator,
            metricResult.sampleSize, metricResult.coverage, metricResult.confidence,
            metricResult.reasonCode, metricResult.reason, metricResult.evidenceIds || []],
        );
      }
    }
    await client.query(
      `INSERT INTO replay_artifacts(job_id, kind, schema_version, object_key, sha256, size_bytes)
       VALUES ($1,'report','carried.replay.v1',$2,$3,$4)
       ON CONFLICT(job_id, kind, schema_version) DO UPDATE SET
         object_key=EXCLUDED.object_key, sha256=EXCLUDED.sha256, size_bytes=EXCLUDED.size_bytes`,
      [job.id, artifactKey, artifactSha256, sizeBytes],
    );
    await client.query(
      `UPDATE replay_jobs SET state='ready', progress=1, stage='compact_report_ready',
         match_id=$2, routing_status=$3, routing_manifest=$4,
         replay_build=$5, game_patch=$6, finished_at=now(), lease_expires_at=NULL,
         error_code=NULL, error_detail=NULL WHERE id=$1`,
      [job.id, route.actualMatchId, route.status, JSON.stringify(route),
        report.source.replayBuild, report.source.replayVersion],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function handleAnalysisFailure(job, error) {
  console.error(`Replay analysis ${job.id} failed:`, error);
  const classified = classifyFailure(error, Number(job.attempt || 1));
  await pool.query(
    `UPDATE replay_jobs SET state=$2, stage=$3, error_code=$4, error_detail=$5,
       progress=CASE WHEN $2='ingested' THEN 1 ELSE progress END,
       lease_expires_at=NULL, worker_id=NULL,
       finished_at=CASE WHEN $2='ingested' THEN NULL ELSE now() END
     WHERE id=$1`,
    [job.id, classified.state, classified.stage, classified.code, classified.detail],
  );
  if (classified.state === "quarantined") {
    await pool.query(
      `INSERT INTO replay_review_cases(job_id, category, severity, summary, details)
       VALUES ($1,'source-discrepancy','release-blocking',$2,$3)`,
      [job.id, classified.detail, JSON.stringify({ code: classified.code })],
    ).catch((reviewError) => console.error("Could not create replay review case:", reviewError));
  }
}

function classifyFailure(error, attempt) {
  if (error instanceof ReplayExportContractError) {
    return { state: error.terminalState, stage: "analysis_stopped", code: error.code, detail: errorMessage(error).slice(0, 4_000) };
  }
  if (error instanceof ParserProcessError && error.unsupported) {
    return { state: "unsupported", stage: "analysis_stopped", code: "parser_unsupported", detail: errorMessage(error).slice(0, 4_000) };
  }
  if (attempt < maxAttempts) {
    return { state: "ingested", stage: "analysis_retry_wait", code: "analysis_retry", detail: errorMessage(error).slice(0, 4_000) };
  }
  return { state: "failed", stage: "analysis_stopped", code: "analysis_failed", detail: errorMessage(error).slice(0, 4_000) };
}

function verifiedRoute(expectedValue, actualValue) {
  const actual = replayUuid(actualValue);
  if (!actual) throw new ReplayExportContractError("replay_match_id_missing", "The parsed replay has no authoritative MatchID.");
  return verifiedReplayRoute(expectedValue, actual, {
    parserCommit: parserBuildCommit,
  });
}

async function update(id, state, progress, stage) {
  await pool.query(
    `UPDATE replay_jobs SET state=$2, progress=$3, stage=$4,
       lease_expires_at=now()+($5 * interval '1 minute') WHERE id=$1`,
    [id, state, progress, stage, leaseMinutes],
  );
}

async function cleanupStaleWorkDirectories() {
  const root = tmpdir();
  const cutoff = Date.now() - 24 * 60 * 60_000;
  const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith("carried-replay-")) continue;
    const path = join(root, entry.name);
    const info = await stat(path).catch(() => null);
    if (info && info.mtimeMs < cutoff) await rm(path, { recursive: true, force: true });
  }
}

async function writeHealthFile() {
  await writeFile(healthFile, `${new Date().toISOString()} ${mode}\n`, { mode: 0o600 }).catch((error) => {
    console.error("Could not update replay analysis health file:", error);
  });
}

class ParserProcessError extends Error {
  constructor(code, signal, stderr) {
    const summary = stderr.trim().slice(-2_000);
    super(`Replay parser exited with ${signal || code}.${summary ? ` ${summary}` : ""}`);
    this.name = "ParserProcessError";
    this.unsupported = /not supported|unsupported|InvalidReplayInfo|invalid replay info/i.test(stderr);
  }
}

function analysisMode(value) {
  if (["paused", "canary", "active"].includes(value)) return value;
  throw new Error("REPLAY_ANALYSIS_MODE must be paused, canary, or active.");
}
function uuidList(value) { return [...new Set(value.split(",").map((item) => replayUuid(item)).filter(Boolean))]; }
function delay(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
function required(name) { const value = process.env[name]; if (!value) throw new Error(`${name} is required.`); return value; }
function positiveInteger(value, fallback) { const parsed = Number(value); return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback; }
function errorMessage(error) { return error instanceof Error ? error.message : String(error); }
