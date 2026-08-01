import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { apiErrorResponse, assertSameOrigin, jsonBody } from "@/lib/replay/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({ email: z.string().trim().email().max(320) });

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const { email } = schema.parse(await jsonBody(request));
    await auth.api.signInMagicLink({
      headers: request.headers,
      body: {
        email,
        callbackURL: "/contribute?signIn=success",
        errorCallbackURL: "/contribute?signIn=failed",
      },
    });
    return Response.json({
      ok: true,
      message: "If that email has an active account or invitation, a sign-in link has been sent.",
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
