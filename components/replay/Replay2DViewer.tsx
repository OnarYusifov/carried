"use client";

import { useMemo, useState } from "react";
import { FastForward, MapPinned, Pause, Play, Rewind } from "lucide-react";
import { Button } from "@/components/ui/button";

type TimelinePlayer = { id?: string; x: number; y: number; team?: string; label?: string; alive?: boolean };
type TimelineFrame = { timeMs: number; players: TimelinePlayer[] };

export default function Replay2DViewer({ map, roundNumber, report }: { map: string; roundNumber: number; report: Record<string, unknown> | null }) {
  const frames = useMemo(() => timelineFrames(report, roundNumber), [report, roundNumber]);
  const [frameIndex, setFrameIndex] = useState(0);
  const frame = frames[Math.min(frameIndex, Math.max(0, frames.length - 1))];

  return (
    <section className="min-w-0 overflow-hidden rounded-xl border border-border/40 bg-card" aria-labelledby="replay-viewer-title">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-border/40 px-5 py-5 sm:px-6">
        <div><p className="text-xs font-semibold uppercase tracking-[0.1em] text-sky-300">Round {roundNumber}</p><h2 id="replay-viewer-title" className="mt-2 text-2xl font-normal tracking-[-0.03em]">2D replay · {map}</h2></div>
        <p className="text-xs text-muted-foreground">{frames.length ? `${frames.length} compact timeline frames` : "Timeline unavailable"}</p>
      </header>
      <div className="grid lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div className="relative aspect-[16/10] min-h-72 overflow-hidden bg-[#0b1016]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/map-image?name=${encodeURIComponent(map)}&kind=minimap&v=2`} alt={`${map} minimap`} className="size-full object-contain p-6 opacity-55 saturate-50" />
          <div className="absolute inset-0 bg-black/25" />
          {frame?.players.map((player, index) => (
            <span
              key={player.id || index}
              title={player.label || `Player ${index + 1}`}
              className={`absolute grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 text-xs font-bold shadow-[0_0_0_3px_rgba(0,0,0,.35)] ${player.team?.toLowerCase() === "red" ? "border-rose-200 bg-rose-400 text-rose-950" : "border-sky-200 bg-sky-400 text-sky-950"} ${player.alive === false ? "opacity-35" : ""}`}
              style={{ left: `${Math.max(0, Math.min(100, player.x))}%`, top: `${Math.max(0, Math.min(100, player.y))}%` }}
            >{index + 1}</span>
          ))}
          {!frames.length && (
            <div className="absolute inset-0 grid place-items-center p-8 text-center">
              <div className="max-w-md rounded-xl border border-border/60 bg-[#0c0f14]/90 p-6">
                <MapPinned className="mx-auto size-7 text-sky-300" />
                <p className="mt-4 font-semibold">Map reconstruction needs position frames</p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">The player controls are ready, but this replay has no reviewed world-position export. Carried will not animate invented coordinates.</p>
              </div>
            </div>
          )}
        </div>
        <aside className="border-t border-border/40 p-5 lg:border-l lg:border-t-0">
          <h3 className="text-sm font-semibold">Playback evidence</h3>
          <dl className="mt-4 space-y-3 text-xs">
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Time</dt><dd className="font-semibold tabular-nums">{formatTime(frame?.timeMs || 0)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Players tracked</dt><dd className="font-semibold tabular-nums">{frame?.players.length || 0}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-muted-foreground">Coordinate source</dt><dd className="text-right font-semibold">{frames.length ? "Reviewed replay" : "Unavailable"}</dd></div>
          </dl>
          <p className="mt-5 border-t border-border/40 pt-4 text-xs leading-5 text-muted-foreground">Use player, round and time parameters in the URL to share the same evidence moment.</p>
        </aside>
      </div>
      <div className="flex flex-col gap-3 border-t border-border/40 px-4 py-3 sm:flex-row sm:items-center">
        <div className="flex items-center gap-1">
          <Button size="icon-sm" variant="ghost" disabled={!frames.length || frameIndex === 0} onClick={() => setFrameIndex((value) => Math.max(0, value - 10))} aria-label="Rewind"><Rewind /></Button>
          <Button size="icon-sm" variant="ghost" disabled={!frames.length} aria-label="Play"><Play /></Button>
          <Button size="icon-sm" variant="ghost" disabled aria-label="Pause"><Pause /></Button>
          <Button size="icon-sm" variant="ghost" disabled={!frames.length || frameIndex >= frames.length - 1} onClick={() => setFrameIndex((value) => Math.min(frames.length - 1, value + 10))} aria-label="Fast forward"><FastForward /></Button>
        </div>
        <input className="h-8 flex-1 accent-sky-400" type="range" min={0} max={Math.max(0, frames.length - 1)} step={1} value={frameIndex} disabled={!frames.length} onChange={(event) => setFrameIndex(Number(event.target.value))} aria-label="Replay time" />
      </div>
    </section>
  );
}

function timelineFrames(report: Record<string, unknown> | null, roundNumber: number): TimelineFrame[] {
  if (!report) return [];
  const source = (report.timeline && typeof report.timeline === "object" ? report.timeline : report.match && typeof report.match === "object" ? (report.match as Record<string, unknown>).timeline : null) as Record<string, unknown> | null;
  const allFrames = Array.isArray(source) ? source : source && Array.isArray(source.frames) ? source.frames : [];
  return allFrames.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const record = item as Record<string, unknown>;
    if (typeof record.roundNumber === "number" && record.roundNumber !== roundNumber) return [];
    const players = Array.isArray(record.players) ? record.players.flatMap((entry) => {
      if (!entry || typeof entry !== "object") return [];
      const player = entry as Record<string, unknown>;
      if (typeof player.x !== "number" || typeof player.y !== "number") return [];
      return [{ id: typeof player.id === "string" ? player.id : undefined, x: player.x, y: player.y, team: typeof player.team === "string" ? player.team : undefined, label: typeof player.label === "string" ? player.label : undefined, alive: typeof player.alive === "boolean" ? player.alive : undefined }];
    }) : [];
    return [{ timeMs: typeof record.timeMs === "number" ? record.timeMs : 0, players }];
  }).sort((a, b) => a.timeMs - b.timeMs);
}

function formatTime(timeMs: number): string {
  const seconds = Math.floor(Math.max(0, timeMs) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
