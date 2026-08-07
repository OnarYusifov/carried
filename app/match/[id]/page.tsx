"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import {
  ArrowLeft,
  ChevronDown,
  CircleAlert,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import AppHeader from "@/components/AppHeader";
import { useAuthState } from "@/components/AuthStateProvider";
import { MatchReplayDialog } from "@/components/ReplayContribution";
import Tooltip from "@/components/Tooltip";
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
import type { MatchDetail, MatchPlayer, MetricComparison, PerformanceDebug } from "@/lib/types";

const Replay2DViewer = dynamic(() => import("@/components/replay/Replay2DViewer"), {
  loading: () => <Card><CardContent className="flex min-h-72 items-center justify-center text-sm text-muted-foreground">Loading replay viewer…</CardContent></Card>,
});
const coverageDomains = ["Combat", "Aim", "Movement", "Economy", "Utility", "Duels", "Rounds", "Map"] as const;
const emptyCoverage: Coverage = {
  available: false, uploads: 0, retained: 0, ready: 0,
  routed: 0, processing: 0, failed: 0, unsupported: 0,
};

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
    if (!id) {
      setError("This match link is incomplete.");
      return;
    }

    const controller = new AbortController();
    const query = new URLSearchParams({ id });
    if (riot) query.set("riot", riot);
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
  const returnQuery = new URLSearchParams({ ...(riot ? { riot } : {}), ...(region ? { region } : {}), ...(puuid ? { puuid } : {}) });
  const returnPath = returnQuery.size ? `/match/${data.id}?${returnQuery.toString()}` : `/match/${data.id}`;

  return (
    <MatchShell>
      <BackToProfile onClick={goBack} />
      <MatchHeader data={data} coverage={coverage} />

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
      {(domain === "rounds" || domain === "2d-replay") && (
        <RoundEvidenceRail data={data} selectedRound={selectedRound} onSelect={chooseRound} />
      )}

      <div className="mt-4 grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(31rem,.94fr)_minmax(39rem,1.06fr)]">
        {domain === "overview" && (
          <PlayerLedger
            player={selectedPlayer}
            verdict={data.bucket}
            performance={selectedPlayer.is_me ? data.performance : null}
          />
        )}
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
            returnPath={returnPath}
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

function MatchHeader({ data, coverage }: { data: MatchDetail; coverage: Coverage }) {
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
            src={`/api/map-image?name=${encodeURIComponent(data.map)}&kind=thumbnail&v=2`}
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
            <p className="truncate text-xs font-semibold">
              <span className="text-muted-foreground">Your verdict · </span>
              <span style={{ color: bucket.hex }}>{bucket.label}</span>
            </p>
            <p className="mt-1 truncate text-xs font-medium text-muted-foreground">
              {coverage.ready
                ? `${coverage.ready} replay report${coverage.ready === 1 ? "" : "s"} ready`
                : coverage.retained
                  ? `${coverage.retained} raw replay${coverage.retained === 1 ? "" : "s"} retained`
                  : "Riot Match API facts"}
            </p>
          </div>
          {coverage.retained === 0 && <MatchReplayDialog matchId={data.id} />}
        </div>
      </div>
    </section>
  );
}

function PlayerLedger({ player, verdict, performance }: {
  player: MatchPlayer;
  verdict: MatchDetail["bucket"];
  performance: PerformanceDebug | null;
}) {
  if (!player) return null;
  const verdictMeta = BUCKET_BY_KEY[verdict];
  const playerLabel = player.name ? `${player.name}#${player.tag || "?"}` : "Hidden player";

  return (
    <section id="selected-player-ledger" aria-labelledby="selected-player-title" className="overflow-hidden rounded-xl border border-border/40 bg-card">
      <div className="p-4 sm:p-5">
        <div className="flex items-center gap-4 sm:gap-5">
          <AgentMark agent={player.agent} icon={player.agent_icon} featured />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="selected-player-title" className="min-w-0 truncate text-xl font-extrabold leading-7 tracking-[-0.02em]">
                {playerLabel}
              </h2>
              {player.is_me && !performance && (
                <span
                  className="inline-flex min-h-7 items-center rounded-md border px-2.5 text-xs font-extrabold uppercase tracking-[0.06em]"
                  style={{ color: verdictMeta.hex, borderColor: `${verdictMeta.hex}55`, backgroundColor: `${verdictMeta.hex}14` }}
                >
                  {verdictMeta.label}
                </span>
              )}
            </div>
            <p className="mt-1 text-sm leading-5 text-muted-foreground">{player.agent}{player.rank ? ` · ${player.rank}` : ""}</p>
            {!performance && (
              <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
                <MiniStat label="ACS" value={formatMetric(player.acs)} />
                <MiniStat label="K/D" value={player.kd.toFixed(2)} />
                <MiniStat label="DD/R" value={signedNumber(player.damage_delta)} />
                <MiniStat label="KAST" value={`${formatMetric(player.kast)}%`} />
              </div>
            )}
          </div>
        </div>
        {performance && <VerdictSummary performance={performance} verdict={verdict} />}
      </div>
    </section>
  );
}

function VerdictSummary({ performance, verdict }: { performance: PerformanceDebug; verdict: MatchDetail["bucket"] }) {
  const verdictMeta = BUCKET_BY_KEY[verdict];
  const above = performance.comparisons.filter((comparison) => comparison.vote === "above").length;
  const below = performance.comparisons.filter((comparison) => comparison.vote === "below").length;
  const tied = performance.comparisons.length - above - below;
  const thresholdSummary = [
    above ? `${above} cleared` : "",
    below ? `${below} missed` : "",
    tied ? `${tied} neutral` : "",
  ].filter(Boolean).join(" · ");

  return (
    <div className="-mx-4 -mb-4 mt-5 border-t border-border/40 sm:-mx-5 sm:-mb-5" aria-label="Four-metric match verdict">
      <div
        className="flex flex-col gap-4 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-5"
        style={{ backgroundColor: `${verdictMeta.hex}12` }}
      >
        <div className="min-w-0">
          <h3 className="text-2xl font-extrabold leading-8 tracking-[-0.02em]">
            Your verdict: <span style={{ color: verdictMeta.hex }}>{verdictMeta.label}</span>
          </h3>
          <p className="mt-1 max-w-xl text-sm leading-5 text-foreground/75">
            {verdictMeta.blurb}. Threshold result across four core metrics: {thresholdSummary}.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1 sm:justify-end">
          <div className="sm:text-right">
            <p className="text-2xl font-extrabold leading-7 tabular-nums" style={{ color: verdictMeta.hex }}>
              {signedInteger(performance.score)}
            </p>
            <p className="text-xs font-semibold text-foreground/70">Vote total · −4 to +4</p>
          </div>
          <Tooltip
            ariaLabel="How verdict voting works"
            text="Each metric is checked against a vote threshold. +1 means your value met or exceeded it; −1 means it did not. The tally does not measure the size of the gap. Thresholds blend the teammate average and median so one outlier carries less weight."
          />
        </div>
      </div>

      <div>
        <div className="hidden grid-cols-[minmax(0,1fr)_4.25rem_6rem_5.25rem_3rem] gap-2 border-y border-border/30 bg-black/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground sm:grid sm:px-5">
          <span>Metric</span>
          <span>Yours</span>
          <span>Team average</span>
          <span>Vote threshold</span>
          <span className="text-right">Vote</span>
        </div>
        {performance.comparisons.map((comparison) => {
          const voteTone = comparison.vote === "above"
            ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-200"
            : comparison.vote === "below"
              ? "border-rose-400/25 bg-rose-400/10 text-rose-200"
              : "border-white/15 bg-white/[0.06] text-foreground/75";
          const relationTone = comparison.vote === "above"
            ? "text-emerald-300"
            : comparison.vote === "below"
              ? "text-rose-300"
              : "text-muted-foreground";

          return (
            <div
              key={comparison.metric}
              className="grid grid-cols-3 gap-x-3 gap-y-3 border-b border-border/30 px-4 py-3.5 last:border-0 sm:grid-cols-[minmax(0,1fr)_4.25rem_6rem_5.25rem_3rem] sm:items-center sm:gap-2 sm:px-5"
            >
              <div className="col-span-2 min-w-0 sm:col-span-1">
                <p className="text-sm font-semibold text-foreground">{comparison.label}</p>
                <p className={cn("mt-0.5 text-xs font-semibold tabular-nums", relationTone)}>
                  {comparisonThresholdLabel(comparison)}
                </p>
              </div>
              <div className="col-start-1 row-start-2 sm:col-start-2 sm:row-start-1">
                <p className="text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground sm:sr-only">Yours</p>
                <p className="mt-0.5 text-sm font-bold tabular-nums sm:mt-0">{comparisonValue(comparison, comparison.value)}</p>
              </div>
              <div className="col-start-2 row-start-2 text-center sm:col-start-3 sm:row-start-1 sm:text-left">
                <p className="text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground sm:sr-only">Team average</p>
                <p className="mt-0.5 text-sm font-semibold text-foreground/75 tabular-nums sm:mt-0">{comparisonValue(comparison, comparison.teammate_mean)}</p>
              </div>
              <div className="col-start-3 row-start-2 text-right sm:col-start-4 sm:row-start-1 sm:text-left">
                <p className="text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground sm:sr-only">Threshold</p>
                <p className="mt-0.5 text-sm font-semibold text-foreground/75 tabular-nums sm:mt-0">{comparisonValue(comparison, comparison.benchmark)}</p>
              </div>
              <span
                aria-label={`Model vote ${signedInteger(comparison.vote_value)}`}
                className={cn(
                  "col-start-3 row-start-1 inline-flex size-8 items-center justify-center self-start justify-self-end rounded-md border text-xs font-extrabold tabular-nums sm:col-start-5 sm:row-start-1 sm:self-center",
                  voteTone,
                )}
              >
                {signedInteger(comparison.vote_value)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Scoreboard({ data, selected, onSelect }: { data: MatchDetail; selected: number; onSelect: (index: number) => void }) {
  const indexed = data.players.map((player, index) => ({ player, index }));
  const [myRounds, opponentRounds] = scoreParts(data.score);
  const playerNameCharacters = Math.max(
    6,
    ...data.players.map((player) => Math.min(16, Array.from(player.name || "Hidden").length)),
  );
  const playerColumnWidth = `calc(${playerNameCharacters}ch + 3.75rem)`;
  const scoreboardWidth = `calc(${playerNameCharacters}ch + 37rem)`;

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
            <Table className="table-fixed text-xs" style={{ width: scoreboardWidth, minWidth: "100%" }}>
              <colgroup>
                <col style={{ width: playerColumnWidth }} />
                <col style={{ width: "7rem" }} />
                <col style={{ width: "4rem" }} />
                <col style={{ width: "4.75rem" }} />
                <col style={{ width: "4rem" }} />
                <col style={{ width: "4.5rem" }} />
                <col style={{ width: "4rem" }} />
              </colgroup>
              <TableCaption className="sr-only">Select any player row to inspect their match statistics.</TableCaption>
              <TableHeader>
                <TableRow className="border-border/30 hover:bg-transparent">
                  <TableHead className="h-9 px-3 text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">Player</TableHead>
                  <TableHead className="h-9 px-2 text-right text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">K / D / A</TableHead>
                  <TableHead className="h-9 px-2 text-right text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">K/D</TableHead>
                  <TableHead className="h-9 px-2 text-right text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">DD/R</TableHead>
                  <TableHead className="h-9 px-2 text-right text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">ACS</TableHead>
                  <TableHead className="h-9 px-2 text-right text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">KAST</TableHead>
                  <TableHead className="h-9 px-3 text-right text-xs font-semibold uppercase tracking-[0.06em] text-muted-foreground">HS%</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sidePlayers.map(({ player, index }) => {
                  const playerLabel = player.name ? `${player.name}#${player.tag || "?"}` : "Hidden player";
                  return (
                    <TableRow
                      key={`${player.name}-${index}`}
                      tabIndex={0}
                      aria-label={`Inspect ${playerLabel}`}
                      aria-current={selected === index ? "true" : undefined}
                      data-state={selected === index ? "selected" : undefined}
                      onClick={() => onSelect(index)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          onSelect(index);
                        }
                      }}
                      className="h-12 cursor-pointer border-border/30 outline-none hover:bg-white/[0.04] focus-visible:bg-white/[0.05] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-sky-400 data-[state=selected]:bg-sky-400/[0.08]"
                    >
                      <TableCell className="px-3 py-0">
                        <div className="flex min-h-11 min-w-0 items-center gap-2 text-left">
                          <AgentMark agent={player.agent} icon={player.agent_icon} small />
                          <span className="min-w-0">
                            <span className="block truncate font-semibold text-foreground" style={{ maxWidth: `${playerNameCharacters}ch` }} title={playerLabel}>
                              {player.name || "Hidden"}
                              {player.is_me && <span className="ml-1 text-xs text-sky-300">You</span>}
                            </span>
                            <span className="block truncate text-xs text-muted-foreground" title={[player.agent, player.rank].filter(Boolean).join(" · ")}>
                              {player.agent}{player.rank ? ` · ${player.rank}` : ""}
                            </span>
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="px-2 text-right font-semibold tabular-nums">{player.kills} / {player.deaths} / {player.assists}</TableCell>
                      <TableCell className="px-2 text-right tabular-nums text-foreground/80">{player.kd.toFixed(2)}</TableCell>
                      <TableCell className={cn("px-2 text-right font-medium tabular-nums", player.damage_delta > 0 ? "text-emerald-300" : player.damage_delta < 0 ? "text-rose-300" : "text-muted-foreground")}>{signedNumber(player.damage_delta)}</TableCell>
                      <TableCell className="px-2 text-right font-bold tabular-nums">{formatMetric(player.acs)}</TableCell>
                      <TableCell className="px-2 text-right tabular-nums text-foreground/80">{formatMetric(player.kast)}%</TableCell>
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

function DataCoverage({ coverage, authenticated, returnPath }: {
  coverage: Coverage;
  authenticated: boolean;
  returnPath: string;
}) {
  const replayStatus = coverage.ready
    ? `${coverage.ready} replay report${coverage.ready === 1 ? "" : "s"} ready`
    : coverage.retained
      ? `${coverage.retained} raw replay${coverage.retained === 1 ? "" : "s"} retained`
      : "No replay linked";

  return (
    <section aria-label="Data coverage and sources">
      <details className="group overflow-hidden rounded-xl border border-border/40 bg-card">
        <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-muted/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&::-webkit-details-marker]:hidden">
          <span className="flex min-w-0 items-center gap-3">
            <ShieldCheck aria-hidden="true" className="size-4 shrink-0 text-sky-300" />
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-foreground">Data sources</span>
              <span className="block truncate text-xs text-muted-foreground">Core match stats verified · {replayStatus}</span>
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            {coverage.available
              ? <Badge variant="success">Replay ready</Badge>
              : coverage.retained > 0
                ? <Badge variant="secondary">Awaiting analysis</Badge>
                : <Badge variant="muted">API only</Badge>}
            <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground transition-transform duration-150 group-open:rotate-180 motion-reduce:transition-none" />
          </span>
        </summary>

        <div className="border-t border-border/30 px-4 py-4">
          <p className="max-w-2xl text-sm leading-5 text-muted-foreground">
            {coverage.available
              ? "A compact replay report is ready. Only released, evidence-backed beta metrics appear in this match report."
              : coverage.retained
                ? "A raw replay is retained and waiting for analysis. Riot Match API facts remain available while it processes."
                : "Replay-derived facts are not available for this match. A contributed replay can add reviewed evidence later."}
          </p>

          <div className="mt-4 grid gap-x-6 sm:grid-cols-2">
            {coverageDomains.map((row) => {
              const complete = row === "Combat";
              return (
                <div key={row} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 border-t border-border/30 py-2.5 text-xs">
                  <span className="font-semibold text-foreground">{row}</span>
                  <span className={cn("font-semibold", complete ? "text-emerald-300" : "text-amber-300")}>
                    {complete ? "Verified" : "Unavailable"}
                  </span>
                  <span className="col-span-2 mt-0.5 text-muted-foreground">
                    {complete ? "Riot Match API" : "Reviewed replay required"}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="mt-4 flex flex-col gap-3 border-t border-border/30 pt-3 text-xs font-medium text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
            <span>Riot Match API facts are public. Replay facts appear only after extraction and review.</span>
            {!authenticated && (
              <Link href={`/login?next=${encodeURIComponent(returnPath)}`} className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg text-sm font-semibold text-sky-300 transition-colors hover:text-sky-200">
                <LockKeyhole aria-hidden="true" className="size-3.5" />
                Log in to track uploads
              </Link>
            )}
          </div>
        </div>
      </details>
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

function comparisonValue(comparison: MetricComparison, value: number) {
  if (comparison.metric === "kd") return value.toFixed(2);
  if (comparison.metric === "kast") return `${formatMetric(value)}%`;
  if (comparison.metric === "damage_delta") return signedNumber(value);
  return formatMetric(value);
}

function comparisonThresholdLabel(comparison: MetricComparison) {
  if (comparison.vote === "neutral") return "At the vote threshold";
  const difference = formatMetric(Math.abs(comparison.difference));
  const direction = comparison.vote === "above" ? "above" : "below";
  if (comparison.metric === "acs" || comparison.metric === "kd") return `${difference}% ${direction} threshold`;
  if (comparison.metric === "kast") return `${difference} pts ${direction} threshold`;
  return `${difference} DD/R ${direction} threshold`;
}

function signedInteger(value: number) {
  return value > 0 ? `+${value}` : String(value);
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
