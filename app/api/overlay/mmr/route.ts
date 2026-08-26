import { NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const region = searchParams.get("region");
  const name = searchParams.get("name");
  const tag = searchParams.get("tag");
  const apiKey = searchParams.get("apiKey") || searchParams.get("key");

  if (!region || !name || !tag) {
    return NextResponse.json(
      { error: "Missing required parameters: region, name, and tag are required." },
      { status: 400 }
    );
  }

  const targetUrl = `https://api.henrikdev.xyz/valorant/v2/mmr/${encodeURIComponent(region)}/${encodeURIComponent(name)}/${encodeURIComponent(tag)}`;

  try {
    const headers: Record<string, string> = {
      "User-Agent": "carried-overlay/1.0",
    };
    if (apiKey) {
      headers["Authorization"] = apiKey;
    }

    const response = await fetch(targetUrl, {
      headers,
      next: { revalidate: 30 },
    });

    if (!response.ok) {
      const errorText = await response.text();
      return NextResponse.json(
        { error: `Henrik API returned status ${response.status}`, details: errorText },
        { status: response.status }
      );
    }

    const data = await response.json();
    const currentData = data?.data?.current_data;

    if (!currentData) {
      return NextResponse.json(
        { error: "No current MMR data found for this player." },
        { status: 444 }
      );
    }

    const payload = {
      current_rr: currentData.ranking_in_tier ?? 0,
      badge_url: currentData.images?.small || currentData.images?.large || "",
      rank_name: currentData.currenttierpatched || "Unranked",
      elo: currentData.elo ?? 0,
      old: currentData.old ?? false,
    };

    return NextResponse.json(payload, {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
      },
    });
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : "Unknown error occurred";
    return NextResponse.json(
      { error: "Failed to fetch player MMR data from Henrik API", details: errorMessage },
      { status: 500 }
    );
  }
}
