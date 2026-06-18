"use client";

import { useEffect, useRef, useState } from "react";
import { toPng } from "html-to-image";
import type { AnalysisResult, ProgressEvent } from "@/lib/types";
import { BUCKETS } from "@/lib/colors";
import Donut from "@/components/Donut";
import WinLossSplit from "@/components/WinLossSplit";
import RankSim from "@/components/RankSim";
import CostGames from "@/components/CostGames";
import EloChart from "@/components/EloChart";
import MatchHistory from "@/components/MatchHistory";
import Tooltip from "@/components/Tooltip";

type Phase = "idle" | "loading" | "done" | "error";
const REGIONS = ["auto", "eu", "na", "ap", "kr", "latam", "br"];

function normalizeResult(result: AnalysisResult): AnalysisResult {
  const buckets = { ...result.buckets };
  for (const b of BUCKETS) {
    buckets[b.key] ||= { n: 0, pct: 0 };
  }
  const winsSplitDefaults = {
    neutral: 0,
    neutral_pct: 0,
  };
  const winsSplit = { ...winsSplitDefaults, ...result.wins_split };
  const lossesSplitDefaults = {
    neutral: 0,
    neutral_pct: 0,
  };
  const lossesSplit = { ...lossesSplitDefaults, ...result.losses_split };
  const totals = { ...{ draws: 0 }, ...result.totals };
  const legacySim = (result.sim || {}) as unknown as Partial<AnalysisResult["sim"]> & {
    rr_left?: number;
  };
  const decidedGames = totals.wins + totals.losses;
  const costed = buckets.costed?.n ?? 0;
  const carried = buckets.carried?.n ?? 0;
  const targetConversions = Math.min(costed, Math.round(costed * 0.25));
  const simDefaults: AnalysisResult["sim"] = {
    trajectory: {
      net_rr: 0,
      games: 0,
      chart_net_rr: 0,
      chart_games: 0,
      has_rr_gaps: true,
      status: "flat",
      headline: "Your recent trajectory is mostly flat.",
      subhead: "Run a fresh analysis to calculate recent RR movement.",
    },
    leak: {
      costed_losses: costed,
      costed_pct_games: totals.games ? Math.round((costed / totals.games) * 100) : 0,
      costed_pct_losses: totals.losses ? Math.round((costed / totals.losses) * 100) : 0,
      carried_wins: carried,
      net_self_impact: carried - costed,
      analysis_games: totals.games,
      decided_games: decidedGames,
    },
    recovery: {
      usable_rr_matches: 0,
      min_usable_rr_matches: 3,
      estimated_recoverable_games: 0,
      estimated_recoverable_games_all: 0,
      estimated_historical_rr: 0,
      rr_per_20: 0,
      recoverable_games_per_20: 0,
      has_rr_estimate: false,
    },
    target: {
      conversion_rate: 0.25,
      conversions: targetConversions,
      recovered_rr: 0,
      projected_wins: totals.wins + targetConversions,
      projected_losses: totals.losses - targetConversions,
      projected_draws: totals.draws,
      projected_winrate: decidedGames
        ? Math.round(((totals.wins + targetConversions) / decidedGames) * 1000) / 10
        : 0,
      from_rank: result.rank?.name ?? "Unranked",
      from_rr: result.rank?.rr ?? 0,
      projected_rank: result.rank?.name ?? "Unranked",
      projected_rr: result.rank?.rr ?? 0,
    },
    theoretical: {
      max_swing: legacySim.rr_left ?? 0,
      usable_rr_matches: 0,
    },
  };
  const sim: AnalysisResult["sim"] = {
    trajectory: { ...simDefaults.trajectory, ...legacySim.trajectory },
    leak: { ...simDefaults.leak, ...legacySim.leak },
    recovery: { ...simDefaults.recovery, ...legacySim.recovery },
    target: { ...simDefaults.target, ...legacySim.target },
    theoretical: { ...simDefaults.theoretical, ...legacySim.theoretical },
  };
  return {
    ...result,
    buckets,
    totals,
    wins_split: winsSplit,
    losses_split: lossesSplit,
    sim,
  };
}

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
        const restored = normalizeResult(saved.result as AnalysisResult);
        setRiot(saved.riot || "");
        setRegion(saved.region || "auto");
        setResult(restored);
        setPhase("done");
        finished.current = true;
        sessionStorage.setItem("carried:last", JSON.stringify({ ...saved, result: restored }));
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
        backgroundColor: "#101217",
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
        const normalized = normalizeResult(data.result);
        finished.current = true;
        setResult(normalized);
        setPhase("done");
        es.close();
        try {
          sessionStorage.setItem(
            "carried:last",
            JSON.stringify({ riot: id, region, result: normalized }),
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
          <span className="text-emerald-300">Carried</span>
          <span className="text-white/40"> / </span>
          <span className="text-sky-300">Got Carried</span>
        </h1>
        <p className="mt-3 text-white/55 max-w-xl mx-auto">
          Paste your Valorant Riot ID. We scan your current Act and classify each match with ACS, K/D, damage delta, and KAST:
          <span className="text-emerald-300"> carried</span>,
          <span className="text-sky-300"> got carried</span>,
          <span className="text-rose-300"> costed</span>, or neutral.
        </p>
      </header>

      <form onSubmit={start} className="mt-8 panel p-4 flex flex-col sm:flex-row gap-3">
        <input
          value={riot}
          onChange={(e) => setRiot(e.target.value)}
          placeholder="Name#Tag"
          className="flex-1 border-2 border-white/20 bg-black/30 px-4 py-3 text-lg transition focus:border-sky-300"
        />
        <select
          value={region}
          onChange={(e) => setRegion(e.target.value)}
          className="border-2 border-white/20 bg-black/30 px-4 py-3 text-white/80 transition focus:border-sky-300"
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
          className="arcade-button px-6 py-3 font-bold text-black bg-emerald-300 disabled:opacity-50"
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
          <div className="mx-auto h-16 w-16 border-2 border-sky-300/70 pulse-ring" />
          <p className="mt-5 text-lg">{progress.msg}</p>
          {progress.total > 0 && (
            <>
              <div className="mt-4 h-3 w-full max-w-md mx-auto overflow-hidden border-2 border-white/40 bg-black">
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
              className="arcade-button border-white/70 bg-white/[0.05] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {downloading ? "Rendering…" : "Download image"}
            </button>
          </div>

          <div
            ref={resultsRef}
            className="space-y-6 p-0 sm:p-0"
            style={{
              background: "#101217",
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
                <div className="flex items-center justify-end text-3xl font-extrabold">
                  {result.totals.winrate}%
                  <Tooltip
                    text={`Draws excluded: ${result.totals.wins} wins from ${result.totals.wins + result.totals.losses} decided matches.`}
                  />
                </div>
                <div className="text-white/45 text-sm">
                  {result.totals.wins}W · {result.totals.losses}L
                  {result.totals.draws ? ` · ${result.totals.draws}D` : ""}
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
            <EloChart series={result.elo_series} hasGaps={result.sim.trajectory.has_rr_gaps} />
            <MatchHistory result={result} />
            <CostGames result={result} />
            <p className="text-center text-xs text-white/30 pt-2">
              Buckets compare ACS, K/D, damage delta per round, and KAST against teammate mean and median. Data:
              HenrikDev API + tracker.gg · Current Act only. Click any match for the full scoreboard.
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
