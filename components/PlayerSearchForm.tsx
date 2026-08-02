"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import ScanLoader from "@/components/ScanLoader";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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

const REGIONS = [
  { value: "auto", label: "Auto detect" },
  { value: "eu", label: "Europe (EU)" },
  { value: "na", label: "North America (NA)" },
  { value: "ap", label: "Asia Pacific (AP)" },
  { value: "kr", label: "Korea (KR)" },
  { value: "latam", label: "Latin America (LATAM)" },
  { value: "br", label: "Brazil (BR)" },
] as const;

function lookupErrorMessage(message: string): string {
  const normalized = message.toLowerCase();
  if (normalized.includes("name#tag")) return "Enter the Riot ID as Name#Tag, including the # symbol.";
  if (normalized.includes("404") || normalized.includes("not found")) {
    return "No player matched that Riot ID. Check the spelling and region, then try again.";
  }
  if (normalized.includes("429") || normalized.includes("rate")) {
    return "Player search is busy right now. Wait a moment, then try again.";
  }
  return "Carried couldn’t complete the player search. Check the Riot ID and region, then try again.";
}

export function PlayerSearchForm() {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("idle");
  const [riot, setRiot] = useState("");
  const [region, setRegion] = useState("auto");
  const [error, setError] = useState("");

  function clearError() {
    if (phase !== "error") return;
    setPhase("idle");
    setError("");
  }

  async function start(event: React.FormEvent) {
    event.preventDefault();
    const id = riot.trim();
    const [name, tag] = id.split("#");
    if (!name?.trim() || !tag?.trim()) {
      setError("Enter the Riot ID as Name#Tag, including the # symbol.");
      setPhase("error");
      return;
    }

    setError("");
    setPhase("loading");

    const query = new URLSearchParams({ riot: id });
    if (region !== "auto") query.set("region", region);
    try {
      const response = await fetch(`/api/resolve?${query.toString()}`);
      const identity = await response.json();
      if (!response.ok || identity.error) throw new Error(identity.error || "Player search failed.");
      const destination = new URLSearchParams({ search: "1", riot: identity.riot, region: identity.region });
      router.replace(`/profile/${encodeURIComponent(identity.puuid)}?${destination.toString()}`);
    } catch (lookupError) {
      const message = lookupError instanceof Error ? lookupError.message : "Player search failed.";
      setError(lookupErrorMessage(message));
      setPhase("error");
    }
  }

  return (
    <section aria-labelledby="player-search-title">
      <h2 id="player-search-title" className="sr-only">Find a player</h2>
      <form onSubmit={start} noValidate>
        <Card className="py-0">
          <CardContent className="grid gap-4 p-5 sm:p-6 md:grid-cols-[minmax(0,1fr)_12rem_10rem] md:items-end">
            <div className="flex min-w-0 flex-col gap-1.5">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <Label htmlFor="riot-id" className="text-xs uppercase tracking-[0.06em] text-muted-foreground">Riot ID</Label>
                <span id="riot-id-format" className="text-xs text-muted-foreground">Required format: Name#Tag</span>
              </div>
              <Input
                id="riot-id"
                name="riot-id"
                value={riot}
                onChange={(event) => { setRiot(event.target.value); clearError(); }}
                placeholder="Name#Tag"
                autoComplete="username"
                spellCheck={false}
                aria-invalid={phase === "error"}
                aria-describedby={phase === "error" ? "riot-id-format player-search-error" : "riot-id-format"}
                className="h-12 bg-background/45 px-4 text-base"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="region" className="justify-start text-left text-xs uppercase tracking-[0.06em] text-muted-foreground">Region</Label>
              <Select value={region} onValueChange={(value) => { if (value) setRegion(value); clearError(); }}>
                <SelectTrigger id="region" aria-label="Region" className="h-12 w-full bg-background/45 px-3">
                  <SelectValue>{REGIONS.find((option) => option.value === region)?.label}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {REGIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button type="submit" size="lg" disabled={phase === "loading"} className="h-12 w-full justify-center px-6 text-center font-bold">
              <Search aria-hidden="true" />
              {phase === "loading" ? "Finding player…" : "Find player"}
            </Button>
          </CardContent>
        </Card>

        {phase === "idle" && (
          <Button
            type="button"
            variant="link"
            onClick={() => setRiot("yunar#leman")}
            className="mx-auto mt-2 flex text-xs text-muted-foreground"
          >
            Use example Riot ID: yunar#leman
          </Button>
        )}
      </form>

      {phase === "loading" && (
        <Card className="mt-8" role="status" aria-live="polite" aria-busy="true">
          <CardContent className="flex flex-col items-center p-8 text-center">
            <ScanLoader />
            <p className="mt-5 text-lg font-medium">Finding {riot.trim()}…</p>
            <p className="mt-1 text-sm text-muted-foreground">Checking the account and region.</p>
          </CardContent>
        </Card>
      )}

      {phase === "error" && (
        <Alert id="player-search-error" variant="destructive" className="mt-8 p-5">
          <AlertTitle>Player search failed</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </section>
  );
}
