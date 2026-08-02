import { metricRegistry } from "./metric-registry";
import { query } from "./db";
import { listDomainReleases, listReviewCases } from "./review";

export interface ReplayLabSnapshot {
  summary: { jobs: number; active: number; ready: number; needsReview: number; reports: number; matches: number };
  jobs: Array<Record<string, unknown>>;
  matches: Array<Record<string, unknown>>;
  reviewCases: unknown[];
  releases: unknown[];
  metrics: typeof metricRegistry;
}

export async function replayLabSnapshot(): Promise<ReplayLabSnapshot> {
  const [counts, jobs, matches, reviewCases, releases] = await Promise.all([
    query<{
      jobs: string; active: string; ready: string; needs_review: string; reports: string; matches: string;
    }>(
      `SELECT
         (SELECT count(*) FROM replay_jobs)::text AS jobs,
         (SELECT count(*) FROM replay_jobs WHERE state IN ('validating','queued','parsing','normalizing','analyzing','reconciling'))::text AS active,
         (SELECT count(*) FROM replay_jobs WHERE state = 'ready')::text AS ready,
         (SELECT count(*) FROM replay_review_cases WHERE state IN ('open','in-review'))::text AS needs_review,
         (SELECT count(*) FROM replay_reports)::text AS reports,
         (SELECT count(DISTINCT match_id) FROM replay_reports)::text AS matches`,
    ),
    query(
      `SELECT j.id, j.state, j.priority, j.progress, j.stage, j.match_id, j.routing_status,
              j.error_code, j.created_at, j.updated_at, u.original_filename, u.size_bytes,
              c.game_name, c.tag_line, c.region
       FROM replay_jobs j
       JOIN replay_uploads u ON u.id = j.upload_id
       LEFT JOIN replay_player_claims c ON c.upload_id = u.id
       ORDER BY j.created_at DESC LIMIT 150`,
    ),
    query(
      `SELECT r.id, r.match_id, r.quality_status, r.schema_version, r.game_patch,
              r.generated_at, r.capabilities, j.state AS job_state,
              count(m.id)::int AS metric_results,
              count(m.id) FILTER (WHERE m.status = 'unavailable')::int AS unavailable_results
       FROM replay_reports r
       JOIN replay_jobs j ON j.id = r.job_id
       LEFT JOIN replay_metric_results m ON m.report_id = r.id
       GROUP BY r.id, j.state
       ORDER BY r.generated_at DESC LIMIT 100`,
    ),
    listReviewCases(),
    listDomainReleases(),
  ]);
  const row = counts.rows[0];
  return {
    summary: {
      jobs: Number(row?.jobs || 0),
      active: Number(row?.active || 0),
      ready: Number(row?.ready || 0),
      needsReview: Number(row?.needs_review || 0),
      reports: Number(row?.reports || 0),
      matches: Number(row?.matches || 0),
    },
    jobs: jobs.rows,
    matches: matches.rows,
    reviewCases,
    releases,
    metrics: metricRegistry,
  };
}
