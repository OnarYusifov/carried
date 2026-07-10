"use client";

import { Cell, Pie, PieChart } from "recharts";
import { BUCKETS } from "@/lib/colors";
import type { AnalysisResult } from "@/lib/types";
import Tooltip from "@/components/Tooltip";
import { Card, CardContent } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";

export default function Donut({ result }: { result: AnalysisResult }) {
  const segments = BUCKETS.map((bucket) => ({
    key: bucket.key,
    name: bucket.label,
    value: result.buckets[bucket.key]?.n ?? 0,
    color: bucket.hex,
    blurb: bucket.blurb,
  }));
  const visibleSegments = segments.filter((segment) => segment.value > 0);
  const config = Object.fromEntries(segments.map((segment) => [segment.key, { label: segment.name, color: segment.color }])) satisfies ChartConfig;

  return (
    <Card>
      <CardContent className="p-0">
        <div className="grid gap-6 p-6 lg:grid-cols-[190px_minmax(0,640px)] lg:items-center lg:justify-center">
          <div className="relative mx-auto size-[185px]" role="img" aria-label={`${result.totals.games} games: ${segments.map((segment) => `${segment.name} ${segment.value}`).join(", ")}`}>
            <ChartContainer config={config} className="size-full aspect-square">
              <PieChart accessibilityLayer>
                <ChartTooltip content={<ChartTooltipContent nameKey="name" />} />
                <Pie data={visibleSegments} dataKey="value" nameKey="name" innerRadius={57} outerRadius={80} stroke="#12171f" strokeWidth={3} animationDuration={500}>
                  {visibleSegments.map((segment) => <Cell key={segment.key} fill={segment.color} />)}
                </Pie>
              </PieChart>
            </ChartContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <strong className="tabular-data text-4xl">{result.totals.games}</strong>
              <span className="text-xs uppercase tracking-widest text-muted-foreground">games</span>
            </div>
          </div>

          <div className="grid gap-px bg-border/25 sm:grid-cols-3">
            {segments.map((segment) => (
              <div key={segment.key} className="bg-card p-4">
                <div className="flex items-center gap-2 text-base font-semibold">
                  <span className="size-2.5" style={{ backgroundColor: segment.color }} aria-hidden="true" />
                  {segment.name}
                  <Tooltip text={segment.blurb} />
                </div>
                <div className="mt-3 flex items-end gap-2">
                  <strong className="tabular-data text-3xl" style={{ color: segment.color }}>{segment.value}</strong>
                  <span className="pb-1 text-sm text-muted-foreground">games</span>
                </div>
              </div>
            ))}
          </div>

        </div>

        <div className="grid border-t border-border/30 md:grid-cols-2 md:divide-x md:divide-border/30">
          <Contribution label="Wins" total={result.totals.wins} items={[
            ["Carried", result.wins_split.carried, "#34d399"],
            ["Got carried", result.wins_split.got_carried, "#38bdf8"],
            ["Neutral", result.wins_split.neutral, "#a1a1aa"],
          ]} />
          <Contribution label="Losses" total={result.totals.losses} items={[
            ["Costed", result.losses_split.costed, "#fb7185"],
            ["Dragged", result.losses_split.dragged, "#f59e0b"],
            ["Neutral", result.losses_split.neutral, "#a1a1aa"],
          ]} />
        </div>
      </CardContent>
    </Card>
  );
}

function Contribution({ label, total, items }: { label: string; total: number; items: [string, number, string][] }) {
  return (
    <div className="p-5">
      <div className="mb-3 flex items-center justify-between"><strong>{label}</strong><span className="tabular-data text-sm text-muted-foreground">{total} games</span></div>
      <div className="flex flex-wrap gap-x-5 gap-y-2">
        {items.map(([name, value, color]) => <span key={name} className="flex items-center gap-2 text-sm text-muted-foreground"><span className="size-2" style={{ backgroundColor: color }} />{name} <strong className="tabular-data text-foreground">{value}</strong></span>)}
      </div>
    </div>
  );
}
