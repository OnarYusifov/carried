"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Database, FileUp, FolderUp, Info, Loader2, UploadCloud } from "lucide-react";
import type { ReplayJobDto } from "@/lib/replay/contracts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";

type UploadGrant = {
  id: string;
  partSizeBytes: number;
  parts: Array<{ partNumber: number; url: string }>;
};

type ApiFailure = { error?: string; code?: string };

async function apiJson<T>(input: RequestInfo | URL, init?: RequestInit): Promise<T> {
  const response = await fetch(input, init);
  const body = await response.json().catch(() => ({})) as T & ApiFailure;
  if (!response.ok) {
    const route = typeof input === "string" ? input.split("?")[0] : "replay API";
    throw new Error(body.error || `The replay service returned HTTP ${response.status} at ${route}.`);
  }
  return body;
}

async function uploadFile(input: {
  file: File;
  batchId?: string;
  expectedMatchId?: string;
  playerClaim?: { puuid: string; riot: string };
  onProgress: (value: number) => void;
}): Promise<ReplayJobDto> {
  const grant = await apiJson<UploadGrant>("/api/replays/uploads", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      filename: input.file.name,
      sizeBytes: input.file.size,
      batchId: input.batchId,
      expectedMatchId: input.expectedMatchId,
      contributionSource: input.expectedMatchId ? "exact-match" : "bulk",
      ...(input.playerClaim ? {
        playerPuuid: input.playerClaim.puuid,
        playerGameName: input.playerClaim.riot.split("#")[0],
        playerTagLine: input.playerClaim.riot.split("#").slice(1).join("#"),
      } : {}),
    }),
  });

  const completedParts: Array<{ partNumber: number; eTag: string }> = [];
  for (let index = 0; index < grant.parts.length; index++) {
    const part = grant.parts[index];
    const start = index * grant.partSizeBytes;
    let response: Response;
    try {
      response = await fetch(part.url, {
        method: "PUT",
        body: input.file.slice(start, Math.min(start + grant.partSizeBytes, input.file.size)),
      });
    } catch {
      throw new Error("Could not reach the replay storage upload domain.");
    }
    if (!response.ok) throw new Error(`Upload stopped at part ${part.partNumber}.`);
    const eTag = response.headers.get("etag");
    if (!eTag) throw new Error("Object storage must expose the ETag response header to carried.trayb.az.");
    completedParts.push({ partNumber: part.partNumber, eTag });
    input.onProgress(Math.round(((index + 1) / grant.parts.length) * 88));
  }

  const queued = await apiJson<{ jobId: string }>(`/api/replays/uploads/${grant.id}/complete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ priority: "fresh", parts: completedParts }),
  });
  input.onProgress(92);

  for (let attempt = 0; attempt < 240; attempt++) {
    const job = await apiJson<ReplayJobDto>(`/api/replay-jobs/${queued.jobId}`, { cache: "no-store" });
    input.onProgress(Math.max(92, Math.round(job.progress * 100)));
    if (["ingested", "ready", "failed", "unsupported", "quarantined", "expired"].includes(job.state)) {
      return job;
    }
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  throw new Error("The replay is safely queued, but routing is taking longer than expected.");
}

export function MatchReplayDialog({ matchId, playerClaim }: { matchId: string; playerClaim?: { puuid: string; riot: string } }) {
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState(0);
  const [job, setJob] = useState<ReplayJobDto | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    setJob(null);
    setProgress(1);
    try {
      setJob(await uploadFile({ file, expectedMatchId: matchId, playerClaim, onProgress: setProgress }));
      setProgress(100);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Replay upload failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm"><UploadCloud className="size-3.5" /> Add replay data</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add replay data for this match</DialogTitle>
          <DialogDescription>
            Choose any `.vrf` replay you have. This match is kept as context; if the file belongs elsewhere, later identity extraction will move it without discarding it.
          </DialogDescription>
        </DialogHeader>
        <label className="flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-white/15 bg-black/15 px-5 text-center hover:border-sky-400/45">
          <FileUp className="mb-3 size-6 text-sky-300" />
          <span className="text-sm font-semibold">{file ? file.name : "Choose a VALORANT replay"}</span>
          <span className="mt-1 text-xs text-white/40">Compact raw `.vrf` source file</span>
          <input className="sr-only" type="file" accept=".vrf" onChange={(event) => setFile(event.target.files?.[0] || null)} />
        </label>
        {(busy || progress > 0) && <Progress className="mt-4" value={progress} aria-label={`Replay upload ${progress}%`} />}
        {error && <p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
        {job && <RoutingResult job={job} />}
        <Button className="mt-5 w-full" onClick={submit} disabled={!file || busy}>
          {busy ? <><Loader2 className="size-4 animate-spin" /> Safely retaining replay…</> : "Upload replay"}
        </Button>
        <p className="mt-3 text-center text-xs leading-5 text-white/35">
          We retain first. Match identity and detailed extraction happen later, when that stage is ready.
        </p>
      </DialogContent>
    </Dialog>
  );
}

export function BulkContributionPanel() {
  const folderRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState(0);
  const [current, setCurrent] = useState("");
  const [jobs, setJobs] = useState<ReplayJobDto[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    folderRef.current?.setAttribute("webkitdirectory", "");
    folderRef.current?.setAttribute("directory", "");
  }, []);

  const refresh = useCallback(async () => {
    const response = await apiJson<{ jobs: ReplayJobDto[] }>("/api/replay-jobs", { cache: "no-store" });
    setJobs(response.jobs);
  }, []);

  useEffect(() => { void refresh().catch(() => {}); }, [refresh]);

  function select(next: FileList | null) {
    const valid = Array.from(next || []).filter((file) => file.name.toLowerCase().endsWith(".vrf"));
    setFiles(valid);
    setError(valid.length ? "" : "Choose one or more .vrf replay files.");
  }

  async function contribute() {
    if (!files.length || busy) return;
    setBusy(true);
    setError("");
    try {
      const batch = await apiJson<{ id: string }>("/api/replay-batches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: `Public contribution · ${new Date().toISOString()}` }),
      });
      for (let index = 0; index < files.length; index++) {
        const file = files[index];
        setCurrent(file.name);
        await uploadFile({
          file,
          batchId: batch.id,
          onProgress: (fileProgress) => setProgress(Math.round(((index + fileProgress / 100) / files.length) * 100)),
        });
        await refresh();
      }
      setFiles([]);
      setCurrent("");
      setProgress(100);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Contribution failed.");
      await refresh().catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(20rem,.75fr)]">
      <Card>
        <CardHeader>
          <CardTitle>Contribute replay files</CardTitle>
          <CardDescription>Select any replay files or a folder. No match selection is needed; files go directly to private raw storage.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-white/15 bg-black/15 p-5 text-center hover:border-sky-400/45">
              <FileUp className="mb-3 size-6 text-sky-300" />
              <span className="text-sm font-semibold">Choose replay files</span>
              <span className="mt-1 text-xs text-white/40">One or several `.vrf` files</span>
              <input className="sr-only" type="file" accept=".vrf" multiple onChange={(event) => select(event.target.files)} />
            </label>
            <label className="flex min-h-36 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-white/15 bg-black/15 p-5 text-center hover:border-sky-400/45">
              <FolderUp className="mb-3 size-6 text-emerald-300" />
              <span className="text-sm font-semibold">Choose a folder</span>
              <span className="mt-1 text-xs text-white/40">We find `.vrf` files inside</span>
              <input ref={folderRef} className="sr-only" type="file" multiple onChange={(event) => select(event.target.files)} />
            </label>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Badge variant={files.length ? "default" : "muted"}>{files.length} replay{files.length === 1 ? "" : "s"} selected</Badge>
            {files.slice(0, 3).map((file) => <span key={`${file.name}-${file.size}`} className="max-w-44 truncate text-xs text-white/45">{file.name}</span>)}
            {files.length > 3 && <span className="text-xs text-white/35">+{files.length - 3} more</span>}
          </div>

          {(busy || progress > 0) && (
            <div className="mt-5 space-y-2">
              <div className="flex justify-between text-xs text-white/45"><span>{current || "Complete"}</span><span>{progress}%</span></div>
              <Progress value={progress} aria-label={`Contribution ${progress}%`} />
            </div>
          )}
          {error && <p role="alert" className="mt-4 text-sm text-rose-300">{error}</p>}
          <Button className="mt-5" size="lg" disabled={!files.length || busy} onClick={contribute}>
            {busy ? <><Loader2 className="size-4 animate-spin" /> Uploading {current}</> : <><UploadCloud className="size-4" /> Contribute selected replays</>}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Database className="size-4 text-emerald-300" /> What happens next</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm leading-6 text-white/55">
          <p>Every file is retained with its checksum and source provenance. Known match context is recorded without expanding the replay.</p>
          <p>No averages, coaching verdicts, or win-probability claims are calculated in this foundation stage.</p>
          <div className="flex gap-2 rounded-lg border border-sky-400/15 bg-sky-400/[0.06] p-3 text-xs leading-5 text-sky-100/70">
            <Info className="mt-0.5 size-4 shrink-0 text-sky-300" /> Anonymous contributions use a private browser identifier and abuse-safe network hash; raw addresses are not stored.
          </div>
        </CardContent>
      </Card>

      {jobs.length > 0 && (
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle>Recent contributions</CardTitle><CardDescription>Status is private to this browser or signed-in account.</CardDescription></CardHeader>
          <CardContent className="space-y-2">
            {jobs.map((job) => (
              <div key={job.id} className="flex flex-col gap-2 rounded-lg border border-white/[0.07] bg-black/10 px-4 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{job.originalFilename}</p><p className="text-xs text-white/35">{new Date(job.createdAt).toLocaleString()}</p></div>
                <RoutingBadge job={job} />
                {job.matchId && <code className="max-w-56 truncate text-xs text-white/35">{job.matchId}</code>}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function RoutingBadge({ job }: { job: ReplayJobDto }) {
  if (["failed", "unsupported", "quarantined", "expired"].includes(job.state)) return <Badge variant="danger">Needs attention</Badge>;
  if (job.routingStatus === "redirected") return <Badge variant="warning">Routed elsewhere</Badge>;
  if (["matched", "organized"].includes(job.routingStatus)) return <Badge variant="success">Stored · context recorded</Badge>;
  if (job.routingStatus === "unassigned") return <Badge variant="success">Stored · identity later</Badge>;
  return <Badge variant="muted">{job.stage?.replaceAll("_", " ") || job.state}</Badge>;
}

function RoutingResult({ job }: { job: ReplayJobDto }) {
  const redirected = job.routingStatus === "redirected";
  const unresolved = job.routingStatus === "unassigned";
  const failed = ["failed", "unsupported", "quarantined", "expired"].includes(job.state);
  const tone = failed
    ? "border-rose-400/20 bg-rose-400/[0.06]"
    : redirected || unresolved
      ? "border-amber-400/20 bg-amber-400/[0.06]"
      : "border-emerald-400/20 bg-emerald-400/[0.06]";
  const title = failed
    ? "Replay stored, but routing needs attention"
    : redirected
      ? "Stored safely and routed to the correct match"
      : unresolved
        ? "Replay stored; identity extraction comes later"
        : "Replay stored with this match context";
  return (
    <div role={failed ? "alert" : "status"} className={`mt-4 rounded-lg border p-4 text-sm ${tone}`}>
      <p className="flex items-center gap-2 font-semibold">
        {failed || redirected || unresolved
          ? <Info className={`size-4 ${failed ? "text-rose-300" : "text-amber-300"}`} />
          : <CheckCircle2 className="size-4 text-emerald-300" />}
        {title}
      </p>
      {redirected && job.matchId && <p className="mt-2 break-all text-xs text-white/50">Actual Match ID: {job.matchId}</p>}
      {failed && job.error && <p className="mt-2 text-xs leading-5 text-white/50">{job.error}</p>}
    </div>
  );
}
