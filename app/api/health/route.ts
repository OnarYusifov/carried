import { database, databaseConfigured } from "@/lib/replay/db";
import { replayQueuePing } from "@/lib/replay/queue";
import { replayStoragePing } from "@/lib/replay/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const checks = await Promise.allSettled([
    databaseConfigured() ? database().query("SELECT 1") : Promise.reject(new Error("not configured")),
    process.env.REDIS_URL ? replayQueuePing() : Promise.reject(new Error("not configured")),
    replayStoragePing(),
  ]);
  const status = {
    database: checks[0].status === "fulfilled",
    queue: checks[1].status === "fulfilled",
    storage: checks[2].status === "fulfilled",
  };
  const healthy = Object.values(status).every(Boolean);
  return Response.json({ healthy, milestone: 1, checks: status }, {
    status: healthy ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
