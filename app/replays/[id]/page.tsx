import type { Metadata } from "next";
import AppHeader from "@/components/AppHeader";
import ReplayJobTracker from "@/components/replay/ReplayJobTracker";

export const metadata: Metadata = {
  title: "Replay progress",
  description: "Track replay processing and connect trusted VALORANT match data.",
};

export default async function ReplayProgressPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main id="main-content" className="mx-auto w-full max-w-6xl px-4 pb-16 md:px-7">
      <AppHeader />
      <header className="max-w-3xl pb-8 pt-10 md:pb-10 md:pt-14">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-sky-300">Replay pipeline</p>
        <h1 className="mt-3 text-4xl font-normal leading-[1.04] tracking-[-0.04em] md:text-6xl">Your replay is safely queued.</h1>
        <p className="mt-4 max-w-2xl text-base leading-7 text-muted-foreground">
          This page keeps the progress visible. Add the Riot ID from this match while Carried verifies the replay, so useful Match API data can appear without waiting for deep extraction.
        </p>
      </header>
      <ReplayJobTracker jobId={id} />
    </main>
  );
}
