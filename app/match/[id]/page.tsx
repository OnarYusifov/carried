"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { BUCKET_BY_KEY } from "@/lib/colors";
import type { MatchDetail, MatchPlayer } from "@/lib/types";

export default function MatchPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-4xl px-4 py-12">
          <div className="panel p-10 text-center text-white/60">Loading match…</div>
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
    <main className="mx-auto w-full max-w-4xl px-4 py-8 md:py-12">
      <button onClick={goBack} className="text-sm text-white/45 hover:text-white/80">← back to profile</button>

      {error && (
        <div className="mt-6 panel p-6 text-center border-rose-500/30 text-rose-300">{error}</div>
      )}

      {!data && !error && (
        <div className="mt-6 panel p-10 text-center">
          <div className="mx-auto h-12 w-12 rounded-full border-2 border-sky-400/30 pulse-ring" />
          <p className="mt-4 text-white/60">Loading match…</p>
        </div>
      )}

      {data && (
        <>
          <Header data={data} />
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
    <div className="mt-5 panel p-6 flex flex-wrap items-center gap-4">
      <div>
        <div className="text-2xl font-bold">{data.map}</div>
        <div className="text-white/45 text-sm">{data.mode} · {data.date} · {data.rounds} rounds</div>
      </div>
      <div className="ml-auto text-center">
        <div className={`text-3xl font-extrabold ${tone}`}>{data.score}</div>
        <div className="text-white/45 text-sm">{data.result}</div>
      </div>
      <span
        className="rounded-full px-3 py-1 text-sm font-semibold"
        style={{ background: `${meta.hex}22`, color: meta.hex }}
      >
        {meta.label}
      </span>
    </div>
  );
}

function Scoreboard({ side, players }: { side: "Ally" | "Enemy"; players: MatchPlayer[] }) {
  const isAlly = side === "Ally";
  return (
    <div className="mt-4 panel overflow-hidden">
      <div
        className="px-5 py-2.5 text-xs font-bold uppercase tracking-widest"
        style={{ background: isAlly ? "rgba(52,211,153,0.10)" : "rgba(251,113,133,0.10)", color: isAlly ? "#34d399" : "#fb7185" }}
      >
        {isAlly ? "Your team" : "Enemy team"}
      </div>
      <div className="hidden sm:grid grid-cols-[1fr_70px_90px_60px_56px] gap-2 px-5 py-2 text-[10px] uppercase tracking-wider text-white/35">
        <span>Player</span><span className="text-right">ACS</span><span className="text-right">K / D / A</span><span className="text-right">K/D</span><span className="text-right">HS%</span>
      </div>
      <div className="divide-y divide-white/5">
        {players.map((p, i) => (
          <div
            key={i}
            className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_70px_90px_60px_56px] gap-2 px-5 py-3 items-center"
            style={p.is_me ? { background: "rgba(255,255,255,0.05)" } : undefined}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className={`font-semibold truncate ${p.is_me ? "text-white" : "text-white/85"}`}>
                  {p.name || "Hidden"}
                  <span className="text-white/35">#{p.tag || "?"}</span>
                </span>
                {p.is_me && <span className="text-[10px] rounded bg-sky-400/20 text-sky-300 px-1.5 py-0.5 font-bold">YOU</span>}
                {p.party_label !== "-" && (
                  <span className="text-[10px] rounded bg-white/10 text-white/60 px-1.5 py-0.5 font-bold">{p.party_label}</span>
                )}
              </div>
              <div className="text-xs text-white/40 truncate">{p.agent}{p.rank ? ` · ${p.rank}` : ""}</div>
            </div>
            <div className="text-right font-bold sm:font-semibold">{p.acs}<span className="sm:hidden text-white/35 text-xs"> ACS</span></div>
            <div className="hidden sm:block text-right text-sm text-white/75">{p.kills} / {p.deaths} / {p.assists}</div>
            <div className="hidden sm:block text-right text-sm text-white/60">{p.kd}</div>
            <div className="hidden sm:block text-right text-sm text-white/60">{p.hs}%</div>
          </div>
        ))}
      </div>
    </div>
  );
}
