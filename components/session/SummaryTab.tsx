"use client";

import type { TestSession, TimeseriesPoint } from "@/lib/types";
import { formatInt, formatMB, formatMs, formatNum, formatPct } from "@/lib/format";
import { KpiCard } from "@/components/ui";
import { SummaryCharts } from "@/components/charts/SummaryCharts";

/**
 * Tab 1 — Executive Summary & KPI Panels: summary cards plus the synchronized
 * time-series charts (load/latency correlation, throughput & errors).
 */
export function SummaryTab({
  session,
  points,
  loading,
}: {
  session: TestSession;
  points: TimeseriesPoint[];
  loading?: boolean;
}) {
  const errorTone =
    session.error_rate_pct >= 0.5 ? "critical" : session.error_rate_pct >= 0.1 ? "warning" : "default";
  const p95Tone = session.status === "SLA_BREACH" || session.status === "FAILED" ? "warning" : "default";

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
        <KpiCard label="Total Requests" value={formatInt(session.total_requests)} sub="http_reqs" />
        <KpiCard label="Peak Virtual Users" value={formatInt(session.peak_vus)} sub={`${session.load_generators} load generators`} />
        <KpiCard label="Avg Throughput" value={`${formatNum(session.throughput_rps)} /s`} sub="hits per second" />
        <KpiCard label="Avg Response Time" value={formatMs(session.avg_response_time_ms)} sub="mean of http_req_duration" />
        <KpiCard label="P95 Response Time" value={formatMs(session.p95_response_time_ms)} sub="95th percentile" tone={p95Tone} />
        <KpiCard label="P99 Response Time" value={formatMs(session.p99_response_time_ms)} sub="99th percentile" />
        <KpiCard
          label="HTTP Error Rate"
          value={formatPct(session.error_rate_pct)}
          sub="http_req_failed"
          tone={errorTone}
        />
        <KpiCard
          label="Network Bandwidth"
          value={`${formatMB(session.received_mb)} ↓`}
          sub={`${formatMB(session.sent_mb)} ↑ sent`}
        />
      </div>

      <SummaryCharts points={points} loading={loading} />
    </div>
  );
}