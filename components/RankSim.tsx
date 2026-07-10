"use client";

import Link from "next/link";
import { Crosshair, RotateCcw, TrendingDown, TrendingUp } from "lucide-react";
import type { AnalysisResult, MetricKey } from "@/lib/types";
import Tooltip from "@/components/Tooltip";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

const COACHING: Record<MetricKey, { label: string; evidence: string; action: string }> = {
  acs: { label: "round impact", evidence: "ACS", action: "Trade earlier and use utility before contact so your damage converts into round wins." },
  kd: { label: "survivability", evidence: "K/D", action: "After first contact, reposition instead of re-peeking. Make opponents clear you twice." },
  damage_delta: { label: "fight quality", evidence: "damage delta", action: "Pair utility with your peek and stop taking isolated fights without a trade available." },
  kast: { label: "round connection", evidence: "KAST", action: "Stay close enough to trade, be traded, or survive when your team has the advantage." },
};

export default function RankSim({ result }: { result: AnalysisResult }) {
  const { sim } = result;
  const below = new Map<MetricKey, number>();
  for (const game of result.cost_games) for (const comparison of game.performance.comparisons) {
    if (comparison.vote === "below") below.set(comparison.metric, (below.get(comparison.metric) || 0) + 1);
  }
  const weakness = [...below.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "kast";
  const weaknessCount = below.get(weakness) || 0;
  const coaching = COACHING[weakness];
  const recentCosted = result.cost_games.slice(0, 3);
  const knownRrGames = result.cost_games.filter((game) => game.rr != null && game.rr < 0);
  const knownRrLost = knownRrGames.reduce((total, game) => total + Math.abs(game.rr || 0), 0);
  const estimatedRrLost = Math.round(Math.abs(result.rr_economy.loss) * sim.leak.costed_losses);
  const rrLost = knownRrGames.length ? knownRrLost : estimatedRrLost;
  const query = `riot=${encodeURIComponent(result.riot)}&region=${encodeURIComponent(result.region)}`;

  return (
    <Card className="[--card-spacing:--spacing(6)]">
      <CardContent>
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <div className="text-xs uppercase tracking-widest text-muted-foreground">Why these losses happened</div>
              <Badge variant="destructive">{sim.leak.costed_losses} costed games</Badge>
            </div>
            <h2 className="font-editorial mt-3 text-3xl md:text-4xl">Fix {coaching.label} with context.</h2>
            <p className="mt-3 max-w-2xl text-base leading-7 text-white/60">
              {weaknessCount
                ? `${coaching.evidence} was below your teammate benchmark in ${weaknessCount} of ${sim.leak.costed_losses} costed games. `
                : `The current sample does not show one repeated weak metric. `}
              {coaching.action}
            </p>

            <div className="mt-6">
              {recentCosted.length ? (
                <div className="grid gap-2 md:grid-cols-3">
                  {recentCosted.map((game) => (
                    <Link key={game.id} href={`/match/${game.id}?${query}`} className="group border border-border/45 bg-background/45 p-3 transition-colors hover:border-rose-300/45 hover:bg-rose-300/[0.04]">
                      <div className="flex items-center justify-between gap-2">
                        <strong>{game.map}</strong>
                        <span className="tabular-data text-sm font-bold text-rose-300">{game.score}</span>
                      </div>
                      <div className="mt-2 text-xs text-muted-foreground">{game.agent} · {game.acs} ACS · {game.kd.toFixed(2)} K/D</div>
                      <div className="mt-1 text-xs text-white/40">{game.rr != null ? `${game.rr} RR` : "RR unavailable"} · {game.date}</div>
                    </Link>
                  ))}
                </div>
              ) : <p className="text-sm text-muted-foreground">No costed games in this Act.</p>}
            </div>

            <div className="mt-6 grid sm:grid-cols-3 sm:divide-x sm:divide-border/30">
              <Step icon={Crosshair} label="Repeated issue" value={`${weaknessCount} ${coaching.evidence} flags`} />
              <Step icon={TrendingDown} label={knownRrGames.length ? "Known RR lost" : "Estimated RR lost"} value={`${rrLost} RR`} />
              <Step icon={RotateCcw} label="Recovery target" value={`${sim.target.conversions} game flips`} />
            </div>
          </div>

          <div className="flex flex-col justify-between border-t border-border/30 pt-6 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
            <div className="flex items-center text-xs uppercase tracking-widest text-muted-foreground">
              Projected rank
              <Tooltip text="An RR-equivalent outcome if the selected costed losses become wins. It is a direction, not a guaranteed rank path." />
            </div>
            <div className="mt-5">
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={result.rank.card ? `/api/img?u=${encodeURIComponent(result.rank.card)}` : `/api/rank-icon?riot=${encodeURIComponent(result.riot)}&region=${encodeURIComponent(result.region)}`}
                  alt={`${result.rank.name} rank icon`}
                  width={48}
                  height={48}
                  className="size-12 object-contain"
                />
                <div>
                  <div className="text-xs uppercase tracking-widest text-muted-foreground">Current</div>
                  <div className="font-semibold">{sim.target.from_rank} · {sim.target.from_rr} RR</div>
                </div>
              </div>
              <div className="mt-5 text-xs uppercase tracking-widest text-emerald-300/70">Projected rank</div>
              <div className="mt-1 text-3xl font-extrabold text-emerald-300">{sim.target.projected_rank}</div>
              <div className="mt-1 text-lg font-semibold text-emerald-200">{sim.target.projected_rr} RR</div>
            </div>
            <div className="mt-6 flex items-start gap-2 text-sm leading-6 text-muted-foreground">
              <TrendingUp aria-hidden="true" className="mt-1 size-4 shrink-0 text-emerald-300" />
              <span>Cleaning up {sim.target.conversions} costed losses models roughly +{sim.target.recovered_rr} RR.</span>
            </div>
            {!knownRrGames.length && <p className="mt-2 text-xs leading-5 text-white/35">RR lost is estimated from your median loss RR because match-level RR history is unavailable.</p>}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function Step({ icon: Icon, label, value }: { icon: typeof Crosshair; label: string; value: string }) {
  return <div className="flex min-w-0 gap-3 py-4 sm:px-4 sm:first:pl-0"><Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-sky-300" /><div className="min-w-0"><div className="text-xs uppercase tracking-widest text-muted-foreground">{label}</div><div className="mt-1 font-semibold">{value}</div></div></div>;
}
