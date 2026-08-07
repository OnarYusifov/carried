"use client";

import { useState } from "react";
import { RotateCcw } from "lucide-react";
import { Area, AreaChart, Brush, CartesianGrid, XAxis, YAxis, type DotItemDotProps } from "recharts";
import Tooltip from "@/components/Tooltip";
import type { EloPoint } from "@/lib/types";
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";

const chartConfig = {
  elo: { label: "Rank", color: "#34d399" },
} satisfies ChartConfig;

type RankTransition = "promotion" | "demotion" | null;
type ChartPoint = EloPoint & { transition: RankTransition };
type BrushWindow = { seriesKey: string; startIndex: number; endIndex: number };

const TIER_ORDER = ["iron", "bronze", "silver", "gold", "platinum", "diamond", "ascendant", "immortal", "radiant"];
const DEFAULT_VISIBLE_GAMES = 30;

function rankScore(rank: string) {
  const normalized = rank.toLowerCase();
  const tier = TIER_ORDER.findIndex((name) => normalized.includes(name));
  if (tier < 0) return -1;
  const division = Number.parseInt(normalized.match(/\b([1-3])\b/)?.[1] || "0", 10);
  return tier * 4 + division;
}

function RankChangeDot({ cx, cy, payload }: DotItemDotProps) {
  const point = payload as ChartPoint;
  if (!point.transition || typeof cx !== "number" || typeof cy !== "number") return null;
  const icon = point.rank_icon
    ? `/api/img?u=${encodeURIComponent(point.rank_icon)}`
    : point.rank
      ? `/api/rank-tier-icon?rank=${encodeURIComponent(point.rank)}`
      : null;
  const promoted = point.transition === "promotion";
  const color = promoted ? "#34d399" : "#fb7185";
  const offsetY = promoted ? -42 : 7;

  return (
    <g transform={`translate(${cx - 20} ${cy + offsetY})`} aria-label={`${promoted ? "Promoted" : "Demoted"} to ${point.rank}`}>
      <circle cx="20" cy="20" r="19" fill="#101820" stroke={color} strokeWidth="2" />
      {icon ? (
        <image href={icon} x="3" y="3" width="34" height="34" preserveAspectRatio="xMidYMid meet" />
      ) : null}
    </g>
  );
}

export default function EloChart({ series, hasGaps }: { series: EloPoint[]; hasGaps?: boolean }) {
  const points = series.filter((point) => point.elo > 0);
  const seriesKey = `${points[0]?.match_id || "empty"}:${points.at(-1)?.match_id || "empty"}:${points.length}`;
  const defaultWindow: BrushWindow = {
    seriesKey,
    startIndex: Math.max(0, points.length - DEFAULT_VISIBLE_GAMES),
    endIndex: Math.max(0, points.length - 1),
  };
  const [storedWindow, setStoredWindow] = useState<BrushWindow>(defaultWindow);
  const brushWindow = storedWindow.seriesKey === seriesKey ? storedWindow : defaultWindow;

  if (points.length < 2) {
    return (
      <section className="min-h-[220px] rounded-xl border border-white/20 bg-black/40 p-5 text-sm text-muted-foreground">
        <h2 className="text-3xl font-semibold tracking-[-0.04em] text-white">Available RR history</h2>
        <p className="mt-4">Not enough ranked RR history to draw a trajectory yet.</p>
      </section>
    );
  }

  const last = points[points.length - 1];
  const chartPoints: ChartPoint[] = points.map((point, index) => ({
    ...point,
    transition: index === 0
      ? null
      : rankScore(point.rank) > rankScore(points[index - 1].rank)
        ? "promotion"
        : rankScore(point.rank) < rankScore(points[index - 1].rank)
          ? "demotion"
          : null,
  }));
  const windowChanged = brushWindow.startIndex !== defaultWindow.startIndex
    || brushWindow.endIndex !== defaultWindow.endIndex;

  return (
    <section className="min-h-[423px] rounded-xl border border-white/20 bg-black/40 p-5 shadow-[0_0_0_1px_rgba(231,233,238,0.05)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center">
            <h2 className="text-3xl font-semibold tracking-[-0.04em]">Available RR history</h2>
            <Tooltip
              ariaLabel="How to zoom and pan RR history"
              text="Drag either handle in the lower range to zoom. Drag the selected range itself to pan through older ranked games. Unranked zero points are excluded."
            />
          </div>
          <p className="mt-1 text-sm text-white/55">{points.length} ranked games · now {formatRank(last.rank, last.elo)}</p>
        </div>
        <div className="flex items-center gap-2">
          {windowChanged && (
            <button
              type="button"
              onClick={() => setStoredWindow(defaultWindow)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 text-xs font-semibold text-white/70 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              <RotateCcw aria-hidden="true" className="size-3.5" />
              Reset view
            </button>
          )}
          {hasGaps && <span className="rounded-md border border-white/20 px-2 py-1 text-xs text-white/55">Partial history</span>}
        </div>
      </div>
      <ChartContainer config={chartConfig} className="mt-3 h-[324px] w-full aspect-auto">
          <AreaChart data={chartPoints} margin={{ left: 0, right: 8, top: 48, bottom: 52 }} accessibilityLayer>
            <defs>
              <linearGradient id="rr-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="var(--color-elo)" stopOpacity={0.3} />
                <stop offset="100%" stopColor="var(--color-elo)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="rgba(255,255,255,0.12)" strokeDasharray="3 5" />
            <XAxis dataKey="date" tickLine={false} axisLine={false} minTickGap={28} tickFormatter={(value) => String(value).slice(5)} />
            <YAxis
              hide
              domain={[
                (dataMin: number) => Math.floor(dataMin - 20),
                (dataMax: number) => Math.ceil(dataMax + 20),
              ]}
            />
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
            <Area type="monotone" dataKey="elo" stroke="var(--color-elo)" strokeWidth={2} fill="url(#rr-area)" dot={RankChangeDot} animationDuration={600} />
            <Brush
              ariaLabel="Zoom and pan RR history"
              dataKey="date"
              height={30}
              travellerWidth={10}
              startIndex={brushWindow.startIndex}
              endIndex={brushWindow.endIndex}
              fill="#101820"
              stroke="rgba(52,211,153,0.55)"
              tickFormatter={() => ""}
              onChange={(next) => {
                setStoredWindow({
                  seriesKey,
                  startIndex: next.startIndex ?? defaultWindow.startIndex,
                  endIndex: next.endIndex ?? defaultWindow.endIndex,
                });
              }}
            >
              <AreaChart>
                <Area
                  type="monotone"
                  dataKey="elo"
                  stroke="var(--color-elo)"
                  strokeWidth={1.5}
                  fill="url(#rr-area)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </Brush>
          </AreaChart>
      </ChartContainer>
    </section>
  );
}

function formatRank(rank: string, elo: number): string {
  const rr = Math.max(0, Math.round(elo) % 100);
  return `${rank || "Unranked"} · ${rr} RR`;
}
