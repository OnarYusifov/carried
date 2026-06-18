"use client";

import type { AnalysisResult } from "@/lib/types";
import CountUp from "./CountUp";
import Tooltip from "./Tooltip";

export default function RankSim({ result }: { result: AnalysisResult }) {
  const { sim, rank } = result;
  const trajectoryTone =
    sim.trajectory.status === "climbing"
      ? "text-emerald-300"
      : sim.trajectory.status === "falling"
        ? "text-rose-300"
        : "text-sky-300";
  const recoverableGames = Math.round(sim.recovery.estimated_recoverable_games_all);
  const hasPartialRr = sim.recovery.usable_rr_matches > 0 && sim.recovery.usable_rr_matches < sim.leak.costed_losses;

  return (
    <div className="panel p-6 md:p-8">
      <h2 className="text-sm uppercase tracking-[0.2em] text-white/45">The Simulation</h2>
      <p className={`mt-1 text-xl md:text-2xl font-semibold ${trajectoryTone}`}>
        {sim.trajectory.headline}
      </p>
      <p className="mt-1 text-sm text-white/55">{sim.trajectory.subhead}</p>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="border-2 border-white/15 bg-white/[0.02] p-4">
          <div className="text-xs uppercase tracking-widest text-white/40">Actual trajectory</div>
          <div className={`mt-2 text-4xl font-extrabold ${trajectoryTone}`}>
            <CountUp value={sim.trajectory.net_rr} prefix={sim.trajectory.net_rr > 0 ? "+" : ""} suffix=" RR" />
          </div>
          <div className="mt-2 text-sm text-white/55">
            over the last {sim.trajectory.games} ranked games
          </div>
          <div className="mt-4 text-xs text-white/40">
            Current: {rank.name}, {rank.rr} RR
          </div>
          <div className="mt-1 text-xs text-white/30">
            Performance analysis: {sim.leak.analysis_games} games this act
          </div>
        </section>

        <section className="border-2 border-rose-300/50 bg-rose-500/[0.04] p-4 lg:col-span-2">
          <div className="text-xs uppercase tracking-widest text-white/40">Performance leak</div>
          <div className="mt-2 flex flex-wrap items-end gap-x-6 gap-y-3">
            <div>
              <div className="text-5xl font-extrabold text-rose-300">
                <CountUp value={sim.leak.costed_losses} />
              </div>
              <div className="text-xs uppercase tracking-widest text-white/45">costed losses</div>
            </div>
            <div className="text-sm text-white/60">
              <div>{sim.leak.costed_pct_games}% of all games</div>
              <div>{sim.leak.costed_pct_losses}% of losses</div>
            </div>
          </div>
          <p className="mt-4 text-sm text-white/60">
            You performed below your team in {sim.leak.costed_losses} losses. That is factual classification,
            not a claim that all of them would flip.
          </p>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <MiniStat label="Carried wins" value={sim.leak.carried_wins} tone="good" />
            <MiniStat label="Costed losses" value={sim.leak.costed_losses} tone="bad" />
            <MiniStat label="Net self-impact" value={sim.leak.net_self_impact} prefix={sim.leak.net_self_impact > 0 ? "+" : ""} tone={sim.leak.net_self_impact >= 0 ? "good" : "bad"} />
          </div>
        </section>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <section className="border-2 border-emerald-300/50 bg-emerald-500/[0.04] p-4">
          <div className="flex items-center text-xs uppercase tracking-widest text-white/40">
            Climb acceleration
            <Tooltip text="Normalized per 20 decided games, so large and small analysis windows can be compared fairly. Draws are excluded." />
          </div>
          {sim.recovery.has_rr_estimate ? (
            <>
              <div className="mt-2 text-4xl font-extrabold text-emerald-300">
                <CountUp value={sim.recovery.rr_per_20} prefix="≈ +" suffix=" RR" />
              </div>
              <div className="mt-2 text-sm text-white/55">per 20 decided games</div>
            </>
          ) : (
            <>
              <div className="mt-2 text-2xl font-extrabold text-white/70">RR estimate pending</div>
              <div className="mt-2 text-sm text-white/55">
                Need {sim.recovery.min_usable_rr_matches} costed losses with RR history.
              </div>
            </>
          )}
          <div className="mt-3 text-xs text-white/35">
            Decided games: {sim.leak.decided_games}
          </div>
        </section>

        <section className="border-2 border-sky-300/50 bg-sky-500/[0.04] p-4">
          <div className="text-xs uppercase tracking-widest text-white/40">Likely recoverable</div>
          <div className="mt-2 text-3xl font-extrabold text-sky-300">
            About {recoverableGames} of {sim.leak.costed_losses}
          </div>
          <div className="mt-2 text-sm text-white/55">costed losses were likely recoverable</div>
          {sim.recovery.has_rr_estimate ? (
            <div className="mt-3 text-sm text-white/60">
              ≈ +{sim.recovery.estimated_historical_rr} historical RR-equivalent
            </div>
          ) : (
            <div className="mt-3 text-sm text-white/45">
              ≈ {sim.recovery.recoverable_games_per_20} recoverable games per 20 decided games
            </div>
          )}
          {hasPartialRr && (
            <div className="mt-2 text-xs text-white/35">
              RR estimate based on {sim.recovery.usable_rr_matches} matches with available RR history.
            </div>
          )}
        </section>

        <section className="border-2 border-white/20 bg-white/[0.02] p-4">
          <div className="flex items-center text-xs uppercase tracking-widest text-white/40">
            Theoretical maximum swing
            <Tooltip text="This is an RR-equivalent upper bound, not a reconstructed rank path. Different results would have changed future matchmaking and RR gains." />
          </div>
          <div className="mt-2 text-4xl font-extrabold text-white">
            <CountUp value={sim.theoretical.max_swing} prefix="+" suffix=" RR" />
          </div>
          <div className="mt-2 text-sm text-white/55">
            If every costed loss with RR history had become a win.
          </div>
          <div className="mt-2 text-xs text-white/35">
            Upper bound only, not a projected rank.
          </div>
        </section>
      </div>
    </div>
  );
}

function MiniStat({
  label,
  value,
  prefix = "",
  tone,
}: {
  label: string;
  value: number;
  prefix?: string;
  tone: "good" | "bad";
}) {
  const color = tone === "good" ? "text-emerald-300" : "text-rose-300";
  return (
    <div className="border-2 border-white/15 bg-black/20 p-3">
      <div className="text-[10px] uppercase tracking-widest text-white/35">{label}</div>
      <div className={`mt-1 text-2xl font-bold ${color}`}>
        {prefix}
        <CountUp value={value} />
      </div>
    </div>
  );
}
