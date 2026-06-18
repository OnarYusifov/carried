"use client";

import type { AnalysisResult } from "@/lib/types";
import CountUp from "./CountUp";
import Tooltip from "./Tooltip";

function statusCopy(status: AnalysisResult["sim"]["trajectory"]["status"]) {
  if (status === "climbing") return "You're climbing";
  if (status === "falling") return "You're losing ground";
  return "Your climb is stalling";
}

function rrPrefix(value: number) {
  return value > 0 ? "+" : "";
}

export default function RankSim({ result }: { result: AnalysisResult }) {
  const { sim, totals } = result;
  const isProblem = sim.trajectory.status === "falling";
  const statusColor = sim.trajectory.status === "climbing" ? "text-emerald-300" : isProblem ? "text-rose-300" : "text-sky-300";
  const targetPct = Math.round(sim.target.conversion_rate * 100);
  const recoveries = Math.round(sim.recovery.estimated_recoverable_games_all);

  return (
    <div className="panel p-6 md:p-8">
      <h2 className="text-sm uppercase tracking-[0.2em] text-white/45">The Simulation</h2>
      <p className="mt-1 text-xl md:text-2xl font-semibold">
        {statusCopy(sim.trajectory.status)}.
      </p>
      <p className="mt-1 text-sm text-white/55">
        Your biggest opportunity is reducing costed losses.
      </p>

      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-[1fr_1.15fr_1fr]">
        <section className="border-2 border-white/15 bg-white/[0.02] p-5">
          <div className="text-xs uppercase tracking-widest text-white/40">Available RR history</div>
          <div className={`mt-3 text-5xl font-extrabold ${statusColor}`}>
            <CountUp value={sim.trajectory.net_rr} prefix={rrPrefix(sim.trajectory.net_rr)} suffix=" RR" />
          </div>
          <div className="mt-2 text-sm text-white/55">
            {sim.trajectory.has_rr_gaps
              ? `Across ${sim.trajectory.games} ranked games with RR data`
              : `Across the latest ${sim.trajectory.games} ranked games`}
          </div>
        </section>

        <section className="border-2 border-rose-300/60 bg-rose-500/[0.05] p-5">
          <div className="text-xs uppercase tracking-widest text-white/40">Your target</div>
          <div className="mt-3 text-4xl font-extrabold text-white">
            Clean up {sim.target.conversions}
          </div>
          <div className="mt-2 text-sm text-white/55">costed losses</div>
          <div className="mt-5 border-2 border-rose-300/40 bg-black/20 p-3 text-sm text-rose-200">
            Reduce by {targetPct}%
          </div>
        </section>

        <section className="border-2 border-emerald-300/60 bg-emerald-500/[0.05] p-5">
          <div className="text-xs uppercase tracking-widest text-white/40">Act win rate</div>
          <div className="mt-3 flex items-end gap-3">
            <span className="text-3xl font-bold text-white/45">{totals.winrate}%</span>
            <span className="pb-1 text-2xl text-emerald-300">→</span>
            <span className="text-5xl font-extrabold text-emerald-300">{sim.target.projected_winrate}%</span>
          </div>
          <div className="mt-2 text-sm text-white/55">
            {sim.target.projected_wins}W · {sim.target.projected_losses}L
            {sim.target.projected_draws ? ` · ${sim.target.projected_draws}D` : ""}
          </div>
        </section>
      </div>

      <section className="mt-4 border-2 border-emerald-300/60 bg-emerald-500/[0.05] p-5">
        <div className="flex items-center text-xs uppercase tracking-widest text-white/45">
          Your projected result
          <Tooltip text="This is an RR-equivalent projection based on the selected improvement target. It is not a guaranteed reconstructed rank path." />
        </div>
        <div className="mt-4 grid grid-cols-1 items-center gap-4 md:grid-cols-[1fr_auto_1.25fr_auto]">
          <div>
            <div className="text-[10px] uppercase tracking-widest text-white/35">Now</div>
            <div className="mt-1 text-lg font-bold text-white/55">
              {sim.target.from_rank} · {sim.target.from_rr} RR
            </div>
          </div>
          <div className="text-3xl font-bold text-emerald-300">→</div>
          <div>
            <div className="text-[10px] uppercase tracking-widest text-emerald-300/80">Projected</div>
            <div className="mt-1 text-3xl font-extrabold text-emerald-300">
              {sim.target.projected_rank} · {sim.target.projected_rr} RR
            </div>
          </div>
          <div className="md:text-right">
            <div className="text-2xl font-extrabold text-emerald-300">
              ≈+{sim.target.recovered_rr} RR
            </div>
            <div className="mt-1 text-sm text-white/55">
              Clean up {sim.target.conversions} costed losses
            </div>
          </div>
        </div>
      </section>

      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
        <SupportCard
          color="rose"
          label="Costed losses"
          value={sim.leak.costed_losses}
          sub={`${sim.leak.costed_pct_losses}% of losses`}
          tip="A costed loss is a loss where your four-metric performance was below your teammates. It does not guarantee that better performance would have won the match."
        />
        <SupportCard
          color="sky"
          label="Recoverable"
          value={`≈${recoveries}`}
          sub="Model estimate"
          tip="This is the sum of individual flip probabilities, not a count of guaranteed specific matches."
        />
        <SupportCard
          color="emerald"
          label="RR pace"
          value={sim.recovery.has_rr_estimate ? `≈+${sim.recovery.rr_per_20}` : `≈${sim.recovery.recoverable_games_per_20}`}
          sub={sim.recovery.has_rr_estimate ? "Per 20 decided games" : "Recoveries per 20"}
          tip="Normalized per 20 decided games. Draws are excluded."
        />
      </div>

      <details className="mt-4 border-2 border-white/15 bg-white/[0.02] p-4">
        <summary className="cursor-pointer text-xs font-bold uppercase tracking-widest text-white/45">
          How this was calculated
        </summary>
        <div className="mt-4 grid grid-cols-1 gap-3 text-sm text-white/60 md:grid-cols-2">
          <Detail label="Carry-cost balance" value={`${sim.leak.net_self_impact > 0 ? "+" : ""}${sim.leak.net_self_impact}`} />
          <Detail label="Known RR swing" value={`+${sim.theoretical.max_swing} RR`} />
          <Detail label="RR coverage" value={`${sim.theoretical.usable_rr_matches} of ${sim.leak.costed_losses}`} />
          <Detail label="Expected recovery" value="RR swing × flip chance" />
          <Detail label="Flip probabilities" value="Scoreline + severity" />
          <Detail label="Maximum swing" value="Upper bound only" />
        </div>
        <p className="mt-4 text-xs text-white/40">
          Expected recovery estimates likely result flips. Known RR swing is a maximum for matches with RR history.
          Different results would have changed future matchmaking and RR gains.
        </p>
      </details>
    </div>
  );
}

function SupportCard({
  color,
  label,
  value,
  sub,
  tip,
}: {
  color: "rose" | "sky" | "emerald";
  label: string;
  value: number | string;
  sub: string;
  tip: string;
}) {
  const colors = {
    rose: "border-rose-300/50 text-rose-300 bg-rose-500/[0.04]",
    sky: "border-sky-300/50 text-sky-300 bg-sky-500/[0.04]",
    emerald: "border-emerald-300/50 text-emerald-300 bg-emerald-500/[0.04]",
  };
  return (
    <section className={`border-2 p-4 ${colors[color]}`}>
      <div className="flex items-center text-xs uppercase tracking-widest text-white/45">
        {label}
        <Tooltip text={tip} />
      </div>
      <div className="mt-2 text-4xl font-extrabold">{value}</div>
      <div className="mt-1 text-sm text-white/55">{sub}</div>
    </section>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-2 border-white/10 bg-black/20 p-3">
      <div className="text-[10px] uppercase tracking-widest text-white/35">{label}</div>
      <div className="mt-1 font-semibold text-white/75">{value}</div>
    </div>
  );
}
