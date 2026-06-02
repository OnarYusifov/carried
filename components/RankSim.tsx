"use client";

import anime from "animejs";
import { useEffect, useRef } from "react";
import type { AnalysisResult } from "@/lib/types";
import CountUp from "./CountUp";
import Tooltip from "./Tooltip";

export default function RankSim({ result }: { result: AnalysisResult }) {
  const { sim, controllable, rr_economy } = result;
  const arrowRef = useRef<HTMLDivElement>(null);
  const toRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const tl = anime.timeline({ easing: "easeOutExpo" });
    if (arrowRef.current)
      tl.add({ targets: arrowRef.current, translateX: [-12, 0], opacity: [0, 1], duration: 700, delay: 400 });
    if (toRef.current)
      tl.add({ targets: toRef.current, scale: [0.85, 1], opacity: [0, 1], duration: 700 }, "-=300");
    return () => tl.pause();
  }, [result]);

  const lossMag = Math.abs(rr_economy.loss);

  return (
    <div className="panel p-6 md:p-8 relative overflow-hidden">
      <div
        className="absolute -top-24 -right-24 h-64 w-64 rounded-full blur-3xl pointer-events-none"
        style={{ background: "rgba(52,211,153,0.16)" }}
      />
      <h2 className="text-sm uppercase tracking-[0.2em] text-white/45">The Simulation</h2>
      <p className="mt-1 text-xl md:text-2xl font-semibold">
        If you cleaned up the games you actually control…
      </p>

      {/* Part 1 — backward, honest: RR left on the table */}
      <div className="mt-6 rounded-xl border border-rose-500/15 bg-rose-500/[0.04] p-4">
        <div className="text-xs uppercase tracking-widest text-white/45 flex items-center">
          RR you left on the table
          <Tooltip
            text={`The RR you'd have if you had won the ${controllable.lost} games you costed — vs how they actually went. Each costed loss is roughly a ${sim.per_game_swing} RR swing (a ~${lossMag} loss instead of a ~${rr_economy.win} win). This is a static look-back at this Act, not a prediction of where you'd climb.`}
          />
        </div>
        <div className="mt-1 text-4xl font-extrabold text-rose-300">
          <CountUp value={sim.rr_left} prefix="+" suffix=" RR" />
        </div>
        <div className="mt-1 text-xs text-white/45">
          {controllable.lost} thrown games × ~{sim.per_game_swing} RR each
        </div>
      </div>

      {/* Part 2 — realistic forward projection */}
      <div className="mt-5">
        <div className="text-xs uppercase tracking-widest text-white/45 flex items-center">
          A realistic climb — if you fixed half of them
          <Tooltip
            text={`Instead of fantasy-winning every game, this assumes you fix about HALF your thrown games (${sim.realistic.flips} of ${controllable.lost}) — a real, human improvement. Even this is optimistic: real climbs plateau as you face tougher lobbies, so treat it as a direction, not a guarantee.`}
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-4 md:gap-6">
          <div className="text-center">
            <div className="text-[10px] uppercase tracking-widest text-white/40">now</div>
            <div className="mt-1 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-lg font-bold">
              {sim.realistic.from}
            </div>
          </div>
          <div ref={arrowRef} className="text-3xl text-emerald-300 opacity-0">→</div>
          <div ref={toRef} className="text-center opacity-0">
            <div className="text-[10px] uppercase tracking-widest text-emerald-300/80">you&apos;d be</div>
            <div
              className="mt-1 rounded-xl px-5 py-3 text-2xl font-extrabold"
              style={{
                background: "linear-gradient(135deg, rgba(52,211,153,0.18), rgba(56,189,248,0.18))",
                border: "1px solid rgba(52,211,153,0.4)",
                boxShadow: "0 0 30px rgba(52,211,153,0.22)",
              }}
            >
              {sim.realistic.to}
            </div>
          </div>
          <div className="ml-auto text-right">
            <div className="text-[10px] uppercase tracking-widest text-white/40">that&apos;s</div>
            <div className="text-2xl font-extrabold text-emerald-300">
              <CountUp value={sim.realistic.rr} prefix="+" suffix=" RR" delay={500} />
            </div>
          </div>
        </div>
      </div>

      {/* stat row */}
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
          label="Absolute ceiling (win ALL)"
          value={sim.ceiling.winrate}
          suffix="%"
          sub={sim.ceiling.record}
          tone="good"
          tip={`The theoretical max: if you won literally every game you control. Nobody does (your own troll argument), so this is the ceiling, not a target. It maps to ${sim.ceiling.to}.`}
        />
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  suffix,
  sub,
  tone,
  tip,
}: {
  label: string;
  value: number;
  suffix?: string;
  sub: string;
  tone: "good" | "bad" | "neutral";
  tip?: string;
}) {
  const color = tone === "good" ? "text-emerald-300" : tone === "bad" ? "text-rose-300" : "text-sky-300";
  return (
    <div className="rounded-xl border border-white/8 bg-white/[0.02] p-4">
      <div className="text-xs uppercase tracking-widest text-white/40 flex items-center">
        {label}
        {tip && <Tooltip text={tip} />}
      </div>
      <div className={`mt-1 text-3xl font-bold ${color}`}>
        <CountUp value={value} suffix={suffix} delay={400} />
      </div>
      <div className="mt-1 text-xs text-white/45">{sub}</div>
    </div>
  );
}
