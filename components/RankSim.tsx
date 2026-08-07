"use client";

import Link from "next/link";
import type { AnalysisResult, MetricKey } from "@/lib/types";
import Tooltip from "@/components/Tooltip";

const METRIC_NAME: Record<MetricKey, string> = {
  acs: "ACS",
  kd: "K/D",
  damage_delta: "damage delta",
  kast: "KAST",
};

export default function RankSim({ result }: { result: AnalysisResult }) {
  const { sim } = result;
  const recentCosted = result.cost_games.slice(0, 3);
  const recentIssues = new Map<MetricKey, number>();
  for (const game of recentCosted) for (const comparison of game.performance.comparisons) {
    if (comparison.vote === "below") recentIssues.set(comparison.metric, (recentIssues.get(comparison.metric) || 0) + 1);
  }
  const issueNames = [...recentIssues.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([metric]) => METRIC_NAME[metric])
    .slice(0, 3);
  const knownRrGames = result.cost_games.filter((game) => game.rr != null && game.rr < 0);
  const knownRrLost = knownRrGames.reduce((total, game) => total + Math.abs(game.rr || 0), 0);
  const estimatedRrLost = Math.round(Math.abs(result.rr_economy.loss) * sim.leak.costed_losses);
  const rrLost = knownRrGames.length ? knownRrLost : estimatedRrLost;
  const rankIcon = result.rank.card
    ? `/api/img?u=${encodeURIComponent(result.rank.card)}`
    : `/api/rank-icon?riot=${encodeURIComponent(result.riot)}&region=${encodeURIComponent(result.region)}`;
  const query = `riot=${encodeURIComponent(result.riot)}&region=${encodeURIComponent(result.region)}&puuid=${encodeURIComponent(result.puuid)}`;

  return (
    <section className="rounded-xl border border-white/20 bg-black/40 p-5 shadow-[0_0_0_1px_rgba(231,233,238,0.05)]">
      <h2 className="text-balance text-3xl leading-10 tracking-[-0.025em] md:text-4xl">
        You costed {sim.leak.costed_losses} game{sim.leak.costed_losses === 1 ? "" : "s"}, leaving <span className="text-[#5EE9B5]">{rrLost} RR</span> on the table.
      </h2>
      <p className="mt-1 text-base leading-7 tracking-[-0.04em] text-white/60">
        {recentCosted.length
          ? `In these ${recentCosted.length} recent games, the repeated issues were ${issueNames.length ? issueNames.join(", ") : "not concentrated in one metric"}.`
          : "No costed games were found in this Act."}
      </p>

      {recentCosted.length > 0 && (
        <div className="mt-5 grid gap-2 lg:grid-cols-3">
          {recentCosted.map((game) => {
            const rrSwing = game.rr_swing
              ?? (game.rr != null && game.rr < 0 ? Math.abs(game.rr) + game.expected_win_rr : null);
            return (
              <Link
                key={game.id}
                href={`/match/${game.id}?${query}`}
                className="group relative flex h-[90px] min-w-0 items-center overflow-hidden rounded-xl border border-white/20 pr-4 transition-transform active:scale-[0.96]"
              >
                <span className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(/api/map-image?name=${encodeURIComponent(game.map)}&kind=thumbnail&v=2)` }} />
                <span className="absolute inset-0 bg-black/55 transition-colors group-hover:bg-black/45" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/agent-image?name=${encodeURIComponent(game.agent)}`} alt="" width={90} height={90} className="relative z-10 h-full w-[90px] shrink-0 object-cover" />
                <span className="relative z-10 min-w-0 flex-1 px-3 leading-none text-white">
                  <strong className="block truncate text-2xl tracking-[-0.05em]">{game.map}</strong>
                  <span className="mt-1 block truncate text-lg font-light tracking-[-0.04em]">{game.agent}</span>
                </span>
                <span className="relative z-10 shrink-0 text-right text-white">
                  <strong className="tabular-data block text-lg text-[#5EE9B5]">{rrSwing != null ? `+${rrSwing} RR` : "— RR"}</strong>
                  <span className="block text-[11px] uppercase tracking-[0.08em] text-white/55">win swing</span>
                </span>
              </Link>
            );
          })}
        </div>
      )}

      <p className="mt-4 text-sm text-muted-foreground">
        Cleaning up {sim.target.conversions} similar losses models roughly +{sim.target.recovered_rr} RR.
      </p>

      <div className="mt-5 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={rankIcon} alt={`${result.rank.name} rank icon`} width={48} height={48} className="size-12 object-contain" />
          <div>
            <div className="text-xs uppercase tracking-[-0.04em] text-muted-foreground">Current</div>
            <div className="font-semibold tracking-[-0.04em]">{sim.target.from_rank} · {sim.target.from_rr} RR</div>
          </div>
        </div>

        <div className="sm:w-[275px]">
          <div className="flex items-center text-xs uppercase tracking-[0.03em] text-muted-foreground">
            Projected rank
            <Tooltip text="An RR-equivalent outcome if the selected costed losses become wins. It is a direction, not a guaranteed rank path." />
          </div>
          <div className="mt-1 text-3xl font-bold tracking-[-0.04em] text-[#5EE9B5]">{sim.target.projected_rank}</div>
        </div>
      </div>
    </section>
  );
}
