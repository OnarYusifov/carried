"use client";

import { useState } from "react";
import { Activity, CheckCircle2, CircleAlert, Database, FlaskConical, Gauge, ListChecks } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { ReplayLabSnapshot } from "@/lib/replay/admin-dashboard";
import { cn } from "@/lib/utils";

const tabs = ["Overview", "Jobs", "Matches", "Review queue", "Metrics", "Releases"] as const;
type LabTab = (typeof tabs)[number];

export default function ReplayLabDashboard({ snapshot, role }: { snapshot: ReplayLabSnapshot; role: "tester" | "reviewer" | "admin" }) {
  const [tab, setTab] = useState<LabTab>("Overview");
  const [message, setMessage] = useState("");
  const [openCases, setOpenCases] = useState(snapshot.reviewCases as Array<Record<string, unknown>>);
  const releases = snapshot.releases as Array<Record<string, unknown>>;

  async function updateRelease(domain: string, state: "beta" | "staging" | "approved" | "disabled") {
    setMessage("");
    const response = await fetch("/api/admin/replay-domains", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ domain, releaseVersion: "0.1.0", state, automatedGateReport: { source: "replay-lab" } }),
    });
    const body = await response.json().catch(() => ({})) as { error?: string };
    setMessage(response.ok ? `${domain} moved to ${state}. Refresh to see the recorded release.` : body.error || "Release update failed.");
  }

  async function resolveCase(id: string, state: "in-review" | "resolved" | "rejected", resolution: string) {
    setMessage("");
    const response = await fetch(`/api/admin/replay-review-cases/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state, resolution }),
    });
    const body = await response.json().catch(() => ({})) as { error?: string };
    if (!response.ok) { setMessage(body.error || "Review update failed."); return false; }
    setOpenCases((items) => items.map((item) => String(item.id) === id ? { ...item, state, resolution } : item));
    setMessage(`Review case moved to ${state}.`);
    return true;
  }

  return (
    <div>
      <nav aria-label="Replay lab sections" className="overflow-x-auto border-y border-border/50 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex min-w-max">
          {tabs.map((item) => <button key={item} type="button" onClick={() => setTab(item)} className={cn("relative min-h-12 px-4 text-sm font-medium text-muted-foreground hover:text-foreground", tab === item && "text-foreground after:absolute after:inset-x-3 after:bottom-0 after:h-px after:bg-amber-300")}>{item}</button>)}
        </div>
      </nav>

      {tab === "Overview" && (
        <div className="mt-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
            <Summary icon={<Database />} label="Jobs" value={snapshot.summary.jobs} />
            <Summary icon={<Activity />} label="Active" value={snapshot.summary.active} tone="sky" />
            <Summary icon={<CheckCircle2 />} label="Ready" value={snapshot.summary.ready} tone="green" />
            <Summary icon={<CircleAlert />} label="Review" value={snapshot.summary.needsReview} tone="amber" />
            <Summary icon={<ListChecks />} label="Reports" value={snapshot.summary.reports} />
            <Summary icon={<Gauge />} label="Matches" value={snapshot.summary.matches} />
          </div>
          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            <LabSection title="Current jobs" subtitle="Newest extraction and intake work"><JobRows jobs={snapshot.jobs.slice(0, 8)} /></LabSection>
            <LabSection title="Release blockers" subtitle="Human attention before broader claims"><ReviewRows cases={openCases.slice(0, 8)} /></LabSection>
          </div>
        </div>
      )}

      {tab === "Jobs" && <div className="mt-6"><LabSection title="Extraction jobs" subtitle="Progress, stage, route and source identity"><JobRows jobs={snapshot.jobs} /></LabSection></div>}
      {tab === "Matches" && <div className="mt-6"><LabSection title="Analyzed matches" subtitle="Schema, patch, result coverage and report quality"><MatchRows matches={snapshot.matches} /></LabSection></div>}
      {tab === "Review queue" && <div className="mt-6"><LabSection title="Human review queue" subtitle="Release-blocking and sampled evidence">{message && <p role="status" className="mb-4 text-sm text-amber-200">{message}</p>}<ReviewQueue cases={openCases} onResolve={resolveCase} /></LabSection></div>}
      {tab === "Metrics" && (
        <div className="mt-6"><LabSection title={`${snapshot.metrics.length} registered metrics`} subtitle="Every public slot has a definition, gate, eligibility and exclusion policy">
          <div className="divide-y divide-border/35">{snapshot.metrics.map((metric) => <div key={metric.id} className="grid gap-2 py-4 md:grid-cols-[16rem_7rem_minmax(0,1fr)_9rem]"><code className="truncate text-xs text-sky-300">{metric.id}</code><span className="text-xs font-semibold uppercase text-muted-foreground">{metric.domain}</span><p className="text-xs leading-5 text-muted-foreground">{metric.definition}</p><Badge variant="muted">gate: {metric.releaseGate}</Badge></div>)}</div>
        </LabSection></div>
      )}
      {tab === "Releases" && (
        <div className="mt-6"><LabSection title="Domain releases" subtitle="Beta is public but explicitly provisional; approved remains the audited state">
          {message && <p role="status" className="mb-4 text-sm text-amber-200">{message}</p>}
          <div className="divide-y divide-border/35">{["match","combat","aim","movement","duels","round-impact","economy","abilities","spatial","coaching"].map((domain) => {
            const release = releases.find((item) => item.domain === domain);
            return <div key={domain} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center"><div className="min-w-0 flex-1"><p className="font-semibold">{domain}</p><p className="mt-1 text-xs text-muted-foreground">{String(release?.release_version || "0.1.0")} · {String(release?.state || "draft")}</p></div><Badge variant={release?.state === "approved" ? "success" : release?.state === "beta" ? "warning" : "muted"}>{String(release?.state || "draft")}</Badge>{role === "admin" && <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => void updateRelease(domain, "beta")}>Beta</Button><Button size="sm" variant="outline" onClick={() => void updateRelease(domain, "approved")}>Approve</Button></div>}</div>;
          })}</div>
        </LabSection></div>
      )}
    </div>
  );
}

function Summary({ icon, label, value, tone = "plain" }: { icon: React.ReactNode; label: string; value: number; tone?: "plain" | "sky" | "green" | "amber" }) {
  return <Card className="ring-0"><CardContent className="p-4"><span className={cn("[&_svg]:size-4", tone === "sky" && "text-sky-300", tone === "green" && "text-emerald-300", tone === "amber" && "text-amber-300")}>{icon}</span><p className="mt-5 text-3xl font-normal tabular-nums">{value}</p><p className="mt-1 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">{label}</p></CardContent></Card>;
}

function LabSection({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return <section className="rounded-xl border border-border/40 bg-card p-5 sm:p-6"><h2 className="text-xl font-normal tracking-[-0.02em]">{title}</h2><p className="mt-1 text-sm leading-6 text-muted-foreground">{subtitle}</p><div className="mt-5">{children}</div></section>;
}

function JobRows({ jobs }: { jobs: Array<Record<string, unknown>> }) {
  return <div className="divide-y divide-border/35">{jobs.length ? jobs.map((job) => <div key={String(job.id)} className="grid gap-2 py-3 text-xs sm:grid-cols-[minmax(0,1fr)_7rem_6rem]"><div className="min-w-0"><p className="truncate text-sm font-semibold">{String(job.original_filename)}</p><p className="mt-1 truncate text-muted-foreground">{String(job.stage || "waiting")} · {String(job.game_name || "No Riot ID")}{job.tag_line ? `#${String(job.tag_line)}` : ""}</p></div><Badge variant={job.state === "ready" ? "success" : ["failed","unsupported","quarantined"].includes(String(job.state)) ? "danger" : "muted"}>{String(job.state)}</Badge><span className="text-right tabular-nums text-muted-foreground">{Math.round(Number(job.progress || 0) * 100)}%</span></div>) : <Empty />}</div>;
}

function MatchRows({ matches }: { matches: Array<Record<string, unknown>> }) {
  return <div className="divide-y divide-border/35">{matches.length ? matches.map((match) => <div key={String(match.id)} className="grid gap-2 py-4 text-xs md:grid-cols-[minmax(0,1fr)_8rem_8rem_9rem]"><code className="truncate text-sky-300">{String(match.match_id)}</code><Badge variant={match.quality_status === "complete" ? "success" : "warning"}>{String(match.quality_status)}</Badge><span className="text-muted-foreground">{String(match.metric_results)} results</span><span className="text-muted-foreground">{String(match.unavailable_results)} unavailable</span></div>) : <Empty />}</div>;
}

function ReviewRows({ cases }: { cases: Array<Record<string, unknown>> }) {
  return <div className="divide-y divide-border/35">{cases.length ? cases.map((item) => <div key={String(item.id)} className="grid gap-2 py-4 text-xs md:grid-cols-[8rem_minmax(0,1fr)_8rem]"><Badge variant={item.severity === "release-blocking" ? "danger" : item.severity === "warning" ? "warning" : "muted"}>{String(item.severity)}</Badge><div><p className="text-sm font-semibold">{String(item.summary)}</p><p className="mt-1 text-muted-foreground">{String(item.category)}{item.metric_id ? ` · ${String(item.metric_id)}` : ""}</p></div><span className="text-right text-muted-foreground">{String(item.state)}</span></div>) : <Empty />}</div>;
}

function ReviewQueue({ cases, onResolve }: { cases: Array<Record<string, unknown>>; onResolve: (id: string, state: "in-review" | "resolved" | "rejected", resolution: string) => Promise<boolean> }) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  if (!cases.length) return <Empty />;
  return <div className="divide-y divide-border/35">{cases.map((item) => {
    const id = String(item.id);
    const note = notes[id] || String(item.resolution || "");
    return <article key={id} className="py-5">
      <div className="flex flex-wrap items-start gap-3"><Badge variant={item.severity === "release-blocking" ? "danger" : item.severity === "warning" ? "warning" : "muted"}>{String(item.severity)}</Badge><div className="min-w-0 flex-1"><h3 className="font-semibold">{String(item.summary)}</h3><p className="mt-1 text-xs text-muted-foreground">{String(item.category)}{item.metric_id ? ` · ${String(item.metric_id)}` : ""} · {String(item.state)}</p></div></div>
      <label className="mt-4 block text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground" htmlFor={`review-${id}`}>Reviewer note</label>
      <textarea id={`review-${id}`} value={note} onChange={(event) => setNotes((value) => ({ ...value, [id]: event.target.value }))} className="mt-2 min-h-24 w-full rounded-lg border border-border bg-background/60 p-3 text-sm outline-none focus:border-ring focus:ring-3 focus:ring-ring/30" placeholder="What did the evidence show?" />
      <div className="mt-3 flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={busy === id || note.trim().length < 3} onClick={async () => { setBusy(id); await onResolve(id, "in-review", note); setBusy(""); }}>In review</Button><Button size="sm" variant="outline" disabled={busy === id || note.trim().length < 3} onClick={async () => { setBusy(id); await onResolve(id, "resolved", note); setBusy(""); }}>Resolve</Button><Button size="sm" variant="outline" disabled={busy === id || note.trim().length < 3} onClick={async () => { setBusy(id); await onResolve(id, "rejected", note); setBusy(""); }}>Reject</Button></div>
    </article>;
  })}</div>;
}

function Empty() { return <p className="py-8 text-center text-sm text-muted-foreground"><FlaskConical className="mx-auto mb-3 size-5" />Nothing recorded yet.</p>; }
