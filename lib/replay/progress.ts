import { query } from "./db";

export interface ContributorProgress {
  retainedReplays: number;
  totalSubmissions: number;
  pending: number;
  needsAttention: number;
  xp: number;
  level: number;
  currentLevelStart: number;
  nextLevelAt: number;
}

export interface LeaderboardEntry {
  rank: number;
  handle: string;
  retainedReplays: number;
  xp: number;
  level: number;
}

const firstRetained = `
  SELECT DISTINCT ON (u.sha256) u.sha256, j.user_id, j.finished_at, j.created_at
  FROM replay_uploads u
  JOIN replay_jobs j ON j.upload_id = u.id
  WHERE u.sha256 IS NOT NULL AND j.user_id IS NOT NULL
    AND j.state IN ('ingested', 'ready')
  ORDER BY u.sha256, j.finished_at NULLS LAST, j.created_at, j.id
`;

export async function contributorProgress(userId: string): Promise<ContributorProgress> {
  const result = await query<{
    retained: string;
    submissions: string;
    pending: string;
    attention: string;
  }>(
    `WITH first_retained AS (${firstRetained})
     SELECT
       (SELECT count(*) FROM first_retained WHERE user_id = $1)::text AS retained,
       count(*)::text AS submissions,
       count(*) FILTER (WHERE state NOT IN ('ingested','ready','failed','unsupported','quarantined','expired'))::text AS pending,
       count(*) FILTER (WHERE state IN ('failed','unsupported','quarantined','expired'))::text AS attention
     FROM replay_jobs WHERE user_id = $1`,
    [userId],
  );
  const row = result.rows[0];
  return progressFromCounts(
    Number(row?.retained || 0),
    Number(row?.submissions || 0),
    Number(row?.pending || 0),
    Number(row?.attention || 0),
  );
}

export async function contributorLeaderboard(limit = 10): Promise<LeaderboardEntry[]> {
  const result = await query<{ handle: string; retained: string }>(
    `WITH first_retained AS (${firstRetained})
     SELECT u.handle, count(*)::text AS retained
     FROM first_retained f JOIN users u ON u.id = f.user_id
     WHERE u.deleted_at IS NULL
     GROUP BY u.id, u.handle
     ORDER BY count(*) DESC, min(f.finished_at) ASC NULLS LAST, u.handle ASC
     LIMIT $1`,
    [Math.min(Math.max(limit, 1), 50)],
  );
  return result.rows.map((row, index) => {
    const progress = progressFromCounts(Number(row.retained), 0, 0, 0);
    return {
      rank: index + 1,
      handle: row.handle,
      retainedReplays: progress.retainedReplays,
      xp: progress.xp,
      level: progress.level,
    };
  });
}

export function progressFromCounts(
  retainedReplays: number,
  totalSubmissions: number,
  pending: number,
  needsAttention: number,
): ContributorProgress {
  const level = Math.floor(Math.sqrt(Math.max(0, retainedReplays))) + 1;
  const currentLevelStart = (level - 1) ** 2;
  const nextLevelAt = level ** 2;
  return {
    retainedReplays,
    totalSubmissions,
    pending,
    needsAttention,
    xp: retainedReplays * 100,
    level,
    currentLevelStart,
    nextLevelAt,
  };
}
