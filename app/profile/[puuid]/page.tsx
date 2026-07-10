import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import ProfileResults from "@/components/ProfileResults";
import ProfileAnalysis from "@/components/ProfileAnalysis";
import { buttonVariants } from "@/components/ui/button";
import { getPlayers, getProfile } from "@/lib/cache";
import { cn } from "@/lib/utils";
import type { AnalysisResult } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function ProfilePage({ params, searchParams }: { params: Promise<{ puuid: string }>; searchParams: Promise<{ analyze?: string; riot?: string; region?: string }> }) {
  const { puuid } = await params;
  const query = await searchParams;
  const result = await getProfile<AnalysisResult>(puuid);
  const registered = result ? null : (await getPlayers()).find((player) => player.puuid === puuid);
  const analyzing = query.analyze === "1" && !!query.riot && !!query.region;

  return (
    <main id="main-content" className="mx-auto w-full max-w-6xl px-4 py-8 md:py-12">
      <Link href="/" className={cn(buttonVariants({ variant: "ghost" }), "min-h-10 px-0 text-muted-foreground hover:bg-transparent hover:text-foreground")}>
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to home
      </Link>
      {analyzing
        ? <ProfileAnalysis puuid={puuid} riot={query.riot!} region={query.region!} />
        : result
          ? <ProfileResults result={result} />
          : registered
            ? <ProfileAnalysis puuid={puuid} riot={registered.riot} region={registered.region} />
            : <p className="mt-6 text-muted-foreground">This profile has not been analyzed yet. Return home and enter the Riot ID to begin.</p>}
    </main>
  );
}
