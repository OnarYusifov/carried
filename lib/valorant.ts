import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { getCached, setCached, mergeMmr, getMmr, addPlayer, getPlayers, setProfile, type PlayerRegistryMeta } from "./cache";
import { publicAgentName } from "./agents";
import { requireHenrikApiKey } from "./henrik-config";
import { dominantPalette } from "./palette";
import type {
  AnalysisResult,
  Bucket,
  CostGame,
  EloPoint,
  GameRow,
  MatchDetail,
  MatchPlayer,
  MetricComparison,
  MetricKey,
  MetricVote,
  PerformanceDebug,
  PerformanceState,
} from "./types";

const execFileP = promisify(execFile);

const HENRIK_BASE = "https://api.henrikdev.xyz/valorant";
// Henrik quotas are weighted: a single API response can also consume several
// background Riot requests. We therefore leave room between calls and obey the
// live quota window returned by the API rather than treating every HTTP call as
// one fixed rate-limit unit.
const MIN_INTERVAL = 3000;
const MAX_HENRIK_RETRIES = 3;
const QUOTA_BUFFER_MS = 300;
const MIN_QUOTA_PAUSE_MS = 2000;
// A 10-match page can need one history request plus ten match requests. Keep
// that much room before starting the next request in an active rate window.
const MAX_WEIGHTED_RESPONSE_COST = 12;
const TRACKER = "https://api.tracker.gg/api/v2/valorant/standard/matches/riot";
const TRACKER_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Accept: "application/json",
  Referer: "https://tracker.gg/",
};

const TIERS: Record<number, string> = {
  3: "Iron 1", 4: "Iron 2", 5: "Iron 3", 6: "Bronze 1", 7: "Bronze 2", 8: "Bronze 3",
  9: "Silver 1", 10: "Silver 2", 11: "Silver 3", 12: "Gold 1", 13: "Gold 2", 14: "Gold 3",
  15: "Platinum 1", 16: "Platinum 2", 17: "Platinum 3", 18: "Diamond 1", 19: "Diamond 2",
  20: "Diamond 3", 21: "Ascendant 1", 22: "Ascendant 2", 23: "Ascendant 3",
  24: "Immortal 1", 25: "Immortal 2", 26: "Immortal 3", 27: "Radiant",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;
const TRADE_WINDOW_MS = 5000;
const TIE_NEUTRAL_STRENGTH_MARGIN = 2;
const NEARBY_WIN_RADIUS = 5;
const MIN_USABLE_RR_ESTIMATE_MATCHES = 3;
const FLIP_PROBABILITY = {
  lossBy2: 0.45,
  lossBy3: 0.35,
  lossBy4Or5: 0.22,
  lossBy6Or7: 0.12,
  lossBy8Plus: 0.05,
};
const SEVERITY_MULTIPLIER = {
  fourBelow: 1.15,
  threeBelow: 1.0,
  tieResolvedBelow: 0.85,
};
const FLIP_PROBABILITY_MIN = 0.03;
const FLIP_PROBABILITY_MAX = 0.5;
const TARGET_COSTED_LOSS_REDUCTION = 0.25;
const ACCOUNT_PROFILE_TTL_MS = 5 * 60 * 1000;

class NotFound extends Error {}
export class HenrikRateLimitedError extends Error {
  constructor(
    public readonly retryAfterMs: number,
    path: string,
  ) {
    super(`Henrik quota reached for ${path}`);
    this.name = "HenrikRateLimitedError";
  }
}

// serialize all Henrik calls (single shared key) + enforce min interval
let chain: Promise<unknown> = Promise.resolve();
let lastCall = 0;
let quotaBlockedUntil = 0;
function serialize<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.then(() => {}, () => {});
  return run as Promise<T>;
}

function headerWaitMs(resp: Response, fallbackMs = 60_000): number {
  const toMs = (value: string | null, allowHttpDate = false): number | null => {
    if (!value) return null;
    const seconds = Number(value);
    if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
    if (allowHttpDate) {
      const date = Date.parse(value);
      if (Number.isFinite(date)) return Math.max(0, date - Date.now());
    }
    return null;
  };
  const wait =
    toMs(resp.headers.get("Retry-After"), true)
    ?? toMs(resp.headers.get("X-RateLimit-Reset"))
    ?? toMs(resp.headers.get("RateLimit-Reset"));
  return Math.max(MIN_QUOTA_PAUSE_MS, (wait ?? fallbackMs) + QUOTA_BUFFER_MS);
}

function observeQuota(resp: Response): void {
  const remaining = Number(resp.headers.get("X-RateLimit-Remaining"));
  if (Number.isFinite(remaining) && remaining <= MAX_WEIGHTED_RESPONSE_COST) {
    quotaBlockedUntil = Math.max(quotaBlockedUntil, Date.now() + headerWaitMs(resp));
  }
}

function isRateLimited(error: unknown): error is HenrikRateLimitedError {
  return error instanceof HenrikRateLimitedError;
}

async function henrikGet<T = any>(p: string): Promise<T> {
  const key = requireHenrikApiKey();
  return serialize(async () => {
    const wait = Math.max(MIN_INTERVAL - (Date.now() - lastCall), quotaBlockedUntil - Date.now());
    if (wait > 0) await sleep(wait);
    for (let attempt = 1; attempt <= MAX_HENRIK_RETRIES; attempt++) {
      lastCall = Date.now();
      let resp: Response;
      try {
        resp = await fetch(`${HENRIK_BASE}${p}`, { headers: { Authorization: key } });
      } catch {
        await sleep(2000 * attempt);
        continue;
      }
      observeQuota(resp);
      if (resp.status === 200) return (await resp.json()).data as T;
      if (resp.status === 429) {
        const retryMs = headerWaitMs(resp);
        quotaBlockedUntil = Math.max(quotaBlockedUntil, Date.now() + retryMs);
        // A queued scan owns the retry policy. It can show the exact waiting
        // state and keep its place instead of burning more quota in a blind
        // local retry loop or surfacing a terminal failure to the user.
        throw new HenrikRateLimitedError(retryMs, p);
      }
      if (resp.status === 404 || resp.status === 400) throw new NotFound(p);
      if (resp.status >= 500) {
        await sleep(2000 * attempt);
        continue;
      }
      throw new Error(`Henrik ${resp.status} for ${p}`);
    }
    throw new Error(`Henrik failed after retries: ${p}`);
  });
}

interface TMatch { id: string; ts: number; season: string; seasonName: string }

/**
 * Fetch a tracker.gg page. Cloudflare fingerprints clients: it blocks Node's
 * native fetch (403) but lets system `curl` through. So we try fetch first,
 * then fall back to spawning curl.
 *
 * PROD NOTE: on serverless (no curl, datacenter IP) both can be blocked. For a
 * public deploy use a TLS-impersonating client (curl-impersonate) or a scraping
 * proxy — or fall back to Henrik's stored-matches (less complete).
 */
async function fetchTrackerPage(url: string): Promise<any | null> {
  try {
    const r = await fetch(url, { headers: TRACKER_HEADERS });
    if (r.ok) return (await r.json())?.data ?? null;
  } catch {
    /* fall through to curl */
  }
  try {
    const args = [
      "-s", "--max-time", "30",
      "-H", `User-Agent: ${TRACKER_HEADERS["User-Agent"]}`,
      "-H", "Accept: application/json",
      "-H", "Referer: https://tracker.gg/",
      url,
    ];
    const { stdout } = await execFileP("curl", args, { maxBuffer: 32 * 1024 * 1024 });
    return JSON.parse(stdout)?.data ?? null;
  } catch {
    return null;
  }
}

async function harvestTracker(name: string, tag: string, stopBefore: number): Promise<TMatch[]> {
  const handle = encodeURIComponent(`${name}#${tag}`);
  const out: TMatch[] = [];
  let next: number | undefined;
  for (let page = 0; page < 60; page++) {
    const url = new URL(`${TRACKER}/${handle}`);
    url.searchParams.set("type", "competitive");
    if (next) url.searchParams.set("next", String(next));
    let body: any = null;
    for (let attempt = 1; attempt <= 3 && !body; attempt++) {
      body = await fetchTrackerPage(url.toString());
      if (!body) await sleep(1200 * attempt);
    }
    if (!body) {
      if (out.length) break;
      throw new Error("tracker.gg unreachable (Cloudflare blocked both fetch and curl).");
    }
    const matches = body?.matches ?? [];
    if (!matches.length) break;
    let oldest = 0;
    for (const m of matches) {
      const ts = Date.parse(m.metadata.timestamp) / 1000;
      oldest = ts;
      out.push({
        id: m.attributes.id,
        ts,
        season: m.attributes.seasonId,
        seasonName: m.metadata.seasonName ?? "",
      });
    }
    next = body?.metadata?.next;
    if (!next) break;
    if (stopBefore && oldest && oldest < stopBefore) break;
    await sleep(400);
  }
  const seen = new Set<string>();
  return out.filter((m) => (seen.has(m.id) ? false : seen.add(m.id)));
}

async function harvestHenrikPuuidMatches(region: string, puuid: string): Promise<TMatch[]> {
  const out: TMatch[] = [];
  const seen = new Set<string>();
  let repeatedPage = "";
  let currentSeason = "";
  for (let start = 0; ; start += 10) {
    let page: any[];
    try {
      page = await henrikGet<any[]>(
        `/v4/by-puuid/matches/${region}/pc/${encodeURIComponent(puuid)}?mode=competitive&size=10&start=${start}`,
      );
    } catch (error) {
      if (isRateLimited(error)) throw error;
      if (out.length) break;
      throw new Error("Could not fetch Henrik match history.");
    }
    if (!Array.isArray(page) || !page.length) break;
    const ids = page.map((m) => m?.metadata?.match_id || m?.metadata?.matchid || "").filter(Boolean);
    const pageSig = ids.join("|");
    if (!ids.length || pageSig === repeatedPage) break;
    repeatedPage = pageSig;
    let added = 0;
    let passedCurrentSeason = false;
    for (const raw of page) {
      const data = normalizeMatch(raw);
      const md = data.metadata;
      const season = md.season_id || raw?.metadata?.season?.short || "";
      if (!currentSeason && season) currentSeason = season;
      // Pages are newest-first. The app only presents the newest/current act,
      // so do not pay quota to crawl older acts before filtering them out.
      if (currentSeason && season && season !== currentSeason) {
        passedCurrentSeason = true;
        continue;
      }
      const id = md.matchid;
      if (!id || seen.has(id)) continue;
      seen.add(id);
      added++;
      await setCached(id, data);
      out.push({
        id,
        ts: md.game_start || 0,
        season,
        seasonName: raw?.metadata?.season?.short || season,
      });
    }
    if (passedCurrentSeason || !added || page.length < 10) break;
  }
  return out.sort((a, b) => b.ts - a.ts);
}

/**
 * Fallback match-ID source: Henrik's stored-matches (official API, reachable
 * from any IP — unlike tracker.gg, which Cloudflare-blocks datacenter IPs).
 * Less complete than tracker, but it works server-side. Season is the short
 * code (e.g. "e11a3").
 */
async function harvestHenrikStored(
  name: string,
  tag: string,
  region: string,
  stopBefore: number,
): Promise<TMatch[]> {
  const out: TMatch[] = [];
  for (let page = 1; page <= 30; page++) {
    let data: any[];
    try {
      data = await henrikGet<any[]>(
        `/v1/stored-matches/${region}/${encodeURIComponent(name)}/${encodeURIComponent(tag)}?mode=competitive&size=100&page=${page}`,
      );
    } catch {
      break;
    }
    if (!data || !data.length) break;
    let oldest = 0;
    for (const m of data) {
      const meta = m.meta;
      const ts = meta?.started_at ? Date.parse(meta.started_at) / 1000 : 0;
      oldest = ts;
      out.push({
        id: meta.id,
        ts,
        season: meta?.season?.short ?? "",
        seasonName: meta?.season?.short ?? "",
      });
    }
    if (data.length < 100) break;
    if (stopBefore && oldest && oldest < stopBefore) break;
  }
  const seen = new Set<string>();
  return out.filter((m) => (seen.has(m.id) ? false : seen.add(m.id)));
}

async function getMatch(id: string): Promise<any> {
  const cached = await getCached(id);
  if (cached) return normalizeMatch(cached);
  const data = normalizeMatch(await henrikGet(`/v2/match/${id}`));
  await setCached(id, data);
  return data;
}

function normalizeMatch(data: any): any {
  if (!data?.metadata || data.metadata.matchid) return data;
  const md = data.metadata;
  const teamsArr = Array.isArray(data.teams) ? data.teams : [];
  const red = teamsArr.find((t: any) => t.team_id === "Red") || {};
  const blue = teamsArr.find((t: any) => t.team_id === "Blue") || {};
  const roundsPlayed = (red.rounds?.won ?? 0) + (blue.rounds?.won ?? 0) || data.rounds?.length || 0;
  const players = Array.isArray(data.players) ? data.players : [];
  const normPlayers = players.map((p: any) => ({
    puuid: p.puuid,
    name: p.name,
    tag: p.tag,
    team: p.team_id,
    party_id: p.party_id,
    character: publicAgentName(p.agent?.name || ""),
    agent_icon: p.assets?.agent?.small || p.agent?.display_icon || p.agent?.displayIcon || "",
    currenttier: p.tier?.id ?? 0,
    currenttier_patched: p.tier?.name || "",
    damage_made: p.stats?.damage?.dealt ?? 0,
    damage_received: p.stats?.damage?.received ?? 0,
    player_card: p.customization?.card || "",
    stats: {
      score: p.stats?.score ?? 0,
      kills: p.stats?.kills ?? 0,
      deaths: p.stats?.deaths ?? 0,
      assists: p.stats?.assists ?? 0,
      headshots: p.stats?.headshots ?? 0,
      bodyshots: p.stats?.bodyshots ?? 0,
      legshots: p.stats?.legshots ?? 0,
    },
  }));
  const kills = (Array.isArray(data.kills) ? data.kills : []).map((k: any) => ({
    kill_time_in_round: k.time_in_round_in_ms ?? 0,
    kill_time_in_match: k.time_in_match_in_ms ?? 0,
    round: k.round ?? 0,
    killer_puuid: k.killer?.puuid || "",
    killer_display_name: k.killer ? `${k.killer.name}#${k.killer.tag}` : "",
    killer_team: k.killer?.team || "",
    victim_puuid: k.victim?.puuid || "",
    victim_display_name: k.victim ? `${k.victim.name}#${k.victim.tag}` : "",
    victim_team: k.victim?.team || "",
    assistants: (k.assistants || []).map((a: any) => ({
      assistant_puuid: a.puuid,
      assistant_display_name: `${a.name}#${a.tag}`,
      assistant_team: a.team,
    })),
  }));
  return {
    ...data,
    metadata: {
      ...md,
      matchid: md.match_id,
      map: md.map?.name || md.map || "",
      game_start: md.started_at ? Date.parse(md.started_at) / 1000 : 0,
      game_start_patched: md.started_at || "",
      mode: md.queue?.name || "",
      queue: md.queue?.id || "",
      season_id: md.season?.short || md.season?.id || "",
      rounds_played: roundsPlayed,
    },
    teams: {
      red: { has_won: !!red.won, rounds_won: red.rounds?.won ?? 0, rounds_lost: red.rounds?.lost ?? 0 },
      blue: { has_won: !!blue.won, rounds_won: blue.rounds?.won ?? 0, rounds_lost: blue.rounds?.lost ?? 0 },
    },
    players: { all_players: normPlayers },
    kills,
  };
}

function hsPct(s: any): number {
  const t = (s.headshots || 0) + (s.bodyshots || 0) + (s.legshots || 0);
  return t ? r1((s.headshots / t) * 100) : 0;
}

interface Game {
  match_id: string; started: number; date: string; map: string; result: "Win" | "Loss" | "Draw";
  score: string; agent: string; agent_icon: string | null; acs: number; acs_vs_team: number; kda: string;
  round_margin: number;
  deaths: number; hs: number; kd: number; damage_delta: number; kast: number;
  bucket: Bucket; performance: PerformanceDebug;
}

function median(xs: number[]): number {
  const sorted = xs.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function mean(xs: number[]): number {
  return xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0;
}

function metricDifference(metric: MetricKey, value: number, benchmark: number): { difference: number; strength: number } {
  if (metric === "acs" || metric === "kd") {
    const denom = Math.max(Math.abs(benchmark), metric === "kd" ? 0.01 : 1);
    const pct = ((value - benchmark) / denom) * 100;
    return { difference: r1(pct), strength: r1(Math.abs(pct)) };
  }
  const diff = value - benchmark;
  return { difference: r1(diff), strength: r1(Math.abs(diff)) };
}

function metricVote(value: number, benchmark: number): { vote: MetricVote; value: -1 | 1 } {
  return value >= benchmark ? { vote: "above", value: 1 } : { vote: "below", value: -1 };
}

function bucketFor(result: "Win" | "Loss" | "Draw", state: PerformanceState): Bucket {
  if (result === "Draw") return "draw";
  if (state === "neutral") return "neutral";
  if (result === "Win" && state === "above") return "carried";
  if (result === "Win" && state === "below") return "got_carried";
  if (result === "Loss" && state === "above") return "dragged";
  return "costed";
}

function labelFor(result: "Win" | "Loss" | "Draw", state: PerformanceState): string {
  if (result === "Draw") return "Draw";
  if (state === "neutral") return "Neutral";
  if (result === "Win" && state === "above") return "Carried";
  if (result === "Win" && state === "below") return "Covered";
  if (result === "Loss" && state === "above") return "Stranded";
  return "Costed";
}

function getAssistPuuid(a: any): string {
  return a?.assistant_puuid || a?.puuid || a?.player_puuid || "";
}

function kastPct(data: any, player: any, rounds: number): number {
  const kills = Array.isArray(data.kills) ? data.kills : [];
  if (!rounds) return 0;
  let kastRounds = 0;
  for (let round = 0; round < rounds; round++) {
    const roundKills = kills.filter((k: any) => k.round === round);
    const killed = roundKills.some((k: any) => k.killer_puuid === player.puuid);
    const assisted = roundKills.some((k: any) =>
      Array.isArray(k.assistants) && k.assistants.some((a: any) => getAssistPuuid(a) === player.puuid),
    );
    const death = roundKills.find((k: any) => k.victim_puuid === player.puuid);
    const survived = !death;
    const traded = !!death && roundKills.some((k: any) =>
      k.killer_team === player.team &&
      k.victim_puuid === death.killer_puuid &&
      k.kill_time_in_round >= death.kill_time_in_round &&
      k.kill_time_in_round - death.kill_time_in_round <= TRADE_WINDOW_MS,
    );
    if (killed || assisted || survived || traded) kastRounds++;
  }
  return r1((kastRounds / rounds) * 100);
}

function playerMetrics(data: any, p: any, rounds: number): Record<MetricKey, number> {
  const s = p.stats || {};
  return {
    acs: r1((s.score || 0) / Math.max(1, rounds)),
    kd: r2((s.kills || 0) / Math.max(1, s.deaths || 0)),
    damage_delta: r1(((p.damage_made || 0) - (p.damage_received || 0)) / Math.max(1, rounds)),
    kast: kastPct(data, p, rounds),
  };
}

function classifyPerformance(data: any, me: any, teammates: any[], rounds: number, result: "Win" | "Loss" | "Draw"): PerformanceDebug {
  const mine = playerMetrics(data, me, rounds);
  const teammateMetrics = teammates.map((p) => playerMetrics(data, p, rounds));
  const defs: { key: MetricKey; label: string }[] = [
    { key: "acs", label: "ACS" },
    { key: "kd", label: "K/D" },
    { key: "damage_delta", label: "Damage delta/round" },
    { key: "kast", label: "KAST" },
  ];
  const comparisons: MetricComparison[] = defs.map(({ key, label }) => {
    const values = teammateMetrics.map((m) => m[key]);
    const teammate_mean = mean(values);
    const teammate_median = median(values);
    const benchmark = (teammate_mean + teammate_median) / 2;
    const vote = metricVote(mine[key], benchmark);
    const diff = metricDifference(key, mine[key], benchmark);
    return {
      metric: key,
      label,
      value: mine[key],
      teammate_mean: r1(teammate_mean),
      teammate_median: r1(teammate_median),
      benchmark: r1(benchmark),
      difference: diff.difference,
      strength: diff.strength,
      vote: vote.vote,
      vote_value: vote.value,
    };
  });
  const score = comparisons.reduce((s, c) => s + c.vote_value, 0);
  const above = comparisons.filter((c) => c.vote === "above").length;
  const below = comparisons.length - above;
  let state: PerformanceState;
  if (above >= 3) state = "above";
  else if (below >= 3) state = "below";
  else {
    const positiveStrength = comparisons
      .filter((c) => c.vote === "above")
      .reduce((s, c) => s + c.strength, 0);
    const negativeStrength = comparisons
      .filter((c) => c.vote === "below")
      .reduce((s, c) => s + c.strength, 0);
    const margin = Math.abs(positiveStrength - negativeStrength);
    state = margin <= TIE_NEUTRAL_STRENGTH_MARGIN
      ? "neutral"
      : positiveStrength > negativeStrength
        ? "above"
        : "below";
  }
  return {
    metrics: mine,
    comparisons,
    score,
    state,
    label: labelFor(result, state),
  };
}

function parseMatch(data: any, puuid: string): Game | null {
  const md = data.metadata;
  const rounds = md.rounds_played || 0;
  const players = data.players.all_players as any[];
  const me = players.find((p) => p.puuid === puuid);
  if (!me || !rounds) return null;

  const myTeam: string = me.team;
  const opp = myTeam === "Red" ? "Blue" : "Red";
  const teams = data.teams;
  const won = !!teams[myTeam.toLowerCase()].has_won;
  const result: "Win" | "Loss" | "Draw" = teams.red.rounds_won === teams.blue.rounds_won ? "Draw" : won ? "Win" : "Loss";
  const myR = teams[myTeam.toLowerCase()].rounds_won;
  const oppR = teams[opp.toLowerCase()].rounds_won;

  const acs = (p: any) => p.stats.score / rounds;
  const mates = players.filter((p) => p.team === myTeam && p.puuid !== puuid);
  const myAcs = r1(acs(me));
  const teamAvg = mates.length ? r1(mates.reduce((s, t) => s + acs(t), 0) / mates.length) : 0;
  const performance = classifyPerformance(data, me, mates, rounds, result);
  const bucket = bucketFor(result, performance.state);

  const s = me.stats;
  const started = md.game_start || 0;
  return {
    match_id: md.matchid,
    started,
    date: started ? new Date(started * 1000).toISOString().slice(0, 16).replace("T", " ") : "",
    map: md.map || "",
    result,
    score: `${myR}-${oppR}`,
    agent: publicAgentName(me.character),
    agent_icon: me.assets?.agent?.small || me.agent_icon || null,
    acs: myAcs,
    acs_vs_team: r1(myAcs - teamAvg),
    kda: `${s.kills}/${s.deaths}/${s.assists}`,
    round_margin: Math.abs(myR - oppR),
    deaths: s.deaths,
    hs: hsPct(s),
    kd: performance.metrics.kd,
    damage_delta: performance.metrics.damage_delta,
    kast: performance.metrics.kast,
    bucket,
    performance,
  };
}

function eloToRank(elo: number): [string, number] {
  elo = Math.max(0, Math.round(elo));
  const tier = 3 + Math.floor(elo / 100);
  const rr = elo % 100;
  // Radiant has no sub-tiers — show the full cumulative RR (counted up through
  // the Immortal range from Immortal 1), e.g. 2484 -> "Radiant 384 RR".
  if (tier >= 27) return ["Radiant", elo - 2100];
  return [TIERS[tier] ?? `tier${tier}`, rr];
}

function fallbackWinRr(rank: string): number {
  const r = rank.toLowerCase();
  if (r.includes("radiant")) return 10;
  if (r.includes("immortal")) return 14;
  if (r.includes("ascendant")) return 18;
  if (r.includes("platinum") || r.includes("diamond")) return 20;
  if (r.includes("iron") || r.includes("bronze") || r.includes("silver") || r.includes("gold")) return 22;
  return 20;
}

function rrMedian(xs: number[]): number {
  return r1(median(xs));
}

function avg(xs: number[]): number {
  return xs.length ? r1(xs.reduce((a, b) => a + b, 0) / xs.length) : 0;
}

function clamp(x: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, x));
}

function baseFlipProbability(roundMargin: number): number {
  if (roundMargin <= 2) return FLIP_PROBABILITY.lossBy2;
  if (roundMargin === 3) return FLIP_PROBABILITY.lossBy3;
  if (roundMargin <= 5) return FLIP_PROBABILITY.lossBy4Or5;
  if (roundMargin <= 7) return FLIP_PROBABILITY.lossBy6Or7;
  return FLIP_PROBABILITY.lossBy8Plus;
}

function severityMultiplier(score: number): number {
  if (score <= -4) return SEVERITY_MULTIPLIER.fourBelow;
  if (score <= -2) return SEVERITY_MULTIPLIER.threeBelow;
  return SEVERITY_MULTIPLIER.tieResolvedBelow;
}

function flipProbabilityFor(g: Game): number {
  return r2(clamp(
    baseFlipProbability(g.round_margin) * severityMultiplier(g.performance.score),
    FLIP_PROBABILITY_MIN,
    FLIP_PROBABILITY_MAX,
  ));
}

function verdictFor(g: Game): { kd: number; dpr: number; verdict: string } {
  const [k, d] = g.kda.split("/").map(Number);
  const [mr, opp] = g.score.split("-").map(Number);
  const rounds = mr + opp || 1;
  const dpr = r1(d / rounds);
  const kd = Math.round((k / Math.max(1, d)) * 100) / 100;
  let verdict: string;
  if (dpr >= 0.8) verdict = "Traded yourself out too early — play for the next round, not the highlight.";
  else if (kd < 0.8 && g.hs >= 25) verdict = "Aim was there but you died in bad spots — positioning, not aim.";
  else verdict = "Flat game across the board — reset and refocus.";
  return { kd, dpr, verdict };
}

export type Progress = (done: number, total: number, msg: string) => void;

type HenrikAccount = {
  puuid: string;
  region: string;
  account_level?: number;
  card?: { id?: string; small?: string; large?: string; wide?: string };
};

export async function resolveProfileIdentity(riot: string, requestedRegion?: string): Promise<{ puuid: string; riot: string; region: string; profile?: PlayerRegistryMeta; cached: boolean }> {
  const [name, tag] = riot.split("#");
  if (!name || !tag) throw new Error("Riot ID must look like Name#Tag.");
  const canonical = `${name}#${tag}`;
  const known = (await getPlayers()).find((player) => player.riot.toLowerCase() === canonical.toLowerCase());
  if (known?.profile && known.updatedAt && Date.now() - known.updatedAt < ACCOUNT_PROFILE_TTL_MS) {
    return { ...known, cached: true };
  }
  const account = await henrikGet<HenrikAccount>(`/v1/account/${encodeURIComponent(name)}/${encodeURIComponent(tag)}`);
  const region = requestedRegion || account.region;
  const card = account.card?.small ? {
    id: account.card.id || "",
    small: account.card.small,
    large: account.card.large || account.card.small,
    wide: account.card.wide || account.card.large || account.card.small,
  } : null;
  const profile: PlayerRegistryMeta = {
    account_level: account.account_level || 0,
    platform: "PC",
    card,
  };
  await addPlayer(account.puuid, canonical, region, profile);
  return { puuid: account.puuid, riot: canonical, region, profile, cached: false };
}

export async function analyzeProfile(
  riot: string,
  region?: string,
  onProgress?: Progress,
): Promise<AnalysisResult> {
  requireHenrikApiKey();
  const [name, tag] = riot.split("#");
  if (!name || !tag) throw new Error("Riot ID must look like Name#Tag.");
  const step = (d: number, t: number, m: string) => onProgress?.(d, t, m);

  step(0, 0, "Looking up account…");
  const identity = await resolveProfileIdentity(`${name}#${tag}`, region);
  const puuid = identity.puuid;
  region = identity.region;
  const profile = identity.profile ? {
    ...identity.profile,
    palette: await dominantPalette(identity.profile.card?.small),
  } : undefined;

  step(0, 0, "Fetching match list…");
  let tmatches: TMatch[] = [];
  try {
    tmatches = await harvestHenrikPuuidMatches(region, puuid);
  } catch (error) {
    if (isRateLimited(error)) throw error;
    const lookback = Number(process.env.ANALYZE_LOOKBACK_DAYS || "120");
    const stop = Date.now() / 1000 - lookback * 86400;
    try {
      tmatches = await harvestTracker(name, tag, stop);
    } catch {
      step(0, 0, "Henrik v4 unavailable — using fallback match history…");
      tmatches = await harvestHenrikStored(name, tag, region, stop);
    }
  }
  if (!tmatches.length) throw new Error("No competitive matches found for that Riot ID.");
  const season = tmatches[0].season;
  const seasonName = tmatches[0].seasonName;
  const ids = tmatches.filter((m) => m.season === season).map((m) => m.id);
  const total = ids.length;

  const games: Game[] = [];
  for (let i = 0; i < ids.length; i++) {
    step(i + 1, total, `Analyzing game ${i + 1}/${total}…`);
    try {
      const data = await getMatch(ids[i]);
      const g = parseMatch(data, puuid);
      if (g) games.push(g);
    } catch {
      /* skip unfetchable match */
    }
  }
  if (!games.length) throw new Error("Could not parse any matches (they may be too old to fetch).");

  step(total, total, "Computing your splits…");
  let mmr: any[] = [];
  let currentMmr: any = null;
  try {
    const payload = await henrikGet<any>(`/v2/by-puuid/mmr-history/${region}/pc/${puuid}`);
    mmr = Array.isArray(payload) ? payload : payload?.history || [];
  } catch (error) {
    if (isRateLimited(error)) throw error;
    try {
      mmr = (await henrikGet<any[]>(`/v1/by-puuid/mmr-history/${region}/${puuid}`)) || [];
    } catch (fallbackError) {
      if (isRateLimited(fallbackError)) throw fallbackError;
      mmr = [];
    }
  }
  try {
    const details = await henrikGet<any>(`/v3/by-puuid/mmr/${region}/pc/${puuid}`);
    currentMmr = details?.current || null;
    try {
      const legacy = await henrikGet<any>(`/v2/by-puuid/mmr/${region}/${puuid}`);
      currentMmr.images = legacy?.current_data?.images || null;
    } catch {
      /* v3 still provides exact RR even if the legacy icon lookup fails */
    }
  } catch (error) {
    if (isRateLimited(error)) throw error;
    currentMmr = null;
  }
  // persist this poll's RR into the permanent per-player ledger, then read the
  // full accumulated history back (Henrik only exposes the last ~10-20 games).
  const recs: Record<string, string> = {};
  for (const e of mmr) {
    if (e.match_id)
      recs[e.match_id] = JSON.stringify({
        rr: e.last_change ?? e.mmr_change_to_last_game ?? 0,
        elo: e.elo ?? 0,
        ts: e.date_raw ?? (e.date ? Date.parse(e.date) / 1000 : 0),
        rank: e.tier?.name ?? e.currenttierpatched ?? "",
        rank_icon: e.tier?.images?.small ?? e.images?.small ?? null,
        refunded_rr: e.refunded_rr ?? 0,
        was_derank_protected: e.was_derank_protected ?? false,
      });
  }
  await mergeMmr(puuid, recs);
  const storedRaw = await getMmr(puuid);

  type MmrRec = { id: string; rr: number; elo: number; ts: number; rank: string; rank_icon?: string | null };
  let combined: MmrRec[] = [];
  for (const [id, v] of Object.entries(storedRaw)) {
    try {
      const o = JSON.parse(v);
      combined.push({ id, rr: o.rr ?? 0, elo: o.elo ?? 0, ts: o.ts ?? 0, rank: o.rank ?? "", rank_icon: o.rank_icon ?? null });
    } catch {
      /* skip malformed */
    }
  }
  // local dev / no Redis: fall back to just this poll's window
  if (!combined.length) {
    combined = mmr.map((e) => ({
      id: e.match_id, rr: e.last_change ?? e.mmr_change_to_last_game ?? 0, elo: e.elo ?? 0,
      ts: e.date_raw ?? (e.date ? Date.parse(e.date) / 1000 : 0), rank: e.tier?.name ?? e.currenttierpatched ?? "", rank_icon: e.tier?.images?.small ?? e.images?.small ?? null,
    }));
  }

  const rrById = new Map<string, number>(combined.map((c) => [c.id, c.rr]));
  const mmrById = new Map<string, MmrRec>(combined.map((c) => [c.id, c]));
  const winsRR = combined.filter((c) => c.rr > 0).map((c) => c.rr);
  const lossRR = combined.filter((c) => c.rr < 0).map((c) => c.rr);
  const rrHistoryNewest = tmatches
    .map((m) => {
      const rr = mmrById.get(m.id);
      return rr && typeof rr.rr === "number" && typeof rr.elo === "number"
        ? { ...rr, ts: rr.ts || m.ts }
        : null;
    })
    .filter((c): c is MmrRec => !!c)
    .sort((a, b) => b.ts - a.ts);
  const chartTrajectory = [...rrHistoryNewest].sort((a, b) => a.ts - b.ts);
  const recentNetRR = rrHistoryNewest.reduce((s, c) => s + c.rr, 0);
  const chartNetRR = recentNetRR;
  const hasRrGaps = rrHistoryNewest.length !== tmatches.length;
  const trajectoryStatus = recentNetRR > 20 ? "climbing" : recentNetRR < -20 ? "falling" : "flat";
  const trajectoryHeadline = trajectoryStatus === "climbing"
    ? "You are already climbing."
    : trajectoryStatus === "falling"
      ? "You're losing ground."
      : "The climb is stalling.";
  const trajectorySubhead = trajectoryStatus === "climbing"
    ? "These underperformance losses slowed the pace."
    : trajectoryStatus === "falling"
      ? "Your biggest opportunity is reducing costed losses."
      : "Cleaning up similar losses could create separation.";
  const cur = currentMmr || mmr[0] || {};
  const curElo = cur.elo || 0;
  const curRank = cur.tier?.name || cur.currenttierpatched || "Unranked";
  const curRR = cur.rr ?? cur.ranking_in_tier ?? 0;
  const card = cur.images?.small ?? null;
  const currentWindowWinRR = games
    .filter((g) => g.result === "Win")
    .map((g) => rrById.get(g.match_id) ?? 0)
    .filter((rr) => rr > 0);
  const fallbackRR = fallbackWinRr(curRank);
  const expectedWinRR = currentWindowWinRR.length >= 3
    ? rrMedian(currentWindowWinRR)
    : winsRR.length
      ? rrMedian(winsRR)
      : fallbackRR;
  const expectedWinSource = currentWindowWinRR.length >= 3
    ? "same Act median"
    : winsRR.length
      ? "stored Redis ledger median"
      : `rank fallback (${curRank || "unknown"})`;
  const avgWin = expectedWinRR;
  const avgLoss = lossRR.length ? -rrMedian(lossRR.map(Math.abs)) : -fallbackRR;
  const generalAvgWinRR = winsRR.length ? avg(winsRR) : fallbackRR;

  const n = games.length;
  const wins = games.filter((g) => g.result === "Win").length;
  const losses = games.filter((g) => g.result === "Loss").length;
  const draws = games.filter((g) => g.result === "Draw").length;
  const count = (b: Bucket) => games.filter((g) => g.bucket === b).length;
  const carried = count("carried");
  const got_carried = count("got_carried");
  const dragged = count("dragged");
  const costed = count("costed");
  const neutral = count("neutral");
  const drawCount = count("draw");
  const neutralWins = games.filter((g) => g.result === "Win" && g.bucket === "neutral").length;
  const neutralLosses = games.filter((g) => g.result === "Loss" && g.bucket === "neutral").length;
  const hands = carried + costed;
  const pc = (x: number) => (n ? r1((x / n) * 100) : 0);
  const recordGames = wins + losses;
  const recordWinrate = recordGames ? r1((wins / recordGames) * 100) : 0;

  const costRaw = games.filter((g) => g.bucket === "costed");
  const breakEven = Math.round((Math.abs(avgLoss) / (avgWin + Math.abs(avgLoss))) * 100) || 50;
  const chronologicalGames = [...games].sort((a, b) => a.started - b.started);
  const gameIndex = new Map(chronologicalGames.map((g, i) => [g.match_id, i]));
  const expectedWinRrFor = (g: Game): number => {
    const idx = gameIndex.get(g.match_id) ?? -1;
    const nearbyWins = chronologicalGames
      .filter((candidate, i) =>
        candidate.result === "Win" &&
        Math.abs(i - idx) <= NEARBY_WIN_RADIUS &&
        (rrById.get(candidate.match_id) ?? 0) > 0,
      )
      .map((candidate) => rrById.get(candidate.match_id) || 0);
    if (nearbyWins.length) return rrMedian(nearbyWins);
    if (currentWindowWinRR.length) return rrMedian(currentWindowWinRR);
    return generalAvgWinRR;
  };
  const recoveryRows = costRaw.map((g) => {
    const rr = rrById.get(g.match_id);
    const expected = expectedWinRrFor(g);
    const flip_probability = flipProbabilityFor(g);
    if (typeof rr !== "number" || rr >= 0) {
      return {
        game: g,
        rr: null,
        expected,
        rrSwing: null,
        flip_probability,
        expectedRecoveredRR: null,
      };
    }
    const rrSwing = Math.round(Math.abs(rr) + expected);
    return {
      game: g,
      rr,
      expected,
      rrSwing,
      flip_probability,
      expectedRecoveredRR: rrSwing * flip_probability,
    };
  });
  const usableRecoveryRows = recoveryRows.filter((r) => r.rrSwing != null && r.expectedRecoveredRR != null);
  const theoreticalMaxSwing = usableRecoveryRows.reduce((s, r) => s + (r.rrSwing ?? 0), 0);
  const estimatedHistoricalRR = Math.round(usableRecoveryRows.reduce((s, r) => s + (r.expectedRecoveredRR ?? 0), 0));
  const estimatedRecoverableGames = r1(usableRecoveryRows.reduce((s, r) => s + r.flip_probability, 0));
  const estimatedRecoverableGamesAll = r1(recoveryRows.reduce((s, r) => s + r.flip_probability, 0));
  const rrPer20 = recordGames ? Math.round((estimatedHistoricalRR / recordGames) * 20) : 0;
  const recoverableGamesPer20 = recordGames ? r1((estimatedRecoverableGamesAll / recordGames) * 20) : 0;
  const hasRrEstimate = usableRecoveryRows.length >= MIN_USABLE_RR_ESTIMATE_MATCHES;
  const recoveryById = new Map(recoveryRows.map((r) => [r.game.match_id, r]));
  const targetConversions = Math.min(costed, Math.round(costed * TARGET_COSTED_LOSS_REDUCTION));
  const medianKnownSwing = usableRecoveryRows.length
    ? Math.round(median(usableRecoveryRows.map((r) => r.rrSwing || 0)))
    : Math.round(Math.abs(avgLoss) + expectedWinRR);
  const selectedTargetRows = [...recoveryRows]
    .sort((a, b) => {
      const flip = b.flip_probability - a.flip_probability;
      if (flip) return flip;
      const margin = a.game.round_margin - b.game.round_margin;
      if (margin) return margin;
      const severity = Math.abs(b.game.performance.score) - Math.abs(a.game.performance.score);
      if (severity) return severity;
      return Number(b.rrSwing != null) - Number(a.rrSwing != null);
    })
    .slice(0, targetConversions);
  const targetRecoveredRR = selectedTargetRows.reduce(
    (s, row) => s + (row.rrSwing ?? medianKnownSwing),
    0,
  );
  const [projectedRank, projectedRR] = eloToRank(curElo + targetRecoveredRR);
  const projectedWins = wins + targetConversions;
  const projectedLosses = losses - targetConversions;
  const projectedWinrate = projectedWins + projectedLosses
    ? r1((projectedWins / (projectedWins + projectedLosses)) * 100)
    : 0;

  const cost_games: CostGame[] = costRaw
    .sort((a, b) => b.started - a.started)
    .map((g) => {
      const v = verdictFor(g);
      const recovery = recoveryById.get(g.match_id);
      const rr = recovery?.rr ?? null;
      return {
        id: g.match_id,
        date: g.date, map: g.map, agent: g.agent, score: g.score, acs: g.acs,
        kda: g.kda, kd: v.kd, hs: g.hs, deaths: g.deaths, dpr: v.dpr,
        damage_delta: g.damage_delta, kast: g.kast,
        acs_vs_team: g.acs_vs_team, rr,
        expected_win_rr: recovery?.expected ?? expectedWinRR,
        rr_swing: recovery?.rrSwing ?? null,
        flip_probability: recovery?.flip_probability ?? 0,
        expected_recovered_rr: recovery?.expectedRecoveredRR != null ? Math.round(recovery.expectedRecoveredRR) : null,
        verdict: v.verdict,
        performance: g.performance,
      };
    });

  // full match history (newest-first) for the career list
  const games_list: GameRow[] = [...games]
    .sort((a, b) => b.started - a.started)
    .map((g) => {
      const [k, d] = g.kda.split("/").map(Number);
      return {
        id: g.match_id, ts: g.started, date: g.date, map: g.map, agent: g.agent,
        result: g.result, score: g.score, agent_icon: g.agent_icon, acs: g.acs, kda: g.kda,
        kd: Math.round((k / Math.max(1, d)) * 100) / 100, hs: g.hs,
        damage_delta: g.damage_delta, kast: g.kast, bucket: g.bucket,
        rr: rrById.get(g.match_id) ?? null,
        rank: mmrById.get(g.match_id)?.rank || "",
        rank_icon: mmrById.get(g.match_id)?.rank_icon ?? null,
        performance: g.performance,
      };
    });

  // RR/elo trajectory from the full ledger (grows past Henrik's window over time)
  const elo_series: EloPoint[] = chartTrajectory.map((c) => ({
      ts: c.ts,
      date: new Date(c.ts * 1000).toISOString().slice(0, 16).replace("T", " "),
      elo: c.elo,
      rr_change: c.rr,
      rank: c.rank,
      rank_icon: c.rank_icon ?? null,
      match_id: c.id,
    }));

  const result: AnalysisResult = {
    puuid,
    riot: `${name}#${tag}`,
    region,
    season: seasonName,
    profile,
    rank: { name: curRank, rr: curRR, elo: curElo, card },
    totals: { games: n, wins, losses, draws, winrate: recordWinrate },
    buckets: {
      carried: { n: carried, pct: pc(carried) },
      got_carried: { n: got_carried, pct: pc(got_carried) },
      dragged: { n: dragged, pct: pc(dragged) },
      costed: { n: costed, pct: pc(costed) },
      neutral: { n: neutral, pct: pc(neutral) },
      draw: { n: drawCount, pct: pc(drawCount) },
    },
    wins_split: {
      carried, got_carried, neutral: neutralWins,
      carried_pct: wins ? Math.round((carried / wins) * 100) : 0,
      got_carried_pct: wins ? Math.round((got_carried / wins) * 100) : 0,
      neutral_pct: wins ? Math.round((neutralWins / wins) * 100) : 0,
    },
    losses_split: {
      costed, dragged, neutral: neutralLosses,
      costed_pct: losses ? Math.round((costed / losses) * 100) : 0,
      dragged_pct: losses ? Math.round((dragged / losses) * 100) : 0,
      neutral_pct: losses ? Math.round((neutralLosses / losses) * 100) : 0,
    },
    controllable: { games: hands, won: carried, lost: costed, winrate: hands ? Math.round((carried / hands) * 100) : 0 },
    rr_economy: { win: avgWin, loss: avgLoss, break_even: breakEven },
    sim: {
      trajectory: {
        net_rr: recentNetRR,
        games: rrHistoryNewest.length,
        chart_net_rr: chartNetRR,
        chart_games: chartTrajectory.length,
        has_rr_gaps: hasRrGaps,
        status: trajectoryStatus,
        headline: trajectoryHeadline,
        subhead: trajectorySubhead,
      },
      leak: {
        costed_losses: costed,
        costed_pct_games: pc(costed),
        costed_pct_losses: losses ? r1((costed / losses) * 100) : 0,
        carried_wins: carried,
        net_self_impact: carried - costed,
        analysis_games: n,
        decided_games: recordGames,
      },
      recovery: {
        usable_rr_matches: usableRecoveryRows.length,
        min_usable_rr_matches: MIN_USABLE_RR_ESTIMATE_MATCHES,
        estimated_recoverable_games: estimatedRecoverableGames,
        estimated_recoverable_games_all: estimatedRecoverableGamesAll,
        estimated_historical_rr: estimatedHistoricalRR,
        rr_per_20: rrPer20,
        recoverable_games_per_20: recoverableGamesPer20,
        has_rr_estimate: hasRrEstimate,
      },
      target: {
        conversion_rate: TARGET_COSTED_LOSS_REDUCTION,
        conversions: targetConversions,
        recovered_rr: targetRecoveredRR,
        projected_wins: projectedWins,
        projected_losses: projectedLosses,
        projected_draws: draws,
        projected_winrate: projectedWinrate,
        from_rank: curRank,
        from_rr: curRR,
        projected_rank: projectedRank,
        projected_rr: projectedRR,
      },
      theoretical: {
        max_swing: theoreticalMaxSwing,
        usable_rr_matches: usableRecoveryRows.length,
      },
    },
    cost_games,
    games: games_list,
    elo_series,
  };
  await setProfile(puuid, result);
  return result;
}

// --------------------------------------------------------------------------- //
// Single-match detail (for /match/[id])
// --------------------------------------------------------------------------- //
function partyLabels(players: any[]): Map<string, string> {
  const counts = new Map<string, number>();
  for (const p of players) {
    const pid = validPartyId(p.party_id);
    if (pid) counts.set(pid, (counts.get(pid) || 0) + 1);
  }
  const labels = new Map<string, string>();
  let n = 0;
  for (const p of players) {
    const pid = validPartyId(p.party_id);
    if (pid && (counts.get(pid) || 0) >= 2 && !labels.has(pid)) {
      labels.set(pid, String.fromCharCode(65 + n));
      n++;
    }
  }
  return labels;
}

function validPartyId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim();
  if (!id || /^0+(?:-0+)*$/.test(id)) return null;
  return id;
}

export async function getMatchDetail(id: string, riot?: string, region?: string, playerPuuid?: string): Promise<MatchDetail> {
  const data = await getMatch(id);
  const md = data.metadata;
  const rounds = md.rounds_played || 0;
  const players = data.players.all_players as any[];
  if (!players.length) throw new Error("Henrik returned a match without a player roster.");

  let requestedPuuid = playerPuuid;
  if (!requestedPuuid && riot) {
    const [name, tag] = riot.split("#");
    if (!name || !tag) throw new Error("Riot ID must look like Name#Tag.");
    const knownPlayer = (await getPlayers()).find((player) => player.riot.toLowerCase() === riot.toLowerCase());
    requestedPuuid = knownPlayer?.puuid || (await henrikGet<{ puuid: string; region: string }>(
      `/v1/account/${encodeURIComponent(name)}/${encodeURIComponent(tag)}`,
    )).puuid;
  }
  const puuid = players.some((player) => player.puuid === requestedPuuid)
    ? requestedPuuid!
    : players[0].puuid;
  const me = players.find((p) => p.puuid === puuid) || null;
  const myTeam: string = me?.team ?? "Red";
  const teams = data.teams;
  const redR = teams?.red?.rounds_won ?? 0;
  const blueR = teams?.blue?.rounds_won ?? 0;
  const myR = myTeam === "Red" ? redR : blueR;
  const oppR = myTeam === "Red" ? blueR : redR;
  const won = !!teams?.[myTeam.toLowerCase()]?.has_won;
  const result: "Win" | "Loss" | "Draw" = redR === blueR ? "Draw" : won ? "Win" : "Loss";

  const acs = (p: any) => (rounds ? p.stats.score / rounds : 0);
  const mates = players.filter((p) => p.team === myTeam && p.puuid !== puuid);
  const performance = me ? classifyPerformance(data, me, mates, rounds, result) : null;
  const bucket = performance ? bucketFor(result, performance.state) : "neutral";

  const labels = partyLabels(players);
  const toPlayer = (p: any): MatchPlayer => {
    const s = p.stats;
    const metrics = playerMetrics(data, p, rounds);
    return {
      puuid: p.puuid,
      name: p.name, tag: p.tag, team: p.team,
      side: p.team === myTeam ? "Ally" : "Enemy",
      is_me: p.puuid === puuid,
      agent: publicAgentName(p.character), agent_icon: p.assets?.agent?.small || p.agent_icon || null, rank: p.currenttier_patched || "",
      acs: r1(acs(p)), kills: s.kills, deaths: s.deaths, assists: s.assists,
      kd: Math.round((s.kills / Math.max(1, s.deaths)) * 100) / 100,
      damage_delta: metrics.damage_delta,
      kast: metrics.kast,
      hs: hsPct(s), party_label: labels.get(p.party_id) || "-",
    };
  };
  const ordered = players
    .map(toPlayer)
    .sort((a, b) => (a.side === b.side ? b.acs - a.acs : a.side === "Ally" ? -1 : 1));
  const roundSummaries = Array.from({ length: rounds }, (_, index) => ({
    number: index + 1,
    kills: (Array.isArray(data.kills) ? data.kills : [])
      .filter((kill: any) => Number(kill.round || 0) === index)
      .sort((a: any, b: any) => Number(a.kill_time_in_round || 0) - Number(b.kill_time_in_round || 0))
      .map((kill: any) => ({
        timeMs: Number(kill.kill_time_in_round || 0),
        killer: String(kill.killer_display_name || "Unknown"),
        victim: String(kill.victim_display_name || "Unknown"),
        killerTeam: String(kill.killer_team || ""),
        victimTeam: String(kill.victim_team || ""),
      })),
  }));

  return {
    id: md.matchid, map: md.map || "", mode: md.mode || "Competitive",
    date: md.game_start ? new Date(md.game_start * 1000).toISOString().slice(0, 16).replace("T", " ") : "",
    rounds, score: `${myR}-${oppR}`, result, bucket, my_team: myTeam,
    red_rounds: redR, blue_rounds: blueR,
    players: ordered, me: me ? toPlayer(me) : null,
    performance,
    round_summaries: roundSummaries,
  };
}

// --------------------------------------------------------------------------- //
// Background RR capture (keeps the per-player ledger growing between visits)
// --------------------------------------------------------------------------- //
async function captureMmr(riot: string, region: string, puuid: string): Promise<number> {
  let mmr: any[] = [];
  try {
    const payload = await henrikGet<any>(`/v2/by-puuid/mmr-history/${region}/pc/${puuid}`);
    mmr = Array.isArray(payload) ? payload : payload?.history || [];
  } catch (error) {
    if (isRateLimited(error)) throw error;
    const [name, tag] = riot.split("#");
    if (!name || !tag) return 0;
    mmr = (await henrikGet<any[]>(`/v1/mmr-history/${region}/${encodeURIComponent(name)}/${encodeURIComponent(tag)}`)) || [];
  }
  const recs: Record<string, string> = {};
  for (const e of mmr) {
    if (e.match_id)
      recs[e.match_id] = JSON.stringify({
        rr: e.last_change ?? e.mmr_change_to_last_game ?? 0,
        elo: e.elo ?? 0,
        ts: e.date_raw ?? (e.date ? Date.parse(e.date) / 1000 : 0),
        rank: e.tier?.name ?? e.currenttierpatched ?? "",
        rank_icon: e.tier?.images?.small ?? e.images?.small ?? null,
        refunded_rr: e.refunded_rr ?? 0,
        was_derank_protected: e.was_derank_protected ?? false,
      });
  }
  await mergeMmr(puuid, recs);
  return Object.keys(recs).length;
}

let polling = false;

export async function pollAllPlayers(): Promise<void> {
  if (polling) return; // never overlap runs
  polling = true;
  try {
    const players = await getPlayers();
    for (const p of players) {
      try {
        await captureMmr(p.riot, p.region, p.puuid);
      } catch {
        /* skip this player, continue */
      }
    }
  } finally {
    polling = false;
  }
}
