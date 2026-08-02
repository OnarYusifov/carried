"use client";

import { useMemo } from "react";
import { CheckCircle2, CircleDashed, Crosshair, Database, Flag, ShieldAlert, Swords } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { metricRegistry } from "@/lib/replay/metric-registry";
import type { MetricDefinition, MetricResult, MetricStatus } from "@/lib/replay/contracts";
import type { MatchDetail, MatchPlayer } from "@/lib/types";
import { cn } from "@/lib/utils";

export const REPLAY_TABS = [
  { key: "overview", label: "Overview" },
  { key: "rounds", label: "Rounds" },
  { key: "2d-replay", label: "2D Replay" },
  { key: "combat", label: "Combat" },
  { key: "aim", label: "Aim" },
  { key: "movement", label: "Movement" },
  { key: "duels", label: "Duels & Teamplay" },
  { key: "utility", label: "Utility" },
  { key: "economy", label: "Economy" },
  { key: "map", label: "Map" },
  { key: "highlights", label: "Highlights" },
] as const;

export type ReplayTabKey = (typeof REPLAY_TABS)[number]["key"];

export function RoundEvidenceRail({ data, selectedRound, onSelect }: {
  data: MatchDetail;
  selectedRound: number;
  onSelect: (round: number) => void;
}) {
  return (
    <section aria-label="Round evidence rail" className="border-x border-b border-border/40 bg-card px-3 py-3">
      <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <span className="sticky left-0 z-10 flex min-h-9 shrink-0 items-center gap-1.5 bg-card pr-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
          <Flag className="size-3.5" /> Rounds
        </span>
        {data.round_summaries.map((round) => (
          <button
            key={round.number}
            type="button"
            aria-label={`Round ${round.number}, ${round.kills.length} eliminations`}
            aria-pressed={selectedRound === round.number}
            onClick={() => onSelect(round.number)}
            className={cn(
              "grid min-h-9 min-w-9 place-items-center rounded-md border border-border/60 bg-transparent px-2 text-xs font-semibold tabular-nums text-muted-foreground transition-colors hover:border-sky-400/50 hover:text-foreground",
              selectedRound === round.number && "border-sky-400/60 bg-sky-400/10 text-sky-200",
            )}
          >
            {round.number}
          </button>
        ))}
      </div>
    </section>
  );
}

export function ReplayMetricView({ tab, player, report, coverage }: {
  tab: Exclude<ReplayTabKey, "overview" | "rounds" | "2d-replay">;
  player: MatchPlayer;
  report: Record<string, unknown> | null;
  coverage: boolean;
}) {
  const definitions = useMemo(() => definitionsForTab(tab), [tab]);
  const replayResults = useMemo(() => metricResults(report, player), [report, player]);

  return (
    <section aria-labelledby="replay-domain-title" className="min-w-0 overflow-hidden rounded-xl border border-border/40 bg-card">
      <header className="border-b border-border/40 px-5 py-5 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.1em] text-sky-300">Registered beta catalog</p>
            <h2 id="replay-domain-title" className="mt-2 text-2xl font-normal tracking-[-0.03em]">{REPLAY_TABS.find((item) => item.key === tab)?.label}</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{domainDescription(tab)}</p>
          </div>
          <Badge variant={coverage ? "success" : "muted"}>{coverage ? "Compact replay report ready" : "Replay required"}</Badge>
        </div>
      </header>
      <div className="divide-y divide-border/35">
        {definitions.map((definition) => {
          const result = replayResults.get(definition.id) || henrikResult(definition.id, player);
          const status = result?.status || "unavailable";
          return <MetricLedgerRow key={definition.id} definition={definition} result={result} status={status} />;
        })}
      </div>
      {!definitions.length && <p className="p-6 text-sm text-muted-foreground">No metrics are registered for this view yet.</p>}
    </section>
  );
}

export function RoundEvidenceView({ data, roundNumber, report }: {
  data: MatchDetail;
  roundNumber: number;
  report: Record<string, unknown> | null;
}) {
  const round = data.round_summaries.find((item) => item.number === roundNumber) || data.round_summaries[0];
  const roundResults = metricResults(report);
  const definitions = metricRegistry.filter((definition) => definition.domain === "round-impact");

  return (
    <section className="min-w-0 overflow-hidden rounded-xl border border-border/40 bg-card" aria-labelledby="round-title">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border/40 px-5 py-5 sm:px-6">
        <div><p className="text-xs font-semibold uppercase tracking-[0.1em] text-sky-300">Henrik round evidence</p><h2 id="round-title" className="mt-2 text-2xl font-normal tracking-[-0.03em]">Round {round?.number || roundNumber}</h2></div>
        <p className="text-sm text-muted-foreground">{round?.kills.length || 0} recorded eliminations</p>
      </header>
      <div className="grid lg:grid-cols-[minmax(17rem,.65fr)_minmax(0,1.35fr)]">
        <div className="border-b border-border/40 p-5 lg:border-b-0 lg:border-r sm:p-6">
          <h3 className="text-sm font-semibold">Elimination timeline</h3>
          <div className="mt-4 space-y-1">
            {round?.kills.length ? round.kills.map((kill, index) => (
              <div key={`${kill.timeMs}-${index}`} className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-3 border-t border-border/35 py-3 text-xs first:border-0">
                <span className="font-semibold tabular-nums text-sky-300">{formatClock(kill.timeMs)}</span>
                <span className="min-w-0"><span className="font-semibold text-foreground">{kill.killer}</span><span className="mx-1.5 text-muted-foreground">→</span><span className="text-muted-foreground">{kill.victim}</span></span>
              </div>
            )) : <p className="text-sm leading-6 text-muted-foreground">No kill events were returned for this round. Carried does not infer missing events.</p>}
          </div>
        </div>
        <div className="divide-y divide-border/35">
          {definitions.map((definition) => {
            const result = roundResults.get(definition.id);
            return <MetricLedgerRow key={definition.id} definition={definition} result={result} status={result?.status || "unavailable"} compact />;
          })}
        </div>
      </div>
    </section>
  );
}

function MetricLedgerRow({ definition, result, status, compact = false }: {
  definition: MetricDefinition;
  result?: Partial<MetricResult> & { source?: string };
  status: MetricStatus;
  compact?: boolean;
}) {
  const exact = status === "exact" || status === "derived";
  return (
    <div className={cn("grid gap-3 px-5 py-4 sm:grid-cols-[minmax(11rem,.7fr)_minmax(16rem,1.3fr)_8rem] sm:items-center sm:px-6", compact && "sm:grid-cols-[minmax(10rem,.7fr)_minmax(13rem,1.3fr)_7rem]")}>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{humanizeMetricId(definition.id)}</p>
        <code className="mt-1 block truncate text-xs text-muted-foreground">{definition.id}</code>
      </div>
      <div>
        <p className="text-xs leading-5 text-muted-foreground">{definition.definition}</p>
        <p className="mt-1 text-xs leading-4 text-muted-foreground/75">Eligible: {definition.eligibility}. Excludes {definition.exclusions.length ? definition.exclusions.join(", ") : "nothing beyond the registered eligibility rules"}.</p>
      </div>
      <div className="flex items-center justify-between gap-3 sm:block sm:text-right">
        <p className={cn("text-lg font-semibold tabular-nums", exact ? "text-foreground" : "text-muted-foreground")}>{formatResult(result?.value, definition.unit)}</p>
        <Badge className="mt-1" variant={status === "exact" ? "success" : status === "derived" ? "secondary" : status === "proxy" || status === "estimated" ? "warning" : "muted"}>
          {status}
        </Badge>
        <p className="mt-1 text-xs text-muted-foreground">{result?.source || (status === "unavailable" ? `Needs ${definition.releaseGate}` : `${Math.round((result?.coverage || 0) * 100)}% coverage`)}</p>
      </div>
    </div>
  );
}

function definitionsForTab(tab: Exclude<ReplayTabKey, "overview" | "rounds" | "2d-replay">): MetricDefinition[] {
  const domains: Record<typeof tab, MetricDefinition["domain"][]> = {
    combat: ["match", "combat"],
    aim: ["combat"],
    movement: ["movement"],
    duels: ["duels"],
    utility: ["abilities"],
    economy: ["economy"],
    map: ["spatial"],
    highlights: ["round-impact", "coaching"],
  };
  let definitions = metricRegistry.filter((definition) => domains[tab].includes(definition.domain));
  if (tab === "aim") definitions = definitions.filter((definition) => /accuracy|headshot|reaction|crosshair|spray|bullet|tt[dk]/.test(definition.id));
  if (tab === "combat") definitions = definitions.filter((definition) => !/accuracy|headshot|reaction|crosshair|spray|bullet|tt[dk]/.test(definition.id));
  return definitions;
}

function henrikResult(metricId: string, player: MatchPlayer): (Partial<MetricResult> & { source: string }) | undefined {
  const values: Record<string, number> = {
    "match.kills": player.kills,
    "match.deaths": player.deaths,
    "match.assists": player.assists,
    "match.kd_ratio": player.kd,
    "match.damage_difference_per_round": player.damage_delta,
    "match.kast": player.kast,
    "combat.true_headshot_rate": player.hs,
  };
  const value = values[metricId];
  return value === undefined ? undefined : { value, status: "derived", coverage: 1, source: "Henrik Match API" };
}

function metricResults(
  report: Record<string, unknown> | null,
  selectedPlayer?: MatchPlayer,
): Map<string, Partial<MetricResult>> {
  const results = new Map<string, Partial<MetricResult>>();
  if (!report) return results;
  const candidates: unknown[] = [];
  if (Array.isArray(report.metrics)) candidates.push(...report.metrics);
  const reportPlayers = Array.isArray(report.players)
    ? report.players.filter((value): value is Record<string, unknown> => Boolean(value && typeof value === "object"))
    : [];
  const matchedPlayer = selectedPlayer
    ? reportPlayers.find((value) => matchesRosterPlayer(value.identity, selectedPlayer))
    : reportPlayers.length === 1 ? reportPlayers[0] : undefined;
  const metrics = matchedPlayer?.metrics;
  if (Array.isArray(metrics)) candidates.push(...metrics);
  else if (metrics && typeof metrics === "object") {
    for (const [metricId, value] of Object.entries(metrics as Record<string, unknown>)) {
      if (typeof value === "number") candidates.push({ metricId, value, status: "derived", coverage: 1 });
      else if (value && typeof value === "object") candidates.push({ metricId, ...(value as Record<string, unknown>) });
    }
  }
  for (const candidate of candidates) {
    if (!candidate || typeof candidate !== "object") continue;
    const value = candidate as Record<string, unknown>;
    if (typeof value.metricId === "string") results.set(value.metricId, value as unknown as Partial<MetricResult>);
  }
  return results;
}

function matchesRosterPlayer(identityValue: unknown, player: MatchPlayer): boolean {
  if (!identityValue || typeof identityValue !== "object") return false;
  const identity = identityValue as Record<string, unknown>;
  if (player.puuid && typeof identity.puuid === "string" && identity.puuid.toLowerCase() === player.puuid.toLowerCase()) return true;
  return typeof identity.gameName === "string" && typeof identity.tagLine === "string"
    && identity.gameName.toLowerCase() === player.name.toLowerCase()
    && identity.tagLine.toLowerCase() === player.tag.toLowerCase();
}

function humanizeMetricId(id: string): string {
  return id.split(".").slice(1).join(" ").replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatResult(value: unknown, unit: MetricDefinition["unit"]): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const rendered = Number.isInteger(value) ? String(value) : value.toFixed(1);
  if (unit === "percent") return `${rendered}%`;
  if (unit === "milliseconds") return `${rendered} ms`;
  if (unit === "seconds") return `${rendered} s`;
  if (unit === "degrees") return `${rendered}°`;
  return rendered;
}

function formatClock(timeMs: number): string {
  const seconds = Math.max(0, Math.round(timeMs / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function domainDescription(tab: string): string {
  const descriptions: Record<string, string> = {
    combat: "Damage, kills, survival and engagement outcomes from Match API facts plus replay evidence when available.",
    aim: "Shot accuracy, first-bullet discipline, crosshair correction, reaction timing and spray behavior.",
    movement: "Stopped shots, movement error, counter-strafing, pathing and movement during engagements.",
    duels: "Opening duels, trades, assists, refrags, isolation and teammate-supported fights.",
    utility: "Casts, affected targets, assist lineage, damage, effect duration and ultimate timing.",
    economy: "Purchases, saves, loadout value, buy efficiency and economic conversion by round.",
    map: "Travel, rotations, isolation, regions, positions and map-space outcomes.",
    highlights: "High-impact rounds, clutches, multikills, swing events and coaching candidates.",
  };
  return descriptions[tab] || "Registered replay analytics.";
}
