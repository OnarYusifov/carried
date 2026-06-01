"use client";

import anime from "animejs";
import { useEffect, useRef } from "react";
import type { AnalysisResult } from "@/lib/types";
import CountUp from "./CountUp";

export default function RankSim({ result }: { result: AnalysisResult }) {
  const { sim, controllable, rr_economy, rank } = result;
  const arrowRef = useRef<HTMLDivElement>(null);
  const toRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const tl = anime.timeline({ easing: "easeOutExpo" });
    if (arrowRef.current)
      tl.add({ targets: arrowRef.current, translateX: [-12, 0], opacity: [0, 1], duration: 700, delay: 400 });
    if (toRef.current)
      tl.add({ targets: toRef.current, scale: [0.8, 1], opacity: [0, 1], duration: 700 }, "-=300");
    return () => tl.pause();
  }, [result]);

  const climbing = sim.rr_swing > 0;

  return (
    <div className="panel p-6 md:p-8 relative overflow-hidden">
      <div
        className="absolute -top-24 -right-24 h-64 w-64 rounded-full blur-3xl pointer-events-none"
        style={{ background: "rgba(52,211,153,0.18)" }}
      />
      <h2 className="text-sm uppercase tracking-[0.2em] text-white/45">The Simulation</h2>
      <p className="mt-1 text-xl md:text-2xl font-semibold">
        If you won the games you actually control…
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-4 md:gap-6">
        <div className="text-center">
          <div className="text-xs uppercase tracking-widest text-white/40">now</div>
          <div className="mt-1 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-lg font-bold">
            {sim.from_rank}
          </div>
        </div>

        <div ref={arrowRef} className="text-3xl text-emerald-300 opacity-0">
          →
        </div>

        <div ref={toRef} className="text-center opacity-0">
          <div className="text-xs uppercase tracking-widest text-emerald-300/80">you&apos;d be</div>
          <div
            className="mt-1 rounded-xl px-5 py-3 text-2xl font-extrabold"
            style={{
              background: "linear-gradient(135deg, rgba(52,211,153,0.18), rgba(56,189,248,0.18))",
              border: "1px solid rgba(52,211,153,0.4)",
              boxShadow: "0 0 30px rgba(52,211,153,0.25)",
            }}
          >
            {sim.to_rank}
          </div>
        </div>

        <div className="ml-auto text-right">
          <div className="text-xs uppercase tracking-widest text-white/40">RR swing</div>
          <div className={`text-3xl font-extrabold ${climbing ? "text-emerald-300" : "text-rose-300"}`}>
            <CountUp value={sim.rr_swing} prefix={climbing ? "+" : ""} suffix=" RR" delay={500} />
          </div>
        </div>
      </div>

      <div className="mt-7 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Stat
          label="Winrate in games you control"
          value={controllable.winrate}
          suffix="%"
          sub={`${controllable.won}/${controllable.games} won`}
          tone={controllable.winrate >= rr_economy.break_even ? "good" : "bad"}
        />
        <Stat
          label="Winrate you need to climb"
          value={rr_economy.break_even}
          suffix="%"
          sub={`+${rr_economy.win} / ${rr_economy.loss} RR per game`}
          tone="neutral"
        />
        <Stat
          label="If you won them all"
          value={sim.winrate}
          suffix="%"
          sub={sim.record}
          tone="good"
        />
      </div>

      <p className="mt-5 text-xs leading-relaxed text-white/40">
        Theoretical ceiling — nobody wins 100% of coinflips. The real lever is closing the gap
        between your control-winrate and the {rr_economy.break_even}% you need to climb. Estimate
        assumes ~{rr_economy.win} RR per win and no MMR compounding.
      </p>
    </div>
  );
}

function Stat({
  label,
  value,
  suffix,
  sub,
  tone,
}: {
  label: string;
  value: number;
  suffix?: string;
  sub: string;
  tone: "good" | "bad" | "neutral";
}) {
  const color = tone === "good" ? "text-emerald-300" : tone === "bad" ? "text-rose-300" : "text-sky-300";
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.02] p-4">
      <div className="text-xs uppercase tracking-widest text-white/40">{label}</div>
      <div className={`mt-1 text-3xl font-bold ${color}`}>
        <CountUp value={value} suffix={suffix} delay={400} />
      </div>
      <div className="mt-1 text-xs text-white/45">{sub}</div>
    </div>
  );
}
