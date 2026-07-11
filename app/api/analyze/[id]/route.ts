import { getAnalysisStatus } from "@/lib/analysis-queue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const status = await getAnalysisStatus(id);
  if (!status) return Response.json({ error: "Scan not found." }, { status: 404 });
  return Response.json(status, {
    headers: { "Cache-Control": "no-store" },
  });
}
