"use client";

import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import type { EloPoint } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";

const chartConfig = {
  elo: { label: "Rank", color: "#38bdf8" },
} satisfies ChartConfig;

export default function EloChart({ series, hasGaps }: { series: EloPoint[]; hasGaps?: boolean }) {
  const points = series.filter((point) => point.ts > 0 || point.elo > 0);

  if (points.length < 2) {
    return (
      <Card>
        <CardContent className="p-6 text-sm text-muted-foreground">
          Not enough ranked RR history to draw a trajectory yet.
        </CardContent>
      </Card>
    );
  }

  const net = points.reduce((sum, point) => sum + point.rr_change, 0);
  const last = points[points.length - 1];

  return (
    <Card>
      <CardHeader className="border-b border-border">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <CardTitle className="uppercase tracking-[0.16em]">Available RR history</CardTitle>
            <CardDescription className="mt-1">
              {points.length} ranked games with RR data · now {formatRank(last.rank, last.elo)}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            {hasGaps && <Badge variant="outline">Partial history</Badge>}
            <strong className={`tabular-data text-2xl ${net >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
              {net >= 0 ? "+" : ""}{net} RR
            </strong>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-4 sm:p-6">
        <ChartContainer config={chartConfig} className="h-[260px] w-full aspect-auto">
          <AreaChart data={points} margin={{ left: 0, right: 8, top: 8, bottom: 0 }} accessibilityLayer>
            <defs>
              <linearGradient id="rr-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-elo)" stopOpacity={0.3} />
                <stop offset="100%" stopColor="var(--color-elo)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} strokeDasharray="3 5" />
            <XAxis dataKey="date" tickLine={false} axisLine={false} minTickGap={28} tickFormatter={(value) => String(value).slice(5)} />
            <YAxis hide domain={["dataMin - 20", "dataMax + 20"]} />
            <ChartTooltip
              content={
                <ChartTooltipContent
                  labelKey="date"
                  formatter={(value, _name, item) => (
                    <div className="flex min-w-40 items-center justify-between gap-4">
                      <span className="text-muted-foreground">{formatRank(item.payload.rank, Number(value))}</span>
                      <strong className="tabular-data">{item.payload.rr_change >= 0 ? "+" : ""}{item.payload.rr_change} RR</strong>
                    </div>
                  )}
                />
              }
            />
            <Area type="monotone" dataKey="elo" stroke="var(--color-elo)" strokeWidth={2} fill="url(#rr-area)" animationDuration={600} />
          </AreaChart>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}

function formatRank(rank: string, elo: number): string {
  const rr = Math.max(0, Math.round(elo) % 100);
  return `${rank || "Unranked"} · ${rr} RR`;
}
