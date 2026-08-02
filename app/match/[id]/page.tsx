"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  CircleAlert,
  CircleDollarSign,
  Clock3,
  Crosshair,
  Database,
  Flag,
  Footprints,
  LockKeyhole,
  ShieldCheck,
  Swords,
  Zap,
} from "lucide-react";
import AppHeader from "@/components/AppHeader";
import { useAuthState } from "@/components/AuthStateProvider";
import { MatchReplayDialog } from "@/components/ReplayContribution";
import {
  REPLAY_TABS,
  ReplayMetricView,
  RoundEvidenceRail,
  RoundEvidenceView,
  type ReplayTabKey,
} from "@/components/replay/MatchEvidenceViews";
import ScanLoader from "@/components/ScanLoader";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { BUCKET_BY_KEY } from "@/lib/colors";
import { cn } from "@/lib/utils";
import type { MatchDetail, MatchPlayer } from "@/lib/types";

const Replay2DViewer = dynamic(() => import("@/components/replay/Replay2DViewer"), {
  loading: () => <Card><CardContent className="flex min-h-72 items-center justify-center text-sm text-muted-foreground">Loading replay viewer…</CardContent></Card>,
});
const coverageDomains = ["Combat", "Aim", "Movement", "Economy", "Utility", "Duels", "Rounds", "Map"] as const;
const emptyCoverage: Coverage = {
  available: false, uploads: 0, retained: 0, ready: 0,
  routed: 0, processing: 0, failed: 0, unsupported: 0,
};

type LegacyDomain = "Overview" | "Combat" | "Aim" | "Movement" | "Economy" | "Utility" | "Duels" | "Rounds";
type Coverage = {
  available: boolean;
  uploads: number;
  retained: number;
  ready: number;
  routed: number;
  processing: number;
  failed: number;
  unsupported: number;
};
type DomainRow = {
  domain: Exclude<LegacyDomain, "Overview">;
  icon: React.ReactNode;
  summary: string;
  detail: string;
  available: boolean;
};

export default function MatchPage() {
  return (
    <Suspense fallback={<MatchShell><LoadingState /></MatchShell>}>
      <MatchInner />
    </Suspense>
  );
}

function MatchInner() {
  const { user } = useAuthState();
  const params = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const riot = search.get("riot") || "";
  const region = search.get("region") || "";
  const puuid = search.get("puuid") || "";
  const tabParam = search.get("tab") || "overview";
  const roundParam = Number(search.get("round") || 1);
  const playerParam = search.get("player") || "";
  const [data, setData] = useState<MatchDetail | null>(null);
  const [report, setReport] = useState<Record<string, unknown> | null>(null);
  const [coverage, setCoverage] = useState<Coverage>(emptyCoverage);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(0);
  const [domain, setDomain] = useState<ReplayTabKey>(isReplayTab(tabParam) ? tabParam : "overview");
  const [selectedRound, setSelectedRound] = useState(Number.isFinite(roundParam) && roundParam > 0 ? roundParam : 1);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    const id = params.id;
    if (!id || !riot) {
      setError("This match link is incomplete. Return to the player profile and open the match again.");
      return;
    }

    const controller = new AbortController();
    const query = new URLSearchParams({ id, riot });
    if (region) query.set("region", region);
    if (puuid) query.set("puuid", puuid);

    setError("");
    setData(null);
    setCoverage(emptyCoverage);

    async function loadMatch() {
      try {
        const matchResponse = await fetch(`/api/match?${query.toString()}`, { signal: controller.signal });
        const match = await matchResponse.json() as MatchDetail & { error?: string };
        if (!matchResponse.ok || match.error) {
          throw new Error(match.error || "The match service did not return a report.");
        }

        // Loading Henrik first durably records the authoritative roster before
        // the replay report is redacted and joined for public presentation.
        const [coverageResponse, reportResponse] = await Promise.all([
          fetch(`/api/replay-coverage/${id}`, { signal: controller.signal }).catch(() => null),
          fetch(`/api/replay-reports/${id}`, { signal: controller.signal }).catch(() => null),
        ]);

        let replayCoverage: Coverage | null = null;
        if (coverageResponse?.ok) {
          replayCoverage = await coverageResponse.json() as Coverage;
        }
        const replayReport = reportResponse?.ok ? await reportResponse.json() as Record<string, unknown> : null;

        setData(match);
        setCoverage(replayCoverage ? { ...emptyCoverage, ...replayCoverage } : emptyCoverage);
        setReport(replayReport);
        const requestedIndex = match.players.findIndex((player, index) => player.puuid === playerParam || String(index) === playerParam);
        const meIndex = match.players.findIndex((player) => player.is_me);
        setSelected(requestedIndex >= 0 ? requestedIndex : meIndex >= 0 ? meIndex : 0);
        setDomain(isReplayTab(tabParam) ? tabParam : "overview");
        setSelectedRound(Math.min(match.rounds || 1, Number.isFinite(roundParam) && roundParam > 0 ? roundParam : 1));
      } catch (loadError) {
        if (controller.signal.aborted) return;
        setError(matchErrorMessage(loadError));
      }
    }

    void loadMatch();
    return () => controller.abort();
  }, [params.id, puuid, region, retryKey, riot]);

  function updateView(next: { tab?: ReplayTabKey; round?: number; player?: number }) {
    const query = new URLSearchParams(search.toString());
    if (next.tab) query.set("tab", next.tab);
    if (next.round) query.set("round", String(next.round));
    if (typeof next.player === "number" && data) query.set("player", data.players[next.player]?.puuid || String(next.player));
    router.replace(`/match/${params.id}?${query.toString()}`, { scroll: false });
  }

  function chooseTab(tab: ReplayTabKey) {
    setDomain(tab);
    updateView({ tab });
  }

  function chooseRound(round: number) {
    setSelectedRound(round);
    updateView({ round });
  }

  function choosePlayer(index: number) {
    setSelected(index);
    updateView({ player: index });
  }

  function goBack() {
    if (window.history.length > 1) router.back();
    else router.push("/");
  }

  if (error) {
    return (
      <MatchShell>
        <BackToProfile onClick={goBack} />
        <Card className="mt-2 border border-destructive/30 bg-card ring-0">
          <CardContent role="alert" className="flex min-h-64 flex-col items-center justify-center py-10 text-center">
            <CircleAlert aria-hidden="true" className="size-8 text-destructive" />
            <h1 className="mt-4 text-2xl font-extrabold leading-8 tracking-[-0.02em]">Match report unavailable</h1>
            <p className="mt-2 max-w-xl text-base leading-6 text-muted-foreground">{error}</p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Button onClick={() => setRetryKey((value) => value + 1)} className="px-5">Try again</Button>
              <Link href="/" className={cn(buttonVariants({ variant: "secondary" }), "min-h-11 px-5")}>Search another player</Link>
            </div>
          </CardContent>
        </Card>
      </MatchShell>
    );
  }

  if (!data) return <MatchShell><LoadingState /></MatchShell>;

  const selectedPlayer = data.players[selected] || data.me || data.players[0];
  const authenticated = Boolean(user);
  const playerClaim = puuid && riot ? { puuid, riot } : undefined;
  const returnQuery = new URLSearchParams({ riot, ...(region ? { region } : {}), ...(puuid ? { puuid } : {}) });
  const returnPath = `/match/${data.id}?${returnQuery.toString()}`;

  return (
    <MatchShell>
      <BackToProfile onClick={goBack} />
      <MatchHeader data={data} coverage={coverage} playerClaim={playerClaim} />

      <nav aria-label="Match report view" className="-mt-px overflow-x-auto rounded-b-xl border border-border/40 bg-card [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex min-w-max px-2">
          {REPLAY_TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              aria-controls="selected-player-ledger"
              aria-pressed={domain === item.key}
              onClick={() => chooseTab(item.key)}
              className={cn(
                "relative min-h-11 px-4 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground",
                domain === item.key && "text-sky-300 after:absolute after:inset-x-3 after:bottom-0 after:h-0.5 after:bg-sky-400",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      </nav>
      <RoundEvidenceRail data={data} selectedRound={selectedRound} onSelect={chooseRound} />

      <div className="mt-4 grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(31rem,.94fr)_minmax(39rem,1.06fr)]">
        {domain === "overview" && <PlayerLedger player={selectedPlayer} verdict={data.bucket} activeDomain="Overview" coverage={coverage} />}
        {domain === "rounds" && <RoundEvidenceView data={data} roundNumber={selectedRound} report={report} />}
        {domain === "2d-replay" && <Replay2DViewer map={data.map} roundNumber={selectedRound} report={report} />}
        {!["overview", "rounds", "2d-replay"].includes(domain) && (
          <ReplayMetricView tab={domain as Exclude<ReplayTabKey, "overview" | "rounds" | "2d-replay">} player={selectedPlayer} report={report} coverage={coverage.available} />
        )}
        <div className="min-w-0 space-y-4">
          <Scoreboard data={data} selected={selected} onSelect={choosePlayer} />
          <DataCoverage
            coverage={coverage}
            authenticated={authenticated}
            matchId={data.id}
            returnPath={returnPath}
            playerClaim={playerClaim}
          />
        </div>
      </div>
    </MatchShell>
  );
}

function MatchShell({ children }: { children: React.ReactNode }) {
  return (
    <main id="main-content" className="mx-auto w-full max-w-[1440px] px-4 pb-10 md:px-7">
      <AppHeader />
      {children}
    </main>
  );
}

function BackToProfile({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="mt-1 inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-medium text-muted-foreground transition-colors hover:text-foreground">
      <ArrowLeft aria-hidden="true" className="size-4" />
      Back to player profile
    </button>
  );
}

function LoadingState() {
  return (
    <Card className="mt-5">
      <CardContent className="flex min-h-64 flex-col items-center justify-center" role="status" aria-live="polite">
        <ScanLoader />
        <p className="mt-4 text-sm font-medium text-muted-foreground">Loading match report…</p>
      </CardContent>
    </Card>
  );
}

function MatchHeader({ data, coverage, playerClaim }: { data: MatchDetail; coverage: Coverage; playerClaim?: { puuid: string; riot: string } }) {
  const bucket = BUCKET_BY_KEY[data.bucket];
  const [myRounds, opponentRounds] = scoreParts(data.score);
  const resultTone = data.result === "Win" ? "text-emerald-300" : data.result === "Loss" ? "text-rose-300" : "text-foreground";
  const opponentTone = data.result === "Loss" ? "text-emerald-300" : data.result === "Win" ? "text-rose-300" : "text-muted-foreground";

  return (
    <section aria-labelledby="match-title" className="overflow-hidden rounded-t-xl border border-border/40 bg-card">
      <div className="grid min-h-24 grid-cols-[72px_minmax(0,1fr)_auto] items-center gap-3 p-3 sm:grid-cols-[92px_minmax(0,1fr)_auto] md:grid-cols-[104px_1fr_auto_1fr] md:gap-5 md:p-0 md:pr-4">
        <div className="h-full min-h-20 overflow-hidden rounded-lg bg-sky-400/10 md:rounded-none">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/api/map-image?name=${encodeURIComponent(data.map)}`}
            alt=""
            width="208"
            height="128"
            decoding="async"
            fetchPriority="high"
            className="size-full object-cover"
          />
        </div>
        <div className="min-w-0 md:py-4">
          <h1 id="match-title" className="truncate text-xl font-extrabold leading-7 tracking-[-0.02em] md:text-2xl">{data.map}</h1>
          <p className="mt-1 truncate text-xs font-medium leading-5 text-muted-foreground">{data.mode} · {data.date} · {data.rounds} rounds</p>
        </div>
        <div className="text-center md:px-8" aria-label={`Score ${myRounds} to ${opponentRounds}, ${data.result}`}>
          <div aria-hidden="true" className="flex items-baseline justify-center gap-1.5 text-3xl font-extrabold leading-none tabular-nums md:text-4xl">
            <span className={resultTone}>{myRounds}</span>
            <span className="text-muted-foreground">–</span>
            <span className={opponentTone}>{opponentRounds}</span>
          </div>
          <p className={cn("mt-1 text-xs font-extrabold uppercase tracking-[0.08em]", resultTone)}>{data.result}</p>
        </div>
        <div className="col-span-3 flex min-w-0 items-center justify-between gap-3 border-t border-border/30 pt-3 md:col-span-1 md:justify-end md:border-0 md:pt-0">
          <div className="min-w-0 text-left md:text-right">
            <p className="truncate text-xs font-semibold" style={{ color: bucket.hex }}>{bucket.label}</p>
            <p className="mt-1 truncate text-xs font-medium text-muted-foreground">
              {coverage.ready
                ? `${coverage.ready} replay report${coverage.ready === 1 ? "" : "s"} ready`
                : coverage.retained
                  ? `${coverage.retained} raw replay${coverage.retained === 1 ? "" : "s"} retained`
                  : "Riot Match API facts"}
            </p>
          </div>
          <MatchReplayDialog matchId={data.id} playerClaim={playerClaim} />
        </div>
      </div>
    </section>
  );
}

function PlayerLedger({ player, verdict, activeDomain, coverage }: {
  player: MatchPlayer;
  verdict: MatchDetail["bucket"];
  activeDomain: LegacyDomain;
  coverage: Coverage;
}) {
  if (!player) return null;
  const verdictMeta = BUCKET_BY_KEY[verdict];
  const playerLabel = player.name ? `${player.name}#${player.tag || "?"}` : "Hidden player";
  const rows: DomainRow[] = [
    {
      domain: "Combat",
      icon: <Activity aria-hidden="true" />,
      summary: `${player.kills} / ${player.deaths} / ${player.assists} · ${signedNumber(player.damage_delta)} DD/R`,
      detail: "Kills, deaths, assists, damage delta, ACS, and KAST from the Riot Match API.",
      available: true,
    },
    {
      domain: "Aim",
      icon: <Crosshair aria-hidden="true" />,
      summary: "Replay analysis not released",
      detail: `The Match API reports ${player.hs}% headshots. Accuracy, tracking, and shot-error facts need reviewed replay extraction.`,
      available: false,
    },
    { domain: "Movement", icon: <Footprints aria-hidden="true" />, summary: "Replay analysis not released", detail: "Movement timing and pathing facts need reviewed replay extraction.", available: false },
    { domain: "Economy", icon: <CircleDollarSign aria-hidden="true" />, summary: "Replay analysis not released", detail: "Purchase, save-round, and buy-timing facts need reviewed replay extraction.", available: false },
    { domain: "Utility", icon: <Zap aria-hidden="true" />, summary: "Replay analysis not released", detail: "Ability timing, affected targets, and utility value need reviewed replay extraction.", available: false },
    { domain: "Duels", icon: <Swords aria-hidden="true" />, summary: "Replay analysis not released", detail: "Opening, trade, and retake facts need reviewed replay extraction.", available: false },
    { domain: "Rounds", icon: <Flag aria-hidden="true" />, summary: "Replay analysis not released", detail: "Round impact, retake, and clutch facts need reviewed replay extraction.", available: false },
  ];
  const visibleRows = activeDomain === "Overview" ? rows : rows.filter((row) => row.domain === activeDomain);

  return (
    <section id="selected-player-ledger" aria-labelledby="selected-player-title" className="overflow-hidden rounded-xl border border-border/40 bg-card">
      <div className="border-b border-border/30 p-4">
        <div className="flex items-center gap-4">
          <AgentMark agent={player.agent} icon={player.agent_icon} featured />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="selected-player-title" className="min-w-0 truncate text-xl font-extrabold leading-7 tracking-[-0.02em]">
                {playerLabel}
              </h2>
              {player.is_me && (
                <span
                  className="inline-flex min-h-7 items-center rounded-md border px-2.5 text-xs font-extrabold uppercase tracking-[0.06em]"
                  style={{ color: verdictMeta.hex, borderColor: `${verdictMeta.hex}55`, backgroundColor: `${verdictMeta.hex}14` }}
                >
                  {verdictMeta.label}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm leading-5 text-muted-foreground">{player.agent}{player.rank ? ` · ${player.rank}` : ""}</p>
            <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
              <MiniStat label="ACS" value={formatMetric(player.acs)} />
              <MiniStat label="K/D" value={player.kd.toFixed(2)} />
              <MiniStat label="DD/R" value={signedNumber(player.damage_delta)} />
              <MiniStat label="KAST" value={`${formatMetric(player.kast)}%`} />
            </div>
          </div>
        </div>
        <div className="mt-4 flex flex-col gap-2 border-t border-border/30 pt-3 text-xs font-medium sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-center gap-1.5 text-emerald-300">
            <CheckCircle2 aria-hidden="true" className="size-3.5" />
            {player.is_me ? `${verdictMeta.label}: four-stat teammate comparison` : "Combat data available"}
          </span>
          <span className="text-muted-foreground">K/D/A {player.kills}/{player.deaths}/{player.assists} · HS {formatMetric(player.hs)}% · Riot Match API</span>
        </div>
      </div>

      <div>
        {visibleRows.map((row) => {
          const active = activeDomain === row.domain;
          return (
            <div
              key={row.domain}
              className={cn(
                "grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 border-b border-border/30 px-4 py-4 last:border-0 sm:grid-cols-[7.5rem_minmax(0,1fr)_8.5rem] sm:items-center",
                active && "bg-sky-400/[0.055]",
              )}
            >
              <div className={cn("flex items-center gap-2 text-sm font-semibold", row.available ? "text-emerald-300" : "text-amber-300", "[&_svg]:size-4.5")}>
                {row.icon}
                <span className="text-foreground">{row.domain}</span>
              </div>
              <div className="col-span-2 min-w-0 sm:col-span-1">
                <p className={cn("text-sm font-semibold leading-5", row.available ? "text-foreground" : "text-amber-300")}>{row.summary}</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">{row.detail}</p>
              </div>
              <div className="col-start-2 row-start-1 flex items-center justify-end gap-1.5 text-xs font-semibold sm:col-start-auto sm:row-start-auto">
                {row.available ? (
                  <><CheckCircle2 aria-hidden="true" className="size-3.5 text-emerald-300" /><span className="text-emerald-300">Verified</span></>
                ) : (
                  <><Clock3 aria-hidden="true" className="size-3.5 text-amber-300" /><span className="text-amber-300">Not released</span></>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {coverage.available && (
        <div className="flex items-center gap-2 border-t border-border/30 px-4 py-3 text-xs font-medium text-muted-foreground">
          <Database aria-hidden="true" className="size-3.5 text-sky-300" />
          Compact replay analysis is ready. Unsupported domains remain explicitly unavailable.
        </div>
      )}
    </section>
  );
}

function Scoreboard({ data, selected, onSelect }: { data: MatchDetail; selected: number; onSelect: (index: number) => void }) {
  const indexed = data.players.map((player, index) => ({ player, index }));
  const [myRounds, opponentRounds] = scoreParts(data.score);

  return (
    <section aria-labelledby="scoreboard-title" className="min-w-0 overflow-hidden rounded-xl border border-border/40 bg-card">
      <h2 id="scoreboard-title" className="sr-only">Scoreboard</h2>
      {(["Ally", "Enemy"] as const).map((side) => {
        const ally = side === "Ally";
        const won = ally ? data.result === "Win" : data.result === "Loss";
        const outcome = data.result === "Draw" ? "Draw" : won ? "Victory" : "Defeat";
        const teamLabel = ally ? "Your team" : "Opponent";
        const sidePlayers = indexed.filter(({ player }) => player.side === side);

        return (
          <div key={side} className="border-b border-border/30 last:border-0">
            <div className={cn(
              "flex min-h-11 items-center justify-between px-4 text-xs font-extrabold uppercase tracking-[0.07em]",
              won ? "bg-emerald-400/[0.08] text-emerald-300" : data.result === "Draw" ? "bg-muted/40 text-muted-foreground" : "bg-rose-400/[0.08] text-rose-300",
            )}>
              <h3>{teamLabel} · {outcome}</h3>
              <span className="text-lg tabular-nums">{ally ? myRounds : opponentRounds}</span>
            </div>
            <Table className="min-w-[46rem] text-xs">
              <TableCaption className="sr-only">Select a player name to inspect their match statistics.</TableCaption>
              <TableHeader>
                <TableRow className="border-border/30 hover:bg-transparent">
                  <TableHead className="h-9 px-3 text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">Player</TableHead>
                  <TableHead className="h-9 px-2 text-center text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">Rds</TableHead>
                  <TableHead className="h-9 px-2 text-right text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">K / D / A</TableHead>
                  <TableHead className="h-9 px-2 text-right text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">K/D</TableHead>
                  <TableHead className="h-9 px-2 text-right text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">DD/R</TableHead>
                  <TableHead className="h-9 px-2 text-right text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">ACS</TableHead>
                  <TableHead className="h-9 px-3 text-right text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">HS%</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sidePlayers.map(({ player, index }) => {
                  const playerLabel = player.name ? `${player.name}#${player.tag || "?"}` : "Hidden player";
                  return (
                    <TableRow key={`${player.name}-${index}`} data-state={selected === index ? "selected" : undefined} className="h-12 border-border/30 data-[state=selected]:bg-sky-400/[0.08]">
                      <TableCell className="px-3 py-0">
                        <button
                          type="button"
                          aria-pressed={selected === index}
                          aria-label={`Inspect ${playerLabel}`}
                          onClick={() => onSelect(index)}
                          className="flex min-h-11 min-w-0 items-center gap-2 rounded-md text-left"
                        >
                          <AgentMark agent={player.agent} icon={player.agent_icon} small />
                          <span className="min-w-0">
                            <span className="block max-w-36 truncate font-semibold text-foreground">
                              {player.name || "Hidden"}
                              {player.is_me && <span className="ml-1 text-xs text-sky-300">You</span>}
                            </span>
                            <span className="block text-xs text-muted-foreground">{player.agent}</span>
                          </span>
                        </button>
                      </TableCell>
                      <TableCell className="px-2 text-center tabular-nums text-muted-foreground">{data.rounds}</TableCell>
                      <TableCell className="px-2 text-right font-semibold tabular-nums">{player.kills} / {player.deaths} / {player.assists}</TableCell>
                      <TableCell className="px-2 text-right tabular-nums text-foreground/80">{player.kd.toFixed(2)}</TableCell>
                      <TableCell className={cn("px-2 text-right font-medium tabular-nums", player.damage_delta > 0 ? "text-emerald-300" : player.damage_delta < 0 ? "text-rose-300" : "text-muted-foreground")}>{signedNumber(player.damage_delta)}</TableCell>
                      <TableCell className="px-2 text-right font-bold tabular-nums">{formatMetric(player.acs)}</TableCell>
                      <TableCell className="px-3 text-right tabular-nums text-foreground/80">{formatMetric(player.hs)}%</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        );
      })}
    </section>
  );
}

function DataCoverage({ coverage, authenticated, matchId, returnPath, playerClaim }: {
  coverage: Coverage;
  authenticated: boolean;
  matchId: string;
  returnPath: string;
  playerClaim?: { puuid: string; riot: string };
}) {
  return (
    <section aria-labelledby="coverage-title" className="rounded-xl border border-border/40 bg-card p-4">
      <h2 id="coverage-title" className="text-lg font-bold leading-6 tracking-[-0.01em]">Data coverage and sources</h2>
      <p className="mt-1 text-sm leading-5 text-muted-foreground">What this report can verify today, and what remains unavailable.</p>
      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_13rem]">
        <div>
          <div className="hidden grid-cols-[minmax(0,1fr)_7rem_9rem] border-b border-border/30 pb-2 text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground sm:grid">
            <span>Category</span><span>Coverage</span><span>Source</span>
          </div>
          {coverageDomains.map((row) => {
            const complete = row === "Combat";
            return (
              <div key={row} className="grid min-h-12 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b border-border/30 py-2 text-xs last:border-0 sm:grid-cols-[minmax(0,1fr)_7rem_9rem] sm:py-0">
                <span className="font-semibold text-foreground">{row}</span>
                <span className={cn("flex items-center gap-1.5 font-medium", complete ? "text-emerald-300" : "text-amber-300")}>
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                  {complete ? "Complete" : "Unavailable"}
                </span>
                <span className="col-span-2 truncate text-muted-foreground sm:col-span-1">
                  <span className="sm:hidden">Source: </span>{complete ? "Riot Match API" : "Reviewed replay required"}
                </span>
              </div>
            );
          })}
        </div>
        <div className="border-t border-border/30 pt-4 text-sm leading-6 text-muted-foreground lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
          <p>
            {coverage.available
              ? "A compact replay report is ready for this match. Only released, evidence-backed beta metrics are shown."
              : coverage.retained
                ? "A raw replay is retained and waiting for analysis."
                : "Replay-derived facts are not available for this match. You can contribute a replay now."}
          </p>
          <div className="mt-3"><MatchReplayDialog matchId={matchId} playerClaim={playerClaim} /></div>
          {!authenticated && (
            <Link href={`/login?next=${encodeURIComponent(returnPath)}`} className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold text-sky-300 transition-colors hover:text-sky-200">
              <LockKeyhole aria-hidden="true" className="size-3.5" />
              Log in to track uploads
            </Link>
          )}
        </div>
      </div>
      <div className="mt-4 flex flex-col gap-2 border-t border-border/30 pt-3 text-xs font-medium text-muted-foreground sm:flex-row sm:items-center">
        <span className="flex items-start gap-2">
          <ShieldCheck aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 text-sky-300" />
          Riot Match API facts are public. Replay facts appear only after extraction and review.
        </span>
        {coverage.available
          ? <Badge variant="success"><Database aria-hidden="true" className="mr-1 size-3" /> Replay report ready</Badge>
          : coverage.retained > 0 && <Badge variant="secondary"><Database aria-hidden="true" className="mr-1 size-3" /> Raw replay retained</Badge>}
      </div>
    </section>
  );
}

function AgentMark({ agent, icon, small = false, featured = false }: { agent: string; icon?: string | null; small?: boolean; featured?: boolean }) {
  const [imageFailed, setImageFailed] = useState(false);
  const letters = agent.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  const src = icon ? `/api/img?u=${encodeURIComponent(icon)}` : `/api/agent-image?name=${encodeURIComponent(agent)}`;
  const imageSize = featured ? 96 : small ? 28 : 36;

  return (
    <div aria-hidden="true" className={cn("grid shrink-0 place-items-center overflow-hidden rounded-lg border border-border/40 bg-sky-400/10 text-xs font-bold text-sky-200", featured ? "size-20 sm:size-24" : small ? "size-7" : "size-9")}>
      {imageFailed ? <span>{letters}</span> : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          width={imageSize}
          height={imageSize}
          loading={featured ? "eager" : "lazy"}
          decoding="async"
          className="size-full object-cover"
          onError={() => setImageFailed(true)}
        />
      )}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="whitespace-nowrap text-lg font-bold leading-6 tabular-nums">{value}</p>
      <p className="mt-0.5 text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">{label}</p>
    </div>
  );
}

function matchErrorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  const normalized = message.toLowerCase();
  if (normalized.includes("rate") || normalized.includes("429")) return "The match service is receiving too many requests. Wait a moment, then try again.";
  if (normalized.includes("not found") || normalized.includes("404")) return "Carried could not find this match. Return to the player profile and choose another match.";
  if (normalized.includes("id and riot") || normalized.includes("missing")) return "This match link is incomplete. Return to the player profile and open the match again.";
  return "Carried could not load this match. Check your connection and try again.";
}

function formatMetric(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function signedNumber(value: number) {
  return `${value > 0 ? "+" : ""}${formatMetric(value)}`;
}

function scoreParts(score: string): [string, string] {
  const [left = "0", right = "0"] = score.split(/\s*[:-]\s*/);
  return [left, right];
}

function isReplayTab(value: string): value is ReplayTabKey {
  return REPLAY_TABS.some((item) => item.key === value);
}
