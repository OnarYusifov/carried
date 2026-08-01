import { z } from "zod";
import { registerPasswordAccount } from "@/lib/replay/auth";
import { apiErrorResponse, assertSameOrigin, jsonBody } from "@/lib/replay/http";

export const runtime = "nodejs";

const schema = z.object({
  email: z.string().trim().email().max(320),
  handle: z.string().trim().min(3).max(24),
  password: z.string().min(10).max(128),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const input = schema.parse(await jsonBody(request));
    const user = await registerPasswordAccount({ request, ...input });
    return Response.json({ user }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
