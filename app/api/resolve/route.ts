import { NextRequest } from "next/server";
import { resolveProfileIdentity } from "@/lib/valorant";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const riot = req.nextUrl.searchParams.get("riot")?.trim() || "";
  const region = req.nextUrl.searchParams.get("region")?.trim() || undefined;
  try {
    return Response.json(await resolveProfileIdentity(riot, region));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Account lookup failed." }, { status: 400 });
  }
}
