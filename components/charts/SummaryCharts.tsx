"use client";

import {
  Area,
  AreaChart,
  Brush,
  Line,
  LineChart,
  ResponsiveContainer,
} from "recharts";
import type { TimeseriesPoint } from "@/lib/types";
import { formatClock, formatInt, formatMs, formatNum } from "@/lib/format";
import { ChartPanel, LegendChips, type ChartTable } from "@/components/ChartPanel";
import {
  ChartGrid,
  SessionTooltip,
  TimeAxis,
  ValueAxis,
  makeTooltipContent,
  useChartPalette,
} from "./shared";

/**
 * Tab 1 charts. Per the dataviz one-axis rule, VUs and latency live in two
 * stacked small-multiples sharing one time axis, and throughput/errors in a
 * second stack — all synchronized through a single `syncId`, so the crosshair
 * and the brush zoom (on the Virtual Users chart) move every panel together.
 */
const SYNC_ID = "session-timeline";

const HEIGHT = 170;

function msTick(v: number): string {
  return v >= 1000 ? `${(v / 1000).toFixed(1)}s` : `${Math.round(v)}`;
}

// ---------------------------------------------------------------------------
// 1a. Virtual Users (area) + brush zoom control
// ---------------------------------------------------------------------------
export function LoadChart({ points, loading }: { points: TimeseriesPoint[]; loading?: boolean }) {
  const palette = useChartPalette();
  const vu = palette.series[0];
  const table: ChartTable = {
    columns: ["Elapsed", "Virtual Users"],
    rows: points.map((p) => [formatClock(p.elapsed_seconds), formatNum(p.vus, 0)]),
  };
  return (
    <ChartPanel
      title="Virtual Users"
      subtitle="Load profile over elapsed test time — drag the brush to zoom every panel"
      loading={loading}
      legend={<LegendChips items={[{ label: "Virtual Users", color: vu, kind: "area" }]} />}
      table={table}
      chart={
        <ResponsiveContainer width="100%" height={HEIGHT}>
          <AreaChart data={points} syncId={SYNC_ID} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <ChartGrid palette={palette} />
            <TimeAxis palette={palette} hideLabels />
            <ValueAxis palette={palette} unit={(v) => formatNum(v, 0)} />
            <SessionTooltip
              content={makeTooltipContent((l) => `T+${formatClock(Number(l))}`, {
                vus: (v) => formatNum(v, 0),
              })}
            />
            <Area
              type="linear"
              dataKey="vus"
              name="Virtual Users"
              stroke={vu}
              strokeWidth={2}
              fill={vu}
              fillOpacity={0.16}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 2, stroke: palette.surface }}
              isAnimationActive={false}
            />
            <Brush
              dataKey="elapsed_seconds"
              height={26}
              travellerWidth={8}
              stroke={palette.axis}
              fill={palette.surface}
              tickFormatter={(v) => formatClock(Number(v))}
            />
          </AreaChart>
        </ResponsiveContainer>
      }
    />
  );
}

// ---------------------------------------------------------------------------
// 1b. Response time percentiles (lines)
// ---------------------------------------------------------------------------
const LATENCY_SERIES = [
  { key: "avg_rt_ms", name: "Avg", slot: 1 },
  { key: "p90_rt_ms", name: "P90", slot: 2 },
  { key: "p95_rt_ms", name: "P95", slot: 3 },
  { key: "p99_rt_ms", name: "P99", slot: 4 },
] as const;

export function LatencyChart({ points, loading }: { points: TimeseriesPoint[]; loading?: boolean }) {
  const palette = useChartPalette();
  const table: ChartTable = {
    columns: ["Elapsed", "Avg (ms)", "P90 (ms)", "P95 (ms)", "P99 (ms)"],
    rows: points.map((p) => [
      formatClock(p.elapsed_seconds),
      formatNum(p.avg_rt_ms),
      formatNum(p.p90_rt_ms),
      formatNum(p.p95_rt_ms),
      formatNum(p.p99_rt_ms),
    ]),
  };
  return (
    <ChartPanel
      title="Response Time Percentiles"
      subtitle="Avg / P90 / P95 / P99 in milliseconds — aligned with the load profile above"
      loading={loading}
      legend={
        <LegendChips
          items={LATENCY_SERIES.map((s) => ({ label: s.name, color: palette.series[s.slot] }))}
        />
      }
      table={table}
      chart={
        <ResponsiveContainer width="100%" height={HEIGHT}>
          <LineChart data={points} syncId={SYNC_ID} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <ChartGrid palette={palette} />
            <TimeAxis palette={palette} />
            <ValueAxis palette={palette} unit={msTick} />
            <SessionTooltip
              content={makeTooltipContent(
                (l) => `T+${formatClock(Number(l))}`,
                Object.fromEntries(LATENCY_SERIES.map((s) => [s.key, (v: number) => formatMs(v)])),
              )}
            />
            {LATENCY_SERIES.map((s) => (
              <Line
                key={s.key}
                type="linear"
                dataKey={s.key}
                name={s.name}
                stroke={palette.series[s.slot]}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: palette.surface }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      }
    />
  );
}

// ---------------------------------------------------------------------------
// 2a. Throughput — hits/sec
// ---------------------------------------------------------------------------
export function ThroughputChart({ points, loading }: { points: TimeseriesPoint[]; loading?: boolean }) {
  const palette = useChartPalette();
  const hits = palette.series[0];
  const table: ChartTable = {
    columns: ["Elapsed", "Hits/s"],
    rows: points.map((p) => [formatClock(p.elapsed_seconds), formatNum(p.http_reqs_rate)]),
  };
  return (
    <ChartPanel
      title="Throughput"
      subtitle="HTTP requests per second (http_reqs)"
      loading={loading}
      legend={<LegendChips items={[{ label: "Hits/s", color: hits, kind: "area" }]} />}
      table={table}
      chart={
        <ResponsiveContainer width="100%" height={140}>
          <AreaChart data={points} syncId={SYNC_ID} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <ChartGrid palette={palette} />
            <TimeAxis palette={palette} hideLabels />
            <ValueAxis palette={palette} unit={(v) => formatNum(v, 0)} />
            <SessionTooltip
              content={makeTooltipContent((l) => `T+${formatClock(Number(l))}`, {
                http_reqs_rate: (v) => `${formatNum(v)} /s`,
              })}
            />
            <Area
              type="linear"
              dataKey="http_reqs_rate"
              name="Hits/s"
              stroke={hits}
              strokeWidth={2}
              fill={hits}
              fillOpacity={0.16}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 2, stroke: palette.surface }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      }
    />
  );
}

// ---------------------------------------------------------------------------
// 2b. Failed requests/sec
// ---------------------------------------------------------------------------
export function FailedChart({ points, loading }: { points: TimeseriesPoint[]; loading?: boolean }) {
  const palette = useChartPalette();
  const failed = palette.critical;
  const table: ChartTable = {
    columns: ["Elapsed", "Failed/s", "2xx", "4xx", "5xx"],
    rows: points.map((p) => [
      formatClock(p.elapsed_seconds),
      formatNum(p.failed_rate, 2),
      formatInt(p.status_2xx),
      formatInt(p.status_4xx),
      formatInt(p.status_5xx),
    ]),
  };
  return (
    <ChartPanel
      title="Failed Requests"
      subtitle="Failed requests per second (http_req_failed)"
      loading={loading}
      legend={<LegendChips items={[{ label: "Failed/s", color: failed, kind: "area" }]} />}
      table={table}
      chart={
        <ResponsiveContainer width="100%" height={140}>
          <AreaChart data={points} syncId={SYNC_ID} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <ChartGrid palette={palette} />
            <TimeAxis palette={palette} hideLabels />
            <ValueAxis palette={palette} unit={(v) => formatNum(v, v < 10 ? 1 : 0)} />
            <SessionTooltip
              content={makeTooltipContent((l) => `T+${formatClock(Number(l))}`, {
                failed_rate: (v) => `${formatNum(v, 2)} /s`,
              })}
            />
            <Area
              type="linear"
              dataKey="failed_rate"
              name="Failed/s"
              stroke={failed}
              strokeWidth={2}
              fill={failed}
              fillOpacity={0.16}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 2, stroke: palette.surface }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      }
    />
  );
}

// ---------------------------------------------------------------------------
// 2c. HTTP status code distribution (2xx / 4xx / 5xx) — status colors carry
// meaning here and are always labeled via legend + tooltip.
// ---------------------------------------------------------------------------
const STATUS_SERIES = [
  { key: "status_2xx", name: "2xx", colorRole: "good" as const },
  { key: "status_4xx", name: "4xx", colorRole: "warning" as const },
  { key: "status_5xx", name: "5xx", colorRole: "critical" as const },
] as const;

export function StatusCodesChart({ points, loading }: { points: TimeseriesPoint[]; loading?: boolean }) {
  const palette = useChartPalette();
  const table: ChartTable = {
    columns: ["Elapsed", "2xx", "4xx", "5xx"],
    rows: points.map((p) => [
      formatClock(p.elapsed_seconds),
      formatInt(p.status_2xx),
      formatInt(p.status_4xx),
      formatInt(p.status_5xx),
    ]),
  };
  return (
    <ChartPanel
      title="HTTP Status Codes"
      subtitle="Response counts per bucket by status class"
      loading={loading}
      legend={
        <LegendChips
          items={STATUS_SERIES.map((s) => ({ label: s.name, color: palette[s.colorRole] }))}
        />
      }
      table={table}
      chart={
        <ResponsiveContainer width="100%" height={150}>
          <LineChart data={points} syncId={SYNC_ID} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <ChartGrid palette={palette} />
            <TimeAxis palette={palette} />
            <ValueAxis palette={palette} unit={(v) => formatInt(v)} />
            <SessionTooltip
              content={makeTooltipContent(
                (l) => `T+${formatClock(Number(l))}`,
                Object.fromEntries(STATUS_SERIES.map((s) => [s.key, (v: number) => formatInt(v)])),
              )}
            />
            {STATUS_SERIES.map((s) => (
              <Line
                key={s.key}
                type="linear"
                dataKey={s.key}
                name={s.name}
                stroke={palette[s.colorRole]}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: palette.surface }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      }
    />
  );
}

// ---------------------------------------------------------------------------
// Section wrapper: two columns — Load & Latency Correlation | Throughput & Errors
// ---------------------------------------------------------------------------
export function SummaryCharts({
  points,
  loading = false,
}: {
  points: TimeseriesPoint[];
  loading?: boolean;
}) {
  return (
    <div className="grid items-start gap-3 xl:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-3">
        <h3 className="text-[11px] font-semibold tracking-wider text-ink2 uppercase">
          Load &amp; Latency Correlation
        </h3>
        <LoadChart points={points} loading={loading} />
        <LatencyChart points={points} loading={loading} />
      </div>
      <div className="flex min-w-0 flex-col gap-3">
        <h3 className="text-[11px] font-semibold tracking-wider text-ink2 uppercase">
          Throughput &amp; Errors
        </h3>
        <ThroughputChart points={points} loading={loading} />
        <FailedChart points={points} loading={loading} />
        <StatusCodesChart points={points} loading={loading} />
      </div>
    </div>
  );
}