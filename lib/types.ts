export type Bucket = "carried" | "got_carried" | "dragged" | "costed";

export interface BucketStat {
  n: number;
  pct: number;
}

export interface CostGame {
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
  acs_vs_team: number;
  rr: number | null;
  verdict: string;
}

export interface AnalysisResult {
  riot: string;
  region: string;
  season: string;
  rank: { name: string; rr: number; elo: number; card: string | null };
  totals: { games: number; wins: number; losses: number; winrate: number };
  buckets: Record<Bucket, BucketStat>;
  wins_split: {
    carried: number;
    got_carried: number;
    carried_pct: number;
    got_carried_pct: number;
  };
  losses_split: {
    costed: number;
    dragged: number;
    costed_pct: number;
    dragged_pct: number;
  };
  controllable: { games: number; won: number; lost: number; winrate: number };
  rr_economy: { win: number; loss: number; break_even: number };
  sim: {
    rr_left: number; // RR cost of all your costed games (backward, static)
    per_game_swing: number; // ~ avgWin + |avgLoss|
    realistic: {
      flips: number; // ~ half your thrown games
      rr: number;
      from: string;
      to: string;
      to_name: string;
    };
    ceiling: {
      record: string; // if you won ALL controllable losses
      winrate: number;
      to: string;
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
  result: "Win" | "Loss" | "Draw";
  score: string;
  acs: number;
  kda: string;
  kd: number;
  hs: number;
  bucket: Bucket;
  rr: number | null;
}

export interface EloPoint {
  ts: number;
  date: string;
  elo: number;
  rr_change: number;
  rank: string;
  match_id: string;
}

export interface MatchPlayer {
  name: string;
  tag: string;
  team: string;
  side: "Ally" | "Enemy";
  is_me: boolean;
  agent: string;
  rank: string;
  acs: number;
  kills: number;
  deaths: number;
  assists: number;
  kd: number;
  hs: number;
  party_label: string;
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
}

export type ProgressEvent =
  | { type: "progress"; done: number; total: number; msg: string }
  | { type: "result"; result: AnalysisResult }
  | { type: "error"; message: string };
