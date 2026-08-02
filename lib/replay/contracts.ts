export const replayContractVersion = "carried.replay.v1" as const;
export const metricRegistryVersion = "carried.metrics.v1" as const;

export const replayJobStates = [
  "uploading",
  "validating",
  "queued",
  "parsing",
  "normalizing",
  "analyzing",
  "reconciling",
  "ingested",
  "ready",
  "quarantined",
  "unsupported",
  "failed",
  "expired",
] as const;

export type ReplayJobState = (typeof replayJobStates)[number];
export type ReplayJobPriority = "fresh" | "reprocess" | "backfill";
export type MetricStatus = "exact" | "derived" | "estimated" | "proxy" | "unavailable";
export type CapabilityStatus = "complete" | "partial" | "unavailable" | "unsupported";
export type MetricDomain =
  | "match"
  | "combat"
  | "aim"
  | "movement"
  | "duels"
  | "round-impact"
  | "economy"
  | "abilities"
  | "spatial"
  | "coaching";

export interface ReplayCapability {
  status: CapabilityStatus;
  coverage: number;
  reasonCode?: string;
  reason?: string;
}

export interface ReplaySource {
  sha256: string;
  sizeBytes: number;
  replayBuild: string | null;
  gamePatch: string | null;
  parserCommit: string;
  parserVersion: string | null;
  parserExportSchema: number | null;
  matchId: string | null;
  durationMs: number | null;
}

export interface FactEnvelope<T> {
  id: string;
  schemaVersion: typeof replayContractVersion;
  matchId: string;
  roundNumber: number | null;
  timeMs: number | null;
  subject: string | null;
  teamId: string | null;
  sourceEventIds: string[];
  parserBuild: string;
  gamePatch: string | null;
  coverage: number;
  value: T;
}

export interface OpportunityRow<T> extends FactEnvelope<T> {
  opportunityType: string;
  eligible: boolean;
  exclusionCode: string | null;
}

export interface MetricDefinition {
  id: string;
  version: string;
  registryVersion: typeof metricRegistryVersion;
  domain: MetricDomain;
  unit: "count" | "ratio" | "percent" | "milliseconds" | "degrees" | "credits" | "seconds" | "probability";
  releaseGate: "facts" | "spatial" | "abilities" | "visibility" | "wpa";
  aggregation: "sum" | "weighted-ratio" | "per-round" | "merge-distribution" | "never";
  definition: string;
  eligibility: string;
  exclusions: string[];
  dependencies: string[];
}

export interface MetricResult {
  metricId: string;
  definitionVersion: string;
  scope: "match.player" | "match.team" | "match";
  status: MetricStatus;
  value: number | null;
  unit: MetricDefinition["unit"];
  numerator: number | null;
  denominator: number | null;
  sampleSize: number;
  coverage: number;
  confidence: number | null;
  reasonCode: string | null;
  reason: string | null;
  evidenceIds: string[];
}

export interface EvidenceRef {
  id: string;
  matchId: string;
  roundNumber: number;
  startTimeMs: number;
  endTimeMs: number;
  eventIds: string[];
  label: string;
}

export interface ReplayJobDto {
  id: string;
  state: ReplayJobState;
  priority: ReplayJobPriority;
  originalFilename: string;
  sizeBytes: number;
  progress: number;
  stage: string | null;
  matchId: string | null;
  expectedMatchId: string | null;
  routingStatus: "pending" | "matched" | "redirected" | "organized" | "unassigned";
  errorCode: string | null;
  error: string | null;
  playerClaim: {
    puuid: string;
    riot: string;
    region: string | null;
    status: "pending" | "verified" | "rejected";
  } | null;
  createdAt: string;
  updatedAt: string;
}

export type ContributionSource = "exact-match" | "bulk";

export type ReplayPrincipal =
  | { kind: "user"; id: string }
  | { kind: "contributor"; id: string };

export interface ReplayBatchDto {
  id: string;
  files: number;
  ingested: number;
  ready: number;
  failed: number;
  active: number;
  createdAt: string;
}
