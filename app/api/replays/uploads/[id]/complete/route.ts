import { z } from "zod";
import { contributionPrincipal } from "@/lib/replay/auth";
import type { ReplayPrincipal } from "@/lib/replay/contracts";
import { apiErrorResponse, assertSameOrigin, jsonBody } from "@/lib/replay/http";
import { enqueueReplay } from "@/lib/replay/queue";
import { expireUpload, finishUploadAndCreateJob, ownedUpload } from "@/lib/replay/repository";
import { completeReplayMultipartUpload, deleteReplayObject } from "@/lib/replay/storage";

export const runtime = "nodejs";

const schema = z.object({
  sha256: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  priority: z.enum(["fresh", "backfill"]).default("fresh"),
  parts: z.array(z.object({
    partNumber: z.number().int().min(1).max(10_000),
    eTag: z.string().min(1).max(256),
  })).min(1).max(10_000),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  let completedObject: { objectKey: string; uploadId: string; principal: ReplayPrincipal } | null = null;
  try {
    assertSameOrigin(request);
    const principal = await contributionPrincipal(request);
    const { id } = await context.params;
    const input = schema.parse(await jsonBody(request));
    const upload = await ownedUpload(id, principal);
    const sizeBytes = await completeReplayMultipartUpload(
      upload.objectKey,
      upload.multipartUploadId,
      input.parts,
    );
    completedObject = { objectKey: upload.objectKey, uploadId: upload.id, principal };
    const created = await finishUploadAndCreateJob({
      upload,
      principal,
      actualSizeBytes: sizeBytes,
      sha256: input.sha256,
      priority: input.priority,
    });
    await enqueueReplay({
      jobId: created.jobId,
      uploadId: upload.id,
      objectKey: upload.objectKey,
      priority: input.priority,
      targetSchemaVersion: created.targetSchemaVersion,
    }).catch((error) => {
      // The Postgres row is the durable queue source. Startup and periodic
      // recovery will enqueue this same idempotent job after a Redis outage.
      console.error("Replay job is durable but could not be enqueued immediately:", error);
    });
    completedObject = null;
    return Response.json({ jobId: created.jobId, state: "queued" }, { status: 202 });
  } catch (error) {
    if (completedObject) {
      await deleteReplayObject(completedObject.objectKey).catch(() => {});
      await expireUpload(completedObject.uploadId, completedObject.principal).catch(() => {});
    }
    return apiErrorResponse(error);
  }
}
