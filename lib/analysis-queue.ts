import Redis from "ioredis";
import { analyzeProfile, HenrikRateLimitedError } from "@/lib/valorant";
import type { AnalysisJob, AnalysisJobStatus } from "@/lib/types";

const QUEUE_KEY = "analysis:queue";
const PROCESSING_KEY = "analysis:processing";
const ACTIVE_PREFIX = "analysis:active:";
const JOB_PREFIX = "analysis:job:";
const WORKER_LOCK_KEY = "analysis:worker-lock";
const LOCK_TTL_MS = 30 * 60 * 1000;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let redis: Redis | null = null;
let redisInitialized = false;
let workerPromise: Promise<void> | null = null;
const memoryJobs = new Map<string, AnalysisJob>();
const memoryQueue: string[] = [];

function getRedis(): Redis | null {
  if (redisInitialized) return redis;
  redisInitialized = true;
  if (!process.env.REDIS_URL) return null;
  try {
    redis = new Redis(process.env.REDIS_URL, {
      maxRetriesPerRequest: 2,
      // A request can arrive before ioredis completes its first connection.
      // The queue must wait for Redis rather than failing that scan.
      enableOfflineQueue: true,
    });
    redis.on("error", () => {});
  } catch {
    redis = null;
  }
  return redis;
}

function jobKey(id: string) {
  return JOB_PREFIX + id;
}

function newJob(input: Pick<AnalysisJob, "puuid" | "riot" | "region">): AnalysisJob {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    ...input,
    state: "queued",
    createdAt: now,
    updatedAt: now,
    progress: { done: 0, total: 0, msg: "Waiting for the scan queue…" },
  };
}

async function readJob(id: string): Promise<AnalysisJob | null> {
  const r = getRedis();
  if (!r) return memoryJobs.get(id) ?? null;
  try {
    const value = await r.get(jobKey(id));
    return value ? JSON.parse(value) as AnalysisJob : null;
  } catch {
    return null;
  }
}

async function writeJob(job: AnalysisJob): Promise<void> {
  job.updatedAt = Date.now();
  const r = getRedis();
  if (!r) {
    memoryJobs.set(job.id, job);
    return;
  }
  try {
    await r.set(jobKey(job.id), JSON.stringify(job));
  } catch {
    /* The in-flight job can still finish; callers will receive a useful error on polling. */
  }
}

async function clearActive(puuid: string, id: string): Promise<void> {
  const r = getRedis();
  if (!r) return;
  try {
    if (await r.get(ACTIVE_PREFIX + puuid) === id) await r.del(ACTIVE_PREFIX + puuid);
  } catch {
    /* no-op */
  }
}

async function getActiveJob(puuid: string): Promise<AnalysisJob | null> {
  const r = getRedis();
  if (!r) {
    return [...memoryJobs.values()].find((job) => job.puuid === puuid && (job.state === "queued" || job.state === "running")) ?? null;
  }
  try {
    const id = await r.get(ACTIVE_PREFIX + puuid);
    if (!id) return null;
    const job = await readJob(id);
    if (job?.state === "queued" || job?.state === "running") return job;
    await clearActive(puuid, id);
  } catch {
    /* Treat a Redis lookup failure as no active job; enqueue will fail safely if Redis remains unavailable. */
  }
  return null;
}

export async function enqueueAnalysis(input: Pick<AnalysisJob, "puuid" | "riot" | "region">): Promise<AnalysisJob> {
  const active = await getActiveJob(input.puuid);
  if (active) return active;

  const job = newJob(input);
  const r = getRedis();
  if (!r) {
    memoryJobs.set(job.id, job);
    memoryQueue.push(job.id);
  } else {
    // Claim this PUUID before creating work. Two browser tabs pressing Search
    // together must still share one server scan and one quota cost.
    const claimed = await r.set(ACTIVE_PREFIX + job.puuid, job.id, "NX");
    if (!claimed) {
      const existing = await getActiveJob(input.puuid);
      if (existing) return existing;
      throw new Error("Another scan is being registered for this profile. Please try again.");
    }
    try {
      await r.multi()
        .set(jobKey(job.id), JSON.stringify(job))
        .lpush(QUEUE_KEY, job.id)
        .exec();
    } catch (error) {
      await clearActive(job.puuid, job.id);
      throw error;
    }
  }
  void processAnalysisQueue();
  return job;
}

async function positionFor(job: AnalysisJob): Promise<AnalysisJobStatus> {
  if (job.state !== "queued") return { job, position: 0, ahead: 0 };
  const r = getRedis();
  if (!r) {
    const index = memoryQueue.indexOf(job.id);
    return { job, position: index < 0 ? 1 : index + 1, ahead: Math.max(0, index) };
  }
  try {
    const [queued, processing] = await Promise.all([r.lrange(QUEUE_KEY, 0, -1), r.llen(PROCESSING_KEY)]);
    const index = queued.lastIndexOf(job.id);
    const position = Math.max(1, processing + (index < 0 ? 1 : queued.length - index));
    return { job, position, ahead: position - 1 };
  } catch {
    return { job, position: 1, ahead: 0 };
  }
}

export async function getAnalysisStatus(id: string): Promise<AnalysisJobStatus | null> {
  const job = await readJob(id);
  return job ? positionFor(job) : null;
}

export async function getActiveAnalysis(puuid: string): Promise<AnalysisJobStatus | null> {
  const job = await getActiveJob(puuid);
  return job ? positionFor(job) : null;
}

export async function isAnalysisQueueBusy(): Promise<boolean> {
  const r = getRedis();
  if (!r) return memoryQueue.length > 0 || [...memoryJobs.values()].some((job) => job.state === "running");
  try {
    const [pending, processing] = await Promise.all([r.llen(QUEUE_KEY), r.llen(PROCESSING_KEY)]);
    return pending + processing > 0;
  } catch {
    return true;
  }
}

async function runJob(id: string): Promise<void> {
  const job = await readJob(id);
  if (!job || job.state === "completed") return;
  job.state = "running";
  job.startedAt ??= Date.now();
  job.error = undefined;
  job.progress = { done: 0, total: 0, msg: "Preparing server-side scan…" };
  await writeJob(job);

  for (;;) {
    try {
      await analyzeProfile(job.riot, job.region, async (done, total, msg) => {
        job.progress = { done, total, msg };
        await writeJob(job);
      });
      job.state = "completed";
      job.completedAt = Date.now();
      job.progress = { ...job.progress, msg: "Scan saved to this permanent profile." };
      break;
    } catch (error) {
      if (error instanceof HenrikRateLimitedError) {
        const seconds = Math.max(1, Math.ceil(error.retryAfterMs / 1000));
        job.progress = {
          ...job.progress,
          msg: `Henrik quota reached. Keeping your place; retrying in ${seconds}s…`,
        };
        await writeJob(job);
        await sleep(error.retryAfterMs);
        continue;
      }
      job.state = "failed";
      job.completedAt = Date.now();
      job.error = error instanceof Error ? error.message : "The server could not complete this scan.";
      job.progress = { ...job.progress, msg: "Scan stopped." };
      break;
    }
  }
  await writeJob(job);
  await clearActive(job.puuid, job.id);
}

async function runMemoryWorker(): Promise<void> {
  while (memoryQueue.length) {
    const id = memoryQueue.shift();
    if (id) await runJob(id);
  }
}

async function runRedisWorker(): Promise<void> {
  const r = getRedis();
  if (!r) return;
  const token = crypto.randomUUID();
  const locked = await r.set(WORKER_LOCK_KEY, token, "PX", LOCK_TTL_MS, "NX");
  if (!locked) return;
  try {
    for (;;) {
      const id = await r.rpoplpush(QUEUE_KEY, PROCESSING_KEY);
      if (!id) break;
      try {
        await runJob(id);
      } finally {
        await r.lrem(PROCESSING_KEY, 1, id);
      }
    }
  } finally {
    try {
      if (await r.get(WORKER_LOCK_KEY) === token) await r.del(WORKER_LOCK_KEY);
    } catch {
      /* lock expiry is safe here */
    }
  }
}

/** Starts one server-side worker. The worker is intentionally serial so that
 * all browser sessions share a single Henrik quota-aware stream. */
export async function processAnalysisQueue(): Promise<void> {
  if (workerPromise) return workerPromise;
  workerPromise = (getRedis() ? runRedisWorker() : runMemoryWorker())
    .finally(() => { workerPromise = null; });
  return workerPromise;
}

/** Recover a job that was running when the Node process restarted. */
export async function resumeAnalysisQueue(): Promise<void> {
  const r = getRedis();
  if (r) {
    try {
      const stranded = await r.lrange(PROCESSING_KEY, 0, -1);
      if (stranded.length) {
        await r.del(PROCESSING_KEY);
        for (const id of stranded) {
          const job = await readJob(id);
          if (!job || job.state === "completed" || job.state === "failed") continue;
          job.state = "queued";
          job.progress = { ...job.progress, msg: "Resuming after a server restart…" };
          await writeJob(job);
          await r.lpush(QUEUE_KEY, id);
        }
      }
    } catch {
      /* the next normal enqueue will start a worker */
    }
  }
  void processAnalysisQueue();
}
