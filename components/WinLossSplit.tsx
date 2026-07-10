"use client";

import { Bar, BarChart, XAxis, YAxis } from "recharts";
import type { AnalysisResult } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";

function percentage(value: number, total: number) {
  return total ? Math.round((value / total) * 100) : 0;
}

function VerdictBar({
  heading,
  left,
  right,
  leftLabel,
  rightLabel,
  leftColor,
  rightColor,
}: {
  heading: string;
  left: number;
  right: number;
  leftLabel: string;
  rightLabel: string;
  leftColor: string;
  rightColor: string;
}) {
  const total = left + right;
  const leftPct = percentage(left, total);
  const rightPct = total ? 100 - leftPct : 0;
  const data = [{ label: heading, left: leftPct, right: rightPct }];
  const config = {
    left: { label: leftLabel, color: leftColor },
    right: { label: rightLabel, color: rightColor },
  } satisfies ChartConfig;

  return (
    <Card>
      <CardHeader className="border-b border-border">
        <CardTitle className="flex items-center justify-between uppercase tracking-[0.14em]">
          {heading}
          <Badge variant="outline" className="tabular-data">{total} games</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="p-5">
        <ChartContainer config={config} className="h-12 w-full aspect-auto">
          <BarChart data={data} layout="vertical" stackOffset="expand" accessibilityLayer margin={{ left: 0, right: 0, top: 4, bottom: 4 }}>
            <XAxis type="number" hide domain={[0, 100]} />
            <YAxis type="category" dataKey="label" hide />
            <ChartTooltip content={<ChartTooltipContent hideLabel />} />
            <Bar dataKey="left" stackId="result" fill="var(--color-left)" isAnimationActive animationDuration={500} />
            <Bar dataKey="right" stackId="result" fill="var(--color-right)" isAnimationActive animationDuration={500} />
          </BarChart>
        </ChartContainer>
        <div className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          <Legend color={leftColor} label={leftLabel} value={left} pct={leftPct} />
          <Legend color={rightColor} label={rightLabel} value={right} pct={rightPct} align="right" />
        </div>
      </CardContent>
    </Card>
  );
}

function Legend({ color, label, value, pct, align }: { color: string; label: string; value: number; pct: number; align?: "right" }) {
  return (
    <div className={`flex items-center gap-2 ${align === "right" ? "sm:justify-end" : ""}`}>
      <span className="size-2.5" style={{ backgroundColor: color }} aria-hidden="true" />
      <span className="font-semibold">{label}</span>
      <span className="tabular-data text-muted-foreground">{value} · {pct}%</span>
    </div>
  );
}

function NeutralStrip({ result }: { result: AnalysisResult }) {
  const neutralWins = result.wins_split.neutral;
  const neutralLosses = result.losses_split.neutral;
  const draws = result.buckets.draw?.n ?? result.totals.draws ?? 0;
  const total = neutralWins + neutralLosses + draws;
  if (!total) return null;

  return (
    <Card className="md:col-span-2">
      <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
        <strong className="text-sm uppercase tracking-[0.14em] text-muted-foreground">Neutral & draws</strong>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <Legend color="#e5e7eb" label="Neutral wins" value={neutralWins} pct={percentage(neutralWins, total)} />
          <Legend color="#9ca3af" label="Neutral losses" value={neutralLosses} pct={percentage(neutralLosses, total)} />
          <Legend color="#a78bfa" label="Draws" value={draws} pct={percentage(draws, total)} />
        </div>
      </CardContent>
    </Card>
  );
}

export default function WinLossSplit({ result }: { result: AnalysisResult }) {
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <VerdictBar heading="Above team, W/L" left={result.wins_split.carried} right={result.losses_split.dragged} leftColor="#34d399" rightColor="#fbbf24" leftLabel="You carried" rightLabel="Dragged down" />
      <VerdictBar heading="Below team, W/L" left={result.wins_split.got_carried} right={result.losses_split.costed} leftColor="#38bdf8" rightColor="#fb7185" leftLabel="Got carried" rightLabel="You costed" />
      <NeutralStrip result={result} />
    </div>
  );
}
