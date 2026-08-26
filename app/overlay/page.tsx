"use client";

import { useState, useEffect } from "react";
import AppHeader from "@/components/AppHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Check, Copy, ExternalLink, Info, Monitor, Radio } from "lucide-react";

export default function OverlayPage() {
  const [riotId, setRiotId] = useState("yunar#leman");
  const [region, setRegion] = useState("eu");
  const [apiKey, setApiKey] = useState("");
  const [showStart, setShowStart] = useState(true);
  const [refreshInterval, setRefreshInterval] = useState("15");
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("");

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const parsedName = riotId.includes("#") ? riotId.split("#")[0].trim() : riotId.trim();
  const parsedTag = riotId.includes("#") ? riotId.split("#")[1].trim() : "";

  const generatedUrl = `${origin || "https://carried.trayb.az"}/overlay/render?region=${encodeURIComponent(
    region
  )}&name=${encodeURIComponent(parsedName)}&tag=${encodeURIComponent(parsedTag)}${
    apiKey ? `&key=${encodeURIComponent(apiKey.trim())}` : ""
  }${!showStart ? "&showStart=false" : ""}${
    refreshInterval !== "15" ? `&interval=${refreshInterval}` : ""
  }`;

  const copyToClipboard = () => {
    navigator.clipboard.writeText(generatedUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <main id="main-content" className="mx-auto w-full max-w-6xl px-4 pb-16 md:px-7">
      <AppHeader />

      <header className="max-w-4xl pb-10 pt-12 md:pb-12 md:pt-16">
        <h1 className="text-balance text-4xl font-normal leading-[0.98] tracking-[-0.03em] sm:text-5xl md:text-7xl">
          <span className="block">VALORANT Stream Overlay.</span>
          <span className="mt-1 block text-foreground/70">Live Rank & RR in OBS.</span>
        </h1>
        <p className="mt-6 max-w-2xl text-base leading-7 text-muted-foreground md:text-lg md:leading-8">
          Configure your overlay details below to generate a plug-and-play OBS Browser Source link. Bring your own HenrikDev API key—we don’t store keys or player state on our servers.
        </p>
      </header>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Configurator Column */}
        <div className="lg:col-span-7 space-y-6">
          <Card>
            <CardHeader className="p-5 sm:p-6 pb-2">
              <CardTitle className="text-lg font-bold flex items-center gap-2">
                <Radio className="size-4 text-primary" /> Overlay Generator
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5 sm:p-6 pt-2 space-y-5">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="riot-id" className="text-xs uppercase tracking-[0.06em] text-muted-foreground font-medium">
                    Riot ID (Name#Tag)
                  </Label>
                  <span className="text-xs text-muted-foreground">Format: Name#Tag</span>
                </div>
                <Input
                  id="riot-id"
                  placeholder="e.g. yunar#leman"
                  value={riotId}
                  onChange={(e) => setRiotId(e.target.value)}
                  className="h-12 bg-background/45 px-4 text-base md:text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="region" className="text-xs uppercase tracking-[0.06em] text-muted-foreground font-medium">
                    Region
                  </Label>
                  <select
                    id="region"
                    value={region}
                    onChange={(e) => setRegion(e.target.value)}
                    className="h-12 w-full rounded-lg border border-input bg-background/45 px-4 text-sm text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 outline-none"
                  >
                    <option value="eu" className="bg-card text-foreground">EU (Europe)</option>
                    <option value="na" className="bg-card text-foreground">NA (North America)</option>
                    <option value="ap" className="bg-card text-foreground">AP (Asia Pacific)</option>
                    <option value="kr" className="bg-card text-foreground">KR (Korea)</option>
                    <option value="latam" className="bg-card text-foreground">LATAM (Latin America)</option>
                    <option value="br" className="bg-card text-foreground">BR (Brazil)</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="interval" className="text-xs uppercase tracking-[0.06em] text-muted-foreground font-medium">
                    Refresh Rate
                  </Label>
                  <select
                    id="interval"
                    value={refreshInterval}
                    onChange={(e) => setRefreshInterval(e.target.value)}
                    className="h-12 w-full rounded-lg border border-input bg-background/45 px-4 text-sm text-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 outline-none"
                  >
                    <option value="15" className="bg-card text-foreground">Every 15s (Default)</option>
                    <option value="30" className="bg-card text-foreground">Every 30s</option>
                    <option value="60" className="bg-card text-foreground">Every 60s</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="api-key" className="text-xs uppercase tracking-[0.06em] text-muted-foreground font-medium">
                    HenrikDev API Key
                  </Label>
                  <a
                    href="https://henrikdev.xyz"
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-primary hover:underline inline-flex items-center gap-1 font-medium"
                  >
                    Get free key <ExternalLink className="size-3" />
                  </a>
                </div>
                <Input
                  id="api-key"
                  type="password"
                  placeholder="HDEV-xxxx-xxxx-xxxx"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  className="h-12 bg-background/45 px-4 font-mono text-sm"
                />
                <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-1">
                  <Info className="size-3.5 shrink-0" /> Your key is contained strictly within your generated link and is never saved.
                </p>
              </div>

              <div className="flex items-center gap-3 pt-1">
                <input
                  type="checkbox"
                  id="show-start"
                  checked={showStart}
                  onChange={(e) => setShowStart(e.target.checked)}
                  className="size-4 rounded border-input bg-background/45 accent-primary"
                />
                <Label htmlFor="show-start" className="text-sm font-medium cursor-pointer text-foreground">
                  Show Session Start RR comparison (<span className="text-muted-foreground">Start: XX RR</span>)
                </Label>
              </div>
            </CardContent>
          </Card>

          {/* Generated OBS Link */}
          <Card>
            <CardHeader className="p-5 sm:p-6 pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-xs uppercase tracking-[0.06em] text-muted-foreground font-medium">
                  OBS Browser Source Link
                </CardTitle>
                {copied && (
                  <span className="text-xs font-semibold text-primary flex items-center gap-1">
                    <Check className="size-3.5" /> Copied!
                  </span>
                )}
              </div>
            </CardHeader>
            <CardContent className="p-5 sm:p-6 pt-2">
              <div className="flex items-center gap-2">
                <Input
                  readOnly
                  value={generatedUrl}
                  className="h-12 bg-background/60 font-mono text-xs select-all"
                />
                <Button onClick={copyToClipboard} size="lg" className="h-12 px-6 font-bold shrink-0 gap-2">
                  {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                  <span>{copied ? "Copied" : "Copy Link"}</span>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Live Preview & Instructions Column */}
        <div className="lg:col-span-5 space-y-6">
          <Card>
            <CardHeader className="p-5 sm:p-6 pb-2">
              <CardTitle className="text-xs uppercase tracking-[0.06em] text-muted-foreground font-medium flex items-center gap-2">
                <Monitor className="size-3.5" /> OBS Live Preview
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5 sm:p-6 pt-2">
              <div className="relative rounded-lg border border-border/40 p-4 bg-black/60 overflow-hidden min-h-[120px] flex items-center justify-center">
                <iframe
                  src={generatedUrl}
                  className="w-full h-[100px] border-0 pointer-events-none relative z-10"
                  title="Overlay Preview"
                />
              </div>
            </CardContent>
          </Card>

          {/* Step-by-Step Setup Guide */}
          <Card>
            <CardHeader className="p-5 sm:p-6 pb-2">
              <CardTitle className="text-xs uppercase tracking-[0.06em] text-muted-foreground font-medium">
                Setup Instructions
              </CardTitle>
            </CardHeader>
            <CardContent className="p-5 sm:p-6 pt-2 space-y-4 text-sm text-muted-foreground">
              <div className="flex gap-3 items-start">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-bold text-primary">
                  1
                </span>
                <div>
                  <p className="font-semibold text-foreground">Add Browser Source in OBS</p>
                  <p className="text-xs text-muted-foreground mt-0.5">In OBS Studio or Streamlabs, add a new <span className="text-foreground font-medium">Browser</span> source under your Sources panel.</p>
                </div>
              </div>

              <div className="flex gap-3 items-start">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-bold text-primary">
                  2
                </span>
                <div>
                  <p className="font-semibold text-foreground">Paste URL & Dimensions</p>
                  <p className="text-xs text-muted-foreground mt-0.5">Paste your copied link into the URL field. Set Width: <span className="text-foreground font-medium">420</span> and Height: <span className="text-foreground font-medium">110</span>.</p>
                </div>
              </div>

              <div className="flex gap-3 items-start">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-xs font-bold text-primary">
                  3
                </span>
                <div>
                  <p className="font-semibold text-foreground">Stream Ready</p>
                  <p className="text-xs text-muted-foreground mt-0.5">The overlay automatically loads transparently and updates your RR in real time during games.</p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      <footer className="mt-16 border-t border-border/40 py-6 text-center text-xs text-muted-foreground">
        Independent VALORANT analysis beta · not affiliated with Riot Games
      </footer>
    </main>
  );
}
