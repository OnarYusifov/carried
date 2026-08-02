"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, CircleAlert, Loader2, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import type { ReplayJobDto } from "@/lib/replay/contracts";

const terminalStates: ReplayJobDto["state"][] = ["ingested", "ready", "failed", "unsupported", "quarantined", "expired"];

const stages: Partial<Record<ReplayJobDto["state"], string>> = {
  uploading: "Receiving source file",
  validating: "Validating replay",
  queued: "Waiting for an extraction worker",
  parsing: "Reading replay events",
  normalizing: "Building the compact match model",
  analyzing: "Computing registered metrics",
  reconciling: "Checking identity and evidence",
  ingested: "Replay retained",
  ready: "Report ready",
  quarantined: "Held for reviewer attention",
  unsupported: "Replay layout is not supported yet",
  failed: "Processing stopped",
  expired: "Upload expired",
};

export default function ReplayJobTracker({ jobId }: { jobId: string }) {
  const router = useRouter();
  const [job, setJob] = useState<ReplayJobDto | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const response = await fetch(`/api/replay-jobs/${encodeURIComponent(jobId)}`, { cache: "no-store" });
    const body = await response.json().catch(() => ({})) as ReplayJobDto & { error?: string };
    if (!response.ok) throw new Error(body.error || "Carried could not load this replay job.");
    setJob(body);
    return body;
  }, [jobId]);

  useEffect(() => {
    let active = true;
    void load().catch((loadError) => active && setError(loadError instanceof Error ? loadError.message : "Replay status is unavailable."));
    const timer = window.setInterval(() => {
      void load().then((next) => {
        if (next.matchId) router.replace(`/match/${next.matchId}`);
      }).catch(() => {});
    }, 3_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [load, router]);

  const progress = useMemo(() => {
    if (!job) return 4;
    if (job.state === "ready") return 100;
    if (job.state === "ingested") return 86;
    return Math.max(6, Math.round(job.progress * 100));
  }, [job]);

  if (!job && !error) {
    return <Card><CardContent className="flex min-h-48 items-center justify-center gap-3 text-muted-foreground"><Loader2 className="size-5 animate-spin" /> Loading replay progress…</CardContent></Card>;
  }

  const failed = job ? ["failed", "unsupported", "quarantined", "expired"].includes(job.state) : false;
  const effectiveMatchId = job?.matchId || job?.expectedMatchId;
  const matchHref = effectiveMatchId ? `/match/${effectiveMatchId}` : null;

  return (
    <div className="max-w-3xl">
      <Card className="ring-0">
        <CardContent className="p-5 sm:p-7">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="truncate text-lg font-semibold">{job?.originalFilename || "Replay upload"}</p>
              <p className="mt-1 text-sm text-muted-foreground">{job ? stages[job.state] || job.stage || "Processing replay" : "Status unavailable"}</p>
            </div>
            {job && <Badge variant={failed ? "danger" : terminalStates.includes(job.state) ? "success" : "secondary"}>{job.state.replaceAll("-", " ")}</Badge>}
          </div>
          <Progress className="mt-6" value={progress} aria-label={`Replay processing ${progress}%`} />
          <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
            <span>{job?.stage || "waiting_for_worker"}</span>
            <span className="tabular-nums">{progress}%</span>
          </div>

          <div className="mt-7 divide-y divide-border/40 border-y border-border/50">
            <EvidenceStep done title="Raw .vrf retained" detail="The compact source stays private; multi-gigabyte raw extraction is not kept as the product model." />
            <EvidenceStep done={Boolean(job?.matchId)} active={Boolean(job && !job.matchId && !failed)} title="Match identified" detail="The standard filename is an early hint; the parser verifies the authoritative MatchID before routing the replay." />
            <EvidenceStep done={job?.state === "ready"} active={Boolean(job && ["parsing", "normalizing", "analyzing", "reconciling"].includes(job.state))} title="Metrics and 2D timeline" detail="Every registered metric reports exact, derived, proxy, or unavailable with evidence and coverage." />
          </div>

          {job?.error && <p className="mt-5 flex items-start gap-2 text-sm leading-6 text-rose-300"><CircleAlert className="mt-1 size-4 shrink-0" />{job.error}</p>}
          {error && <p role="alert" className="mt-5 text-sm text-rose-300">{error}</p>}
          <div className="mt-6 flex flex-wrap gap-3">
            {matchHref && <Link href={matchHref} className="inline-flex min-h-10 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">View match</Link>}
            <Button variant="outline" onClick={() => void load().catch((loadError) => setError(loadError instanceof Error ? loadError.message : "Refresh failed."))}><RefreshCw /> Refresh</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function EvidenceStep({ done, active = false, title, detail }: { done: boolean; active?: boolean; title: string; detail: string }) {
  return (
    <div className="grid grid-cols-[1.25rem_minmax(0,1fr)] gap-3 py-4">
      <span className={`mt-0.5 grid size-5 place-items-center rounded-full border ${done ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-300" : active ? "border-sky-400/50 bg-sky-400/10 text-sky-300" : "border-border text-muted-foreground"}`}>
        {done ? <CheckCircle2 className="size-3.5" /> : active ? <Loader2 className="size-3 animate-spin" /> : <span className="size-1.5 rounded-full bg-current" />}
      </span>
      <span><span className="block text-sm font-semibold">{title}</span><span className="mt-1 block text-xs leading-5 text-muted-foreground">{detail}</span></span>
    </div>
  );
}
