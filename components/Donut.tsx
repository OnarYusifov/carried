"use client";

import anime from "animejs";
import { useEffect, useRef, useState } from "react";
import { BUCKETS } from "@/lib/colors";
import type { AnalysisResult } from "@/lib/types";
import CountUp from "./CountUp";

function largestRemainderPercentages(counts: number[], total: number): number[] {
  if (!total) return counts.map(() => 0);
  const raw = counts.map((n) => (n / total) * 100);
  const floors = raw.map(Math.floor);
  let remainder = 100 - floors.reduce((sum, n) => sum + n, 0);
  const order = raw
    .map((value, i) => ({ i, frac: value - Math.floor(value) }))
    .sort((a, b) => b.frac - a.frac);
  const out = [...floors];
  for (let i = 0; i < order.length && remainder > 0; i++) {
    out[order[i].i]++;
    remainder--;
  }
  return out;
}

export default function Donut({ result }: { result: AnalysisResult }) {
  const circleRefs = useRef<(SVGCircleElement | null)[]>([]);
  const [active, setActive] = useState<number | null>(null);

  const R = 80;
  const C = 2 * Math.PI * R;
  const total = result.totals.games || 1;

  const segs = BUCKETS.map((b) => {
    const n = result.buckets[b.key]?.n ?? 0;
    return { ...b, n, frac: n / total };
  });
  const displayPcts = largestRemainderPercentages(segs.map((s) => s.n), result.totals.games);

  // cumulative rotation per segment (start at top)
  let cum = 0;
  const layout = segs.map((s) => {
    const rotation = -90 + cum * 360;
    cum += s.frac;
    const len = Math.max(0, s.frac * C - 3); // -3 = small gap
    return { ...s, rotation, len };
  });

  useEffect(() => {
    const els = circleRefs.current.filter(Boolean) as SVGCircleElement[];
    els.forEach((el, i) => {
      el.style.strokeDasharray = `${layout[i].len} ${C}`;
      el.style.strokeDashoffset = `${layout[i].len}`;
    });
    const inst = anime({
      targets: els,
      strokeDashoffset: 0,
      easing: "easeOutCubic",
      duration: 900,
      delay: anime.stagger(120, { start: 200 }),
    });
    return () => inst.pause();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  return (
    <div className="panel p-6 flex flex-col lg:flex-row items-center gap-8">
      <div className="relative shrink-0">
        <svg width="220" height="220" viewBox="0 0 220 220">
          <circle cx="110" cy="110" r={R} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth="22" />
          {layout.map((s, i) => (
            <circle
              key={s.key}
              ref={(el) => { circleRefs.current[i] = el; }}
              cx="110"
              cy="110"
              r={R}
              fill="none"
              stroke={s.hex}
              strokeWidth={active === i ? 28 : 22}
              strokeLinecap="butt"
              transform={`rotate(${s.rotation} 110 110)`}
              style={{
                transition: "stroke-width 0.2s",
                cursor: "default",
              }}
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <CountUp value={result.totals.games} className="text-4xl font-bold" />
          <span className="text-xs uppercase tracking-widest text-white/40">games</span>
          <span className="mt-1 text-sm text-white/60">
            {result.totals.wins}W · {result.totals.losses}L
            {result.totals.draws ? ` · ${result.totals.draws}D` : ""}
          </span>
        </div>
      </div>

      <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 gap-3">
        {layout.map((s, i) => (
          <div
            key={s.key}
            onMouseEnter={() => setActive(i)}
            onMouseLeave={() => setActive(null)}
            className="border-2 border-white/15 bg-white/[0.02] p-3 transition hover:translate-y-0.5 hover:border-white/70 hover:bg-white/[0.06]"
          >
            <div className="flex items-center gap-2">
              <span className="h-3 w-3 border-2 border-white/60" style={{ background: s.hex }} />
              <span className="font-semibold">{s.label}</span>
              <span className="ml-auto text-lg font-bold" style={{ color: s.hex }}>
                <CountUp value={displayPcts[i] ?? 0} decimals={0} suffix="%" delay={300 + i * 100} />
              </span>
            </div>
            <p className="mt-1 text-xs text-white/45">
              {s.blurb} · {s.n} games
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}
