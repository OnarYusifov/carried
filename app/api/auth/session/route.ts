import { currentUser } from "@/lib/replay/auth";
import { apiErrorResponse } from "@/lib/replay/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const user = await currentUser();
    return Response.json({ authenticated: Boolean(user), user });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
