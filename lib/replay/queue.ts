import { Queue } from "bullmq";
import Redis from "ioredis";
import { replayPlatformConfig } from "./config";
import type { ReplayJobPriority } from "./contracts";

export interface ReplayQueuePayload {
  jobId: string;
  uploadId: string;
  objectKey: string;
  priority: ReplayJobPriority;
  targetSchemaVersion: string;
}

declare global {
  var carriedReplayQueueConnection: Redis | undefined;
  var carriedReplayQueue: Queue<ReplayQueuePayload> | undefined;
}

function queue(): Queue<ReplayQueuePayload> {
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) throw new Error("REDIS_URL is required for replay job processing.");
  const connection = (globalThis.carriedReplayQueueConnection ||= new Redis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
  }));
  return (globalThis.carriedReplayQueue ||= new Queue<ReplayQueuePayload>(replayPlatformConfig.queueName, {
    connection,
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: "exponential", delay: 10_000 },
      removeOnComplete: { age: 7 * 86_400, count: 10_000 },
      removeOnFail: { age: 30 * 86_400, count: 25_000 },
    },
  }));
}

const priorityValue: Record<ReplayJobPriority, number> = {
  fresh: 1,
  reprocess: 5,
  backfill: 10,
};

export async function enqueueReplay(payload: ReplayQueuePayload): Promise<void> {
  await queue().add("process-replay", payload, {
    jobId: payload.jobId,
    priority: priorityValue[payload.priority],
  });
}

export async function replayQueuePing(): Promise<void> {
  await queue().waitUntilReady();
  await globalThis.carriedReplayQueueConnection!.ping();
}
