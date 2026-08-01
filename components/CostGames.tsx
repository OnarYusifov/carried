import Link from "next/link";
import type { AnalysisResult } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

export default function CostGames({ result }: { result: AnalysisResult }) {
  const games = result.cost_games;
  const q = `riot=${encodeURIComponent(result.riot)}&region=${encodeURIComponent(result.region)}&puuid=${encodeURIComponent(result.puuid)}`;

  if (!games.length)
    return (
      <Card><CardContent className="p-6 text-muted-foreground">No costed games in this Act. Clean play.</CardContent></Card>
    );

  const rrTotal = games.reduce((s, g) => s + (g.rr_swing ?? 0), 0);
  const rrUsable = games.filter((g) => g.rr_swing != null).length;

  return (
    <div>
      <div className="flex items-end justify-between mb-3">
        <h2 className="text-sm uppercase tracking-[0.2em] text-white/45">
          The {games.length} games you costed
        </h2>
        <span className="text-xs text-white/40">
          {rrUsable ? `+${rrTotal} max RR swing` : "RR history unavailable"}
        </span>
      </div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {games.map((g, i) => (
          <Link
            key={i}
            href={`/match/${g.id}?${q}`}
            className="block focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300"
          >
            <Card className="h-full border-rose-300/20 bg-[#18151b] transition-colors duration-150 hover:bg-[#20181f]">
              <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div className="font-semibold">
                {g.map} <span className="text-white/40">·</span>{" "}
                <span className="text-white/60">{g.agent}</span>
              </div>
              <Badge variant="destructive" className="tabular-data">{g.score}</Badge>
            </div>
            <div className="mt-2 grid grid-cols-4 gap-2 text-center">
              <Metric label="ACS" value={g.acs} />
              <Metric label="K/D/A" value={g.kda} />
              <Metric label="DD/rd" value={g.damage_delta} highlight={g.damage_delta < 0} />
              <Metric label="KAST" value={`${g.kast}%`} highlight={g.kast < 70} />
            </div>
            <p className="mt-3 text-xs text-white/55 leading-relaxed">
              <span className="text-rose-300 font-semibold">Why: </span>
              {g.performance.comparisons
                .map((c) => `${c.label} ${c.vote}`)
                .join(", ")}
            </p>
            <div className="mt-1 text-[11px] text-white/30">
              {g.date}
              {g.rr != null ? ` · ${g.rr > 0 ? "+" : ""}${g.rr} RR` : ""}
              {g.rr_swing != null ? ` · +${g.rr_swing} max RR swing` : " · RR unavailable"}
            </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}

function Metric({
  label,
  value,
  highlight,
}: {
  label: string;
  value: string | number;
  highlight?: boolean;
}) {
  return (
    <div>
      <div className={`text-base font-bold ${highlight ? "text-rose-300" : "text-white/90"}`}>{value}</div>
      <div className="text-[10px] uppercase tracking-wider text-white/35">{label}</div>
    </div>
  );
}
