import type { AnalysisResult } from "@/lib/types";
import Donut from "@/components/Donut";
import RankSim from "@/components/RankSim";
import EloChart from "@/components/EloChart";
import MatchHistory from "@/components/MatchHistory";

export default function ProfileResults({ result }: { result: AnalysisResult }) {
  const [name, tag = ""] = result.riot.split("#");
  const rankIcon = result.rank.card
    ? `/api/img?u=${encodeURIComponent(result.rank.card)}`
    : `/api/rank-icon?riot=${encodeURIComponent(result.riot)}&region=${encodeURIComponent(result.region)}`;
  const playerCard = result.profile?.card?.small
    ? `/api/img?u=${encodeURIComponent(result.profile.card.small)}`
    : rankIcon;
  const rrProgress = Math.max(0, Math.min(100, result.rank.rr));

  return (
    <section className="mt-5 space-y-5">
      <header className="flex min-h-[100px] flex-col justify-between gap-5 overflow-hidden rounded-xl py-5 sm:flex-row sm:items-center">
        <div className="flex min-w-0 items-center gap-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={playerCard} alt="" width={60} height={60} className="size-[60px] shrink-0 border border-white object-cover outline outline-1 outline-white/10" />
          <div className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-center lg:gap-5">
            <h1 className="truncate text-2xl font-bold tracking-[-0.03em]">
              <span>{name}</span><span className="text-white/50">#{tag}</span>
            </h1>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="rounded-md bg-white/20 px-2.5 py-2 text-sm font-semibold">{result.profile?.platform || "PC"}</span>
              {!!result.profile?.account_level && <span className="rounded-md bg-white/20 px-2.5 py-2 text-sm font-semibold">Level {result.profile.account_level}</span>}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={rankIcon} alt={`${result.rank.name} rank icon`} width={56} height={56} className="size-14 object-contain" />
          <div className="w-[200px]">
            <div className="flex items-end justify-between gap-4 font-semibold text-[#6AE2AF]">
              <span className="text-xl">{result.rank.name}</span>
              <span className="tabular-data text-base">{result.rank.rr} RR</span>
            </div>
            <div className="mt-1.5 flex h-[5px] w-full overflow-hidden bg-[#636363]">
              <span className="h-full bg-[#6AE2AF]" style={{ width: `${rrProgress}%` }} />
            </div>
            <div className="mt-1 flex justify-between text-sm text-white/50">
              <span className="tabular-data">{result.totals.winrate}% WR</span>
              <span className="tabular-data">{result.totals.wins}W-{result.totals.losses}L{result.totals.draws ? `-${result.totals.draws}D` : ""}</span>
            </div>
          </div>
        </div>
      </header>

      <div className="grid items-start gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
        <Donut result={result} />
        <div className="min-w-0 space-y-5">
          <RankSim result={result} />
          <EloChart series={result.elo_series} hasGaps={result.sim.trajectory.has_rr_gaps} />
          <MatchHistory result={result} />
        </div>
      </div>

      <p className="pb-2 text-center text-xs text-white/30">
        Tiers grade the player’s ACS, K/D, damage delta per round, and KAST against competitive performance baselines. Match labels add teammate-relative context. Data: HenrikDev API + tracker.gg · Current Act only.
      </p>
    </section>
  );
}
