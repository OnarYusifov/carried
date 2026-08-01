"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Sparkles } from "lucide-react";
import ScanLoader from "@/components/ScanLoader";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Phase = "idle" | "loading" | "error";
const REGIONS = ["auto", "eu", "na", "ap", "kr", "latam", "br"];

export default function Home() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [riot, setRiot] = useState("");
  const [region, setRegion] = useState("auto");
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      sessionStorage.removeItem("carried:last");
    } catch {
      /* sessionStorage may be unavailable */
    }
  }, []);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    const id = riot.trim();
    if (!id.includes("#")) {
      setError("Enter your Riot ID as Name#Tag (e.g. yunar#leman).");
      setPhase("error");
      return;
    }
    setError("");
    setPhase("loading");

    const q = new URLSearchParams({ riot: id });
    if (region !== "auto") q.set("region", region);
    try {
      const response = await fetch(`/api/resolve?${q.toString()}`);
      const identity = await response.json();
      if (!response.ok || identity.error) throw new Error(identity.error || "Account lookup failed.");
      const destination = new URLSearchParams({ search: "1", riot: identity.riot, region: identity.region });
      router.replace(`/profile/${encodeURIComponent(identity.puuid)}?${destination.toString()}`);
    } catch (lookupError) {
      setError(lookupError instanceof Error ? lookupError.message : "Account lookup failed.");
      setPhase("error");
    }
  }

  return (
    <main id="main-content" className="mx-auto w-full max-w-6xl px-4 py-8 md:py-12">
      <div className="mb-4 flex justify-end">
        <Link href="/contribute" className="rounded-lg border border-border bg-card px-3 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground">
          Contribute replays
        </Link>
      </div>
      <Card className="hero-shell overflow-hidden py-0">
        <div className="hero-copy">
          <Badge variant="outline" className="h-7 uppercase tracking-widest text-muted-foreground">
            Current Act scan
          </Badge>
          <h1 className="font-editorial mt-5 text-4xl font-normal leading-none md:text-7xl">
            <span className="text-emerald-300">Carried</span>
            <span className="text-white/35"> / </span>
            <span className="text-sky-300">Got Carried</span>
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-white/58 md:text-lg">
            Paste your Valorant Riot ID. We scan your current Act and classify each match with ACS, K/D, damage delta, and KAST:
            <span className="text-emerald-300"> carried</span>,
            <span className="text-sky-300"> got carried</span>,
            <span className="text-rose-300"> costed</span>, or neutral.
          </p>
        </div>

      </Card>

      <form onSubmit={start} className="mt-5">
        <Card className="py-0">
          <CardContent className="grid items-stretch gap-3 p-4 sm:grid-cols-[minmax(0,1fr)_140px_140px]">
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="riot-id" className="text-xs uppercase tracking-wider text-muted-foreground">Riot ID</Label>
            <Input
              id="riot-id"
              name="riot-id"
              value={riot}
              onChange={(e) => setRiot(e.target.value)}
              placeholder="Name#Tag…"
              autoComplete="off"
              spellCheck={false}
              className="h-12 bg-black/25 px-4 text-base"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="justify-center text-center text-xs uppercase tracking-wider text-muted-foreground">Region</Label>
            <Select value={region} onValueChange={(value) => value && setRegion(value)}>
              <SelectTrigger aria-label="Region" className="h-12 w-full bg-black/25 px-3">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {REGIONS.map((r) => (
                  <SelectItem key={r} value={r}>{r.toUpperCase()}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button type="submit" size="lg" disabled={phase === "loading"} className="mt-auto h-12 w-full justify-center !px-6 text-center font-bold">
            <Sparkles aria-hidden="true" />
            {phase === "loading" ? "Finding profile…" : "Search"}
          </Button>
          </CardContent>
        </Card>
      </form>
      {phase === "idle" && (
        <Button
          variant="link"
          onClick={() => setRiot("yunar#leman")}
          className="mx-auto mt-2 flex text-xs text-muted-foreground"
        >
          Try an example: yunar#leman
        </Button>
      )}

      {phase === "loading" && (
        <Card className="mt-8" aria-live="polite" aria-busy="true">
          <CardContent className="flex flex-col items-center p-8 text-center">
            <ScanLoader />
            <p className="mt-5 text-lg">Finding your persistent profile…</p>
          </CardContent>
        </Card>
      )}

      {phase === "error" && (
        <Alert variant="destructive" className="mt-8 p-5" aria-live="polite">
          <AlertTitle>Analysis could not start</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <footer className="mt-16 text-center text-xs text-white/25">
        Carried or Got Carried · not affiliated with Riot Games
      </footer>
    </main>
  );
}
