import { requireUser } from "@/lib/replay/auth";
import { apiErrorResponse } from "@/lib/replay/http";
import { listReviewCases } from "@/lib/replay/review";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireUser("reviewer");
    return Response.json({ cases: await listReviewCases() });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
