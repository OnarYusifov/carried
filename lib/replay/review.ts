import { z } from "zod";
import { query } from "./db";
import { ApiError } from "./http";

const domains = ["match", "combat", "aim", "movement", "duels", "round-impact", "economy", "abilities", "spatial", "coaching"] as const;

export async function listReviewCases(): Promise<unknown[]> {
  const result = await query(
    `SELECT id, report_id, job_id, metric_id, category, severity, state, summary,
            details, resolution, created_at, resolved_at
     FROM replay_review_cases
     ORDER BY CASE severity WHEN 'release-blocking' THEN 0 WHEN 'warning' THEN 1 ELSE 2 END,
              created_at DESC
     LIMIT 500`,
  );
  return result.rows;
}

export async function resolveReviewCase(
  caseIdInput: string,
  reviewerId: string,
  input: unknown,
): Promise<void> {
  const caseId = z.string().uuid().parse(caseIdInput);
  const payload = z.object({
    state: z.enum(["in-review", "resolved", "rejected"]),
    resolution: z.string().trim().min(3).max(4_000),
  }).parse(input);
  const result = await query(
    `UPDATE replay_review_cases
     SET state = $1, resolution = $2, resolved_by = $3,
         resolved_at = CASE WHEN $1 IN ('resolved', 'rejected') THEN now() ELSE NULL END
     WHERE id = $4`,
    [payload.state, payload.resolution, reviewerId, caseId],
  );
  if (!result.rowCount) throw new ApiError(404, "Review case not found.", "review_case_not_found");
}

export async function setDomainRelease(input: unknown, approverId: string): Promise<void> {
  const payload = z.object({
    domain: z.enum(domains),
    releaseVersion: z.string().trim().regex(/^\d+\.\d+\.\d+$/),
    state: z.enum(["beta", "staging", "approved", "disabled"]),
    automatedGateReport: z.record(z.string(), z.unknown()).default({}),
  }).parse(input);
  if (payload.state === "approved") {
    const blockers = await query<{ count: string }>(
      `SELECT count(*)::text AS count FROM replay_review_cases
       WHERE state IN ('open', 'in-review') AND severity = 'release-blocking'
         AND (metric_id IS NULL OR metric_id IN (
           SELECT metric_id FROM replay_metric_definitions WHERE domain = $1
         ))`,
      [payload.domain],
    );
    if (Number(blockers.rows[0]?.count || 0) > 0) {
      throw new ApiError(409, "Release-blocking review cases must be resolved first.", "release_blocked");
    }
  }
  await query(
    `INSERT INTO replay_domain_releases(
       domain, release_version, state, automated_gate_report, approved_by, approved_at
     ) VALUES ($1,$2,$3,$4,$5,CASE WHEN $3 = 'approved' THEN now() ELSE NULL END)
     ON CONFLICT(domain, release_version) DO UPDATE SET
       state = EXCLUDED.state,
       automated_gate_report = EXCLUDED.automated_gate_report,
       approved_by = EXCLUDED.approved_by,
       approved_at = EXCLUDED.approved_at`,
    [payload.domain, payload.releaseVersion, payload.state, JSON.stringify(payload.automatedGateReport), approverId],
  );
}

export async function listDomainReleases(): Promise<unknown[]> {
  const result = await query(
    `SELECT domain, release_version, state, automated_gate_report, approved_by, approved_at, created_at
     FROM replay_domain_releases ORDER BY domain, created_at DESC`,
  );
  return result.rows;
}
