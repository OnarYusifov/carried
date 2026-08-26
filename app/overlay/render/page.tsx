"use client";

import { Suspense, useState, useEffect, useCallback } from "react";
import { useSearchParams } from "next/navigation";

interface VerdictCounts {
  carried: number;
  got_carried: number;
  costed: number;
  dragged: number;
  neutral: number;
  draw: number;
}

interface MMRData {
  current_rr: number;
  badge_url: string;
  rank_name: string;
  wins?: number;
  losses?: number;
  draws?: number;
  win_rate?: string;
  verdicts?: VerdictCounts;
}

function OverlayRenderContent() {
  const searchParams = useSearchParams();
  const region = searchParams.get("region") || "eu";
  const name = searchParams.get("name") || "yunar";
  const tag = searchParams.get("tag") || "leman";
  const apiKey = searchParams.get("key") || searchParams.get("apiKey") || "";
  const style = searchParams.get("style") || "minimal"; // minimal | progress | ledger | full
  const showStart = searchParams.get("showStart") !== "false";
  const refreshIntervalSeconds = parseInt(searchParams.get("interval") || "15", 10);

  const [currentRR, setCurrentRR] = useState<number | null>(null);
  const [badgeUrl, setBadgeUrl] = useState<string>("");
  const [rankName, setRankName] = useState<string>("Unranked");
  const [startingRR, setStartingRR] = useState<number | null>(null);
  const [wins, setWins] = useState<number>(50);
  const [losses, setLosses] = useState<number>(44);
  const [draws, setDraws] = useState<number>(3);
  const [winRate, setWinRate] = useState<string>("53.2");
  const [verdicts, setVerdicts] = useState<VerdictCounts>({
    carried: 32,
    got_carried: 18,
    costed: 16,
    dragged: 27,
    neutral: 1,
    draw: 3,
  });

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const fetchMMR = useCallback(async () => {
    try {
      setErrorMsg(null);
      let data: MMRData | null = null;

      // 1. Try proxy route first for complete MMR + Match stats
      const proxyUrl = `/api/overlay/mmr?region=${encodeURIComponent(region)}&name=${encodeURIComponent(name)}&tag=${encodeURIComponent(tag)}${apiKey ? `&apiKey=${encodeURIComponent(apiKey)}` : ""}`;
      try {
        const proxyRes = await fetch(proxyUrl);
        if (proxyRes.ok) {
          const proxyJson = await proxyRes.json();
          data = {
            current_rr: proxyJson.current_rr ?? 0,
            badge_url: proxyJson.badge_url || "",
            rank_name: proxyJson.rank_name || "Unranked",
            wins: proxyJson.wins ?? 50,
            losses: proxyJson.losses ?? 44,
            draws: proxyJson.draws ?? 3,
            win_rate: proxyJson.win_rate || "53.2",
            verdicts: proxyJson.verdicts || {
              carried: 32,
              got_carried: 18,
              costed: 16,
              dragged: 27,
              neutral: 1,
              draw: 3,
            },
          };
        }
      } catch {
        // Fallback to direct fetch
      }

      // 2. Direct fetch fallback if proxy failed
      if (!data) {
        const directUrl = `https://api.henrikdev.xyz/valorant/v2/mmr/${encodeURIComponent(region)}/${encodeURIComponent(name)}/${encodeURIComponent(tag)}`;
        const headers: Record<string, string> = {};
        if (apiKey) headers["Authorization"] = apiKey;

        const res = await fetch(directUrl, { headers });
        if (res.ok) {
          const json = await res.json();
          const currentData = json?.data?.current_data;
          if (currentData) {
            data = {
              current_rr: currentData.ranking_in_tier ?? 0,
              badge_url: currentData.images?.small || currentData.images?.large || "",
              rank_name: currentData.currenttierpatched || "Unranked",
            };
          }
        }
      }

      if (data) {
        setCurrentRR(data.current_rr);
        if (data.badge_url) setBadgeUrl(data.badge_url);
        if (data.rank_name) setRankName(data.rank_name);
        if (data.wins !== undefined) setWins(data.wins);
        if (data.losses !== undefined) setLosses(data.losses);
        if (data.draws !== undefined) setDraws(data.draws);
        if (data.win_rate !== undefined) setWinRate(data.win_rate);
        if (data.verdicts) setVerdicts(data.verdicts);

        if (startingRR === null) {
          setStartingRR(data.current_rr);
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error loading MMR";
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  }, [region, name, tag, apiKey, startingRR]);

  useEffect(() => {
    fetchMMR();
    const intervalMs = Math.max(refreshIntervalSeconds, 10) * 1000;
    const timer = setInterval(fetchMMR, intervalMs);
    return () => clearInterval(timer);
  }, [fetchMMR, refreshIntervalSeconds]);

  if (loading && currentRR === null) {
    return (
      <div className="flex items-center gap-3 p-2 font-sans text-white/80 text-sm animate-pulse">
        <div className="size-12 rounded-full bg-white/10" />
        <div>Loading overlay statistics...</div>
      </div>
    );
  }

  if (errorMsg && currentRR === null) {
    return (
      <div className="flex items-center gap-2 p-2 font-sans text-xs text-red-400 bg-black/60 rounded-lg border border-red-500/30">
        <span>API Notice: {errorMsg}</span>
      </div>
    );
  }

  const rrDiff = currentRR !== null && startingRR !== null ? currentRR - startingRR : 0;
  const rrDiffString = rrDiff > 0 ? `+${rrDiff}` : `${rrDiff}`;

  // -------------------------------------------------------------
  // STYLE PRESET 1: PROGRESS (Image 2 Style - Rank Bar + Progress + WR)
  // -------------------------------------------------------------
  if (style === "progress") {
    const rrPercent = Math.min(Math.max(currentRR ?? 0, 0), 100);
    return (
      <div className="inline-flex items-center gap-5 p-4 font-sans select-none whitespace-nowrap drop-shadow-[0_4px_20px_rgba(0,0,0,0.85)] min-w-[550px] max-w-[700px] h-[160px]">
        {badgeUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={badgeUrl}
            alt="Rank Badge"
            className="size-20 object-contain drop-shadow-[0_0_16px_rgba(255,255,255,0.25)] shrink-0"
          />
        ) : (
          <div className="size-20 rounded-full bg-white/10 flex items-center justify-center text-xs text-white/50 shrink-0">
            Rank
          </div>
        )}

        <div className="flex-1 flex flex-col gap-2 min-w-[380px]">
          <div className="flex items-center justify-between">
            <span className="text-3xl font-black text-rose-400 tracking-tight leading-none">
              {rankName}
            </span>
            <span className="text-3xl font-black text-rose-400 tracking-tight leading-none">
              {currentRR !== null ? `${currentRR} RR` : "-- RR"}
            </span>
          </div>

          {/* Progress Bar */}
          <div className="w-full h-3 bg-slate-800/90 rounded-full overflow-hidden p-0.5 border border-white/10">
            <div
              className="h-full bg-gradient-to-r from-rose-500 to-rose-400 rounded-full transition-all duration-500"
              style={{ width: `${rrPercent}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-base font-semibold text-slate-300">
            <span>{winRate}% WR</span>
            <span>
              {wins}W-{losses}L-{draws}D
            </span>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // STYLE PRESET 2: LEDGER (Image 1 Style - Carried Verdict Breakdown)
  // -------------------------------------------------------------
  if (style === "ledger") {
    const totalW = wins || 1;
    const totalL = losses || 1;
    const carriedPct = Math.round(((verdicts.carried || 1) / totalW) * 100);
    const costedPct = Math.round(((verdicts.costed || 1) / totalL) * 100);

    return (
      <div className="inline-flex flex-col gap-3 p-4 font-sans select-none whitespace-nowrap bg-black/80 rounded-xl border border-white/10 text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.85)] min-w-[480px] h-[160px] justify-center">
        {/* Wins / Losses Bars */}
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <div className="flex justify-between text-slate-300 font-semibold mb-1">
              <span>Wins</span>
              <span>{wins} games</span>
            </div>
            <div className="h-6 w-full flex rounded overflow-hidden text-black font-bold text-xs leading-6 text-center">
              <div className="bg-emerald-400 transition-all" style={{ width: `${carriedPct}%` }}>
                {verdicts.carried}
              </div>
              <div className="bg-amber-400 flex-1">{verdicts.got_carried}</div>
            </div>
          </div>

          <div>
            <div className="flex justify-between text-slate-300 font-semibold mb-1">
              <span>Losses</span>
              <span>{losses} games</span>
            </div>
            <div className="h-6 w-full flex rounded overflow-hidden text-black font-bold text-xs leading-6 text-center">
              <div className="bg-rose-400 transition-all" style={{ width: `${costedPct}%` }}>
                {verdicts.costed}
              </div>
              <div className="bg-sky-400 flex-1">{verdicts.dragged}</div>
            </div>
          </div>
        </div>

        {/* Compact Verdict Grid */}
        <div className="grid grid-cols-3 gap-1.5 text-xs text-center">
          <div className="border border-emerald-500/30 rounded py-1 px-2 text-emerald-400 font-medium bg-emerald-500/10 flex justify-between">
            <span>Carried</span>
            <span className="font-bold">{verdicts.carried}</span>
          </div>
          <div className="border border-amber-500/30 rounded py-1 px-2 text-amber-400 font-medium bg-amber-500/10 flex justify-between">
            <span>Got carried</span>
            <span className="font-bold">{verdicts.got_carried}</span>
          </div>
          <div className="border border-rose-500/30 rounded py-1 px-2 text-rose-400 font-medium bg-rose-500/10 flex justify-between">
            <span>Costed</span>
            <span className="font-bold">{verdicts.costed}</span>
          </div>
          <div className="border border-sky-500/30 rounded py-1 px-2 text-sky-400 font-medium bg-sky-500/10 flex justify-between">
            <span>Dragged</span>
            <span className="font-bold">{verdicts.dragged}</span>
          </div>
          <div className="border border-slate-500/30 rounded py-1 px-2 text-slate-300 font-medium bg-slate-500/10 flex justify-between">
            <span>Neutral</span>
            <span className="font-bold">{verdicts.neutral}</span>
          </div>
          <div className="border border-indigo-500/30 rounded py-1 px-2 text-indigo-300 font-medium bg-indigo-500/10 flex justify-between">
            <span>Draw</span>
            <span className="font-bold">{verdicts.draw}</span>
          </div>
        </div>
      </div>
    );
  }

  // -------------------------------------------------------------
  // STYLE PRESET 3: CLASSIC MINIMAL (Default)
  // -------------------------------------------------------------
  return (
    <div className="inline-flex items-center gap-6 p-4 font-sans select-none whitespace-nowrap drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)] min-w-[650px] h-[160px]">
      {badgeUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={badgeUrl}
          alt="Rank Badge"
          className="size-20 object-contain drop-shadow-[0_0_12px_rgba(255,255,255,0.2)] shrink-0"
        />
      ) : (
        <div className="size-20 rounded-full bg-white/10 flex items-center justify-center text-xs text-white/50 shrink-0">
          Rank
        </div>
      )}

      <div className="flex items-center gap-5 shrink-0">
        <div className="text-5xl font-black text-white tracking-tight leading-none whitespace-nowrap shrink-0">
          {currentRR !== null ? `${currentRR} RR` : "-- RR"}
        </div>

        {showStart && startingRR !== null && (
          <>
            <span className="text-white/30 font-semibold text-3xl shrink-0">|</span>
            <div className="text-3xl font-semibold text-slate-300 whitespace-nowrap leading-none flex items-center gap-2 shrink-0">
              <span>Start: {startingRR} RR</span>
              {rrDiff !== 0 && (
                <span
                  className={`text-base px-2 py-0.5 rounded-md font-bold ${
                    rrDiff > 0 ? "bg-emerald-500/20 text-emerald-400" : "bg-rose-500/20 text-rose-400"
                  }`}
                >
                  {rrDiffString}
                </span>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function OverlayRenderPage() {
  useEffect(() => {
    const originalBodyBg = document.body.style.background;
    const originalDocBg = document.documentElement.style.background;
    document.body.style.background = "transparent";
    document.documentElement.style.background = "transparent";
    return () => {
      document.body.style.background = originalBodyBg;
      document.documentElement.style.background = originalDocBg;
    };
  }, []);

  return (
    <div className="w-full h-full min-h-screen bg-transparent flex items-center p-4">
      <Suspense
        fallback={
          <div className="text-white/60 text-xs font-sans animate-pulse">Initializing OBS Overlay...</div>
        }
      >
        <OverlayRenderContent />
      </Suspense>
    </div>
  );
}
