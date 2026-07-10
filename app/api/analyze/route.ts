import { NextRequest } from "next/server";
import { analyzeProfile } from "@/lib/valorant";
import type { ProgressEvent } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300; // seconds (honored on Node hosts / Vercel Pro)

/**
 * GET /api/analyze?riot=Name%23Tag&region=eu
 * Streams Server-Sent Events: {progress} … then {result} or {error}.
 */
export async function GET(req: NextRequest) {
  const riot = req.nextUrl.searchParams.get("riot")?.trim() || "";
  const region = req.nextUrl.searchParams.get("region")?.trim() || undefined;
  const enc = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      const send = (e: ProgressEvent) => {
        try { controller.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`)); } catch { /* analysis continues and persists after disconnect */ }
      };
      try {
        if (!riot.includes("#")) throw new Error("Enter your Riot ID as Name#Tag.");
        const result = await analyzeProfile(riot, region, (done, total, msg) =>
          send({ type: "progress", done, total, msg }),
        );
        send({ type: "result", result });
      } catch (e) {
        send({ type: "error", message: e instanceof Error ? e.message : "Analysis failed." });
      } finally {
        try { controller.close(); } catch { /* client already disconnected */ }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
