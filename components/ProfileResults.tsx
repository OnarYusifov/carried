import Link from "next/link";
import { ExternalLink } from "lucide-react";
import type { AnalysisResult } from "@/lib/types";
import Donut from "@/components/Donut";
import RankSim from "@/components/RankSim";
import EloChart from "@/components/EloChart";
import MatchHistory from "@/components/MatchHistory";
import Tooltip from "@/components/Tooltip";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export default function ProfileResults({ result, showProfileLink = false }: { result: AnalysisResult; showProfileLink?: boolean }) {
  return (
    <section className="mt-6 space-y-6">
      <div className="space-y-6 pb-4">
        <Card className="profile-panel [--card-spacing:--spacing(6)]">
          <CardContent className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
            <span className="flex size-16 shrink-0 items-center justify-center rounded-xl border border-border/60 bg-background/45">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={result.rank.card ? `/api/img?u=${encodeURIComponent(result.rank.card)}` : `/api/rank-icon?riot=${encodeURIComponent(result.riot)}&region=${encodeURIComponent(result.region)}`} alt={result.rank.name} width={56} height={56} loading="lazy" className="size-14 object-contain" />
            </span>
            <div className="min-w-0">
              <div className="text-2xl font-bold leading-tight">{result.riot}</div>
              <div className="mt-1 text-sm text-white/50">{result.rank.name} · {result.rank.rr} RR · {result.season} · {result.region.toUpperCase()}</div>
              {showProfileLink && result.puuid && (
                <Link href={`/profile/${result.puuid}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-3 min-h-9 w-fit font-semibold")}>
                  <ExternalLink aria-hidden="true" className="size-4" />
                  Open persistent profile
                </Link>
              )}
            </div>
            <div className="sm:ml-auto sm:text-right">
              <div className="flex items-center justify-center text-3xl font-extrabold sm:justify-end">
                {result.totals.winrate}%
                <Tooltip text={`Draws excluded: ${result.totals.wins} wins from ${result.totals.wins + result.totals.losses} decided matches.`} />
              </div>
              <div className="mt-1 text-sm text-white/45">{result.totals.wins}W · {result.totals.losses}L{result.totals.draws ? ` · ${result.totals.draws}D` : ""}</div>
            </div>
          </CardContent>
        </Card>

        <Donut result={result} />
        <RankSim result={result} />
        <EloChart series={result.elo_series} hasGaps={result.sim.trajectory.has_rr_gaps} />
        <MatchHistory result={result} />
        <p className="pb-2 text-center text-xs text-white/30">
          Buckets compare ACS, K/D, damage delta per round, and KAST against teammate mean and median. Data: HenrikDev API + tracker.gg · Current Act only.
        </p>
      </div>
    </section>
  );
}
