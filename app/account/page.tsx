import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Award, Database, Trophy, UploadCloud } from "lucide-react";
import Link from "next/link";
import AppHeader from "@/components/AppHeader";
import LogoutButton from "@/components/LogoutButton";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { currentUser } from "@/lib/replay/auth";
import { contributorLeaderboard, contributorProgress } from "@/lib/replay/progress";
import { jobsForPrincipal } from "@/lib/replay/repository";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Contributor account" };

export default async function AccountPage() {
  const user = await currentUser();
  if (!user) redirect("/login?next=/account");
  const [progress, jobs, leaderboard] = await Promise.all([
    contributorProgress(user.id),
    jobsForPrincipal({ kind: "user", id: user.id }, 50),
    contributorLeaderboard(10),
  ]);
  const levelProgress = progress.nextLevelAt === progress.currentLevelStart ? 0 :
    ((progress.retainedReplays - progress.currentLevelStart) /
      (progress.nextLevelAt - progress.currentLevelStart)) * 100;

  return (
    <main id="main-content" className="mx-auto w-full max-w-6xl px-4 pb-16 md:px-7">
      <AppHeader />
      <header className="flex flex-col gap-5 py-9 sm:flex-row sm:items-end sm:justify-between md:py-12">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-sky-300">Contributor account</p>
          <h1 className="mt-3 text-4xl font-normal leading-[1.04] tracking-[-0.04em] md:text-6xl">{user.handle}</h1>
          <p className="mt-3 text-sm text-muted-foreground">{user.email}</p>
        </div>
        <LogoutButton />
      </header>

      <section aria-label="Contributor progress" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={<Award />} label="Level" value={String(progress.level)} detail={`${progress.xp} XP`} />
        <StatCard icon={<Database />} label="First retained" value={String(progress.retainedReplays)} detail="100 XP each" />
        <StatCard icon={<UploadCloud />} label="All submissions" value={String(progress.totalSubmissions)} detail={`${progress.pending} processing`} />
        <StatCard icon={<Trophy />} label="Leaderboard" value={leaderboard.find((entry) => entry.handle === user.handle)?.rank ? `#${leaderboard.find((entry) => entry.handle === user.handle)!.rank}` : "—"} detail="Top 10 shown below" />
      </section>

      <Card className="mt-5">
        <CardContent className="p-5 md:p-6">
          <div className="flex items-end justify-between gap-4"><div><p className="text-sm font-semibold">Level {progress.level} progress</p><p className="mt-1 text-xs text-muted-foreground">{progress.nextLevelAt - progress.retainedReplays} first-retained replay{progress.nextLevelAt - progress.retainedReplays === 1 ? "" : "s"} to level {progress.level + 1}</p></div><span className="text-sm font-bold tabular-nums">{Math.round(levelProgress)}%</span></div>
          <Progress value={levelProgress} className="mt-3" />
        </CardContent>
      </Card>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(18rem,.6fr)]">
        <Card>
          <CardHeader><CardTitle>Your replay contributions</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {jobs.length ? jobs.map((job) => (
              <div key={job.id} className="flex flex-col gap-2 border-t border-white/[0.07] py-3 first:border-0 first:pt-0 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{job.originalFilename}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(job.createdAt).toLocaleString()} · {formatBytes(job.sizeBytes)}</p></div>
                <Badge variant={job.state === "ingested" || job.state === "ready" ? "success" : ["failed", "unsupported", "quarantined", "expired"].includes(job.state) ? "danger" : "muted"}>{jobLabel(job)}</Badge>
                {(job.matchId || job.expectedMatchId) && (
                  <Link href={`/match/${job.matchId || job.expectedMatchId}`} className="inline-flex min-h-10 items-center text-sm font-semibold text-sky-300 hover:text-sky-200">View match</Link>
                )}
              </div>
            )) : <p className="py-8 text-center text-sm text-muted-foreground">No replays yet. Your anonymous browser contributions are claimed automatically when you register or log in.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Beta contributors</CardTitle></CardHeader>
          <CardContent>
            {leaderboard.length ? leaderboard.map((entry) => (
              <div key={entry.handle} className="grid grid-cols-[2rem_1fr_auto] items-center gap-2 border-t border-white/[0.07] py-3 first:border-0 first:pt-0">
                <span className="text-sm font-semibold text-muted-foreground">#{entry.rank}</span>
                <div className="min-w-0"><p className="truncate text-sm font-semibold">{entry.handle}</p><p className="text-xs text-muted-foreground">Level {entry.level}</p></div>
                <span className="text-sm font-bold tabular-nums text-emerald-300">{entry.retainedReplays}</span>
              </div>
            )) : <p className="py-6 text-sm text-muted-foreground">The leaderboard begins with the first retained replay.</p>}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

function StatCard({ icon, label, value, detail }: { icon: React.ReactNode; label: string; value: string; detail: string }) {
  return <Card><CardContent className="flex items-center gap-4 p-5"><span className="grid size-10 place-items-center rounded-lg bg-sky-400/[0.08] text-sky-300 [&_svg]:size-5">{icon}</span><div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-normal tabular-nums">{value}</p><p className="text-xs text-muted-foreground">{detail}</p></div></CardContent></Card>;
}

function jobLabel(job: Awaited<ReturnType<typeof jobsForPrincipal>>[number]): string {
  if (job.state === "ready") return "Report ready";
  if (job.state === "ingested") return job.routingStatus === "unassigned" ? "Retained · matching" : "Retained";
  if (["failed", "unsupported", "quarantined", "expired"].includes(job.state)) return "Needs attention";
  return job.stage?.replaceAll("_", " ") || job.state;
}

function formatBytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
