/** Shared TypeScript interfaces for the portal (API contracts + DB rows). */

export type SessionStatus = "PASSED" | "SLA_BREACH" | "FAILED";
export type SlaVerdict = "PASS" | "BREACH";
export type TransactionKind = "GROUP" | "ENDPOINT";

export interface Workspace {
  id: number;
  name: string;
  slug: string;
  description: string;
  created_at: string;
}

export interface TestSuite {
  id: number;
  workspace_id: number;
  name: string;
  script_path: string;
  script_version: string;
  description: string;
  created_at: string;
  /** Enrichment (suites list endpoint) */
  workspace_name?: string;
  session_count?: number;
  latest_session_at?: string | null;
}

export interface TestSession {
  id: number;
  suite_id: number;
  build_tag: string;
  status: SessionStatus;
  sla_verdict: string;
  environment: string;
  target_host: string;
  script_version: string;
  load_generators: number;
  started_at: string;
  duration_seconds: number;
  peak_vus: number;
  total_requests: number;
  throughput_rps: number;
  avg_response_time_ms: number;
  p90_response_time_ms: number;
  p95_response_time_ms: number;
  p99_response_time_ms: number;
  error_rate_pct: number;
  received_mb: number;
  sent_mb: number;
  created_at: string;
  /** Enrichment (sessions list / detail endpoints) */
  suite_name?: string;
  workspace_id?: number;
  workspace_name?: string;
}

export interface TimeseriesPoint {
  elapsed_seconds: number;
  bucket_seconds: number;
  vus: number;
  http_reqs_rate: number;
  failed_rate: number;
  avg_rt_ms: number;
  p90_rt_ms: number;
  p95_rt_ms: number;
  p99_rt_ms: number;
  status_2xx: number;
  status_4xx: number;
  status_5xx: number;
  received_mbps: number;
  sent_mbps: number;
}

export interface TransactionTrendPoint {
  t: number;
  avg: number;
  p95: number;
}

export interface SessionTransaction {
  id: number;
  session_id: number;
  kind: TransactionKind;
  name: string;
  method: string | null;
  url: string | null;
  pass_count: number;
  fail_count: number;
  min_ms: number;
  avg_ms: number;
  median_ms: number;
  p90_ms: number;
  p95_ms: number;
  p99_ms: number;
  max_ms: number;
  stddev_ms: number;
  error_pct: number;
  trend: TransactionTrendPoint[];
}

export interface SessionSla {
  id: number;
  session_id: number;
  metric: string;
  operator: string;
  target_value: number;
  target_unit: string;
  actual_value: number;
  margin_pct: number;
  verdict: SlaVerdict;
}

export interface SessionCheck {
  id: number;
  session_id: number;
  check_name: string;
  pass_count: number;
  fail_count: number;
  pass_rate_pct: number;
}

export interface SessionError {
  id: number;
  session_id: number;
  http_status: number | null;
  endpoint: string;
  error_message: string;
  first_occurrence: string;
  last_occurrence: string;
  frequency: number;
}

// ---------------------------------------------------------------------------
// API response envelopes
// ---------------------------------------------------------------------------

export interface WorkspacesResponse {
  workspaces: Workspace[];
}

export interface SuitesResponse {
  suites: TestSuite[];
}

export interface SessionsResponse {
  sessions: TestSession[];
}

export interface SessionDetailResponse {
  session: TestSession;
}

export interface TimeseriesResponse {
  points: TimeseriesPoint[];
}

export interface TransactionsResponse {
  transactions: SessionTransaction[];
}

export interface SlaResponse {
  slas: SessionSla[];
  checks: SessionCheck[];
}

export interface ErrorsResponse {
  errors: SessionError[];
}

export interface CompareSessionPayload {
  session: TestSession;
  timeseries: TimeseriesPoint[];
  transactions: SessionTransaction[];
}

export interface CompareResponse {
  baseline_id: number;
  sessions: CompareSessionPayload[];
}

export interface ApiErrorResponse {
  error: string;
}