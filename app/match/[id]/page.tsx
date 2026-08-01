"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowLeft,
  CheckCircle2,
  ChevronRight,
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
import { MatchReplayDialog } from "@/components/ReplayContribution";
import ScanLoader from "@/components/ScanLoader";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { BUCKET_BY_KEY } from "@/lib/colors";
import { cn } from "@/lib/utils";
import type { MatchDetail, MatchPlayer } from "@/lib/types";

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
  const puuid = search.get("puuid") || "";
  const [data, setData] = useState<MatchDetail | null>(null);
  const [coverage, setCoverage] = useState<Coverage>({ available: false, uploads: 0, routed: 0, processing: 0 });
  const [authenticated, setAuthenticated] = useState(false);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(0);
  const [domain, setDomain] = useState<Domain>("Overview");

  useEffect(() => {
    const id = params.id;
    if (!id || !riot) { setError("Missing match ID or Riot ID."); return; }
    const query = new URLSearchParams({ id, riot });
    if (region) query.set("region", region);
    if (puuid) query.set("puuid", puuid);
    Promise.all([
      fetch(`/api/match?${query.toString()}`).then((response) => response.json()),
      fetch(`/api/replay-coverage/${id}`).then((response) => response.ok ? response.json() : null).catch(() => null),
      fetch("/api/auth/session", { cache: "no-store" }).then((response) => response.ok ? response.json() : null).catch(() => null),
    ]).then(([match, replayCoverage, session]) => {
      if (match.error) setError(match.error);
      else {
        setData(match);
        const meIndex = match.players.findIndex((player: MatchPlayer) => player.is_me);
        setSelected(meIndex >= 0 ? meIndex : 0);
      }
      if (replayCoverage) setCoverage(replayCoverage);
      setAuthenticated(Boolean(session?.authenticated));
    }).catch(() => setError("Failed to load match."));
  }, [params.id, riot, region, puuid]);

  function goBack() {
    if (window.history.length > 1) router.back();
    else router.push("/");
  }

  if (error) return <MatchShell><button onClick={goBack} className="mb-5 flex min-h-11 items-center gap-2 text-sm text-white/45 hover:text-white"><ArrowLeft className="size-4" /> Back to profile</button><Card className="border-rose-500/25"><CardContent className="p-8 text-center text-rose-300">{error}</CardContent></Card></MatchShell>;
  if (!data) return <MatchShell><LoadingState /></MatchShell>;

  const selectedPlayer = data.players[selected] || data.me || data.players[0];
  const playerClaim = puuid && riot ? { puuid, riot } : undefined;
  const returnQuery = new URLSearchParams({ riot, ...(region ? { region } : {}), ...(puuid ? { puuid } : {}) });
  const returnPath = `/match/${data.id}?${returnQuery.toString()}`;
  return (
    <MatchShell>
      <nav aria-label="Breadcrumb" className="flex min-h-10 items-center gap-2 text-xs text-white/40">
        <button onClick={goBack} className="min-h-10 rounded-md hover:text-white">Player profile</button>
        <ChevronRight className="size-3" />
        <span className="text-white/65">Match report</span>
      </nav>

      <MatchHeader data={data} coverage={coverage} playerClaim={playerClaim} />

      <nav aria-label="Match report categories" className="-mt-px overflow-x-auto rounded-b-lg border border-white/[0.08] bg-[#111925] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex min-w-max px-2">
          {domains.map((item) => (
            <button key={item} type="button" onClick={() => setDomain(item)} className={cn("relative min-h-11 px-3.5 text-xs font-semibold text-white/50 transition-colors hover:text-white", domain === item && "text-sky-300 after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:bg-sky-400")}>{item}</button>
          ))}
        </div>
      </nav>

      <div className="mt-3 grid items-start gap-3 xl:grid-cols-[minmax(31rem,.94fr)_minmax(39rem,1.06fr)]">
        <PlayerLedger player={selectedPlayer} verdict={data.bucket} activeDomain={domain} authenticated={authenticated} coverage={coverage} matchId={data.id} returnPath={returnPath} playerClaim={playerClaim} />
        <div className="space-y-3">
          <Scoreboard data={data} selected={selected} onSelect={setSelected} />
          <DataCoverage coverage={coverage} authenticated={authenticated} matchId={data.id} returnPath={returnPath} playerClaim={playerClaim} />
        </div>
      </div>
    </MatchShell>
  );
}

function MatchShell({ children }: { children: React.ReactNode }) {
  return (
    <main id="main-content" className="mx-auto w-full max-w-[1440px] px-3 pb-10 sm:px-4 md:px-6">
      <AppHeader />
      {children}
    </main>
  );
}

function LoadingState() {
  return <Card className="mt-5"><CardContent className="flex min-h-64 flex-col items-center justify-center"><ScanLoader /><p className="mt-4 text-sm text-white/50">Loading match report…</p></CardContent></Card>;
}

function MatchHeader({ data, coverage, playerClaim }: { data: MatchDetail; coverage: Coverage; playerClaim?: { puuid: string; riot: string } }) {
  const bucket = BUCKET_BY_KEY[data.bucket];
  const [myRounds, opponentRounds] = scoreParts(data.score);
  const resultTone = data.result === "Win" ? "text-emerald-300" : data.result === "Loss" ? "text-rose-300" : "text-white/70";
  return (
    <section className="overflow-hidden rounded-t-lg border border-white/[0.08] bg-[#111925]">
      <div className="grid min-h-24 grid-cols-[76px_minmax(0,1fr)_auto] items-center gap-3 p-3 sm:grid-cols-[92px_minmax(0,1fr)_auto] md:grid-cols-[92px_1fr_auto_1fr] md:gap-5 md:p-0 md:pr-4">
        <div className="h-full min-h-20 overflow-hidden rounded-md bg-sky-400/10 md:rounded-none">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/map-image?name=${encodeURIComponent(data.map)}`} alt="" className="size-full object-cover" />
        </div>
        <div className="min-w-0 md:py-4">
          <h1 className="truncate text-xl font-black tracking-tight md:text-2xl">{data.map}</h1>
          <p className="mt-1 truncate text-xs text-white/40">{data.mode} · {data.date} · {data.rounds} rounds</p>
        </div>
        <div className="text-center md:px-8">
          <div className="flex items-baseline justify-center gap-1.5 text-3xl font-black tabular-nums md:text-4xl">
            <span className={resultTone}>{myRounds}</span><span className="text-white/25">–</span><span className={data.result === "Loss" ? "text-emerald-300" : "text-rose-300"}>{opponentRounds}</span>
          </div>
          <p className={cn("mt-0.5 text-xs font-black uppercase tracking-wider", resultTone)}>{data.result}</p>
        </div>
        <div className="col-span-3 flex items-center justify-between gap-3 border-t border-white/[0.07] pt-3 md:col-span-1 md:justify-end md:border-0 md:pt-0">
          <div className="hidden text-right lg:block"><p className="text-xs font-semibold" style={{ color: bucket.hex }}>{bucket.label}</p><p className="mt-1 text-xs text-white/35">{coverage.available ? `${coverage.uploads} raw replay${coverage.uploads === 1 ? "" : "s"} retained` : "API stats only"}</p></div>
          <MatchReplayDialog matchId={data.id} playerClaim={playerClaim} />
        </div>
      </div>
    </section>
  );
}

function PlayerLedger({ player, verdict, activeDomain, authenticated, coverage, matchId, returnPath, playerClaim }: {
  player: MatchPlayer;
  verdict: MatchDetail["bucket"];
  activeDomain: Domain;
  authenticated: boolean;
  coverage: Coverage;
  matchId: string;
  returnPath: string;
  playerClaim?: { puuid: string; riot: string };
}) {
  if (!player) return null;
  const verdictMeta = BUCKET_BY_KEY[verdict];
  const rows: Array<{ domain: Domain; icon: React.ReactNode; summary: string; detail: string; public: boolean }> = [
    { domain: "Combat", icon: <Activity />, summary: `${player.kills} / ${player.deaths} / ${player.assists} · ${player.damage_delta > 0 ? "+" : ""}${player.damage_delta} DD/R`, detail: "Kills, deaths, assists, damage delta, ACS, and KAST", public: true },
    { domain: "Aim", icon: <Crosshair />, summary: "Awaiting replay facts", detail: `API summary: ${player.hs}% HS · replay will add accuracy, tracking, and shot error`, public: false },
    { domain: "Movement", icon: <Footprints />, summary: "Awaiting replay facts", detail: "Move speed, crouch time, jump count, and pathing efficiency", public: false },
    { domain: "Economy", icon: <CircleDollarSign />, summary: "Awaiting replay facts", detail: "Credits, purchases, save rounds, and buy timing", public: false },
    { domain: "Utility", icon: <Zap />, summary: "Awaiting replay facts", detail: "Ability usage, value, assists, and uptime", public: false },
    { domain: "Duels", icon: <Swords />, summary: "Awaiting replay facts", detail: "Opening duels, trades, 1v1s, and retakes", public: false },
    { domain: "Rounds", icon: <Flag />, summary: "Awaiting replay facts", detail: "Round impact, first blood involvement, retakes, and clutches", public: false },
  ];
  return (
    <section className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#111925]">
      <div className="border-b border-white/[0.07] p-3 sm:p-4">
        <div className="flex items-center gap-3">
          <AgentMark agent={player.agent} icon={player.agent_icon} featured />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-lg font-black">{player.name || "Hidden"}<span className="font-normal text-white/35">#{player.tag || "?"}</span></h2>
              {player.is_me && <span className="inline-flex min-h-7 items-center rounded-md border px-2.5 text-xs font-black uppercase tracking-wider" style={{ color: verdictMeta.hex, borderColor: `${verdictMeta.hex}55`, backgroundColor: `${verdictMeta.hex}14` }}>{verdictMeta.label}</span>}
            </div>
            <p className="mt-1 text-xs text-white/45">{player.agent}{player.rank ? ` · ${player.rank}` : ""}</p>
            <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-4">
              <MiniStat label="ACS" value={String(player.acs)} />
              <MiniStat label="K/D" value={player.kd.toFixed(2)} />
              <MiniStat label="DD/R" value={`${player.damage_delta > 0 ? "+" : ""}${player.damage_delta}`} />
              <MiniStat label="KAST" value={`${player.kast}%`} />
            </div>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3 text-xs">
          <span className="flex items-center gap-1.5 text-emerald-300"><span className="size-1.5 rounded-full bg-emerald-300" /> {player.is_me ? `${verdictMeta.label}: four-stat teammate comparison` : "Combat data available"}</span>
          <span className="text-white/35">K/D/A {player.kills}/{player.deaths}/{player.assists} · HS {player.hs}% · Source: Riot Match API</span>
        </div>
      </div>

      <div>
        {rows.map((row) => {
          const active = activeDomain === row.domain;
          const locked = !row.public && !authenticated;
          return (
            <div key={row.domain} className={cn("grid min-h-[72px] grid-cols-[2.5rem_minmax(0,1fr)] border-b border-white/[0.06] last:border-0 sm:grid-cols-[7rem_minmax(0,1fr)_8rem]", active && "bg-sky-400/[0.045]")}>
              <div className={cn("flex items-center justify-center border-r border-white/[0.06] text-amber-300 sm:justify-start sm:gap-2 sm:px-3", row.public && "text-emerald-300", "[&_svg]:size-5")}><span>{row.icon}</span><span className="hidden text-sm font-semibold text-white/75 sm:inline">{row.domain}</span></div>
              <div className="flex min-w-0 flex-col justify-center px-3 py-3"><p className={cn("text-sm font-semibold", row.public ? "text-white/80" : "text-amber-300")}>{row.summary}</p><p className="mt-1 text-xs leading-4 text-white/35">{row.detail}</p></div>
              <div className="col-start-2 flex items-center gap-1.5 px-3 pb-3 text-xs sm:col-start-auto sm:justify-center sm:border-l sm:border-white/[0.06] sm:pb-0">
                {row.public ? <><CheckCircle2 className="size-3.5 text-emerald-300" /><span className="text-emerald-300">Verified</span></> : locked ? <><LockKeyhole className="size-3.5 text-amber-300" /><Link href={`/login?next=${encodeURIComponent(returnPath)}`} className="text-amber-300 hover:text-amber-200">Login required</Link></> : <><Clock3 className="size-3.5 text-amber-300" /><span className="text-amber-300">Replay required</span></>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="flex flex-col gap-3 border-t border-white/[0.07] p-3 text-xs text-white/40 sm:flex-row sm:items-center sm:justify-between">
        <p>{coverage.available ? "Raw replay retained. Detailed extraction is deliberately deferred." : "Replay facts are not available for this match."}</p>
        <MatchReplayDialog matchId={matchId} playerClaim={playerClaim} />
      </div>
    </section>
  );
}

function Scoreboard({ data, selected, onSelect }: { data: MatchDetail; selected: number; onSelect: (index: number) => void }) {
  const indexed = useMemo(() => data.players.map((player, index) => ({ player, index })), [data.players]);
  const [myRounds, opponentRounds] = scoreParts(data.score);
  return (
    <section className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#111925]">
      {(["Ally", "Enemy"] as const).map((side) => {
        const ally = side === "Ally";
        const won = ally ? data.result === "Win" : data.result === "Loss";
        return (
          <div key={side}>
            <div className={cn("flex h-10 items-center justify-between px-3 text-xs font-black uppercase tracking-wider", won ? "bg-emerald-400/[0.08] text-emerald-300" : "bg-rose-400/[0.08] text-rose-300")}><span>{won ? "Victory" : data.result === "Draw" ? "Draw" : "Defeat"}</span><span className="text-lg tabular-nums">{ally ? myRounds : opponentRounds}</span></div>
            <div className="md:hidden">
              {indexed.filter(({ player }) => player.side === side).map(({ player, index }) => (
                <button key={`${player.name}-${index}`} type="button" aria-pressed={selected === index} onClick={() => onSelect(index)} className={cn("block min-h-[86px] w-full border-t border-white/[0.06] p-3 text-left first:border-0", selected === index && "bg-sky-400/[0.08]")}>
                  <div className="flex items-center gap-3"><AgentMark agent={player.agent} icon={player.agent_icon} /><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{player.name || "Hidden"}<span className="font-normal text-white/35">#{player.tag || "?"}</span>{player.is_me && <span className="ml-2 text-xs font-black text-sky-300">YOU</span>}</p><p className="mt-1 text-xs text-white/40">{player.agent}{player.rank ? ` · ${player.rank}` : ""}</p></div><span className="text-lg font-black tabular-nums">{player.acs}<span className="ml-1 text-xs font-semibold text-white/30">ACS</span></span></div>
                  <div className="mt-3 grid grid-cols-4 gap-2 text-center"><MobileStat label="K/D/A" value={`${player.kills}/${player.deaths}/${player.assists}`} /><MobileStat label="K/D" value={player.kd.toFixed(2)} /><MobileStat label="DD/R" value={`${player.damage_delta > 0 ? "+" : ""}${player.damage_delta}`} tone={player.damage_delta} /><MobileStat label="KAST" value={`${player.kast}%`} /></div>
                </button>
              ))}
            </div>
            <div className="hidden md:block">
              <table className="w-full border-collapse text-xs">
                <thead><tr className="h-8 text-left text-xs font-semibold uppercase tracking-wider text-white/35"><th className="px-3">Player</th><th className="px-2 text-center">R</th><th className="px-2 text-right">K / D / A</th><th className="px-2 text-right">K/D</th><th className="px-2 text-right">DD/R</th><th className="px-2 text-right">ACS</th><th className="hidden px-2 text-right lg:table-cell">HS%</th></tr></thead>
                <tbody>{indexed.filter(({ player }) => player.side === side).map(({ player, index }) => (
                  <tr key={`${player.name}-${index}`} onClick={() => onSelect(index)} className={cn("h-11 cursor-pointer border-t border-white/[0.055] hover:bg-white/[0.025]", selected === index && "bg-sky-400/[0.08] hover:bg-sky-400/[0.1]")}>
                    <td className="px-3"><button type="button" aria-pressed={selected === index} className="flex min-h-11 min-w-0 items-center gap-2 text-left"><AgentMark agent={player.agent} icon={player.agent_icon} small /><span className="min-w-0"><span className="block max-w-28 truncate font-semibold xl:max-w-40">{player.name || "Hidden"}{player.is_me && <span className="ml-1 text-xs text-sky-300">YOU</span>}</span><span className="block text-xs text-white/35">{player.agent}</span></span></button></td>
                    <td className="px-2 text-center tabular-nums text-white/45">{data.rounds}</td>
                    <td className="px-2 text-right font-semibold tabular-nums">{player.kills} / {player.deaths} / {player.assists}</td>
                    <td className="px-2 text-right tabular-nums text-white/65">{player.kd.toFixed(2)}</td>
                    <td className={cn("px-2 text-right tabular-nums", player.damage_delta > 0 ? "text-emerald-300" : player.damage_delta < 0 ? "text-rose-300" : "text-white/55")}>{player.damage_delta > 0 ? "+" : ""}{player.damage_delta}</td>
                    <td className="px-2 text-right font-bold tabular-nums">{player.acs}</td>
                    <td className="hidden px-2 text-right tabular-nums text-white/55 lg:table-cell">{player.hs}%</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </div>
        );
      })}
    </section>
  );
}

function DataCoverage({ coverage, authenticated, matchId, returnPath, playerClaim }: { coverage: Coverage; authenticated: boolean; matchId: string; returnPath: string; playerClaim?: { puuid: string; riot: string } }) {
  const rows = ["Combat", "Aim", "Movement", "Economy", "Utility", "Duels", "Rounds"];
  return (
    <section className="rounded-lg border border-white/[0.08] bg-[#111925] p-4">
      <h2 className="text-sm font-bold">Data coverage &amp; sources</h2>
      <div className="mt-3 grid gap-5 lg:grid-cols-[minmax(0,1fr)_13rem]">
        <div>
          <div className="grid grid-cols-[1fr_6rem_8rem] border-b border-white/[0.07] pb-2 text-xs font-semibold uppercase tracking-wider text-white/35"><span>Category</span><span>Coverage</span><span>Source</span></div>
          {rows.map((row) => <div key={row} className="grid min-h-7 grid-cols-[1fr_6rem_8rem] items-center border-b border-white/[0.055] text-xs last:border-0"><span className="font-semibold text-white/70">{row}</span><span className={cn("flex items-center gap-1.5", row === "Combat" ? "text-emerald-300" : "text-amber-300")}><span className="size-1.5 rounded-full bg-current" />{row === "Combat" ? "Complete" : "Missing"}</span><span className="truncate text-white/35">{row === "Combat" ? "Riot Match API" : "Replay required"}</span></div>)}
        </div>
        <div className="border-t border-white/[0.07] pt-4 text-xs leading-5 text-white/45 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
          <p>{coverage.available ? "A compact raw replay is retained. Full fact extraction will run only after the collection foundation is ready." : "Add any replay you have. If it was opened from this match, we keep that context and verify its identity during the later extraction stage."}</p>
          {!authenticated && <Link href={`/login?next=${encodeURIComponent(returnPath)}`} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-3 min-h-11 w-full")}><LockKeyhole className="size-3.5" /> Log in for detailed analysis</Link>}
          <div className="mt-2"><MatchReplayDialog matchId={matchId} playerClaim={playerClaim} /></div>
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2 border-t border-white/[0.06] pt-3 text-xs text-white/35"><ShieldCheck className="size-3.5 text-sky-300" /><span>API facts are public. Detailed replay facts require an account and a completed, reviewed extraction stage.</span>{coverage.available && <Badge variant="success"><Database className="mr-1 size-3" /> Raw retained</Badge>}</div>
    </section>
  );
}

function AgentMark({ agent, icon, small = false, featured = false }: { agent: string; icon?: string | null; small?: boolean; featured?: boolean }) {
  const [imageFailed, setImageFailed] = useState(false);
  const letters = agent.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase();
  const src = icon ? `/api/img?u=${encodeURIComponent(icon)}` : `/api/agent-image?name=${encodeURIComponent(agent)}`;
  return <div aria-hidden="true" className={cn("grid shrink-0 place-items-center overflow-hidden rounded-md border border-white/10 bg-sky-400/10 text-xs font-bold text-sky-200", featured ? "size-20 sm:size-24" : small ? "size-7" : "size-9")}>{imageFailed ? <span>{letters}</span> : /* eslint-disable-next-line @next/next/no-img-element */ <img src={src} alt="" className="size-full object-cover" onError={() => setImageFailed(true)} />}</div>;
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return <div><p className="whitespace-nowrap text-base font-bold tabular-nums">{value}</p><p className="mt-0.5 text-xs font-semibold uppercase tracking-wider text-white/30">{label}</p></div>;
}

function MobileStat({ label, value, tone = 0 }: { label: string; value: string; tone?: number }) {
  return <div><p className={cn("text-xs font-bold tabular-nums", tone > 0 ? "text-emerald-300" : tone < 0 ? "text-rose-300" : "text-white/75")}>{value}</p><p className="mt-1 text-xs uppercase tracking-wider text-white/30">{label}</p></div>;
}

function scoreParts(score: string): [string, string] {
  const [left = "0", right = "0"] = score.split(/\s*[:-]\s*/);
  return [left, right];
}
