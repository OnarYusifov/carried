"use client";

import { useEffect, useRef, useState } from "react";
import { toPng } from "html-to-image";
import type { AnalysisResult, ProgressEvent } from "@/lib/types";
import Donut from "@/components/Donut";
import WinLossSplit from "@/components/WinLossSplit";
import RankSim from "@/components/RankSim";
import CostGames from "@/components/CostGames";
import EloChart from "@/components/EloChart";
import MatchHistory from "@/components/MatchHistory";

type Phase = "idle" | "loading" | "done" | "error";
const REGIONS = ["auto", "eu", "na", "ap", "kr", "latam", "br"];

export default function Home() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [riot, setRiot] = useState("");
  const [region, setRegion] = useState("auto");
  const [progress, setProgress] = useState({ done: 0, total: 0, msg: "" });
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState("");
  const esRef = useRef<EventSource | null>(null);
  const finished = useRef(false);
  const resultsRef = useRef<HTMLDivElement>(null);
  const [downloading, setDownloading] = useState(false);

  // restore the last analyzed profile when returning from a match page
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("carried:last");
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved?.result) {
        setRiot(saved.riot || "");
        setRegion(saved.region || "auto");
        setResult(saved.result as AnalysisResult);
        setPhase("done");
        finished.current = true;
      }
    } catch {
      /* ignore */
    }
  }, []);

  async function download() {
    if (!resultsRef.current || !result) return;
    setDownloading(true);
    try {
      const dataUrl = await toPng(resultsRef.current, {
        pixelRatio: 2,
        cacheBust: true,
        filter: (n) => !(n instanceof HTMLElement && n.dataset?.noexport === "true"),
      });
      const a = document.createElement("a");
      a.download = `carried-${result.riot.replace("#", "-")}.png`;
      a.href = dataUrl;
      a.click();
    } catch (e) {
      console.error("image export failed", e);
    } finally {
      setDownloading(false);
    }
  }

  function start(e: React.FormEvent) {
    e.preventDefault();
    const id = riot.trim();
    if (!id.includes("#")) {
      setError("Enter your Riot ID as Name#Tag (e.g. yunar#leman).");
      setPhase("error");
      return;
    }
    esRef.current?.close();
    finished.current = false;
    setError("");
    setResult(null);
    setProgress({ done: 0, total: 0, msg: "Starting…" });
    setPhase("loading");

    const q = new URLSearchParams({ riot: id });
    if (region !== "auto") q.set("region", region);
    const es = new EventSource(`/api/analyze?${q.toString()}`);
    esRef.current = es;

    es.onmessage = (ev) => {
      const data = JSON.parse(ev.data) as ProgressEvent;
      if (data.type === "progress") setProgress({ done: data.done, total: data.total, msg: data.msg });
      else if (data.type === "result") {
        finished.current = true;
        setResult(data.result);
        setPhase("done");
        es.close();
        try {
          sessionStorage.setItem(
            "carried:last",
            JSON.stringify({ riot: id, region, result: data.result }),
          );
        } catch {
          /* sessionStorage may be unavailable */
        }
      } else if (data.type === "error") {
        finished.current = true;
        setError(data.message);
        setPhase("error");
        es.close();
      }
    };
    es.onerror = () => {
      if (!finished.current) {
        setError("Connection lost. The analysis may have timed out — try again.");
        setPhase("error");
      }
      es.close();
    };
  }

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 md:py-16">
      <header className="text-center">
        <h1 className="text-4xl md:text-6xl font-extrabold tracking-tight">
          <span className="glow-text">Carried</span>
          <span className="text-white/40"> or </span>
          <span className="glow-text">Got Carried</span>
        </h1>
        <p className="mt-3 text-white/55 max-w-xl mx-auto">
          Paste your Valorant Riot ID. We scan your current Act and tell you what % of games you
          <span className="text-emerald-300"> carried</span>,
          <span className="text-sky-300"> got carried</span>, or
          <span className="text-rose-300"> costed</span> — and the rank you&apos;d hit if you won the games you control.
        </p>
      </header>

      <form onSubmit={start} className="mt-8 panel p-4 flex flex-col sm:flex-row gap-3">
        <input
          value={riot}
          onChange={(e) => setRiot(e.target.value)}
          placeholder="Name#Tag"
          className="flex-1 bg-black/30 rounded-xl px-4 py-3 text-lg border border-white/10 focus:border-sky-400/60 transition"
        />
        <select
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          className="bg-black/30 rounded-xl px-4 py-3 border border-white/10 text-white/80"
        >
          {REGIONS.map((r) => (
            <option key={r} value={r} className="bg-[#0b0c12]">
              {r.toUpperCase()}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={phase === "loading"}
          className="rounded-xl px-6 py-3 font-bold text-black bg-gradient-to-r from-emerald-300 via-sky-300 to-rose-300 hover:opacity-90 disabled:opacity-50 transition"
        >
          {phase === "loading" ? "Analyzing…" : "Analyze"}
        </button>
      </form>
      {phase === "idle" && (
        <button
          onClick={() => setRiot("yunar#leman")}
          className="mt-3 mx-auto block text-xs text-white/40 hover:text-white/70"
        >
          try an example → yunar#leman
        </button>
      )}

      {phase === "loading" && (
        <section className="mt-8 panel p-8 text-center">
          <div className="mx-auto h-16 w-16 rounded-full border-2 border-sky-400/30 pulse-ring" />
          <p className="mt-5 text-lg">{progress.msg}</p>
          {progress.total > 0 && (
            <>
              <div className="mt-4 h-2 w-full max-w-md mx-auto overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full bg-gradient-to-r from-emerald-300 to-sky-300 transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="mt-2 text-xs text-white/40">
                {progress.done}/{progress.total} games
              </p>
            </>
          )}
          <p className="mt-4 text-xs text-white/30 max-w-sm mx-auto">
            First-time profiles are slow (free API = 30 calls/min). Already-seen matches are cached and instant.
          </p>
        </section>
      )}

      {phase === "error" && (
        <section className="mt-8 panel p-6 text-center border-rose-500/30">
          <p className="text-rose-300">{error}</p>
        </section>
      )}

      {phase === "done" && result && (
        <section className="mt-10 space-y-6">
          <div className="flex justify-end" data-noexport="true">
            <button
              onClick={download}
              disabled={downloading}
              className="rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2 text-sm font-semibold hover:bg-white/[0.09] disabled:opacity-50 transition"
            >
              {downloading ? "Rendering…" : "⬇  Download image"}
            </button>
          </div>

          <div
            ref={resultsRef}
            className="space-y-6 rounded-3xl p-5 sm:p-7"
            style={{
              background:
                "radial-gradient(55rem 28rem at 50% -10%, rgba(56,189,248,0.10), transparent 60%), #14161f",
            }}
          >
            <div className="panel p-6 flex items-center gap-4">
              {result.rank.card && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/img?u=${encodeURIComponent(result.rank.card)}`}
                  alt={result.rank.name}
                  className="h-14 w-14"
                />
              )}
              <div>
                <div className="text-2xl font-bold">{result.riot}</div>
                <div className="text-white/50 text-sm">
                  {result.rank.name} · {result.rank.rr} RR · {result.season} · {result.region.toUpperCase()}
                </div>
              </div>
              <div className="ml-auto text-right">
                <div className="text-3xl font-extrabold">{result.totals.winrate}%</div>
                <div className="text-white/45 text-sm">
                  {result.totals.wins}W · {result.totals.losses}L
                </div>
              </div>
            </div>

            <Donut result={result} />
            <WinLossSplit result={result} />
            <RankSim result={result} />

            <div className="flex items-center justify-center gap-2 pt-1 text-sm">
              <span className="font-bold">
                <span className="text-emerald-300">Carried</span>
                <span className="text-white/40"> or </span>
                <span className="text-sky-300">Got Carried</span>
              </span>
              <span className="text-white/35">· carried.trayb.az</span>
            </div>
          </div>

          <div data-noexport="true" className="space-y-6">
            <EloChart series={result.elo_series} />
            <MatchHistory result={result} />
            <CostGames result={result} />
            <p className="text-center text-xs text-white/30 pt-2">
              Buckets compare your Average Combat Score to your teammates&apos; each game. Data: HenrikDev API +
              tracker.gg · Current Act only. Click any match for the full scoreboard.
            </p>
          </div>
        </section>
      )}

      <footer className="mt-16 text-center text-xs text-white/25">
        Carried or Got Carried · not affiliated with Riot Games
      </footer>
    </main>
  );
}
