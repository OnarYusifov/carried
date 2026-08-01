import { requireUser } from "@/lib/replay/auth";
import { apiErrorResponse, assertSameOrigin, jsonBody } from "@/lib/replay/http";
import { listDomainReleases, setDomainRelease } from "@/lib/replay/review";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await requireUser("reviewer");
    return Response.json({ releases: await listDomainReleases() });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const user = await requireUser("admin");
    await setDomainRelease(await jsonBody(request), user.id);
    return Response.json({ ok: true });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
