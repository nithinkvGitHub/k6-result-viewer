"use client";

import { useMemo } from "react";
import { Line, LineChart, ResponsiveContainer, XAxis, YAxis } from "recharts";
import type { CompareSessionPayload } from "@/lib/types";
import { formatClock, formatMs, formatNum } from "@/lib/format";
import { ChartPanel, LegendChips, type ChartTable } from "@/components/ChartPanel";
import { ChartGrid, SessionTooltip, makeTooltipContent, useChartPalette } from "./shared";

/**
 * Overlaid normalized time-series for the regression report: baseline vs
 * candidates aligned by elapsed seconds (T+0s, T+10s, ...) so runs executed
 * on different days overlay cleanly. One axis per chart; session identity
 * keeps its categorical slot across both charts (color follows entity).
 */
const SYNC_ID = "compare-timeline";
const HEIGHT = 240;

type MetricKey = "p95_rt_ms" | "http_reqs_rate";

interface MergedRow {
  t: number;
  [seriesKey: string]: number | null;
}

function seriesKey(i: number): string {
  return `s${i}`;
}

function mergeByElapsed(sessions: CompareSessionPayload[], metric: MetricKey): MergedRow[] {
  const bySession = sessions.map((s) => {
    const map = new Map<number, number>();
    for (const p of s.timeseries) map.set(p.elapsed_seconds, p[metric]);
    return map;
  });
  const tSet = new Set<number>();
  for (const map of bySession) for (const t of map.keys()) tSet.add(t);
  const ts = [...tSet].sort((a, b) => a - b);
  return ts.map((t) => {
    const row: MergedRow = { t };
    bySession.forEach((map, i) => {
      row[seriesKey(i)] = map.has(t) ? (map.get(t) as number) : null;
    });
    return row;
  });
}

function sessionLegendItems(sessions: CompareSessionPayload[], paletteSeries: string[]) {
  return sessions.map((s, i) => ({
    label: `${s.session.build_tag}${i === 0 ? " (baseline)" : ""}`,
    color: paletteSeries[i % paletteSeries.length],
  }));
}

function OverlayChart({
  title,
  subtitle,
  sessions,
  metric,
  unitFormatter,
  tickFormatter,
  loading,
}: {
  title: string;
  subtitle: string;
  sessions: CompareSessionPayload[];
  metric: MetricKey;
  unitFormatter: (v: number) => string;
  tickFormatter?: (v: number) => string;
  loading?: boolean;
}) {
  const palette = useChartPalette();
  const merged = useMemo(() => mergeByElapsed(sessions, metric), [sessions, metric]);

  const table: ChartTable = {
    columns: ["Elapsed", ...sessions.map((s) => s.session.build_tag)],
    rows: merged.map((row) => [
      formatClock(row.t),
      ...sessions.map((_, i) => {
        const v = row[seriesKey(i)];
        return v === null || v === undefined ? "—" : unitFormatter(v);
      }),
    ]),
  };

  return (
    <ChartPanel
      title={title}
      subtitle={subtitle}
      loading={loading}
      legend={<LegendChips items={sessionLegendItems(sessions, palette.series)} />}
      table={table}
      chart={
        <ResponsiveContainer width="100%" height={HEIGHT}>
          <LineChart data={merged} syncId={SYNC_ID} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <ChartGrid palette={palette} />
            <XAxis
              dataKey="t"
              type="number"
              domain={[0, "dataMax"]}
              tick={{ fontSize: 11, fill: palette.tick }}
              tickFormatter={(v: number) => formatClock(v)}
              axisLine={{ stroke: palette.axis }}
              tickLine={false}
              minTickGap={56}
              allowDataOverflow
            />
            <YAxis
              width={62}
              domain={[0, "auto"]}
              tick={{ fontSize: 11, fill: palette.tick }}
              tickFormatter={(v: number) => (tickFormatter ? tickFormatter(v) : unitFormatter(v))}
              axisLine={false}
              tickLine={false}
              allowDataOverflow
            />
            <SessionTooltip
              content={makeTooltipContent(
                (l) => `T+${formatClock(Number(l))}`,
                Object.fromEntries(
                  sessions.map((_, i) => [seriesKey(i), unitFormatter]),
                ),
              )}
            />
            {sessions.map((s, i) => (
              <Line
                key={s.session.id}
                type="linear"
                dataKey={seriesKey(i)}
                name={s.session.build_tag}
                stroke={palette.series[i % palette.series.length]}
                strokeWidth={i === 0 ? 2.5 : 2}
                strokeOpacity={i === 0 ? 1 : 0.9}
                dot={false}
                connectNulls={false}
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

export function OverlayP95Chart({
  sessions,
  loading,
}: {
  sessions: CompareSessionPayload[];
  loading?: boolean;
}) {
  return (
    <OverlayChart
      title="P95 Response Time — overlaid by elapsed time"
      subtitle="Aligned at T+0s so runs from different days compare directly"
      sessions={sessions}
      metric="p95_rt_ms"
      unitFormatter={(v) => formatMs(v)}
      tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}s` : `${Math.round(v)}`)}
      loading={loading}
    />
  );
}

export function OverlayThroughputChart({
  sessions,
  loading,
}: {
  sessions: CompareSessionPayload[];
  loading?: boolean;
}) {
  return (
    <OverlayChart
      title="Throughput — overlaid by elapsed time"
      subtitle="Hits/sec per session, aligned at T+0s"
      sessions={sessions}
      metric="http_reqs_rate"
      unitFormatter={(v) => formatNum(v, 0)}
      loading={loading}
    />
  );
}