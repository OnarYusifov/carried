import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import ProfileAnalysis from "@/components/ProfileAnalysis";
import { buttonVariants } from "@/components/ui/button";
import { getPlayers, getProfileSnapshot } from "@/lib/cache";
import { getActiveAnalysis } from "@/lib/analysis-queue";
import { cn } from "@/lib/utils";
import type { AnalysisResult } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ProfilePage({ params, searchParams }: { params: Promise<{ puuid: string }>; searchParams: Promise<{ search?: string; riot?: string; region?: string }> }) {
  const { puuid } = await params;
  const query = await searchParams;
  const snapshot = await getProfileSnapshot<AnalysisResult>(puuid);
  const registered = (await getPlayers()).find((player) => player.puuid === puuid);
  const active = await getActiveAnalysis(puuid);
  const riot = snapshot?.data.riot || registered?.riot || query.riot;
  const region = snapshot?.data.region || registered?.region || query.region;

  return (
    <main id="main-content" className="mx-auto w-full max-w-6xl px-4 py-8 md:py-12">
      <Link href="/" className={cn(buttonVariants({ variant: "ghost" }), "min-h-10 px-0 text-muted-foreground hover:bg-transparent hover:text-foreground")}>
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to home
      </Link>
      {snapshot
        ? <ProfileAnalysis puuid={puuid} riot={riot!} region={region!} cachedResult={snapshot.data} cacheUpdatedAt={snapshot.updatedAt} initialStatus={active} />
        : riot && region
          ? <ProfileAnalysis puuid={puuid} riot={riot} region={region} autoStart={query.search === "1"} initialStatus={active} />
          : <p className="mt-6 text-muted-foreground">This profile has not been searched yet. Return home and search for the Riot ID to begin.</p>}
    </main>
  );
}
