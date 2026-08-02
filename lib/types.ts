export type Bucket = "carried" | "got_carried" | "dragged" | "costed" | "neutral" | "draw";
export type MetricKey = "acs" | "kd" | "damage_delta" | "kast";
export type MetricVote = "above" | "neutral" | "below";
export type PerformanceState = "above" | "neutral" | "below";

export interface MetricComparison {
  metric: MetricKey;
  label: string;
  value: number;
  teammate_mean: number;
  teammate_median: number;
  benchmark: number;
  difference: number;
  strength: number;
  vote: MetricVote;
  vote_value: -1 | 0 | 1;
}

export interface PerformanceDebug {
  metrics: Record<MetricKey, number>;
  comparisons: MetricComparison[];
  score: number;
  state: PerformanceState;
  label: string;
}

export interface BucketStat {
  n: number;
  pct: number;
}

export interface PlayerCardArt {
  id: string;
  small: string;
  large: string;
  wide: string;
}

export interface PlayerProfileMeta {
  account_level: number;
  platform: "PC" | "CONSOLE";
  card: PlayerCardArt | null;
  palette: string[];
}

export interface CostGame {
  id: string;
  date: string;
  map: string;
  agent: string;
  score: string;
  acs: number;
  kda: string;
  kd: number;
  hs: number;
  deaths: number;
  dpr: number;
  damage_delta: number;
  kast: number;
  acs_vs_team: number;
  rr: number | null;
  expected_win_rr: number;
  rr_swing: number | null;
  flip_probability: number;
  expected_recovered_rr: number | null;
  verdict: string;
  performance: PerformanceDebug;
}

export interface AnalysisResult {
  puuid: string;
  riot: string;
  region: string;
  season: string;
  profile?: PlayerProfileMeta;
  rank: { name: string; rr: number; elo: number; card: string | null };
  totals: { games: number; wins: number; losses: number; draws: number; winrate: number };
  buckets: Record<Bucket, BucketStat>;
  wins_split: {
    carried: number;
    got_carried: number;
    neutral: number;
    carried_pct: number;
    got_carried_pct: number;
    neutral_pct: number;
  };
  losses_split: {
    costed: number;
    dragged: number;
    neutral: number;
    costed_pct: number;
    dragged_pct: number;
    neutral_pct: number;
  };
  controllable: { games: number; won: number; lost: number; winrate: number };
  rr_economy: { win: number; loss: number; break_even: number };
  sim: {
    trajectory: {
      net_rr: number;
      games: number;
      chart_net_rr: number;
      chart_games: number;
      has_rr_gaps: boolean;
      status: "climbing" | "flat" | "falling";
      headline: string;
      subhead: string;
    };
    leak: {
      costed_losses: number;
      costed_pct_games: number;
      costed_pct_losses: number;
      carried_wins: number;
      net_self_impact: number;
      analysis_games: number;
      decided_games: number;
    };
    recovery: {
      usable_rr_matches: number;
      min_usable_rr_matches: number;
      estimated_recoverable_games: number;
      estimated_recoverable_games_all: number;
      estimated_historical_rr: number;
      rr_per_20: number;
      recoverable_games_per_20: number;
      has_rr_estimate: boolean;
    };
    target: {
      conversion_rate: number;
      conversions: number;
      recovered_rr: number;
      projected_wins: number;
      projected_losses: number;
      projected_draws: number;
      projected_winrate: number;
      from_rank: string;
      from_rr: number;
      projected_rank: string;
      projected_rr: number;
    };
    theoretical: {
      max_swing: number;
      usable_rr_matches: number;
    };
  };
  cost_games: CostGame[];
  games: GameRow[];
  elo_series: EloPoint[];
}

export interface GameRow {
  id: string;
  ts: number;
  date: string;
  map: string;
  agent: string;
  agent_icon?: string | null;
  result: "Win" | "Loss" | "Draw";
  score: string;
  acs: number;
  kda: string;
  kd: number;
  hs: number;
  damage_delta: number;
  kast: number;
  bucket: Bucket;
  rr: number | null;
  rank?: string;
  rank_icon?: string | null;
  performance: PerformanceDebug;
}

export interface EloPoint {
  ts: number;
  date: string;
  elo: number;
  rr_change: number;
  rank: string;
  rank_icon?: string | null;
  match_id: string;
}

export interface MatchPlayer {
  puuid?: string;
  name: string;
  tag: string;
  team: string;
  side: "Ally" | "Enemy";
  is_me: boolean;
  agent: string;
  agent_icon?: string | null;
  rank: string;
  acs: number;
  kills: number;
  deaths: number;
  assists: number;
  kd: number;
  damage_delta: number;
  kast: number;
  hs: number;
  party_label: string;
}

export interface MatchKillEvent {
  timeMs: number;
  killer: string;
  victim: string;
  killerTeam: string;
  victimTeam: string;
}

export interface MatchRoundSummary {
  number: number;
  kills: MatchKillEvent[];
}

export interface MatchDetail {
  id: string;
  map: string;
  mode: string;
  date: string;
  rounds: number;
  score: string;
  result: "Win" | "Loss" | "Draw";
  bucket: Bucket;
  my_team: string;
  red_rounds: number;
  blue_rounds: number;
  players: MatchPlayer[];
  me: MatchPlayer | null;
  performance: PerformanceDebug | null;
  round_summaries: MatchRoundSummary[];
}

export type ProgressEvent =
  | { type: "progress"; done: number; total: number; msg: string }
  | { type: "result"; result: AnalysisResult }
  | { type: "error"; message: string };

export type AnalysisJobState = "queued" | "running" | "completed" | "failed";

/** A persistent, server-owned analysis request. The result itself lives in the
 * profile cache, so this stays compact enough to poll frequently. */
export interface AnalysisJob {
  id: string;
  puuid: string;
  riot: string;
  region: string;
  state: AnalysisJobState;
  createdAt: number;
  updatedAt: number;
  startedAt?: number;
  completedAt?: number;
  progress: { done: number; total: number; msg: string };
  error?: string;
}

export interface AnalysisJobStatus {
  job: AnalysisJob;
  /** One means this job is next; zero means it is already running. */
  position: number;
  ahead: number;
}
