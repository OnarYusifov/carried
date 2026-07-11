"use client";

import { BUCKET_BY_KEY } from "@/lib/colors";
import type { AnalysisResult, Bucket } from "@/lib/types";
import Tooltip from "@/components/Tooltip";

type Segment = { key: Bucket; value: number };

export default function Donut({ result }: { result: AnalysisResult }) {
  const wins: Segment[] = [
    { key: "carried", value: result.wins_split.carried },
    { key: "got_carried", value: result.wins_split.got_carried },
    { key: "neutral", value: result.wins_split.neutral },
  ];
  const losses: Segment[] = [
    { key: "costed", value: result.losses_split.costed },
    { key: "dragged", value: result.losses_split.dragged },
    { key: "neutral", value: result.losses_split.neutral },
  ];
  const legend: Bucket[] = ["carried", "got_carried", "costed", "dragged", "neutral", "draw"];

  return (
    <section className="rounded-xl border border-white/20 bg-black/40 p-5 shadow-[0_0_0_1px_rgba(231,233,238,0.05)]" aria-label="Match outcome breakdown">
      <OutcomeGroup label="Wins" total={result.totals.wins} segments={wins} />
      <OutcomeGroup label="Losses" total={result.totals.losses} segments={losses} className="mt-4" />

      <div className="mt-4 grid grid-cols-2 overflow-hidden border border-white/20">
        {legend.map((key) => {
          const meta = BUCKET_BY_KEY[key];
          const value = result.buckets[key]?.n ?? 0;
          return (
            <div
              key={key}
              className="flex min-h-11 items-center justify-center gap-1.5 border border-current/70 px-2 text-center text-base"
              style={{ color: meta.hex }}
            >
              <span>{meta.label}</span>
              <span className="tabular-data text-xs opacity-65">{value}</span>
              <Tooltip text={meta.blurb} />
            </div>
          );
        })}
      </div>
    </section>
  );
}

function OutcomeGroup({ label, total, segments, className = "" }: { label: string; total: number; segments: Segment[]; className?: string }) {
  return (
    <div className={className}>
      <div className="mb-2 flex items-center justify-between text-xl tracking-[-0.04em]">
        <h2>{label}</h2>
        <span className="tabular-data">{total} games</span>
      </div>
      <div className="flex h-[51px] w-full overflow-hidden bg-white/8" role="img" aria-label={`${label}: ${segments.map(({ key, value }) => `${BUCKET_BY_KEY[key].label} ${value}`).join(", ")}`}>
        {segments.filter(({ value }) => value > 0).map(({ key, value }) => {
          const meta = BUCKET_BY_KEY[key];
          const percent = total ? (value / total) * 100 : 0;
          return (
            <div
              key={key}
              className="tabular-data flex h-full shrink-0 items-center justify-center text-2xl text-black"
              style={{ width: `${percent}%`, backgroundColor: meta.hex }}
              title={`${meta.label}: ${value}`}
            >
              {value}
            </div>
          );
        })}
      </div>
    </div>
  );
}
