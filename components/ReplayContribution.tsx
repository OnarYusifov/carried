"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, ChevronDown, FileUp, FolderUp, Info, Loader2, UploadCloud } from "lucide-react";
import type { ReplayJobDto } from "@/lib/replay/contracts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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

const replayApiErrorMessages: Partial<Record<string, string>> = {
  authentication_required: "Sign in and try the upload again.",
  batch_not_found: "Carried couldn’t find this upload. Select the replays and try again.",
  contribution_unavailable: "Replay uploads are unavailable right now. Try again later.",
  contributor_blocked: "Carried can’t accept uploads from this account or browser.",
  daily_bytes_reached: "You’ve reached today’s replay upload limit. Try again tomorrow.",
  daily_quota_reached: "You’ve reached today’s replay upload limit. Try again tomorrow.",
  invalid_replay_filename: "Choose a replay file whose name ends in .vrf.",
  job_not_found: "Carried couldn’t find this replay status. Refresh the page and try again.",
  permission_denied: "This account does not have permission to upload replays.",
  replay_too_large: "This replay is larger than the upload limit. Choose a smaller .vrf file.",
  storage_unavailable: "Replay uploads are unavailable right now. Try again later.",
  upload_already_completed: "This replay has already been uploaded. Refresh the page to see its status.",
  upload_endpoint_unavailable: "Replay uploads are unavailable right now. Try again later.",
  upload_not_active: "This upload is no longer active. Select the replay and try again.",
  upload_not_found: "Carried couldn’t find this upload. Select the replay and try again.",
  upload_size_mismatch: "The uploaded file was incomplete. Select the replay and try again.",
};

function apiFailureMessage(body: ApiFailure, status: number): string {
  const knownMessage = body.code ? replayApiErrorMessages[body.code] : undefined;
  if (knownMessage) return knownMessage;
  if (status >= 500) return "Carried couldn’t complete the upload right now. Try again later.";
  return body.error || "Carried couldn’t complete that request. Try again.";
}

async function apiJson<T>(input: RequestInfo | URL, init?: RequestInit): Promise<T> {
  const response = await fetch(input, init);
  const body = await response.json().catch(() => ({})) as T & ApiFailure;
  if (!response.ok) {
    throw new Error(apiFailureMessage(body, response.status));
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
      throw new Error("Carried couldn’t reach private replay storage. Check your connection and try again.");
    }
    if (!response.ok) throw new Error("The replay upload was interrupted. Try the upload again.");
    const eTag = response.headers.get("etag");
    if (!eTag) throw new Error("The replay reached storage, but Carried couldn’t confirm it. Try again later.");
    completedParts.push({ partNumber: part.partNumber, eTag });
    input.onProgress(Math.round(((index + 1) / grant.parts.length) * 88));
  }

  const queued = await apiJson<{ jobId: string }>(`/api/replays/uploads/${grant.id}/complete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ priority: "fresh", parts: completedParts }),
  });
  input.onProgress(100);
  return apiJson<ReplayJobDto>(`/api/replay-jobs/${queued.jobId}`, { cache: "no-store" });
}

export function MatchReplayDialog({ matchId, playerClaim }: { matchId: string; playerClaim?: { puuid: string; riot: string } }) {
  const router = useRouter();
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
      const queuedJob = await uploadFile({ file, expectedMatchId: matchId, playerClaim, onProgress: setProgress });
      setJob(queuedJob);
      setProgress(100);
      router.push(`/replays/${queuedJob.id}`);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Replay upload failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary" size="sm"><UploadCloud aria-hidden="true" className="size-3.5" /> Add replay data</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add replay data for this match</DialogTitle>
          <DialogDescription>
            Choose any `.vrf` replay you have. This match is kept as context; if the file belongs elsewhere, later identity extraction will move it without discarding it.
          </DialogDescription>
        </DialogHeader>
        <label className="flex min-h-32 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-white/15 bg-black/15 px-5 text-center hover:border-sky-400/45">
          <FileUp aria-hidden="true" className="mb-3 size-6 text-sky-300" />
          <span className="text-sm font-semibold">{file ? file.name : "Choose a VALORANT replay"}</span>
          <span className="mt-1 text-xs text-muted-foreground">Compact raw `.vrf` source file</span>
          <input className="sr-only" type="file" accept=".vrf" onChange={(event) => setFile(event.target.files?.[0] || null)} />
        </label>
        {(busy || progress > 0) && <Progress className="mt-4" value={progress} aria-label={`Replay upload ${progress}%`} />}
        {error && <p role="alert" className="mt-3 text-sm text-rose-300">{error}</p>}
        {job && <RoutingResult job={job} />}
        <Button className="mt-5 w-full" onClick={submit} disabled={!file || busy}>
          {busy ? <><Loader2 aria-hidden="true" className="size-4 animate-spin" /> Safely retaining replay…</> : "Upload replay"}
        </Button>
        <p className="mt-3 text-center text-xs leading-5 text-muted-foreground">
          We retain first. Match identity and detailed extraction happen later, when that stage is ready.
        </p>
      </DialogContent>
    </Dialog>
  );
}

export function BulkContributionPanel() {
  const router = useRouter();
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

  useEffect(() => {
    const active = jobs.some((job) => !["ingested", "ready", "failed", "unsupported", "quarantined", "expired"].includes(job.state));
    if (!active) return;
    const timer = window.setInterval(() => void refresh().catch(() => {}), 4_000);
    return () => window.clearInterval(timer);
  }, [jobs, refresh]);

  function select(next: FileList | null) {
    const valid = Array.from(next || []).filter((file) => file.name.toLowerCase().endsWith(".vrf"));
    setFiles(valid);
    setError(valid.length ? "" : "No .vrf replay files were found. Choose a .vrf file or select another folder.");
  }

  async function contribute() {
    if (!files.length || busy) return;
    setBusy(true);
    setError("");
    const queuedJobs: ReplayJobDto[] = [];
    try {
      const batch = await apiJson<{ id: string }>("/api/replay-batches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label: `Public contribution · ${new Date().toISOString()}` }),
      });
      for (let index = 0; index < files.length; index++) {
        const file = files[index];
        setCurrent(file.name);
        queuedJobs.push(await uploadFile({
          file,
          batchId: batch.id,
          onProgress: (fileProgress) => setProgress(Math.round(((index + fileProgress / 100) / files.length) * 100)),
        }));
      }
      await refresh();
      setFiles([]);
      setCurrent("");
      setProgress(100);
      if (queuedJobs.length === 1) router.push(`/replays/${queuedJobs[0].id}`);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Carried couldn’t upload these replays. Try again.");
      await refresh().catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-10 md:space-y-12">
      <section aria-labelledby="contribution-upload-title" className="rounded-xl bg-card p-5 ring-1 ring-foreground/10 sm:p-7">
        <div className="max-w-2xl">
          <h2 id="contribution-upload-title" className="text-xl font-semibold leading-7 tracking-[-0.01em]">Upload replays</h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-6 text-muted-foreground">Choose individual .vrf files or select a folder. Files with other extensions are ignored.</p>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 sm:gap-4">
            <label className="flex min-h-24 cursor-pointer items-center gap-3 rounded-lg border border-dashed border-border/70 bg-background/45 p-4 transition-[background-color,border-color,box-shadow] duration-150 hover:border-sky-400/50 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 active:bg-accent/30 sm:min-h-28 sm:p-5">
              <FileUp aria-hidden="true" className="size-5 shrink-0 text-sky-300" />
              <span className="min-w-0">
                <span className="block text-sm font-semibold leading-5">Choose replay files</span>
                <span className="mt-1 block text-xs leading-4 text-muted-foreground">Select one or more .vrf files</span>
              </span>
              <input className="sr-only" type="file" accept=".vrf" multiple onChange={(event) => select(event.target.files)} />
            </label>
            <label className="flex min-h-24 cursor-pointer items-center gap-3 rounded-lg border border-dashed border-border/70 bg-background/45 p-4 transition-[background-color,border-color,box-shadow] duration-150 hover:border-sky-400/50 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 active:bg-accent/30 sm:min-h-28 sm:p-5">
              <FolderUp aria-hidden="true" className="size-5 shrink-0 text-sky-300" />
              <span className="min-w-0">
                <span className="block text-sm font-semibold leading-5">Choose a folder</span>
                <span className="mt-1 block text-xs leading-4 text-muted-foreground">Find .vrf files inside one folder</span>
              </span>
              <input ref={folderRef} className="sr-only" type="file" multiple onChange={(event) => select(event.target.files)} />
            </label>
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:mt-5 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <Badge variant={files.length ? "secondary" : "muted"}>{files.length ? `${files.length} replay${files.length === 1 ? "" : "s"} selected` : "Select replays to continue"}</Badge>
            {files.slice(0, 3).map((file) => <span key={`${file.name}-${file.size}`} className="max-w-52 truncate text-xs text-muted-foreground lg:max-w-64">{file.name}</span>)}
            {files.length > 3 && <span className="text-xs text-muted-foreground">+{files.length - 3} more</span>}
          </div>
          <Button className="w-full md:w-auto" size="lg" disabled={!files.length || busy} onClick={contribute}>
            {busy ? <><Loader2 aria-hidden="true" className="size-4 animate-spin" /> Uploading replays…</> : <><UploadCloud aria-hidden="true" className="size-4" /> Upload selected replays</>}
          </Button>
        </div>

        {(busy || progress > 0) && (
          <div className="mt-4 space-y-2">
            <div className="flex min-w-0 justify-between gap-3 text-xs text-muted-foreground"><span aria-live="polite" className="min-w-0 truncate">{current ? `Uploading ${current}` : "Uploads queued — add a Riot ID to each replay below"}</span><span className="shrink-0 tabular-data">{progress}%</span></div>
            <Progress value={progress} aria-label={`Replay upload ${progress}%`} />
          </div>
        )}
        {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}

        <details className="group mt-6 border-t border-border/50 pt-5 text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md font-medium text-foreground/80 outline-none marker:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/50">
            <Info aria-hidden="true" className="size-4 text-sky-300" /> What happens after upload
            <ChevronDown aria-hidden="true" className="ml-auto size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-180" />
          </summary>
          <ul className="mt-4 max-w-2xl space-y-2 pl-6 text-sm leading-6 text-muted-foreground">
            <li>Carried stores each replay privately and records how it was submitted.</li>
            <li>Each replay gets a progress page. Add the Riot ID from that match so Carried can enrich it with trusted Match API facts immediately.</li>
            <li>Anonymous uploads stay linked to this browser. For abuse prevention, Carried stores a one-way network hash instead of your raw IP address.</li>
          </ul>
        </details>
      </section>

      {jobs.length > 0 && (
        <section aria-labelledby="recent-contributions-title">
          <h2 id="recent-contributions-title" className="text-lg font-semibold">Recent contributions</h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">Only you can see this history. Anonymous contributions stay with this browser; signed-in contributions stay with your account.</p>
          <div className="mt-5 divide-y divide-border/40 border-y border-border/50">
            {jobs.map((job) => (
              <div key={job.id} className="content-visibility-auto flex flex-col gap-2 py-4 md:flex-row md:items-center md:gap-3">
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{job.originalFilename}</p><p className="text-xs text-muted-foreground">{new Date(job.createdAt).toLocaleString()}</p></div>
                <RoutingBadge job={job} />
                {job.matchId && <code className="max-w-56 truncate text-xs text-muted-foreground">{job.matchId}</code>}
                <Link href={`/replays/${job.id}`} className="inline-flex min-h-11 items-center text-sm font-semibold text-sky-300 hover:text-sky-200">
                  {job.playerClaim ? "View progress" : "Add Riot ID"}
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function RoutingBadge({ job }: { job: ReplayJobDto }) {
  if (job.state === "failed") return <Badge variant="danger">Processing failed</Badge>;
  if (job.state === "unsupported") return <Badge variant="danger">Replay not supported</Badge>;
  if (job.state === "quarantined") return <Badge variant="danger">Held for review</Badge>;
  if (job.state === "expired") return <Badge variant="danger">Upload expired</Badge>;
  if (job.routingStatus === "redirected") return <Badge variant="warning">Matched to another match</Badge>;
  if (["matched", "organized"].includes(job.routingStatus)) return <Badge variant="success">Match verified</Badge>;
  if (job.routingStatus === "unassigned") return <Badge variant="success">Saved · match not verified</Badge>;

  const activeLabel: Partial<Record<ReplayJobDto["state"], string>> = {
    uploading: "Starting upload",
    validating: "Checking replay",
    queued: "Waiting to process",
    parsing: "Reading replay",
    normalizing: "Preparing match data",
    analyzing: "Preparing analysis",
    reconciling: "Verifying match",
    ingested: "Verification pending",
    ready: "Verification pending",
  };
  return <Badge variant="muted">{activeLabel[job.state] || "Processing replay"}</Badge>;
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
          ? <Info aria-hidden="true" className={`size-4 ${failed ? "text-rose-300" : "text-amber-300"}`} />
          : <CheckCircle2 aria-hidden="true" className="size-4 text-emerald-300" />}
        {title}
      </p>
      {redirected && job.matchId && <p className="mt-2 break-all text-xs text-muted-foreground">Actual Match ID: {job.matchId}</p>}
      {failed && job.error && <p className="mt-2 text-xs leading-5 text-muted-foreground">{job.error}</p>}
    </div>
  );
}
