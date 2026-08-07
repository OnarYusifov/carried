"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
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
const DESKTOP_VISIBLE_GAMES = 30;
const MOBILE_VISIBLE_GAMES = 12;
const MIN_VISIBLE_GAMES = 6;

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
  const [compactView, setCompactView] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 639px)");
    const syncView = () => setCompactView(media.matches);
    syncView();
    media.addEventListener("change", syncView);
    return () => media.removeEventListener("change", syncView);
  }, []);

  const dataKey = `${points[0]?.match_id || "empty"}:${points.at(-1)?.match_id || "empty"}:${points.length}`;
  const seriesKey = `${dataKey}:${compactView ? "compact" : "wide"}`;
  const defaultVisibleGames = compactView ? MOBILE_VISIBLE_GAMES : DESKTOP_VISIBLE_GAMES;
  const defaultWindow: BrushWindow = {
    seriesKey,
    startIndex: Math.max(0, points.length - defaultVisibleGames),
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
  const visibleGames = brushWindow.endIndex - brushWindow.startIndex + 1;
  const canPanOlder = brushWindow.startIndex > 0;
  const canPanNewer = brushWindow.endIndex < chartPoints.length - 1;
  const canZoomIn = visibleGames > Math.min(MIN_VISIBLE_GAMES, chartPoints.length);
  const canZoomOut = visibleGames < chartPoints.length;

  const setChartWindow = (startIndex: number, endIndex: number) => {
    setStoredWindow({ seriesKey, startIndex, endIndex });
  };

  const panChart = (direction: -1 | 1) => {
    const step = Math.max(1, Math.floor(visibleGames * 0.6));
    const maxStart = Math.max(0, chartPoints.length - visibleGames);
    const startIndex = Math.max(0, Math.min(maxStart, brushWindow.startIndex + direction * step));
    setChartWindow(startIndex, startIndex + visibleGames - 1);
  };

  const zoomChart = (direction: "in" | "out") => {
    const nextVisibleGames = direction === "in"
      ? Math.max(Math.min(MIN_VISIBLE_GAMES, chartPoints.length), Math.floor(visibleGames * 0.65))
      : Math.min(chartPoints.length, Math.ceil(visibleGames * 1.5));
    const maxStart = Math.max(0, chartPoints.length - nextVisibleGames);
    const center = (brushWindow.startIndex + brushWindow.endIndex) / 2;
    const centeredStart = Math.round(center - (nextVisibleGames - 1) / 2);
    const startIndex = brushWindow.endIndex === chartPoints.length - 1
      ? maxStart
      : brushWindow.startIndex === 0
        ? 0
        : Math.max(0, Math.min(maxStart, centeredStart));
    setChartWindow(startIndex, startIndex + nextVisibleGames - 1);
  };

  return (
    <section className="min-h-[423px] rounded-xl border border-white/20 bg-black/40 p-5 shadow-[0_0_0_1px_rgba(231,233,238,0.05)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center">
            <h2 className="text-2xl font-semibold tracking-[-0.03em] sm:text-3xl">Available RR history</h2>
            <Tooltip
              ariaLabel="How to zoom and pan RR history"
              text="On mobile, use the controls below the chart. On larger screens, drag either lower handle to zoom or drag the selected range to pan. Unranked zero points are excluded."
            />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{points.length} ranked games · now {formatRank(last.rank, last.elo)}</p>
        </div>
        <div className="flex items-center gap-2">
          {windowChanged && (
            <button
              type="button"
              onClick={() => setStoredWindow(defaultWindow)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 text-xs font-semibold text-foreground/75 transition-colors hover:bg-white/[0.06] hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:min-h-9"
            >
              <RotateCcw aria-hidden="true" className="size-3.5" />
              Reset view
            </button>
          )}
          {hasGaps && <span className="rounded-md border border-white/20 px-2 py-1 text-xs text-muted-foreground">Partial history</span>}
        </div>
      </div>
      <ChartContainer config={chartConfig} className="mt-3 h-[292px] w-full touch-pan-y aspect-auto sm:h-[324px]">
          <AreaChart data={chartPoints} margin={{ left: 0, right: 8, top: 48, bottom: compactView ? 12 : 52 }} accessibilityLayer>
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
            {!compactView && (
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
            )}
          </AreaChart>
      </ChartContainer>
      <div className="mt-2 sm:hidden">
        <span aria-live="polite" className="block text-center text-xs font-semibold text-muted-foreground tabular-nums">
          Games {brushWindow.startIndex + 1}–{brushWindow.endIndex + 1} of {chartPoints.length}
        </span>
        <div role="group" aria-label="RR chart controls" className="mt-2 grid grid-cols-4 gap-2">
          <ChartControl label="Pan to older games" disabled={!canPanOlder} onClick={() => panChart(-1)}>
            <ChevronLeft aria-hidden="true" className="size-5" />
          </ChartControl>
          <ChartControl label="Zoom out" disabled={!canZoomOut} onClick={() => zoomChart("out")}>
            <ZoomOut aria-hidden="true" className="size-[18px]" />
          </ChartControl>
          <ChartControl label="Zoom in" disabled={!canZoomIn} onClick={() => zoomChart("in")}>
            <ZoomIn aria-hidden="true" className="size-[18px]" />
          </ChartControl>
          <ChartControl label="Pan to newer games" disabled={!canPanNewer} onClick={() => panChart(1)}>
            <ChevronRight aria-hidden="true" className="size-5" />
          </ChartControl>
        </div>
      </div>
    </section>
  );
}

function ChartControl({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="grid h-11 w-full place-items-center rounded-md border border-border/70 bg-white/[0.035] text-foreground/80 transition-[background-color,color,transform] active:scale-[0.96] active:bg-white/[0.09] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-30 disabled:active:scale-100"
    >
      {children}
    </button>
  );
}

function formatRank(rank: string, elo: number): string {
  const rr = Math.max(0, Math.round(elo) % 100);
  return `${rank || "Unranked"} · ${rr} RR`;
}
