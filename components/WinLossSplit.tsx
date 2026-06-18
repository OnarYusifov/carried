"use client";

import anime from "animejs";
import { useEffect, useRef } from "react";
import type { AnalysisResult } from "@/lib/types";

function Bar({
  left,
  middle,
  right,
  leftPct,
  middlePct,
  rightPct,
  leftColor,
  middleColor,
  rightColor,
  leftLabel,
  middleLabel,
  rightLabel,
  heading,
}: {
  left: number;
  middle: number;
  right: number;
  leftPct: number;
  middlePct: number;
  rightPct: number;
  leftColor: string;
  middleColor: string;
  rightColor: string;
  leftLabel: string;
  middleLabel: string;
  rightLabel: string;
  heading: string;
}) {
  const fill = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!fill.current) return;
    const inst = anime({
      targets: fill.current,
        width: `${leftPct + middlePct + rightPct}%`,
        easing: "easeOutExpo",
        duration: 1300,
        delay: 250,
    });
    return () => inst.pause();
  }, [leftPct]);

  return (
    <div className="panel p-5">
      <div className="flex items-baseline justify-between">
        <h3 className="text-sm uppercase tracking-widest text-white/45">{heading}</h3>
      </div>
      <div className="mt-4 h-9 w-full overflow-hidden border-2 border-white/80 bg-black">
        <div ref={fill} className="flex h-full" style={{ width: 0 }}>
          <div className="h-full" style={{ width: `${leftPct}%`, background: leftColor }} />
          <div className="h-full" style={{ width: `${middlePct}%`, background: middleColor }} />
          <div className="h-full" style={{ width: `${rightPct}%`, background: rightColor }} />
        </div>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 border-2 border-white/60" style={{ background: leftColor }} />
          <span className="font-semibold">{leftLabel}</span>
          <span className="text-white/50">
            {left} · {leftPct}%
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 border-2 border-white/60" style={{ background: middleColor }} />
          <span className="font-semibold">{middleLabel}</span>
          <span className="text-white/50">
            {middle} · {middlePct}%
          </span>
        </div>
        <div className="flex items-center gap-2 sm:justify-end">
          <span className="h-2.5 w-2.5 border-2 border-white/60" style={{ background: rightColor }} />
          <span className="font-semibold">{rightLabel}</span>
          <span className="text-white/50">
            {right} · {rightPct}%
          </span>
        </div>
      </div>
    </div>
  );
}

export default function WinLossSplit({ result }: { result: AnalysisResult }) {
  const w = result.wins_split;
  const l = result.losses_split;
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <Bar
        heading={`Your ${result.totals.wins} wins`}
        left={w.carried}
        middle={w.neutral}
        right={w.got_carried}
        leftPct={w.carried_pct}
        middlePct={w.neutral_pct}
        rightPct={w.got_carried_pct}
        leftColor="#34d399"
        middleColor="#e5e7eb"
        rightColor="#38bdf8"
        leftLabel="You carried"
        middleLabel="Neutral"
        rightLabel="Got carried"
      />
      <Bar
        heading={`Your ${result.totals.losses} losses`}
        left={l.costed}
        middle={l.neutral}
        right={l.dragged}
        leftPct={l.costed_pct}
        middlePct={l.neutral_pct}
        rightPct={l.dragged_pct}
        leftColor="#fb7185"
        middleColor="#e5e7eb"
        rightColor="#fbbf24"
        leftLabel="You costed"
        middleLabel="Neutral"
        rightLabel="Dragged down"
      />
    </div>
  );
}
