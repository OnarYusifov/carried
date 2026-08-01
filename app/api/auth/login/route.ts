import { z } from "zod";
import { signInWithPassword } from "@/lib/replay/auth";
import { apiErrorResponse, assertSameOrigin, jsonBody } from "@/lib/replay/http";

export const runtime = "nodejs";

const schema = z.object({
  email: z.string().trim().email().max(320),
  password: z.string().min(1).max(128),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const input = schema.parse(await jsonBody(request));
    const user = await signInWithPassword({ request, ...input });
    return Response.json({ user }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
