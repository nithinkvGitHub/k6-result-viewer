export type RunStatus = "passed" | "failed" | "warning";

export interface LatencyStats {
  min: number;
  med: number;
  avg: number;
  p90: number;
  p95: number;
  p99: number;
  max: number;
}

export interface TimingBreakdown {
  blocked: number;
  connecting: number;
  tls: number;
  waiting: number;
  receiving: number;
}

export interface RunSummaryMetrics {
  totalRequests: number;
  failedRequests: number;
  errorRate: number; // 0-100 percentage
  rps: number;
  peakVus: number;
  iterations: number;
  dataReceivedBytes: number;
  dataSentBytes: number;
  latency: LatencyStats;
  timings: TimingBreakdown;
  apdexScore: number; // 0-1
}

export interface TimeBucket {
  timestampMs: number;
  label: string;
  rps: number;
  vus: number;
  errorCount: number;
  p50: number;
  p90: number;
  p95: number;
  p99: number;
  status2xx: number;
  status4xx: number;
  status5xx: number;
}

export interface EndpointMetrics {
  id: string;
  method: string;
  name: string;
  url: string;
  requests: number;
  rps: number;
  errorRate: number; // 0-100
  latency: LatencyStats;
  timings: TimingBreakdown;
  statusCounts: Record<string, number>;
}

export interface ThresholdResult {
  id: string;
  metric: string;
  expression: string;
  actualValue: string;
  passed: boolean;
}

export interface CheckItem {
  id: string;
  name: string;
  passes: number;
  fails: number;
  passRate: number; // 0-100
}

export interface CheckGroup {
  id: string;
  name: string;
  checks: CheckItem[];
}

export interface AutomatedInsight {
  id: string;
  severity: "info" | "warning" | "critical";
  title: string;
  detail: string;
}

export interface TestRun {
  id: string;
  name: string;
  sourceFormat: "k6-summary" | "demo";
  createdAt: string;
  durationMs: number;
  status: RunStatus;
  summary: RunSummaryMetrics;
  timeSeries: TimeBucket[];
  endpoints: EndpointMetrics[];
  thresholds: ThresholdResult[];
  checks: CheckGroup[];
  insights: AutomatedInsight[];
  rawJson?: unknown;
}
