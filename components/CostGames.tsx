"use client";

import anime from "animejs";
import { useEffect, useRef } from "react";
import type { AnalysisResult } from "@/lib/types";

export default function CostGames({ result }: { result: AnalysisResult }) {
  const wrap = useRef<HTMLDivElement>(null);
  const games = result.cost_games;

  useEffect(() => {
    if (!wrap.current) return;
    const inst = anime({
      targets: wrap.current.querySelectorAll("[data-card]"),
      opacity: [0, 1],
      translateY: [16, 0],
      easing: "easeOutCubic",
      duration: 600,
      delay: anime.stagger(70),
    });
    return () => inst.pause();
  }, [result]);

  if (!games.length)
    return (
      <div className="panel p-6 text-white/60">
        No games you costed in this Act — clean play. 🎯
      </div>
    );

  const avgDeaths = (games.reduce((s, g) => s + g.deaths, 0) / games.length).toFixed(1);

  return (
    <div>
      <div className="flex items-end justify-between mb-3">
        <h2 className="text-sm uppercase tracking-[0.2em] text-white/45">
          The {games.length} games you costed
        </h2>
        <span className="text-xs text-white/40">avg {avgDeaths} deaths/game</span>
      </div>
      <div ref={wrap} className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {games.map((g, i) => (
          <div
            key={i}
            data-card
            className="rounded-xl border border-rose-500/15 bg-rose-500/[0.03] p-4 opacity-0"
          >
            <div className="flex items-center justify-between">
              <div className="font-semibold">
                {g.map} <span className="text-white/40">·</span>{" "}
                <span className="text-white/60">{g.agent}</span>
              </div>
              <div className="text-sm text-rose-300 font-semibold">{g.score}</div>
            </div>
            <div className="mt-2 grid grid-cols-4 gap-2 text-center">
              <Metric label="ACS" value={g.acs} />
              <Metric label="K/D/A" value={g.kda} />
              <Metric label="deaths/rd" value={g.dpr} highlight={g.dpr >= 0.8} />
              <Metric label="HS%" value={`${g.hs}`} highlight={g.hs < 25} />
            </div>
            <p className="mt-3 text-xs text-white/55 leading-relaxed">
              <span className="text-rose-300 font-semibold">Why: </span>
              {g.verdict}
            </p>
            <div className="mt-1 text-[11px] text-white/30">
              {g.date}
              {g.rr != null ? ` · ${g.rr > 0 ? "+" : ""}${g.rr} RR` : ""} · {g.acs_vs_team} ACS vs team
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Metric({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string | number;
  highlight?: boolean;
}) {
  return (
    <div>
      <div className={`text-base font-bold ${highlight ? "text-rose-300" : "text-white/90"}`}>{value}</div>
      <div className="text-[10px] uppercase tracking-wider text-white/35">{label}</div>
    </div>
  );
}
