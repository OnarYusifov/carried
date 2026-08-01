import { randomUUID } from "node:crypto";
import { z } from "zod";
import { contributionPrincipal } from "@/lib/replay/auth";
import { replayPlatformConfig } from "@/lib/replay/config";
import { ApiError, apiErrorResponse, assertSameOrigin, jsonBody } from "@/lib/replay/http";
import { createUploadRecord, safeReplayFilename } from "@/lib/replay/repository";
import { abortReplayMultipartUpload, createReplayMultipartUpload } from "@/lib/replay/storage";

export const runtime = "nodejs";

const schema = z.object({
  filename: z.string().min(1).max(260),
  sizeBytes: z.number().int().positive(),
  batchId: z.string().uuid().optional(),
  expectedMatchId: z.string().uuid().optional(),
  contributionSource: z.enum(["exact-match", "bulk"]).default("bulk"),
  playerPuuid: z.string().trim().min(20).max(128).optional(),
  playerGameName: z.string().trim().min(1).max(64).optional(),
  playerTagLine: z.string().trim().min(1).max(32).optional(),
});

export async function POST(request: Request) {
  let grant: Awaited<ReturnType<typeof createReplayMultipartUpload>> | null = null;
  try {
    assertSameOrigin(request);
    const principal = await contributionPrincipal(request);
    const input = schema.parse(await jsonBody(request));
    if (input.sizeBytes > replayPlatformConfig.maxUploadBytes) {
      throw new ApiError(413, "Replay exceeds the upload limit.", "replay_too_large", {
        maxUploadBytes: replayPlatformConfig.maxUploadBytes,
      });
    }
    const filename = safeReplayFilename(input.filename);
    const date = new Date();
    const objectKey = [
      "raw",
      String(date.getUTCFullYear()),
      String(date.getUTCMonth() + 1).padStart(2, "0"),
      principal.kind,
      principal.id,
      `${randomUUID()}.vrf`,
    ].join("/");
    grant = await createReplayMultipartUpload(objectKey, filename, input.sizeBytes);
    const uploadId = await createUploadRecord({
      principal,
      batchId: input.batchId,
      filename,
      sizeBytes: input.sizeBytes,
      objectKey,
      multipartUploadId: grant.uploadId,
      expectedMatchId: input.expectedMatchId,
      contributionSource: input.contributionSource,
      playerClaim: input.playerPuuid ? {
        puuid: input.playerPuuid,
        gameName: input.playerGameName,
        tagLine: input.playerTagLine,
      } : undefined,
    });
    return Response.json({
      id: uploadId,
      partSizeBytes: grant.partSizeBytes,
      parts: grant.parts,
      expiresInSeconds: replayPlatformConfig.uploadUrlTtlSeconds,
    }, { status: 201 });
  } catch (error) {
    if (grant) await abortReplayMultipartUpload(grant.objectKey, grant.uploadId).catch(() => {});
    return apiErrorResponse(error);
  }
}
