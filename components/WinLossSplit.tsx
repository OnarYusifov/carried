"use client";

import anime from "animejs";
import { useEffect, useRef } from "react";
import type { AnalysisResult } from "@/lib/types";

function Bar({
  left,
  right,
  leftPct,
  leftColor,
  rightColor,
  leftLabel,
  rightLabel,
  heading,
}: {
  left: number;
  right: number;
  leftPct: number;
  leftColor: string;
  rightColor: string;
  leftLabel: string;
  rightLabel: string;
  heading: string;
}) {
  const fill = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!fill.current) return;
    const inst = anime({
      targets: fill.current,
      width: `${leftPct}%`,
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
      <div className="mt-4 h-9 w-full overflow-hidden rounded-full" style={{ background: rightColor }}>
        <div ref={fill} className="h-full" style={{ width: 0, background: leftColor }} />
      </div>
      <div className="mt-3 flex justify-between text-sm">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: leftColor }} />
          <span className="font-semibold">{leftLabel}</span>
          <span className="text-white/50">
            {left} · {leftPct}%
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-white/50">
            {100 - leftPct}% · {right}
          </span>
          <span className="font-semibold">{rightLabel}</span>
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: rightColor }} />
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
        right={w.got_carried}
        leftPct={w.carried_pct}
        leftColor="#34d399"
        rightColor="#38bdf8"
        leftLabel="You carried"
        rightLabel="Got carried"
      />
      <Bar
        heading={`Your ${result.totals.losses} losses`}
        left={l.costed}
        right={l.dragged}
        leftPct={l.costed_pct}
        leftColor="#fb7185"
        rightColor="#fbbf24"
        leftLabel="You costed"
        rightLabel="Dragged down"
      />
    </div>
  );
}
