import Link from "next/link";
import { GRADE_COLORS, matchRating } from "@/lib/rating";
import type { AnalysisResult } from "@/lib/types";

const RESULT_COLOR = {
  Win: "#35D99A",
  Draw: "#9AA4B2",
  Loss: "#FF637D",
} as const;

function signed(value: number) {
  return `${value > 0 ? "+" : ""}${value.toFixed(1)}`;
}

export default function MatchHistory({ result }: { result: AnalysisResult }) {
  const query = `riot=${encodeURIComponent(result.riot)}&region=${encodeURIComponent(result.region)}&puuid=${encodeURIComponent(result.puuid)}`;
  const rankByMatch = new Map(result.elo_series.map((point) => [point.match_id, point]));

  return (
    <section className="overflow-hidden rounded-xl border border-white/20 bg-black/40 shadow-[0_0_0_1px_rgba(231,233,238,0.05)]">
      <div className="flex items-center justify-between px-5 py-4 text-white">
        <h2 className="text-3xl font-semibold tracking-[-0.04em]">Career</h2>
        <span className="tabular-data text-xl">{result.games.length} games</span>
      </div>

      <div>
        {result.games.map((game) => {
          const rating = matchRating(game.performance);
          const resultColor = RESULT_COLOR[game.result];
          const rankPoint = rankByMatch.get(game.id);
          const rank = game.rank || rankPoint?.rank || "";
          const rankIcon = game.rank_icon || rankPoint?.rank_icon
            ? `/api/img?u=${encodeURIComponent(game.rank_icon || rankPoint?.rank_icon || "")}`
            : rank
              ? `/api/rank-tier-icon?rank=${encodeURIComponent(rank)}`
              : null;
          return (
            <Link
              key={game.id}
              href={`/match/${game.id}?${query}`}
              aria-label={`Open ${game.map} match`}
              className="group relative grid min-h-[100px] grid-cols-[minmax(0,1fr)_72px] items-center overflow-hidden text-white transition-[box-shadow] duration-150 focus-visible:z-10 active:scale-[0.99] md:grid-cols-[minmax(280px,1fr)_minmax(300px,auto)_115px_72px]"
            >
              <span className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(/api/map-image?name=${encodeURIComponent(game.map)}&kind=thumbnail&v=2)` }} />
              <span className="absolute inset-0 bg-black/50" />
              <span
                className="absolute inset-0"
                style={{
                  background: `linear-gradient(90deg, ${resultColor}D9 0%, ${resultColor}8F 24%, rgba(0,0,0,0.24) 57%, rgba(0,0,0,0.9) 100%)`,
                }}
              />
              <span
                className="absolute inset-0 opacity-0 transition-opacity duration-150 group-hover:opacity-100"
                style={{ backgroundColor: `${resultColor}24`, boxShadow: `inset 4px 0 0 ${resultColor}` }}
              />

              <span className="relative z-10 col-start-1 row-start-1 flex min-w-0 items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={game.agent_icon ? `/api/img?u=${encodeURIComponent(game.agent_icon)}` : `/api/agent-image?name=${encodeURIComponent(game.agent)}`}
                  alt=""
                  width={100}
                  height={100}
                  className="size-[100px] shrink-0 object-cover"
                />
                <span className="min-w-0 py-2">
                  <strong className="block truncate text-3xl tracking-[-0.05em]">{game.map}</strong>
                  <span className="mt-0.5 block truncate text-lg font-light tracking-[-0.04em]">{game.agent}</span>
                </span>
                {rankIcon && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={rankIcon}
                    alt={rank ? `${rank} rank` : "Match rank"}
                    title={rank || "Match rank"}
                    width={56}
                    height={56}
                    className="ml-auto size-14 shrink-0 object-contain md:mr-3"
                  />
                )}
              </span>

              <span className="tabular-data relative z-10 col-span-2 row-start-2 grid grid-cols-3 gap-x-4 gap-y-2 px-4 pb-4 pt-2 text-white md:col-span-1 md:col-start-2 md:row-start-1 md:px-4 md:py-0">
                <span><span className="block text-[10px] font-semibold uppercase tracking-[0.08em]">K/D</span><strong className="block text-base leading-5">{game.kd.toFixed(2)}</strong></span>
                <span><span className="block text-[10px] font-semibold uppercase tracking-[0.08em]">K / D / A</span><strong className="block text-base leading-5">{game.kda}</strong></span>
                <span><span className="block text-[10px] font-semibold uppercase tracking-[0.08em]">DD/R</span><strong className="block text-base leading-5">{signed(game.damage_delta)}</strong></span>
                <span><span className="block text-[10px] font-semibold uppercase tracking-[0.08em]">ACS</span><strong className="block text-base leading-5">{game.acs.toFixed(1)}</strong></span>
                <span><span className="block text-[10px] font-semibold uppercase tracking-[0.08em]">HS%</span><strong className="block text-base leading-5">{game.hs.toFixed(1)}%</strong></span>
                <span><span className="block text-[10px] font-semibold uppercase tracking-[0.08em]">KAST</span><strong className="block text-base leading-5">{game.kast.toFixed(1)}%</strong></span>
              </span>

              <span className="tabular-data relative z-10 col-start-3 row-start-1 hidden text-center font-sans text-4xl font-medium tracking-[-0.05em] md:block">{game.score}</span>

              <span className="relative z-10 col-start-2 row-start-1 flex items-center justify-end pr-2 md:col-start-4">
                <span
                  className="grid size-[62px] shrink-0 place-items-center rounded-md text-4xl font-bold text-black"
                  style={{ backgroundColor: GRADE_COLORS[rating.grade] }}
                  aria-label={`Tier ${rating.grade}`}
                >
                  {rating.grade}
                </span>
              </span>

              <span className="tabular-data relative z-10 col-span-2 row-start-3 pb-3 pl-[112px] font-sans text-2xl font-medium md:hidden">{game.score}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
