"use client";

import { Line, LineChart, ResponsiveContainer, XAxis, YAxis } from "recharts";
import type { TransactionTrendPoint } from "@/lib/types";
import { formatClock, formatMs } from "@/lib/format";
import { LegendChips } from "@/components/ChartPanel";
import { ChartGrid, SessionTooltip, makeTooltipContent, useChartPalette } from "./shared";

/**
 * Inline mini-chart for an expanded transaction row: this transaction's
 * response-time trend (Avg + P95) over the session's elapsed time.
 * Slots 1-2 (blue/orange) — same entities keep the same hues as the summary
 * latency chart where applicable.
 */
export function TransactionTrendChart({ trend }: { trend: TransactionTrendPoint[] }) {
  const palette = useChartPalette();
  const avgColor = palette.series[0];
  const p95Color = palette.series[1];

  if (!trend || trend.length === 0) {
    return <div className="py-4 text-center text-xs text-ink2">No trend data for this transaction.</div>;
  }

  return (
    <div>
      <div className="mb-1 px-1">
        <LegendChips
          items={[
            { label: "Avg (ms)", color: avgColor },
            { label: "P95 (ms)", color: p95Color },
          ]}
        />
      </div>
      <ResponsiveContainer width="100%" height={120}>
        <LineChart data={trend} margin={{ top: 4, right: 12, bottom: 0, left: 0 }}>
          <ChartGrid palette={palette} />
          <XAxis
            dataKey="t"
            type="number"
            domain={[0, "dataMax"]}
            tick={{ fontSize: 10, fill: palette.tick }}
            tickFormatter={(v: number) => formatClock(v)}
            axisLine={{ stroke: palette.axis }}
            tickLine={false}
            minTickGap={48}
            allowDataOverflow
          />
          <YAxis
            width={54}
            domain={[0, "auto"]}
            tick={{ fontSize: 10, fill: palette.tick }}
            tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}s` : `${Math.round(v)}`)}
            axisLine={false}
            tickLine={false}
            allowDataOverflow
          />
          <SessionTooltip
            content={makeTooltipContent(
              (l) => `T+${formatClock(Number(l))}`,
              { avg: (v) => formatMs(v), p95: (v) => formatMs(v) },
            )}
          />
          <Line
            type="linear"
            dataKey="avg"
            name="Avg"
            stroke={avgColor}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, strokeWidth: 2, stroke: palette.surface }}
            isAnimationActive={false}
          />
          <Line
            type="linear"
            dataKey="p95"
            name="P95"
            stroke={p95Color}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, strokeWidth: 2, stroke: palette.surface }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}