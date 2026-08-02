"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Clock3, Database, RefreshCw, Server, ShieldCheck } from "lucide-react";
import type { AnalysisJobStatus, AnalysisResult } from "@/lib/types";
import ProfileResults from "@/components/ProfileResults";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress";

type Props = {
  puuid: string;
  riot: string;
  region: string;
  cachedResult?: AnalysisResult;
  cacheUpdatedAt?: number | null;
  initialStatus?: AnalysisJobStatus | null;
  /** Search starts a new profile scan; a bare permalink never does. */
  autoStart?: boolean;
};

function savedAtLabel(timestamp?: number | null) {
  if (!timestamp) return "Last updated: not recorded";
  return `Last updated: ${new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "medium",
  }).format(new Date(timestamp))}`;
}

export default function ProfileAnalysis({
  puuid,
  riot,
  region,
  cachedResult,
  cacheUpdatedAt,
  initialStatus,
  autoStart = false,
}: Props) {
  const router = useRouter();
  const autoStarted = useRef(false);
  const [status, setStatus] = useState<AnalysisJobStatus | null>(initialStatus ?? null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const [confirmRefresh, setConfirmRefresh] = useState(false);

  const enqueue = useCallback(async () => {
    setStarting(true);
    setError("");
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ puuid, riot, region }),
      });
      const payload = await response.json();
      if (!response.ok || payload.error) throw new Error(payload.error || "Could not add this scan to the queue.");
      setStatus({ job: payload, position: 1, ahead: 0 });
      setConfirmRefresh(false);
    } catch (queueError) {
      setError(queueError instanceof Error ? queueError.message : "Could not add this scan to the queue.");
    } finally {
      setStarting(false);
    }
  }, [puuid, region, riot]);

  useEffect(() => {
    if (!autoStart || autoStarted.current || status || cachedResult) return;
    autoStarted.current = true;
    void enqueue();
  }, [autoStart, cachedResult, enqueue, status]);

  useEffect(() => {
    const id = status?.job.id;
    if (!id || status.job.state === "completed" || status.job.state === "failed") return;
    let active = true;
    const poll = async () => {
      try {
        const response = await fetch(`/api/analyze/${encodeURIComponent(id)}`, { cache: "no-store" });
        const next = await response.json();
        if (!response.ok || next.error) throw new Error(next.error || "Could not read scan status.");
        if (!active) return;
        setStatus(next);
        if (next.job.state === "completed") {
          router.replace(`/profile/${encodeURIComponent(puuid)}`);
          router.refresh();
        }
      } catch (pollError) {
        if (active) setError(pollError instanceof Error ? pollError.message : "Could not read scan status.");
      }
    };
    void poll();
    const timer = window.setInterval(poll, 1200);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [puuid, router, status?.job.id, status?.job.state]);

  const job = status?.job;
  const running = job?.state === "running";
  const queued = job?.state === "queued";
  const failed = job?.state === "failed";
  const progress = job?.progress;
  const pct = progress?.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <section className="mt-5 space-y-5">
      {(queued || running || failed) && job && (
        <Card className="overflow-hidden border-sky-300/25 bg-sky-300/[0.045] py-0">
          <CardContent className="p-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex gap-3">
                <div className="mt-0.5 grid size-10 shrink-0 place-items-center border border-sky-300/35 bg-sky-300/10 text-sky-200">
                  {running ? <Server className="size-5" /> : <Clock3 className="size-5" />}
                </div>
                <div>
                  <p className="text-xs font-semibold tracking-[0.16em] text-sky-200 uppercase">Server scan</p>
                  <h1 className="mt-1 text-xl font-semibold text-foreground">
                    {running ? "Your scan is running" : failed ? "This scan stopped" : status.ahead ? `${status.ahead} scan${status.ahead === 1 ? "" : "s"} ahead of you` : "You are next in line"}
                  </h1>
                  <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted-foreground">
                    {failed
                      ? job.error || "No data was replaced. You can try again when the API is available."
                      : "This work is owned by the server. You can close this tab; the permanent profile updates when it finishes."}
                  </p>
                </div>
              </div>
              <span className="tabular-data shrink-0 border border-sky-300/25 bg-black/20 px-2.5 py-1 text-xs text-sky-100">
                {running ? "IN PROGRESS" : failed ? "STOPPED" : `QUEUE #${status.position}`}
              </span>
            </div>
            {!failed && progress && (
              <Progress value={pct} className="mt-5 gap-2 [&_[data-slot=progress-indicator]]:bg-sky-300 [&_[data-slot=progress-track]]:h-2">
                <ProgressLabel>{progress.msg}</ProgressLabel>
                {progress.total > 0 && <ProgressValue />}
              </Progress>
            )}
            {failed && <Button className="mt-5" onClick={() => void enqueue()} disabled={starting}><RefreshCw /> Try again</Button>}
          </CardContent>
        </Card>
      )}

      {error && <Alert variant="destructive" className="p-5"><AlertTitle>Scan queue unavailable</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}

      {cachedResult ? (
        <>
          <div className="flex min-h-[70px] flex-col gap-3 rounded-xl border border-white/20 bg-black/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <Database className="size-4 text-white/70" />
              <p className="text-sm text-white/80"><span className="font-semibold text-white">Cached profile</span> · {savedAtLabel(cacheUpdatedAt)}</p>
            </div>
            <Button variant="ghost" size="sm" className="bg-transparent hover:bg-transparent hover:text-white" onClick={() => setConfirmRefresh(true)} disabled={!!job && !failed}><RefreshCw /> Re-analyze</Button>
          </div>
          <ProfileResults result={cachedResult} />
        </>
      ) : !job && (
        <Card className="border-emerald-300/20 bg-emerald-300/[0.035] py-0">
          <CardContent className="p-6">
            <div className="flex gap-3">
              <ShieldCheck className="mt-0.5 size-5 text-emerald-300" />
              <div>
                <p className="text-xs font-semibold tracking-[0.16em] text-emerald-200 uppercase">Permanent profile</p>
                <h1 className="mt-1 text-xl font-semibold">No saved scan yet</h1>
                <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">Start a server-side scan for {riot}. It will continue and save here even if you leave the page.</p>
                <Button className="mt-5" onClick={() => void enqueue()} disabled={starting}><Server /> {starting ? "Joining queue…" : "Start server scan"}</Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <Dialog open={confirmRefresh} onOpenChange={setConfirmRefresh}>
        <DialogContent className="max-w-md" aria-busy={starting}>
          <DialogHeader>
            <DialogTitle className="pr-10 text-2xl">Re-analyze {riot}?</DialogTitle>
            <DialogDescription>
              This places a new scan in the server queue and may take a while. Your current saved profile remains visible until the replacement is complete.
            </DialogDescription>
          </DialogHeader>
          {error && (
            <Alert variant="destructive">
              <AlertTitle>Could not join the scan queue</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button variant="ghost" className="w-full sm:w-auto" onClick={() => setConfirmRefresh(false)}>Keep current scan</Button>
            <Button className="w-full sm:w-auto" onClick={() => void enqueue()} disabled={starting}><RefreshCw /> {starting ? "Joining queue…" : "Re-analyze"}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
