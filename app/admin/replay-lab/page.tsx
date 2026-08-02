import type { Metadata } from "next";
import AppHeader from "@/components/AppHeader";
import ReplayLabDashboard from "@/components/replay/ReplayLabDashboard";
import { requireUser } from "@/lib/replay/auth";
import { replayLabSnapshot } from "@/lib/replay/admin-dashboard";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Replay lab" };

export default async function ReplayLabPage() {
  const user = await requireUser("reviewer");
  const snapshot = await replayLabSnapshot();
  return (
    <main id="main-content" className="mx-auto w-full max-w-[1440px] px-4 pb-16 md:px-7">
      <AppHeader />
      <header className="max-w-4xl pb-8 pt-10 md:pb-10 md:pt-14">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-amber-300">Reviewer workspace</p>
        <h1 className="mt-3 text-4xl font-normal leading-[1.04] tracking-[-0.04em] md:text-6xl">Replay lab</h1>
        <p className="mt-4 max-w-3xl text-base leading-7 text-muted-foreground">Inspect extraction jobs, matches, metric coverage and human review evidence. Beta releases can move fast without hiding limitations.</p>
      </header>
      <ReplayLabDashboard snapshot={snapshot} role={user.role} />
    </main>
  );
}
