import AppHeader from "@/components/AppHeader";
import ProfileAnalysis from "@/components/ProfileAnalysis";
import { getPlayers, getProfileSnapshot } from "@/lib/cache";
import { getActiveAnalysis } from "@/lib/analysis-queue";
import { dominantPalette } from "@/lib/palette";
import type { AnalysisResult } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ProfilePage({ params, searchParams }: { params: Promise<{ puuid: string }>; searchParams: Promise<{ search?: string; riot?: string; region?: string }> }) {
  const { puuid } = await params;
  const query = await searchParams;
  const snapshot = await getProfileSnapshot<AnalysisResult>(puuid);
  const registered = (await getPlayers()).find((player) => player.puuid === puuid);
  let cachedResult = snapshot?.data;
  if (cachedResult && !cachedResult.profile && registered?.profile) {
    cachedResult = { ...cachedResult, profile: { ...registered.profile, palette: await dominantPalette(registered.profile.card?.small) } };
  }
  const active = await getActiveAnalysis(puuid);
  const riot = cachedResult?.riot || registered?.riot || query.riot;
  const region = cachedResult?.region || registered?.region || query.region;

  return (
    <main id="main-content" className="min-h-screen">
      <div className="mx-auto w-full max-w-[1368px] px-4 pb-12 md:px-6">
        <AppHeader />
        {snapshot && cachedResult
          ? <ProfileAnalysis puuid={puuid} riot={riot!} region={region!} cachedResult={cachedResult} cacheUpdatedAt={snapshot.updatedAt} initialStatus={active} />
          : riot && region
            ? <ProfileAnalysis puuid={puuid} riot={riot} region={region} autoStart={query.search === "1"} initialStatus={active} />
            : <p className="mt-6 text-muted-foreground">This profile has not been searched yet. Return home and search for the Riot ID to begin.</p>}
      </div>
    </main>
  );
}
