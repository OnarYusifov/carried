import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import ProfileAnalysis from "@/components/ProfileAnalysis";
import { buttonVariants } from "@/components/ui/button";
import { getPlayers, getProfileSnapshot } from "@/lib/cache";
import { getActiveAnalysis } from "@/lib/analysis-queue";
import { dominantPalette } from "@/lib/palette";
import { cn } from "@/lib/utils";
import type { AnalysisResult } from "@/lib/types";

export const dynamic = "force-dynamic";

const FALLBACK_PALETTE = ["#A11F93", "#DE30AF", "#611365", "#320D49", "#8D177A"];

function meshBackground(result?: AnalysisResult) {
  const palette = result?.profile?.palette?.length ? result.profile.palette : FALLBACK_PALETTE;
  const [one, two = one, three = two, four = three, five = four] = palette;
  return [
    "linear-gradient(rgba(0,0,0,0.5), rgba(0,0,0,0.5))",
    `radial-gradient(ellipse 78% 48% at 10% 0%, ${one} 0%, transparent 68%)`,
    `radial-gradient(ellipse 70% 46% at 92% 12%, ${two} 0%, transparent 70%)`,
    `radial-gradient(ellipse 65% 52% at 68% 68%, ${three} 0%, transparent 72%)`,
    `radial-gradient(ellipse 60% 58% at 16% 88%, ${four} 0%, transparent 74%)`,
    `linear-gradient(145deg, ${five}, ${four})`,
  ].join(", ");
}

export default async function ProfilePage({ params, searchParams }: { params: Promise<{ puuid: string }>; searchParams: Promise<{ search?: string; riot?: string; region?: string }> }) {
  const { puuid } = await params;
  const query = await searchParams;
  const snapshot = await getProfileSnapshot<AnalysisResult>(puuid);
  const registered = (await getPlayers()).find((player) => player.puuid === puuid);
  let cachedResult = snapshot?.data;
  if (cachedResult && !cachedResult.profile && registered?.profile) {
    cachedResult = {
      ...cachedResult,
      profile: {
        ...registered.profile,
        palette: await dominantPalette(registered.profile.card?.small),
      },
    };
  }
  const active = await getActiveAnalysis(puuid);
  const riot = cachedResult?.riot || registered?.riot || query.riot;
  const region = cachedResult?.region || registered?.region || query.region;

  return (
    <main id="main-content" className="relative min-h-screen">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0" style={{ backgroundImage: meshBackground(cachedResult), backgroundAttachment: "fixed" }} />
      <div className="relative z-10 mx-auto w-full max-w-[1368px] px-6 py-8 md:px-6 md:py-12">
        <Link href="/" className={cn(buttonVariants({ variant: "ghost" }), "min-h-10 px-0 text-muted-foreground hover:bg-transparent hover:text-foreground")}>
          <ArrowLeft aria-hidden="true" className="size-4" />
          Back to home
        </Link>
        {snapshot && cachedResult
          ? <ProfileAnalysis puuid={puuid} riot={riot!} region={region!} cachedResult={cachedResult} cacheUpdatedAt={snapshot.updatedAt} initialStatus={active} />
          : riot && region
            ? <ProfileAnalysis puuid={puuid} riot={riot} region={region} autoStart={query.search === "1"} initialStatus={active} />
            : <p className="mt-6 text-muted-foreground">This profile has not been searched yet. Return home and search for the Riot ID to begin.</p>}
      </div>
    </main>
  );
}
