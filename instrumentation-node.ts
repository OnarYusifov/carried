/**
 * Background RR poller. This file is separate from instrumentation.ts so
 * webpack never bundles Redis, fs, or the Henrik client for Edge.
 */
export async function registerNodeInstrumentation() {
  if (!process.env.REDIS_URL) return;

  if (process.env.DATABASE_URL || process.env.PGHOST) {
    const [{ queuedJobsForRecovery }, { enqueueReplay }] = await Promise.all([
      import("./lib/replay/repository"),
      import("./lib/replay/queue"),
    ]);
    const recoverReplayJobs = () => {
      queuedJobsForRecovery()
        .then((jobs) => Promise.all(jobs.map((job) => enqueueReplay(job))))
        .catch((error) => console.error("Could not recover queued replay jobs:", error));
    };
    recoverReplayJobs();
    setInterval(recoverReplayJobs, 60_000);
  }

  const [{ pollAllPlayers }, { isAnalysisQueueBusy, resumeAnalysisQueue }] = await Promise.all([
    import("./lib/valorant"),
    import("./lib/analysis-queue"),
  ]);
  await resumeAnalysisQueue();
  const hours = Math.max(1, Number(process.env.POLL_INTERVAL_HOURS || "3"));
  const run = async () => {
    // Interactive profile scans have priority over upkeep so the poller never
    // burns the same Henrik key while somebody is waiting in the queue.
    if (await isAnalysisQueueBusy()) return;
    pollAllPlayers().catch(() => {});
  };
  setTimeout(run, 30_000);
  setInterval(run, hours * 3_600_000);
}
