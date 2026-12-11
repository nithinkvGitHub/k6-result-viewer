"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { TimeBucket } from "@/lib/visualizer/types";

interface OverviewChartsProps {
  data: TimeBucket[];
}

const TOOLTIP_STYLE = {
  backgroundColor: "var(--panel)",
  borderColor: "var(--hairline)",
  borderRadius: "8px",
  fontSize: "12px",
  color: "var(--ink)",
};

export function OverviewCharts({ data }: OverviewChartsProps) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* Latency Percentiles + VU Overlay */}
      <div className="panel p-4 lg:col-span-2">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-ink">Response Time Percentiles &amp; Active VUs</h3>
            <p className="text-xs text-ink2">Synchronized crosshair across all charts (ms vs. virtual users)</p>
          </div>
          <span className="font-mono text-[11px] text-ink3">P50 · P90 · P95 · P99</span>
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} syncId="k6-viz-sync" margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="var(--grid)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: "var(--ink-3)", fontSize: 11 }} stroke="var(--axis)" />
              <YAxis yAxisId="ms" tick={{ fill: "var(--ink-3)", fontSize: 11 }} stroke="var(--axis)" unit="ms" width={54} />
              <YAxis yAxisId="vus" orientation="right" tick={{ fill: "var(--ink-3)", fontSize: 11 }} stroke="var(--axis)" unit=" VU" width={54} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Area yAxisId="vus" type="monotone" dataKey="vus" name="VUs" fill="#a855f7" fillOpacity={0.12} stroke="#a855f7" strokeDasharray="4 4" strokeWidth={1.5} />
              <Line yAxisId="ms" type="monotone" dataKey="p50" name="P50" stroke="#38bdf8" dot={false} strokeWidth={1.75} />
              <Line yAxisId="ms" type="monotone" dataKey="p90" name="P90" stroke="#818cf8" dot={false} strokeWidth={1.75} />
              <Line yAxisId="ms" type="monotone" dataKey="p95" name="P95" stroke="#f59e0b" dot={false} strokeWidth={2} />
              <Line yAxisId="ms" type="monotone" dataKey="p99" name="P99" stroke="#f43f5e" dot={false} strokeWidth={2} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Throughput (RPS) & Error Spikes */}
      <div className="panel p-4">
        <div className="mb-3">
          <h3 className="text-sm font-semibold text-ink">Throughput (RPS) vs. Errors</h3>
          <p className="text-xs text-ink2">Requests per second correlated with failure counts</p>
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} syncId="k6-viz-sync" margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="var(--grid)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: "var(--ink-3)", fontSize: 11 }} stroke="var(--axis)" />
              <YAxis yAxisId="rps" tick={{ fill: "var(--ink-3)", fontSize: 11 }} stroke="var(--axis)" width={48} />
              <YAxis yAxisId="err" orientation="right" tick={{ fill: "var(--ink-3)", fontSize: 11 }} stroke="var(--axis)" width={40} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Area yAxisId="rps" type="monotone" dataKey="rps" name="RPS" fill="#10b981" fillOpacity={0.18} stroke="#10b981" strokeWidth={2} />
              <Line yAxisId="err" type="monotone" dataKey="errorCount" name="Errors" stroke="#ef4444" dot={false} strokeWidth={2} />
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* HTTP Status Codes Stacked Area */}
      <div className="panel p-4">
        <div className="mb-3">
          <h3 className="text-sm font-semibold text-ink">HTTP Status Distribution</h3>
          <p className="text-xs text-ink2">2xx vs. 4xx vs. 5xx responses over time</p>
        </div>
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data} syncId="k6-viz-sync" margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="var(--grid)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: "var(--ink-3)", fontSize: 11 }} stroke="var(--axis)" />
              <YAxis tick={{ fill: "var(--ink-3)", fontSize: 11 }} stroke="var(--axis)" width={48} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: "11px" }} />
              <Area type="monotone" stackId="1" dataKey="status2xx" name="2xx" fill="#10b981" fillOpacity={0.35} stroke="#10b981" />
              <Area type="monotone" stackId="1" dataKey="status4xx" name="4xx" fill="#f59e0b" fillOpacity={0.5} stroke="#f59e0b" />
              <Area type="monotone" stackId="1" dataKey="status5xx" name="5xx" fill="#ef4444" fillOpacity={0.65} stroke="#ef4444" />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
