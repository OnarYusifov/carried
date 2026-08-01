import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { createInvitation, currentUser } from "@/lib/replay/auth";
import { ApiError, apiErrorResponse, assertSameOrigin, jsonBody } from "@/lib/replay/http";

export const runtime = "nodejs";

const schema = z.object({
  email: z.string().trim().email().max(320),
  role: z.enum(["tester", "reviewer", "admin"]).default("tester"),
});

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await currentUser();
    if (user?.role !== "admin" && !validBootstrapToken(request.headers.get("x-carried-admin-token"))) {
      throw new ApiError(403, "Administrator permission is required.", "permission_denied");
    }
    const input = schema.parse(await jsonBody(request));
    await createInvitation(input.email, input.role);
    return Response.json({ ok: true }, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

function validBootstrapToken(candidate: string | null): boolean {
  const expected = process.env.ADMIN_INVITE_TOKEN || "";
  if (!candidate || !expected) return false;
  const left = Buffer.from(candidate);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}
