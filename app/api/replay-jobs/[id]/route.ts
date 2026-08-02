import { contributionPrincipal } from "@/lib/replay/auth";
import { apiErrorResponse, assertSameOrigin, jsonBody } from "@/lib/replay/http";
import { claimJobForPrincipal, jobForPrincipal } from "@/lib/replay/repository";
import { resolveProfileIdentity } from "@/lib/valorant";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const principal = await contributionPrincipal(request);
    const { id } = await context.params;
    return Response.json(await jobForPrincipal(id, principal), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(request);
    const principal = await contributionPrincipal(request);
    const { id } = await context.params;
    const input = z.object({
      riot: z.string().trim().min(3).max(40).refine((value) => value.includes("#"), "Riot ID must look like Name#Tag."),
    }).parse(await jsonBody(request));
    const identity = await resolveProfileIdentity(input.riot);
    const [gameName, tagLine] = identity.riot.split("#");
    return Response.json(await claimJobForPrincipal({
      jobId: id,
      principal,
      puuid: identity.puuid,
      gameName,
      tagLine,
      region: identity.region,
    }));
  } catch (error) {
    return apiErrorResponse(error);
  }
}
