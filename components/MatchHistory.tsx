import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { BUCKET_BY_KEY } from "@/lib/colors";
import { matchRating, type MatchGrade } from "@/lib/rating";
import type { AnalysisResult, Bucket } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import Tooltip from "@/components/Tooltip";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const SHORT: Record<Bucket, string> = {
  carried: "Carried",
  got_carried: "Got carried",
  dragged: "Dragged",
  costed: "Costed",
  neutral: "Neutral",
  draw: "Draw",
};

export default function MatchHistory({ result }: { result: AnalysisResult }) {
  const query = `riot=${encodeURIComponent(result.riot)}&region=${encodeURIComponent(result.region)}`;

  return (
    <Card>
      <CardHeader className="border-b border-border/25">
        <CardTitle className="uppercase tracking-[0.16em]">Career · {result.games.length} games this Act</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <Table>
          <TableHeader>
            <TableRow className="border-b-0 bg-white/[0.025] hover:bg-white/[0.025]">
              <TableHead>Match</TableHead>
              <TableHead>Verdict</TableHead>
              <TableHead>Rating <Tooltip text="VLR-style impact rating centered at 1.0. K/D and ACS carry the most weight, with damage delta and KAST completing the score. All four are measured relative to teammates." /></TableHead>
              <TableHead className="text-right">Score</TableHead>
              <TableHead className="hidden text-right sm:table-cell">Performance</TableHead>
              <TableHead className="text-right">RR</TableHead>
              <TableHead><span className="sr-only">Open match</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {result.games.map((game) => {
              const meta = BUCKET_BY_KEY[game.bucket];
              const win = game.result === "Win";
              const rating = matchRating(game.performance);
              return (
                <TableRow key={game.id} className="group relative cursor-pointer border-b-0 odd:bg-transparent even:bg-white/[0.025] hover:bg-white/[0.05] content-visibility-auto">
                  <TableCell className="min-w-40">
                    <Link
                      href={`/match/${game.id}?${query}`}
                      aria-label={`Open ${game.map} match`}
                      className="absolute inset-0 z-20 block focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-sky-300"
                    />
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-0 w-44 bg-cover bg-center opacity-30"
                      style={{
                        backgroundImage: `url(/api/map-image?name=${encodeURIComponent(game.map)})`,
                        maskImage: "linear-gradient(to right, black 0%, black 30%, transparent 100%)",
                        WebkitMaskImage: "linear-gradient(to right, black 0%, black 30%, transparent 100%)",
                      }}
                    />
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={game.agent_icon ? `/api/img?u=${encodeURIComponent(game.agent_icon)}` : `/api/agent-image?name=${encodeURIComponent(game.agent)}`}
                      alt=""
                      width={36}
                      height={36}
                      className="pointer-events-none absolute left-3 top-1/2 z-10 size-9 -translate-y-1/2 object-contain"
                    />
                    <div className="pointer-events-none relative z-10 block pl-16 font-semibold">
                      {game.map}
                      <span className="block text-xs font-normal text-muted-foreground">{game.agent} · {game.date.slice(5)}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" style={{ borderColor: `${meta.hex}88`, color: meta.hex, background: `${meta.hex}12` }}>
                      {SHORT[game.bucket]}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span className={`flex size-8 items-center justify-center border text-xs font-extrabold ${gradeColor(rating.grade)}`}>{rating.grade}</span>
                      <span className="tabular-data font-semibold">{rating.rating.toFixed(2)}</span>
                    </div>
                  </TableCell>
                  <TableCell className={`tabular-data text-right font-bold ${game.result === "Draw" ? "text-violet-300" : win ? "text-emerald-300" : "text-rose-300"}`}>
                    {game.score}
                  </TableCell>
                  <TableCell className="hidden text-right sm:table-cell">
                    <span className="tabular-data font-semibold">{game.acs} ACS</span>
                    <span className="block text-xs text-muted-foreground">{game.kda} · {game.kast}% KAST</span>
                  </TableCell>
                  <TableCell className={`tabular-data text-right font-bold ${game.rr == null ? "text-muted-foreground" : game.rr >= 0 ? "text-emerald-300" : "text-rose-300"}`}>
                    {game.rr == null ? "—" : `${game.rr >= 0 ? "+" : ""}${game.rr}`}
                  </TableCell>
                  <TableCell className="w-10 text-right"><ChevronRight aria-hidden="true" className="ml-auto size-4 text-muted-foreground" /></TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function gradeColor(grade: MatchGrade): string {
  if (grade === "SS") return "border-amber-300/50 bg-amber-300/10 text-amber-200";
  if (grade === "S") return "border-violet-300/50 bg-violet-300/10 text-violet-200";
  if (grade === "A") return "border-emerald-300/50 bg-emerald-300/10 text-emerald-200";
  if (grade === "B") return "border-sky-300/40 bg-sky-300/10 text-sky-200";
  if (grade === "C") return "border-white/25 bg-white/5 text-white/65";
  if (grade === "D") return "border-orange-300/40 bg-orange-300/10 text-orange-200";
  return "border-rose-400/50 bg-rose-400/15 text-rose-200";
}
