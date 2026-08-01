import { contributionPrincipal } from "@/lib/replay/auth";
import { apiErrorResponse } from "@/lib/replay/http";
import { jobsForPrincipal } from "@/lib/replay/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const principal = await contributionPrincipal(request);
    return Response.json({ jobs: await jobsForPrincipal(principal) }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
