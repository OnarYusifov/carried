import { z } from "zod";
import { metricRegistry } from "./metric-registry";
import { query, transaction } from "./db";
import { ApiError } from "./http";

interface ReportRow {
  id: string;
  match_id: string;
  schema_version: string;
  game_patch: string | null;
  quality_status: string;
  capabilities: Record<string, unknown>;
  report: Record<string, unknown>;
  generated_at: Date;
}

interface IdentityRow {
  subject: string;
  game_name: string | null;
  tag_line: string | null;
  opted_in: boolean;
  match_alias: string;
}

interface RosterIdentity {
  puuid: string;
  gameName: string;
  tagLine: string;
}

export async function publicReport(matchIdInput: string): Promise<Record<string, unknown>> {
  const matchId = z.string().uuid().parse(matchIdInput);
  const report = await reportRow(matchId);
  const [identities, releases, careerMatch] = await Promise.all([
    query<IdentityRow>(
      `SELECT subject, game_name, tag_line, opted_in, match_alias
       FROM replay_player_identities WHERE report_id = $1`,
      [report.id],
    ),
    publicDomains(),
    query<{ payload: unknown }>(
      "SELECT payload FROM career_match_payloads WHERE match_id = $1",
      [matchId],
    ),
  ]);
  return redactReport(report, identities.rows, releases, rosterFromCareerPayload(careerMatch.rows[0]?.payload));
}

export async function publicRound(matchIdInput: string, roundInput: string): Promise<Record<string, unknown>> {
  const matchId = z.string().uuid().parse(matchIdInput);
  const roundNumber = z.coerce.number().int().min(0).max(127).parse(roundInput);
  const report = await reportRow(matchId);
  const releases = await publicDomains();
  const definitionsById = new Map(metricRegistry.map((definition) => [definition.id, definition]));
  const [metrics, evidence] = await Promise.all([
    query<{
      metric_id: string; definition_version: string; scope: string; subject: string | null;
      team_id: string | null; status: string; value: number | null; numerator: number | null;
      denominator: number | null; sample_size: number; coverage: number; confidence: number | null;
      reason_code: string | null; reason: string | null; evidence_ids: string[];
    }>(
      `SELECT metric_id, definition_version, scope, subject, team_id, status, value,
              numerator, denominator, sample_size, coverage, confidence, reason_code,
              reason, evidence_ids
       FROM replay_metric_results
       WHERE report_id = $1 AND round_number = $2
       ORDER BY metric_id, subject NULLS LAST`,
      [report.id, roundNumber],
    ),
    query<{
      id: string; round_number: number; start_time_ms: number; end_time_ms: number;
      label: string; event_ids: string[];
    }>(
      `SELECT id, round_number, start_time_ms, end_time_ms, label, event_ids
       FROM replay_evidence WHERE report_id = $1 AND round_number = $2
       ORDER BY start_time_ms, id`,
      [report.id, roundNumber],
    ),
  ]);
  return {
    matchId,
    roundNumber,
    metrics: metrics.rows.filter((row) => {
      const definition = definitionsById.get(row.metric_id);
      return definition ? releases.has(definition.domain) : false;
    }),
    evidence: evidence.rows.map((row) => ({
      id: row.id,
      roundNumber: row.round_number,
      startTimeMs: row.start_time_ms,
      endTimeMs: row.end_time_ms,
      label: row.label,
      eventIds: row.event_ids,
    })),
  };
}

export async function publicEvidence(matchIdInput: string, evidenceId: string): Promise<Record<string, unknown>> {
  const matchId = z.string().uuid().parse(matchIdInput);
  if (!/^[A-Za-z0-9:._-]{1,180}$/.test(evidenceId)) {
    throw new ApiError(400, "Invalid evidence id.", "invalid_evidence_id");
  }
  const report = await reportRow(matchId);
  const result = await query<{
    id: string; round_number: number; start_time_ms: number; end_time_ms: number;
    label: string; event_ids: string[];
  }>(
    `SELECT id, round_number, start_time_ms, end_time_ms, label, event_ids
     FROM replay_evidence WHERE report_id = $1 AND id = $2`,
    [report.id, evidenceId],
  );
  const row = result.rows[0];
  if (!row) throw new ApiError(404, "Replay evidence not found.", "evidence_not_found");
  return {
    id: row.id,
    matchId,
    roundNumber: row.round_number,
    startTimeMs: row.start_time_ms,
    endTimeMs: row.end_time_ms,
    label: row.label,
    eventIds: row.event_ids,
  };
}

async function reportRow(matchId: string): Promise<ReportRow> {
  const result = await query<ReportRow>(
    `SELECT id, match_id, schema_version, game_patch, quality_status, capabilities, report, generated_at
     FROM replay_reports WHERE match_id = $1
     ORDER BY created_at DESC LIMIT 1`,
    [matchId],
  );
  const report = result.rows[0];
  if (!report) throw new ApiError(404, "Analyzed replay report not found.", "report_not_found");
  return report;
}

async function publicDomains(): Promise<Set<string>> {
  const result = await query<{ domain: string }>(
    "SELECT DISTINCT domain FROM replay_domain_releases WHERE state IN ('beta', 'approved')",
  );
  return new Set(result.rows.map((row) => row.domain));
}

function redactReport(
  reportRow: ReportRow,
  identities: IdentityRow[],
  releases: Set<string>,
  roster: Map<string, RosterIdentity>,
): Record<string, unknown> {
  const source = structuredClone(reportRow.report);
  const identityBySubject = new Map(identities.map((identity) => [identity.subject, identity]));
  const players = Array.isArray(source.players) ? source.players : [];
  const allowMatch = releases.has("match");

  const safePlayers = players.map((value, index) => {
    const player = value && typeof value === "object" ? value as Record<string, unknown> : {};
    const subject = typeof player.subject === "string" ? player.subject : "";
    const identity = identityBySubject.get(subject);
    const rosterIdentity = roster.get(subject.toLowerCase());
    const alias = identity?.match_alias || `Player ${index + 1}`;
    return {
      identity: rosterIdentity
        ? { status: "roster-verified", ...rosterIdentity }
        : identity?.opted_in && identity.game_name && identity.tag_line
          ? { status: "opted-in", gameName: identity.game_name, tagLine: identity.tag_line }
        : { status: "anonymous", alias },
      agentDisplayName: typeof player.agentDisplayName === "string" ? player.agentDisplayName : null,
      ...(allowMatch && player.summary && typeof player.summary === "object"
        ? { summary: safeObject(player.summary as Record<string, unknown>) }
        : {}),
      ...(player.metrics && typeof player.metrics === "object"
        ? { metrics: releasedMetrics(player.metrics as Record<string, unknown>, releases) }
        : {}),
      availability: safeObject(
        player.availability && typeof player.availability === "object"
          ? player.availability as Record<string, unknown>
          : {},
      ),
    };
  });

  return {
    schemaVersion: reportRow.schema_version,
    generatedAt: reportRow.generated_at.toISOString(),
    matchId: reportRow.match_id,
    gamePatch: reportRow.game_patch,
    quality: reportRow.quality_status,
    capabilities: reportRow.capabilities,
    releasedDomains: [...releases].sort(),
    match: allowMatch ? safeObject((source.match as Record<string, unknown>) || {}) : { id: reportRow.match_id },
    players: safePlayers,
    limitations: Array.isArray(source.limitations)
      ? source.limitations.filter((item): item is string => typeof item === "string")
      : [],
  };
}

function releasedMetrics(metrics: Record<string, unknown>, releases: Set<string>): Record<string, unknown> {
  const definitionsById = new Map(metricRegistry.map((definition) => [definition.id, definition]));
  return Object.fromEntries(Object.entries(metrics).flatMap(([metricId, value]) => {
    const definition = definitionsById.get(metricId);
    if (!definition || !releases.has(definition.domain)) return [];
    return [[metricId, value && typeof value === "object" ? safeObject(value as Record<string, unknown>) : value]];
  }));
}

function rosterFromCareerPayload(payload: unknown): Map<string, RosterIdentity> {
  const root = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  const playersValue = root.players && typeof root.players === "object"
    ? (root.players as Record<string, unknown>).all_players
    : null;
  const players = Array.isArray(playersValue) ? playersValue : Array.isArray(root.players) ? root.players : [];
  const result = new Map<string, RosterIdentity>();
  for (const value of players) {
    if (!value || typeof value !== "object") continue;
    const player = value as Record<string, unknown>;
    const puuid = stringValue(player.puuid).toLowerCase();
    const gameName = stringValue(player.name || (player.account as Record<string, unknown> | undefined)?.name);
    const tagLine = stringValue(player.tag || (player.account as Record<string, unknown> | undefined)?.tag);
    if (puuid && gameName && tagLine) result.set(puuid, { puuid, gameName, tagLine });
  }
  return result;
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function safeObject(value: Record<string, unknown>): Record<string, unknown> {
  const denied = new Set([
    "subject", "puuid", "gameName", "tagLine", "agentCodename", "developerName",
    "playerId", "playerState", "characterGuid", "actorNetGuid", "actorNetGuids",
  ]);
  return Object.fromEntries(Object.entries(value).filter(([key]) => !denied.has(key)));
}

export async function syncMetricDefinitions(): Promise<void> {
  await transaction(async (client) => {
    for (const definition of metricRegistry) {
      await client.query(
        `INSERT INTO replay_metric_definitions(
           metric_id, definition_version, registry_version, domain, unit,
           release_gate, aggregation, definition
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
         ON CONFLICT(metric_id, definition_version) DO UPDATE SET
           registry_version = EXCLUDED.registry_version,
           domain = EXCLUDED.domain,
           unit = EXCLUDED.unit,
           release_gate = EXCLUDED.release_gate,
           aggregation = EXCLUDED.aggregation,
           definition = EXCLUDED.definition`,
        [
          definition.id,
          definition.version,
          definition.registryVersion,
          definition.domain,
          definition.unit,
          definition.releaseGate,
          definition.aggregation,
          JSON.stringify(definition),
        ],
      );
    }
  });
}
