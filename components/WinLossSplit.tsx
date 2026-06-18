"use client";

import anime from "animejs";
import { useEffect, useRef } from "react";
import type { AnalysisResult } from "@/lib/types";

function pct(n: number, total: number) {
  return total ? Math.round((n / total) * 100) : 0;
}

function VerdictBar({
  heading,
  total,
  left,
  right,
  leftLabel,
  rightLabel,
  leftColor,
  rightColor,
}: {
  heading: string;
  total: number;
  left: number;
  right: number;
  leftLabel: string;
  rightLabel: string;
  leftColor: string;
  rightColor: string;
}) {
  const fill = useRef<HTMLDivElement>(null);
  const leftPct = pct(left, total);
  const rightPct = total ? 100 - leftPct : 0;

  useEffect(() => {
    if (!fill.current) return;
    const inst = anime({
      targets: fill.current,
      width: total ? "100%" : "0%",
      easing: "easeOutExpo",
      duration: 1100,
      delay: 200,
    });
    return () => inst.pause();
  }, [total]);

  return (
    <div className="panel p-5">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm uppercase tracking-widest text-white/45">{heading}</h3>
        <span className="text-sm font-bold text-white/70">{total}</span>
      </div>
      <div className="mt-4 h-9 w-full overflow-hidden border-2 border-white/80 bg-black">
        <div ref={fill} className="flex h-full" style={{ width: 0 }}>
          <div className="h-full" style={{ width: `${leftPct}%`, background: leftColor }} />
          <div className="h-full" style={{ width: `${rightPct}%`, background: rightColor }} />
        </div>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-2">
        <Legend color={leftColor} label={leftLabel} value={left} pct={leftPct} />
        <Legend color={rightColor} label={rightLabel} value={right} pct={rightPct} align="right" />
      </div>
    </div>
  );
}

function Legend({
  color,
  label,
  value,
  pct,
  align,
}: {
  color: string;
  label: string;
  value: number;
  pct: number;
  align?: "right";
}) {
  return (
    <div className={`flex items-center gap-2 ${align === "right" ? "sm:justify-end" : ""}`}>
      <span className="h-2.5 w-2.5 border-2 border-white/60" style={{ background: color }} />
      <span className="font-semibold">{label}</span>
      <span className="text-white/50">
        {value} · {pct}%
      </span>
    </div>
  );
}

function NeutralStrip({ result }: { result: AnalysisResult }) {
  const neutralWins = result.wins_split.neutral;
  const neutralLosses = result.losses_split.neutral;
  const draws = result.buckets.draw?.n ?? result.totals.draws ?? 0;
  const total = neutralWins + neutralLosses + draws;
  if (!total) return null;

  const winPct = pct(neutralWins, total);
  const lossPct = pct(neutralLosses, total);
  const drawPct = Math.max(0, 100 - winPct - lossPct);

  return (
    <div className="panel p-4 md:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm uppercase tracking-widest text-white/45">Neutral / draws</h3>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <Legend color="#e5e7eb" label="Neutral wins" value={neutralWins} pct={winPct} />
          <Legend color="#9ca3af" label="Neutral losses" value={neutralLosses} pct={lossPct} />
          <Legend color="#a78bfa" label="Draws" value={draws} pct={drawPct} />
        </div>
      </div>
    </div>
  );
}

export default function WinLossSplit({ result }: { result: AnalysisResult }) {
  const aboveWins = result.wins_split.carried;
  const aboveLosses = result.losses_split.dragged;
  const belowWins = result.wins_split.got_carried;
  const belowLosses = result.losses_split.costed;

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <VerdictBar
        heading="Above team games"
        total={aboveWins + aboveLosses}
        left={aboveWins}
        right={aboveLosses}
        leftColor="#34d399"
        rightColor="#fbbf24"
        leftLabel="You carried"
        rightLabel="Dragged down"
      />
      <VerdictBar
        heading="Below team games"
        total={belowWins + belowLosses}
        left={belowWins}
        right={belowLosses}
        leftColor="#38bdf8"
        rightColor="#fb7185"
        leftLabel="Got carried"
        rightLabel="You costed"
      />
      <NeutralStrip result={result} />
    </div>
  );
}
