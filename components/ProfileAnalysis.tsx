"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { AnalysisResult, ProgressEvent } from "@/lib/types";
import ProfileResults from "@/components/ProfileResults";
import ScanLoader from "@/components/ScanLoader";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress";

export default function ProfileAnalysis({ puuid, riot, region }: { puuid: string; riot: string; region: string }) {
  const router = useRouter();
  const [progress, setProgress] = useState({ done: 0, total: 0, msg: "Starting analysis…" });
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const query = new URLSearchParams({ riot, region });
    const source = new EventSource(`/api/analyze?${query.toString()}`);
    let finished = false;
    source.onmessage = (event) => {
      const data = JSON.parse(event.data) as ProgressEvent;
      if (data.type === "progress") setProgress({ done: data.done, total: data.total, msg: data.msg });
      if (data.type === "result") {
        finished = true;
        source.close();
        setResult(data.result);
        router.replace(`/profile/${encodeURIComponent(puuid)}`);
      }
      if (data.type === "error") {
        finished = true;
        source.close();
        setError(data.message);
      }
    };
    source.onerror = () => {
      source.close();
      if (!finished) setError("The live connection was interrupted. Reload this profile to reconnect; completed work is saved here automatically.");
    };
    return () => source.close();
  }, [puuid, region, riot, router]);

  if (result) return <ProfileResults result={result} />;
  if (error) return <Alert variant="destructive" className="mt-6 p-5"><AlertTitle>Analysis connection interrupted</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>;

  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  return (
    <Card className="mt-6" aria-live="polite" aria-busy="true">
      <CardContent className="flex flex-col items-center p-8 text-center">
        <ScanLoader />
        <p className="mt-5 text-lg">{progress.msg}</p>
        {progress.total > 0 && (
          <Progress value={pct} className="mt-4 w-full max-w-md gap-2 [&_[data-slot=progress-indicator]]:bg-gradient-to-r [&_[data-slot=progress-indicator]]:from-emerald-300 [&_[data-slot=progress-indicator]]:to-sky-300 [&_[data-slot=progress-track]]:h-2">
            <ProgressLabel>{progress.done} of {progress.total} games</ProgressLabel>
            <ProgressValue />
          </Progress>
        )}
        <p className="mx-auto mt-4 max-w-md text-xs text-muted-foreground">This URL is already your permanent destination. You can reopen it if the tab closes.</p>
      </CardContent>
    </Card>
  );
}
