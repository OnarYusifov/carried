"use client";

import anime from "animejs";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { BUCKET_BY_KEY } from "@/lib/colors";
import type { AnalysisResult, Bucket } from "@/lib/types";

const SHORT: Record<Bucket, string> = {
  carried: "Carried",
  got_carried: "Got carried",
  dragged: "Dragged",
  costed: "Costed",
  neutral: "Neutral",
  draw: "Draw",
};

export default function MatchHistory({ result }: { result: AnalysisResult }) {
  const wrap = useRef<HTMLDivElement>(null);
  const q = `riot=${encodeURIComponent(result.riot)}&region=${encodeURIComponent(result.region)}`;

  useEffect(() => {
    if (!wrap.current) return;
    const inst = anime({
      targets: wrap.current.querySelectorAll("[data-row]"),
      opacity: [0, 1],
      translateX: [-10, 0],
      easing: "easeOutCubic",
      duration: 450,
      delay: anime.stagger(28),
    });
    return () => inst.pause();
  }, [result]);

  return (
    <div className="panel p-5 md:p-6">
      <h2 className="text-sm uppercase tracking-[0.2em] text-white/45 mb-4">
        Career · {result.games.length} games this Act
      </h2>
      <div ref={wrap} className="flex flex-col gap-1.5">
        {result.games.map((g) => {
          const meta = BUCKET_BY_KEY[g.bucket];
          const win = g.result === "Win";
          const resultColor = g.result === "Draw" ? "#a78bfa" : win ? "#34d399" : "#fb7185";
          return (
            <Link
              key={g.id}
              href={`/match/${g.id}?${q}`}
              data-row
              className="group grid grid-cols-[auto_1fr_auto] sm:grid-cols-[6px_120px_1fr_auto_auto_auto] items-center gap-3 border-2 border-white/15 bg-white/[0.02] px-3 py-2.5 transition opacity-0 hover:translate-y-0.5 hover:border-white/70 hover:bg-white/[0.08]"
            >
              <span className="h-8 w-1.5 border-2 border-white/50" style={{ background: resultColor }} />

              <div className="min-w-0">
                <div className="font-semibold truncate">{g.map}</div>
                <div className="text-xs text-white/40 truncate">{g.agent} · {g.date.slice(5)}</div>
              </div>

              <div className="hidden sm:flex items-center gap-2">
                <span
                  className="border-2 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide"
                  style={{ background: `${meta.hex}22`, color: meta.hex }}
                >
                  {SHORT[g.bucket]}
                </span>
              </div>

              <div className={`text-sm font-bold ${g.result === "Draw" ? "text-violet-300" : win ? "text-emerald-300" : "text-rose-300"}`}>
                {g.score}
              </div>

              <div className="hidden sm:block text-right">
                <div className="text-sm font-semibold">{g.acs} <span className="text-white/35 text-xs font-normal">ACS</span></div>
                <div className="text-xs text-white/40">{g.kda} · {g.kast}% KAST</div>
              </div>

              <div className="flex items-center gap-2 justify-end w-16">
                {g.rr != null && (
                  <span className={`text-sm font-bold ${g.rr >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
                    {g.rr >= 0 ? "+" : ""}{g.rr}
                  </span>
                )}
                <span className="text-white/25 group-hover:text-white/60 transition">›</span>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
