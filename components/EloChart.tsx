"use client";

import anime from "animejs";
import { useEffect, useRef } from "react";
import type { EloPoint } from "@/lib/types";

export default function EloChart({ series, hasGaps }: { series: EloPoint[]; hasGaps?: boolean }) {
  const lineRef = useRef<SVGPathElement>(null);
  const areaRef = useRef<SVGPathElement>(null);

  const W = 640;
  const H = 200;
  const pad = 22;

  const pts = series.filter((p) => p.ts > 0 || p.elo > 0);

  useEffect(() => {
    if (!lineRef.current) return;
    const len = lineRef.current.getTotalLength();
    lineRef.current.style.strokeDasharray = `${len}`;
    lineRef.current.style.strokeDashoffset = `${len}`;
    const a = anime({ targets: lineRef.current, strokeDashoffset: 0, easing: "easeInOutSine", duration: 1400 });
    const b = areaRef.current
      ? anime({ targets: areaRef.current, opacity: [0, 1], easing: "easeOutQuad", duration: 1200, delay: 400 })
      : null;
    return () => {
      a.pause();
      b?.pause();
    };
  }, [series]);

  if (pts.length < 2) {
    return (
      <div className="panel p-6 text-white/45 text-sm">
        Not enough ranked-RR history to chart yet (Henrik only exposes your most recent ranked games).
      </div>
    );
  }

  const elos = pts.map((p) => p.elo);
  const min = Math.min(...elos);
  const max = Math.max(...elos);
  const span = max - min || 1;
  const x = (i: number) => pad + (i * (W - 2 * pad)) / (pts.length - 1);
  const y = (e: number) => H - pad - ((e - min) / span) * (H - 2 * pad);

  const line = pts.map((p, i) => `${i ? "L" : "M"} ${x(i).toFixed(1)} ${y(p.elo).toFixed(1)}`).join(" ");
  const area = `${line} L ${x(pts.length - 1).toFixed(1)} ${H - pad} L ${x(0).toFixed(1)} ${H - pad} Z`;

  const net = pts.reduce((sum, p) => sum + p.rr_change, 0);
  const last = pts[pts.length - 1];

  return (
    <div className="panel p-6">
      <div className="flex items-end justify-between mb-3">
        <div>
          <h2 className="text-sm uppercase tracking-[0.2em] text-white/45">Available RR history</h2>
          <p className="text-xs text-white/40 mt-1">
            {hasGaps ? `${pts.length} ranked games with RR data` : `latest ${pts.length} ranked games`} · now {last.rank}
          </p>
        </div>
        <div className={`text-2xl font-extrabold ${net >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
          {net >= 0 ? "+" : ""}{net} RR
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ height: "auto" }}>
        <defs>
          <linearGradient id="eloFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#34d399" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="eloLine" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#34d399" />
          </linearGradient>
        </defs>
        <path ref={areaRef} d={area} fill="url(#eloFill)" style={{ opacity: 0 }} />
        <path ref={lineRef} d={line} fill="none" stroke="url(#eloLine)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {pts.map((p, i) => (
          <circle
            key={i}
            cx={x(i)}
            cy={y(p.elo)}
            r={i === pts.length - 1 ? 4.5 : 3}
            fill={p.rr_change > 0 ? "#34d399" : p.rr_change < 0 ? "#fb7185" : "#94a3b8"}
            stroke="#14161f"
            strokeWidth="1.5"
          >
            <title>{`${p.date} · ${p.rank} · ${p.rr_change >= 0 ? "+" : ""}${p.rr_change} RR`}</title>
          </circle>
        ))}
      </svg>
    </div>
  );
}
