"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { BUCKET_BY_KEY } from "@/lib/colors";
import { matchRating } from "@/lib/rating";
import type { MatchDetail, MatchPlayer } from "@/lib/types";
import ScanLoader from "@/components/ScanLoader";
import { ArrowLeft } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export default function MatchPage() {
  return (
    <Suspense
      fallback={
        <main id="main-content" className="mx-auto w-full max-w-4xl px-4 py-12">
          <Card><CardContent className="p-10 text-center text-muted-foreground">Loading match…</CardContent></Card>
        </main>
      }
    >
      <MatchInner />
    </Suspense>
  );
}

function MatchInner() {
  const params = useParams<{ id: string }>();
  const sp = useSearchParams();
  const router = useRouter();
  const riot = sp.get("riot") || "";
  const region = sp.get("region") || "";

  function goBack() {
    if (typeof window !== "undefined" && window.history.length > 1) router.back();
    else router.push("/");
  }

  const [data, setData] = useState<MatchDetail | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const id = params.id;
    if (!id || !riot) {
      setError("Missing match id or Riot ID.");
      return;
    }
    const q = new URLSearchParams({ id, riot });
    if (region) q.set("region", region);
    fetch(`/api/match?${q.toString()}`)
      .then((r) => r.json())
      .then((d) => (d.error ? setError(d.error) : setData(d)))
      .catch(() => setError("Failed to load match."));
  }, [params.id, riot, region]);

  return (
    <main id="main-content" className="mx-auto w-full max-w-4xl px-4 py-8 md:py-12">
      <Button onClick={goBack} variant="ghost" className="px-0 text-muted-foreground hover:bg-transparent hover:text-foreground">
        <ArrowLeft data-icon="inline-start" aria-hidden="true" />
        Back to profile
      </Button>

      {error && (
        <Alert variant="destructive" className="mt-6 p-5">
          <AlertTitle>Match could not load</AlertTitle>
          <AlertDescription>{error} Return to the profile and open the match again.</AlertDescription>
        </Alert>
      )}

      {!data && !error && (
        <Card className="mt-6" aria-live="polite" aria-busy="true">
          <CardContent className="p-10 text-center"><ScanLoader /><p className="mt-4 text-muted-foreground">Loading match…</p></CardContent>
        </Card>
      )}

      {data && (
        <>
          <Header data={data} />
          <Performance data={data} />
          <Scoreboard side="Ally" players={data.players.filter((p) => p.side === "Ally")} />
          <Scoreboard side="Enemy" players={data.players.filter((p) => p.side === "Enemy")} />
        </>
      )}
    </main>
  );
}

function Header({ data }: { data: MatchDetail }) {
  const meta = BUCKET_BY_KEY[data.bucket];
  const tone = data.result === "Win" ? "text-emerald-300" : data.result === "Loss" ? "text-rose-300" : "text-white/70";
  return (
    <Card className="relative mt-5">
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-20" style={{ backgroundImage: `url(/api/map-image?name=${encodeURIComponent(data.map)})`, maskImage: "linear-gradient(to right, black, transparent 72%)", WebkitMaskImage: "linear-gradient(to right, black, transparent 72%)" }} />
      <CardContent className="relative flex flex-wrap items-center gap-4 p-6">
        {data.me && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={data.me.agent_icon ? `/api/img?u=${encodeURIComponent(data.me.agent_icon)}` : `/api/agent-image?name=${encodeURIComponent(data.me.agent)}`} alt={data.me.agent} width={56} height={56} className="size-14 rounded-lg object-cover" />
        )}
        <div>
          <div className="text-2xl font-bold">{data.map}</div>
          <div className="text-sm text-white/45">{data.me?.agent ? `${data.me.agent} · ` : ""}{data.mode} · {data.date} · {data.rounds} rounds</div>
        </div>
        <div className="ml-auto text-center">
          <div className={`text-3xl font-extrabold ${tone}`}>{data.score}</div>
          <div className="text-sm text-white/45">{data.result}</div>
        </div>
        <Badge variant="outline" className="uppercase tracking-wide" style={{ background: `${meta.hex}22`, color: meta.hex }}>{meta.label}</Badge>
      </CardContent>
    </Card>
  );
}

function Performance({ data }: { data: MatchDetail }) {
  if (!data.performance) return null;
  const rating = matchRating(data.performance);
  const state = data.performance.state === "above" ? "Above team" : data.performance.state === "below" ? "Below team" : "Neutral";
  return (
    <Card className="mt-4">
      <CardContent className="p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-sm uppercase tracking-[0.2em] text-white/45">Performance model</h2>
          <div className="mt-1 flex items-center gap-3 text-xl font-bold">
            <span>{state} · {data.performance.score > 0 ? "+" : ""}{data.performance.score}</span>
            <Badge variant="outline" className="border-sky-300/40 bg-sky-300/10 text-sky-200">{rating.grade} · {rating.rating.toFixed(2)}</Badge>
          </div>
        </div>
        <div className="text-xs uppercase tracking-widest text-white/40">Mean + median vs teammates</div>
      </div>
      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-4">
        {data.performance.comparisons.map((c) => {
          const color = c.vote === "above" ? "text-emerald-300" : c.vote === "below" ? "text-rose-300" : "text-white/70";
          return (
            <Card key={c.metric} size="sm" className="bg-black/20 shadow-none">
              <CardContent className="p-3">
              <div className="text-[10px] uppercase tracking-widest text-white/40">{c.label}</div>
              <div className={`mt-1 text-lg font-bold ${color}`}>{c.value}{c.metric === "kast" ? "%" : ""}</div>
              <div className="mt-1 text-[11px] text-white/45">
                bench {c.benchmark}{c.metric === "kast" ? "%" : ""}
              </div>
              <div className="text-[11px] text-white/30">
                avg {c.teammate_mean}{c.metric === "kast" ? "%" : ""} · med {c.teammate_median}{c.metric === "kast" ? "%" : ""}
              </div>
              <div className={`mt-2 text-xs font-bold uppercase ${color}`}>{c.vote}</div>
              </CardContent>
            </Card>
          );
        })}
      </div>
      </CardContent>
    </Card>
  );
}

function Scoreboard({ side, players }: { side: "Ally" | "Enemy"; players: MatchPlayer[] }) {
  const isAlly = side === "Ally";
  return (
    <Card className="mt-4 py-0">
      <CardHeader
        className="border-b border-border/25 px-5 py-3"
        style={{ background: isAlly ? "rgba(52,211,153,0.10)" : "rgba(251,113,133,0.10)", color: isAlly ? "#34d399" : "#fb7185" }}
      >
        <CardTitle className="text-xs font-bold uppercase tracking-widest">{isAlly ? "Your team" : "Enemy team"}</CardTitle>
      </CardHeader>
      <CardContent className="px-4 pb-4 pt-0">
        <Table>
          <TableHeader>
            <TableRow className="border-b border-border/20 hover:bg-transparent">
              <TableHead>Player</TableHead><TableHead className="text-right">ACS</TableHead><TableHead className="hidden text-right sm:table-cell">K / D / A</TableHead><TableHead className="hidden text-right sm:table-cell">K/D</TableHead><TableHead className="hidden text-right sm:table-cell">DD/rd</TableHead><TableHead className="hidden text-right sm:table-cell">KAST</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
        {players.map((p, i) => (
          <TableRow
            key={i}
            className={p.is_me ? "border-b border-border/15 bg-sky-400/10 hover:bg-sky-400/15" : "border-b border-border/15 hover:bg-white/[0.025]"}
          >
            <TableCell className="min-w-48">
              <div className="flex items-center gap-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.agent_icon ? `/api/img?u=${encodeURIComponent(p.agent_icon)}` : `/api/agent-image?name=${encodeURIComponent(p.agent)}`} alt="" width={32} height={32} className="size-8 rounded-md object-cover" />
                <span className={`font-semibold truncate ${p.is_me ? "text-white" : "text-white/85"}`}>
                  {p.name || "Hidden"}
                  <span className="text-white/35">#{p.tag || "?"}</span>
                </span>
                {p.is_me && <Badge variant="outline" className="border-sky-300 text-sky-300">You</Badge>}
                {p.party_label !== "-" && (
                  <Badge variant="secondary">{p.party_label}</Badge>
                )}
              </div>
              <div className="text-xs text-white/40 truncate">{p.agent}{p.rank ? ` · ${p.rank}` : ""}</div>
            </TableCell>
            <TableCell className="tabular-data text-right font-bold">{p.acs}</TableCell>
            <TableCell className="tabular-data hidden text-right sm:table-cell">{p.kills} / {p.deaths} / {p.assists}</TableCell>
            <TableCell className="tabular-data hidden text-right sm:table-cell">{p.kd}</TableCell>
            <TableCell className="tabular-data hidden text-right sm:table-cell">{p.damage_delta}</TableCell>
            <TableCell className="tabular-data hidden text-right sm:table-cell">{p.kast}%</TableCell>
          </TableRow>
        ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
