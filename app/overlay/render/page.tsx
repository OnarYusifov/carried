"use client";

import { Suspense, useState, useEffect, useCallback } from "react";
import { useSearchParams } from "next/navigation";

interface MMRData {
  current_rr: number;
  badge_url: string;
  rank_name?: string;
}

function OverlayRenderContent() {
  const searchParams = useSearchParams();
  const region = searchParams.get("region") || "eu";
  const name = searchParams.get("name") || "yunar";
  const tag = searchParams.get("tag") || "leman";
  const apiKey = searchParams.get("key") || searchParams.get("apiKey") || "";
  const showStart = searchParams.get("showStart") !== "false";
  const refreshIntervalSeconds = parseInt(searchParams.get("interval") || "15", 10);

  const [currentRR, setCurrentRR] = useState<number | null>(null);
  const [badgeUrl, setBadgeUrl] = useState<string>("");
  const [startingRR, setStartingRR] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const fetchMMR = useCallback(async () => {
    try {
      setErrorMsg(null);
      let data: MMRData | null = null;

      // 1. Try direct fetch to Henrik API
      try {
        const directUrl = `https://api.henrikdev.xyz/valorant/v2/mmr/${encodeURIComponent(region)}/${encodeURIComponent(name)}/${encodeURIComponent(tag)}`;
        const headers: Record<string, string> = {};
        if (apiKey) {
          headers["Authorization"] = apiKey;
        }

        const res = await fetch(directUrl, { headers });
        if (res.ok) {
          const json = await res.json();
          const currentData = json?.data?.current_data;
          if (currentData) {
            data = {
              current_rr: currentData.ranking_in_tier ?? 0,
              badge_url: currentData.images?.small || currentData.images?.large || "",
              rank_name: currentData.currenttierpatched,
            };
          }
        }
      } catch {
        // Direct fetch failed, fallback to local Next.js proxy
      }

      // 2. Fallback to API Proxy if direct fetch failed
      if (!data) {
        const proxyUrl = `/api/overlay/mmr?region=${encodeURIComponent(region)}&name=${encodeURIComponent(name)}&tag=${encodeURIComponent(tag)}${apiKey ? `&apiKey=${encodeURIComponent(apiKey)}` : ""}`;
        const proxyRes = await fetch(proxyUrl);
        if (proxyRes.ok) {
          const proxyJson = await proxyRes.json();
          data = {
            current_rr: proxyJson.current_rr ?? 0,
            badge_url: proxyJson.badge_url || "",
            rank_name: proxyJson.rank_name,
          };
        } else {
          const errJson = await proxyRes.json().catch(() => ({}));
          throw new Error(errJson.error || `HTTP ${proxyRes.status}`);
        }
      }

      if (data) {
        setCurrentRR(data.current_rr);
        if (data.badge_url) {
          setBadgeUrl(data.badge_url);
        }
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

  return (
    <div className="inline-flex items-center gap-6 p-4 font-sans select-none whitespace-nowrap drop-shadow-[0_2px_10px_rgba(0,0,0,0.8)] min-w-[700px] h-[160px]">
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
