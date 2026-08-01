import { z } from "zod";
import { requestMagicLink } from "@/lib/replay/auth";
import { apiErrorResponse, assertSameOrigin, jsonBody } from "@/lib/replay/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ email: z.string().trim().email().max(320) });

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { email } = schema.parse(await jsonBody(request));
    const baseUrl = process.env.APP_ORIGIN || new URL(request.url).origin;
    const result = await requestMagicLink(email, baseUrl);
    return Response.json({
      ok: true,
      message: "If that email has an active invitation, a sign-in link has been sent.",
      ...result,
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
