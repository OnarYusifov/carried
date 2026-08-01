import { z } from "zod";
import { contributionPrincipal } from "@/lib/replay/auth";
import { apiErrorResponse, assertSameOrigin, jsonBody } from "@/lib/replay/http";
import { createBatch } from "@/lib/replay/repository";

export const runtime = "nodejs";

const schema = z.object({ label: z.string().trim().max(120).optional() });

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const principal = await contributionPrincipal(request);
    const input = schema.parse(await jsonBody(request));
    const id = await createBatch(principal, input.label);
    return Response.json({ id }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
