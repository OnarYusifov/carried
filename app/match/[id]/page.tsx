"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Check, ChevronRight, Database, FileSearch, ShieldCheck } from "lucide-react";
import { MatchReplayDialog } from "@/components/ReplayContribution";
import ScanLoader from "@/components/ScanLoader";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BUCKET_BY_KEY } from "@/lib/colors";
import { cn } from "@/lib/utils";
import type { MatchDetail, MatchPlayer, PerformanceDebug } from "@/lib/types";

const domains = ["Overview", "Combat", "Aim", "Movement", "Economy", "Utility", "Duels", "Rounds"] as const;
type Domain = (typeof domains)[number];
type Coverage = { available: boolean; uploads: number; routed: number; processing: number };

export default function MatchPage() {
  return <Suspense fallback={<MatchShell><LoadingState /></MatchShell>}><MatchInner /></Suspense>;
}

function MatchInner() {
  const params = useParams<{ id: string }>();
  const search = useSearchParams();
  const router = useRouter();
  const riot = search.get("riot") || "";
  const region = search.get("region") || "";
  const [data, setData] = useState<MatchDetail | null>(null);
  const [coverage, setCoverage] = useState<Coverage>({ available: false, uploads: 0, routed: 0, processing: 0 });
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(0);
  const [domain, setDomain] = useState<Domain>("Overview");

  useEffect(() => {
    const id = params.id;
    if (!id || !riot) { setError("Missing match ID or Riot ID."); return; }
    const query = new URLSearchParams({ id, riot });
    if (region) query.set("region", region);
    Promise.all([
      fetch(`/api/match?${query.toString()}`).then((response) => response.json()),
      fetch(`/api/replay-coverage/${id}`).then((response) => response.ok ? response.json() : null).catch(() => null),
    ]).then(([match, replayCoverage]) => {
      if (match.error) setError(match.error);
      else {
        setData(match);
        const meIndex = match.players.findIndex((player: MatchPlayer) => player.is_me);
        setSelected(meIndex >= 0 ? meIndex : 0);
      }
      if (replayCoverage) setCoverage(replayCoverage);
    }).catch(() => setError("Failed to load match."));
  }, [params.id, riot, region]);

  function goBack() {
    if (window.history.length > 1) router.back();
    else router.push("/");
  }

  if (error) return <MatchShell><button onClick={goBack} className="mb-5 flex items-center gap-2 text-sm text-white/45 hover:text-white"><ArrowLeft className="size-4" /> Back to profile</button><Card className="border-rose-500/25"><CardContent className="p-8 text-center text-rose-300">{error}</CardContent></Card></MatchShell>;
  if (!data) return <MatchShell><LoadingState /></MatchShell>;

  const selectedPlayer = data.players[selected] || data.me || data.players[0];
  return (
    <MatchShell>
      <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-2 text-xs text-white/40">
        <button onClick={goBack} className="hover:text-white">Player profile</button>
        <ChevronRight className="size-3" />
        <span className="text-white/65">{data.map}</span>
      </nav>

      <MatchHeader data={data} coverage={coverage} />

      <Tabs value={domain} onValueChange={(value) => setDomain(value as Domain)} className="mt-5">
        <TabsList aria-label="Match stat categories">
          {domains.map((item) => <TabsTrigger key={item} value={item}>{item}</TabsTrigger>)}
        </TabsList>
        {domains.map((item) => (
          <TabsContent key={item} value={item} className="pt-5">
            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,.78fr)_minmax(36rem,1.22fr)]">
              <PlayerLedger player={selectedPlayer} domain={item} rounds={data.rounds} performance={selectedPlayer.is_me ? data.performance : null} />
              <div className="space-y-5">
                <Scoreboard data={data} selected={selected} onSelect={setSelected} />
                <DataCoverage coverage={coverage} domain={item} />
              </div>
            </div>
          </TabsContent>
        ))}
      </Tabs>
    </MatchShell>
  );
}

function MatchShell({ children }: { children: React.ReactNode }) {
  return (
    <main id="main-content" className="mx-auto w-full max-w-[1440px] px-4 py-6 md:px-7 md:py-8">
      <header className="mb-6 flex items-center justify-between">
        <Link href="/" className="text-lg font-extrabold tracking-tight"><span className="text-white">CARRIED</span><span className="text-sky-300">.GG</span></Link>
        <Link href="/contribute" className={buttonVariants({ variant: "ghost", size: "sm" })}>Contribute replays</Link>
      </header>
      {children}
    </main>
  );
}

function LoadingState() {
  return <Card><CardContent className="flex min-h-64 flex-col items-center justify-center"><ScanLoader /><p className="mt-4 text-sm text-white/50">Loading match report…</p></CardContent></Card>;
}

function MatchHeader({ data, coverage }: { data: MatchDetail; coverage: Coverage }) {
  const bucket = BUCKET_BY_KEY[data.bucket];
  const [myRounds, opponentRounds] = scoreParts(data.score);
  const resultTone = data.result === "Win" ? "text-emerald-300" : data.result === "Loss" ? "text-rose-300" : "text-white/70";
  return (
    <section className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#191c26]">
      <div className="absolute inset-y-0 left-0 w-1 bg-sky-400" />
      <div className="grid gap-5 p-5 md:grid-cols-[1fr_auto_1fr] md:items-center md:p-7">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{data.map}</h1>
            <Badge variant="muted">{data.mode}</Badge>
            <Badge variant={coverage.available ? "success" : "muted"}>{coverage.available ? "Replay linked" : "API stats"}</Badge>
          </div>
          <p className="mt-2 text-sm text-white/45">{data.date} · {data.rounds} rounds · Match report</p>
        </div>

        <div className="flex items-baseline justify-center gap-4 md:px-8">
          <span className={cn("text-5xl font-black tabular-nums", resultTone)}>{myRounds}</span>
          <span className="text-lg text-white/25">:</span>
          <span className="text-5xl font-black tabular-nums text-white/65">{opponentRounds}</span>
        </div>

        <div className="flex items-center gap-3 md:justify-end">
          <div className="text-right">
            <p className={cn("text-sm font-bold", resultTone)}>{data.result}</p>
            <p className="text-xs text-white/35" style={{ color: bucket.hex }}>{bucket.label}</p>
          </div>
          <MatchReplayDialog matchId={data.id} />
        </div>
      </div>
    </section>
  );
}

function PlayerLedger({ player, domain, rounds, performance }: { player: MatchPlayer; domain: Domain; rounds: number; performance: PerformanceDebug | null }) {
  if (!player) return null;
  const supported = domain === "Overview" || domain === "Combat";
  const stats = domain === "Combat"
    ? [
        { label: "Kills", value: player.kills, detail: `${(player.kills / Math.max(rounds, 1)).toFixed(2)} per round`, max: Math.max(player.kills, player.deaths, 1) },
        { label: "Deaths", value: player.deaths, detail: `${(player.deaths / Math.max(rounds, 1)).toFixed(2)} per round`, max: Math.max(player.kills, player.deaths, 1), bad: true },
        { label: "Assists", value: player.assists, detail: "API credited", max: Math.max(player.assists, 10) },
        { label: "Damage delta / round", value: `${player.damage_delta > 0 ? "+" : ""}${player.damage_delta}`, detail: "Damage dealt minus received", max: 100, numeric: Math.abs(player.damage_delta), bad: player.damage_delta < 0 },
        { label: "KAST", value: `${player.kast}%`, detail: "Kill, assist, survived, or traded", max: 100, numeric: player.kast },
        { label: "Headshots", value: `${player.hs}%`, detail: "Hit-based source summary", max: 100, numeric: player.hs },
      ]
    : [
        { label: "Average combat score", value: player.acs, detail: "Match ACS", max: 400 },
        { label: "K/D ratio", value: player.kd.toFixed(2), detail: `${player.kills} kills · ${player.deaths} deaths`, max: 2, numeric: player.kd },
        { label: "Damage delta / round", value: `${player.damage_delta > 0 ? "+" : ""}${player.damage_delta}`, detail: "Damage dealt minus received", max: 100, numeric: Math.abs(player.damage_delta), bad: player.damage_delta < 0 },
        { label: "KAST", value: `${player.kast}%`, detail: "Kill, assist, survived, or traded", max: 100, numeric: player.kast },
      ];
  return (
    <Card>
      <CardHeader className="border-b border-white/[0.07]">
        <div className="flex items-center gap-3">
          <AgentMark agent={player.agent} icon={player.agent_icon} />
          <div className="min-w-0 flex-1">
            <CardTitle className="truncate">{player.name || "Hidden"}<span className="font-normal text-white/30">#{player.tag || "?"}</span></CardTitle>
            <p className="mt-1 text-xs text-white/45">{player.agent}{player.rank ? ` · ${player.rank}` : ""}{player.is_me ? " · You" : ""}</p>
          </div>
          <Badge variant="muted">{domain}</Badge>
        </div>
      </CardHeader>
      <CardContent className="pt-5">
        {supported ? (
          <div className="space-y-6">
            {stats.map((stat) => {
              const numeric = stat.numeric ?? Number(stat.value);
              return (
                <div key={stat.label}>
                  <div className="mb-2 flex items-end justify-between gap-3">
                    <div><p className="text-sm font-medium text-white/75">{stat.label}</p><p className="mt-0.5 text-xs text-white/35">{stat.detail}</p></div>
                    <span className={cn("text-xl font-bold tabular-nums", stat.bad ? "text-rose-300" : "text-white")}>{stat.value}</span>
                  </div>
                  <Progress value={Math.min(100, (numeric / stat.max) * 100)} className={stat.bad ? "[&_[data-slot=progress-indicator]]:bg-rose-400" : ""} />
                </div>
              );
            })}
            {domain === "Overview" && performance && (
              <section className="border-t border-white/[0.07] pt-5" aria-labelledby="teammate-comparison-title">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 id="teammate-comparison-title" className="text-sm font-semibold">Compared with teammates</h2>
                    <p className="mt-1 text-xs text-white/35">Benchmark combines teammate mean and median.</p>
                  </div>
                  <Badge variant={performance.state === "above" ? "success" : performance.state === "below" ? "danger" : "muted"}>{performance.label}</Badge>
                </div>
                <div className="mt-4 divide-y divide-white/[0.06]">
                  {performance.comparisons.map((comparison) => (
                    <div key={comparison.metric} className="grid grid-cols-[1fr_auto_auto] items-center gap-3 py-2.5 text-xs">
                      <span className="text-white/65">{comparison.label}</span>
                      <span className="tabular-nums text-white/40">team {comparison.benchmark}</span>
                      <span className={cn("min-w-16 text-right font-semibold tabular-nums", comparison.vote === "above" ? "text-emerald-300" : "text-rose-300")}>{comparison.difference > 0 ? "+" : ""}{comparison.difference}{comparison.metric === "acs" || comparison.metric === "kd" ? "%" : ""}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}
            <p className="rounded-lg border border-white/[0.07] bg-black/10 p-3 text-xs leading-5 text-white/40">
              These values come from the existing trusted match-history source. Replay-derived facts remain gated until their extraction and reconciliation stages are approved.
            </p>
          </div>
        ) : (
          <div className="flex min-h-80 flex-col items-center justify-center px-5 text-center">
            <FileSearch className="size-8 text-white/25" />
            <p className="mt-4 font-semibold">{domain} facts are not published yet</p>
            <p className="mt-2 max-w-sm text-sm leading-6 text-white/45">The report surface is ready, but this category stays empty until replay facts are extracted, checked, and approved at the correct development gate.</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Scoreboard({ data, selected, onSelect }: { data: MatchDetail; selected: number; onSelect: (index: number) => void }) {
  const indexed = useMemo(() => data.players.map((player, index) => ({ player, index })), [data.players]);
  const [myRounds, opponentRounds] = scoreParts(data.score);
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between border-b border-white/[0.07]">
        <CardTitle>Scoreboard</CardTitle>
        <p className="text-xs text-white/35">Select a player to inspect</p>
      </CardHeader>
      <CardContent className="p-0">
        {(["Ally", "Enemy"] as const).map((side) => (
          <div key={side}>
            <div className={cn("flex items-center justify-between px-4 py-2 text-xs font-bold uppercase tracking-[.16em]", side === "Ally" ? "bg-emerald-400/[0.07] text-emerald-300" : "bg-rose-400/[0.07] text-rose-300")}>
              <span>{side === "Ally" ? "Your team" : "Opponents"}</span>
              <span>{side === "Ally" ? myRounds : opponentRounds} rounds</span>
            </div>
            <Table>
              <TableHeader><TableRow><TableHead className="w-full">Player</TableHead><TableHead className="text-right">ACS</TableHead><TableHead className="text-right">K</TableHead><TableHead className="text-right">D</TableHead><TableHead className="text-right">A</TableHead><TableHead className="text-right">K/D</TableHead><TableHead className="text-right">DD/R</TableHead><TableHead className="text-right">KAST</TableHead><TableHead className="text-right">HS%</TableHead><TableHead className="text-right">Party</TableHead></TableRow></TableHeader>
              <TableBody>
                {indexed.filter(({ player }) => player.side === side).map(({ player, index }) => (
                  <TableRow key={`${player.name}-${index}`} className={cn("cursor-pointer", selected === index && "bg-sky-400/[0.07] hover:bg-sky-400/[0.09]")} onClick={() => onSelect(index)}>
                    <TableCell>
                      <button type="button" aria-pressed={selected === index} onClick={(event) => { event.stopPropagation(); onSelect(index); }} className="flex min-w-44 items-center gap-3 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-sky-400">
                        <AgentMark agent={player.agent} icon={player.agent_icon} small />
                        <span className="min-w-0"><span className="block truncate font-semibold">{player.name || "Hidden"}<span className="font-normal text-white/30">#{player.tag || "?"}</span>{player.is_me && <span className="ml-2 text-xs text-sky-300">YOU</span>}</span><span className="block text-xs text-white/35">{player.agent}{player.rank ? ` · ${player.rank}` : ""}</span></span>
                      </button>
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{player.acs}</TableCell>
                    <TableCell className="text-right tabular-nums text-white/70">{player.kills}</TableCell>
                    <TableCell className="text-right tabular-nums text-white/70">{player.deaths}</TableCell>
                    <TableCell className="text-right tabular-nums text-white/70">{player.assists}</TableCell>
                    <TableCell className="text-right tabular-nums text-white/55">{player.kd}</TableCell>
                    <TableCell className={cn("text-right tabular-nums", player.damage_delta > 0 ? "text-emerald-300" : player.damage_delta < 0 ? "text-rose-300" : "text-white/55")}>{player.damage_delta > 0 ? "+" : ""}{player.damage_delta}</TableCell>
                    <TableCell className="text-right tabular-nums text-white/55">{player.kast}%</TableCell>
                    <TableCell className="text-right tabular-nums text-white/55">{player.hs}%</TableCell>
                    <TableCell className="text-right tabular-nums text-white/40">{player.party_label}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function AgentMark({ agent, icon, small = false }: { agent: string; icon?: string | null; small?: boolean }) {
  const [imageFailed, setImageFailed] = useState(false);
  const letters = agent.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  const src = icon ? `/api/img?u=${encodeURIComponent(icon)}` : `/api/agent-image?name=${encodeURIComponent(agent)}`;
  return (
    <div aria-hidden="true" className={cn("grid shrink-0 place-items-center overflow-hidden rounded-md border border-white/10 bg-sky-400/10 font-bold text-sky-200", small ? "size-8 text-xs" : "size-11 text-xs")}>
      {imageFailed ? <span>{letters}</span> : (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="size-full object-cover" onError={() => setImageFailed(true)} />
      )}
    </div>
  );
}

function DataCoverage({ coverage, domain }: { coverage: Coverage; domain: Domain }) {
  const published = domain === "Overview" || domain === "Combat";
  return (
    <Card>
      <CardContent className="grid gap-4 p-5 sm:grid-cols-[1fr_auto] sm:items-center">
        <div className="flex gap-3">
          <ShieldCheck className="mt-0.5 size-5 text-sky-300" />
          <div><p className="text-sm font-semibold">Data coverage and provenance</p><p className="mt-1 text-xs leading-5 text-white/40">Existing match API: available · Replay source: {coverage.available ? `${coverage.uploads} retained` : coverage.processing ? "processing" : "not contributed"}</p></div>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <Badge variant={published ? "success" : "muted"}>{published ? <><Check className="mr-1 size-3" /> Published source</> : "Awaiting replay facts"}</Badge>
          {coverage.routed > 0 && <Badge><Database className="mr-1 size-3" /> Routed</Badge>}
        </div>
      </CardContent>
    </Card>
  );
}

function scoreParts(score: string): [string, string] {
  const [left = "0", right = "0"] = score.split(/\s*[:-]\s*/);
  return [left, right];
}
