"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, CircleAlert, Database, Loader2, RefreshCw, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  const [riot, setRiot] = useState("");
  const [error, setError] = useState("");
  const [claiming, setClaiming] = useState(false);
  const [editingClaim, setEditingClaim] = useState(false);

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
        if (next.playerClaim && next.matchId) {
          const query = new URLSearchParams({ riot: next.playerClaim.riot, puuid: next.playerClaim.puuid });
          if (next.playerClaim.region) query.set("region", next.playerClaim.region);
          router.replace(`/match/${next.matchId}?${query.toString()}`);
        }
      }).catch(() => {});
    }, 3_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [load, router]);

  async function addRiotId(event: React.FormEvent) {
    event.preventDefault();
    const value = riot.trim();
    if (!/^.+#.+$/.test(value)) {
      setError("Enter the Riot ID as Name#Tag, including the # symbol.");
      return;
    }
    setClaiming(true);
    setError("");
    try {
      const response = await fetch(`/api/replay-jobs/${encodeURIComponent(jobId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ riot: value }),
      });
      const body = await response.json().catch(() => ({})) as ReplayJobDto & { error?: string };
      if (!response.ok) throw new Error(body.error || "Carried could not connect that Riot ID.");
      setJob(body);
      setRiot("");
      setEditingClaim(false);
      if (body.matchId && body.playerClaim) {
        const query = new URLSearchParams({ riot: body.playerClaim.riot, puuid: body.playerClaim.puuid });
        if (body.playerClaim.region) query.set("region", body.playerClaim.region);
        router.replace(`/match/${body.matchId}?${query.toString()}`);
      }
    } catch (claimError) {
      setError(claimError instanceof Error ? claimError.message : "Carried could not connect that Riot ID.");
    } finally {
      setClaiming(false);
    }
  }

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
  const matchHref = effectiveMatchId && job?.playerClaim
    ? `/match/${effectiveMatchId}?${new URLSearchParams({
        riot: job.playerClaim.riot,
        puuid: job.playerClaim.puuid,
        ...(job.playerClaim.region ? { region: job.playerClaim.region } : {}),
      }).toString()}`
    : null;
  const profileHref = job?.playerClaim
    ? `/profile/${encodeURIComponent(job.playerClaim.puuid)}?${new URLSearchParams({ search: "1", riot: job.playerClaim.riot, ...(job.playerClaim.region ? { region: job.playerClaim.region } : {}) }).toString()}`
    : null;

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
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
            <EvidenceStep done={Boolean(job?.playerClaim)} active={!job?.playerClaim} title="Riot ID connected" detail="Henrik supplies scoreboard, round, rank, combat and match facts that do not require replay extraction." />
            <EvidenceStep done={Boolean(job?.matchId)} active={Boolean(job && !job.matchId && !failed)} title="Replay matched" detail="The worker verifies the actual match ID before attaching replay-only evidence." />
            <EvidenceStep done={job?.state === "ready"} active={Boolean(job && ["parsing", "normalizing", "analyzing", "reconciling"].includes(job.state))} title="Metrics and 2D timeline" detail="Every registered metric reports exact, derived, proxy, or unavailable with evidence and coverage." />
          </div>

          {job?.error && <p className="mt-5 flex items-start gap-2 text-sm leading-6 text-rose-300"><CircleAlert className="mt-1 size-4 shrink-0" />{job.error}</p>}
          {error && <p role="alert" className="mt-5 text-sm text-rose-300">{error}</p>}
          <div className="mt-6 flex flex-wrap gap-3">
            {matchHref && <Link href={matchHref} className="inline-flex min-h-10 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Open match report</Link>}
            {profileHref && !matchHref && <Link href={profileHref} className="inline-flex min-h-10 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground">Open recent matches</Link>}
            <Button variant="outline" onClick={() => void load().catch((loadError) => setError(loadError instanceof Error ? loadError.message : "Refresh failed."))}><RefreshCw /> Refresh</Button>
          </div>
        </CardContent>
      </Card>

      <Card className="ring-0">
        <CardContent className="p-5 sm:p-6">
          {job?.playerClaim && !editingClaim ? (
            <div>
              <div className="flex items-center gap-2 text-emerald-300"><CheckCircle2 className="size-5" /><h2 className="font-semibold">Match player connected</h2></div>
              <p className="mt-3 text-lg font-semibold">{job.playerClaim.riot}</p>
              <p className="mt-1 text-sm text-muted-foreground">Region detected automatically: {job.playerClaim.region?.toUpperCase() || "pending"}</p>
              <p className="mt-4 text-sm leading-6 text-muted-foreground">You can replace this claim if you entered the wrong player.</p>
              <Button variant="link" className="mt-2 px-0 text-sky-300" onClick={() => { setRiot(job.playerClaim?.riot || ""); setEditingClaim(true); }}>Change Riot ID</Button>
            </div>
          ) : (
            <form onSubmit={addRiotId}>
              <div className="flex items-center gap-2"><UserRound className="size-5 text-sky-300" /><h2 className="font-semibold">Who played this match?</h2></div>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">Enter any player from the match. Region is detected automatically.</p>
              <Label htmlFor="replay-riot-id" className="mt-5 text-xs uppercase tracking-[0.08em] text-muted-foreground">Riot ID</Label>
              <Input id="replay-riot-id" className="mt-2 h-11" value={riot} onChange={(event) => setRiot(event.target.value)} placeholder="Name#Tag" autoComplete="username" />
              <Button className="mt-3 w-full" type="submit" disabled={claiming}>{claiming ? <><Loader2 className="animate-spin" /> Connecting…</> : <><Database /> Add Match API data</>}</Button>
            </form>
          )}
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
