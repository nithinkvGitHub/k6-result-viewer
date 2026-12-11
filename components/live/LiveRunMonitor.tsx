"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
import type { LiveTickPayload } from "@/app/api/live/stream/route";

type ProfileKey = "peak" | "stress" | "soak";
type StreamState = "live" | "paused" | "stopped";

const MAX_WINDOW = 60;

const TOOLTIP_STYLE = {
  backgroundColor: "var(--panel)",
  borderColor: "var(--hairline)",
  borderRadius: "8px",
  fontSize: "12px",
  color: "var(--ink)",
};

export function LiveRunMonitor() {
  const [profile, setProfile] = useState<ProfileKey>("peak");
  const [streamState, setStreamState] = useState<StreamState>("live");
  const [ticks, setTicks] = useState<LiveTickPayload[]>([]);
  const [logs, setLogs] = useState<NonNullable<LiveTickPayload["log"]>[]>([]);
  const esRef = useRef<EventSource | null>(null);
  const pausedRef = useRef(false);

  const stopStream = useCallback(() => {
    if (esRef.current) {
      esRef.current.close();
      esRef.current = null;
    }
  }, []);

  const connectStream = useCallback(
    (prof: ProfileKey) => {
      stopStream();
      const es = new EventSource(`/api/live/stream?profile=${prof}`);
      esRef.current = es;
      es.onmessage = (event) => {
        if (pausedRef.current) return;
        try {
          const data = JSON.parse(event.data) as LiveTickPayload;
          setTicks((prev) => [...prev.slice(-(MAX_WINDOW - 1)), data]);
          if (data.log) {
            setLogs((prev) => [data.log!, ...prev].slice(0, 40));
          }
        } catch {
          // ignore malformed frames
        }
      };
    },
    [stopStream],
  );

  useEffect(() => {
    pausedRef.current = streamState === "paused";
  }, [streamState]);

  useEffect(() => {
    if (streamState === "live") {
      if (!esRef.current) connectStream(profile);
    } else if (streamState === "stopped") {
      stopStream();
    }
    return () => {
      if (streamState === "stopped") stopStream();
    };
  }, [streamState, profile, connectStream, stopStream]);

  useEffect(() => {
    return () => stopStream();
  }, [stopStream]);

  const handleProfileChange = (next: ProfileKey) => {
    setProfile(next);
    setTicks([]);
    setLogs([]);
    setStreamState("live");
    connectStream(next);
  };

  const handleReset = () => {
    setTicks([]);
    setLogs([]);
    setStreamState("live");
    connectStream(profile);
  };

  const latest = ticks[ticks.length - 1] ?? null;

  return (
    <div className="w-full space-y-4 px-4 py-4 sm:px-6">
      {/* Live Run Control Header */}
      <div className="panel flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold ${
              streamState === "live"
                ? "border-good/30 bg-good/15 text-goodtext"
                : streamState === "paused"
                  ? "border-warning/30 bg-warning/15 text-warningtext"
                  : "border-hairline bg-panel2 text-ink2"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                streamState === "live"
                  ? "animate-pulse bg-good"
                  : streamState === "paused"
                    ? "bg-warning"
                    : "bg-ink3"
              }`}
            />
            {streamState.toUpperCase()}
          </span>

          <div>
            <h1 className="text-sm font-semibold text-ink">
              Live Load Test Execution Monitor
            </h1>
            <p className="text-xs text-ink2">
              Stage:{" "}
              <span className="font-mono font-medium text-ink">
                {latest?.stage ?? "Connecting…"}
              </span>
              {" · "}
              Elapsed:{" "}
              <span className="num font-mono text-ink">{latest?.label ?? "00:00"}</span>
              {" · "}
              Window: <span className="font-mono text-ink">Last 60s (1s SSE)</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="segmented">
            {(
              [
                ["peak", "Peak (250 VU)"],
                ["stress", "Stress (500 VU)"],
                ["soak", "Soak (100 VU)"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={profile === key}
                onClick={() => handleProfileChange(key)}
              >
                {label}
              </button>
            ))}
          </div>

          {streamState === "live" ? (
            <button type="button" onClick={() => setStreamState("paused")} className="btn btn-sm">
              Pause
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStreamState("live")}
              className="btn btn-sm btn-primary"
            >
              Resume
            </button>
          )}
          <button
            type="button"
            onClick={() => setStreamState("stopped")}
            disabled={streamState === "stopped"}
            className="btn btn-sm"
          >
            Stop
          </button>
          <button type="button" onClick={handleReset} className="btn btn-sm">
            Restart
          </button>
        </div>
      </div>

      {/* Live KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        {[
          {
            label: "Active VUs",
            value: latest ? `${latest.vus}` : "—",
            sub: latest ? `Target ${latest.targetVus} VUs` : "Waiting for stream",
            tone: "text-ink",
          },
          {
            label: "Live Throughput",
            value: latest ? `${latest.rps.toFixed(1)}/s` : "—",
            sub: latest ? `${latest.totalRequests.toLocaleString()} total reqs` : "—",
            tone: "text-goodtext",
          },
          {
            label: "Live P95 Latency",
            value: latest ? `${latest.p95.toFixed(0)} ms` : "—",
            sub: latest ? `P50 ${latest.p50.toFixed(0)}ms · P90 ${latest.p90.toFixed(0)}ms` : "—",
            tone: latest && latest.p95 > 500 ? "text-warningtext" : "text-ink",
          },
          {
            label: "Live P99 Latency",
            value: latest ? `${latest.p99.toFixed(0)} ms` : "—",
            sub: "Tail latency (1s bucket)",
            tone: latest && latest.p99 > 850 ? "text-criticaltext" : "text-ink",
          },
          {
            label: "Error Rate",
            value: latest ? `${latest.errorRate.toFixed(2)}%` : "—",
            sub: latest ? `${latest.totalErrors.toLocaleString()} failed` : "—",
            tone:
              latest && latest.errorRate >= 2
                ? "text-criticaltext"
                : latest && latest.errorRate >= 0.5
                  ? "text-warningtext"
                  : "text-goodtext",
          },
          {
            label: "SLA Gates",
            value: latest
              ? `${latest.thresholds.filter((t) => t.ok).length}/${latest.thresholds.length}`
              : "—",
            sub:
              latest && latest.thresholds.every((t) => t.ok)
                ? "All thresholds passing"
                : "Threshold breach active",
            tone:
              latest && latest.thresholds.every((t) => t.ok)
                ? "text-goodtext"
                : "text-criticaltext",
          },
        ].map((card) => (
          <div key={card.label} className="panel px-3.5 py-3">
            <div className="text-[11px] font-medium tracking-wide text-ink3 uppercase">
              {card.label}
            </div>
            <div className={`num mt-1 font-mono text-xl font-semibold ${card.tone}`}>
              {card.value}
            </div>
            <div className="num mt-1 truncate font-mono text-[11px] text-ink2">{card.sub}</div>
          </div>
        ))}
      </div>

      {/* Synchronized Live Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="panel p-4 lg:col-span-2">
          <div className="mb-2 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Real-Time Response Time Percentiles &amp; Active VUs
              </h2>
              <p className="text-xs text-ink2">Live 1-second buckets with synchronized crosshair</p>
            </div>
            <span className="font-mono text-[11px] text-ink3">P50 · P90 · P95 · P99 · VUs</span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={ticks} syncId="live-k6" margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="var(--grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: "var(--ink-3)", fontSize: 11 }} stroke="var(--axis)" />
                <YAxis yAxisId="ms" tick={{ fill: "var(--ink-3)", fontSize: 11 }} stroke="var(--axis)" unit="ms" width={54} />
                <YAxis yAxisId="vus" orientation="right" tick={{ fill: "var(--ink-3)", fontSize: 11 }} stroke="var(--axis)" unit=" VU" width={54} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Area yAxisId="vus" isAnimationActive={false} type="monotone" dataKey="vus" name="VUs" fill="#a855f7" fillOpacity={0.12} stroke="#a855f7" strokeDasharray="4 4" strokeWidth={1.5} />
                <Line yAxisId="ms" isAnimationActive={false} type="monotone" dataKey="p50" name="P50" stroke="#38bdf8" dot={false} strokeWidth={1.75} />
                <Line yAxisId="ms" isAnimationActive={false} type="monotone" dataKey="p90" name="P90" stroke="#818cf8" dot={false} strokeWidth={1.75} />
                <Line yAxisId="ms" isAnimationActive={false} type="monotone" dataKey="p95" name="P95" stroke="#f59e0b" dot={false} strokeWidth={2} />
                <Line yAxisId="ms" isAnimationActive={false} type="monotone" dataKey="p99" name="P99" stroke="#f43f5e" dot={false} strokeWidth={2} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel p-4">
          <div className="mb-2">
            <h2 className="text-sm font-semibold text-ink">Live Throughput (RPS)</h2>
            <p className="text-xs text-ink2">Requests per second across all load generators</p>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={ticks} syncId="live-k6" margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="var(--grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: "var(--ink-3)", fontSize: 11 }} stroke="var(--axis)" />
                <YAxis tick={{ fill: "var(--ink-3)", fontSize: 11 }} stroke="var(--axis)" width={48} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Area isAnimationActive={false} type="monotone" dataKey="rps" name="RPS" fill="#10b981" fillOpacity={0.2} stroke="#10b981" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel p-4">
          <div className="mb-2">
            <h2 className="text-sm font-semibold text-ink">Live HTTP Status Codes</h2>
            <p className="text-xs text-ink2">2xx vs. 4xx vs. 5xx responses per second</p>
          </div>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={ticks} syncId="live-k6" margin={{ top: 6, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="var(--grid)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: "var(--ink-3)", fontSize: 11 }} stroke="var(--axis)" />
                <YAxis tick={{ fill: "var(--ink-3)", fontSize: 11 }} stroke="var(--axis)" width={48} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: "11px" }} />
                <Area isAnimationActive={false} type="monotone" stackId="1" dataKey="status2xx" name="2xx" fill="#10b981" fillOpacity={0.35} stroke="#10b981" />
                <Area isAnimationActive={false} type="monotone" stackId="1" dataKey="status4xx" name="4xx" fill="#f59e0b" fillOpacity={0.5} stroke="#f59e0b" />
                <Area isAnimationActive={false} type="monotone" stackId="1" dataKey="status5xx" name="5xx" fill="#ef4444" fillOpacity={0.65} stroke="#ef4444" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Live Endpoint Health + Thresholds & Event Log */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="panel overflow-x-auto lg:col-span-2">
          <div className="border-b border-hairline px-4 py-3">
            <h2 className="text-sm font-semibold text-ink">Live Endpoint Health</h2>
            <p className="text-xs text-ink2">Per-route throughput, tail latency, and error rate</p>
          </div>
          <table className="data-grid">
            <thead>
              <tr>
                <th>Endpoint</th>
                <th className="text-right">Reqs</th>
                <th className="text-right">RPS</th>
                <th className="text-right">P95</th>
                <th className="text-right">P99</th>
                <th className="text-right">Err %</th>
              </tr>
            </thead>
            <tbody>
              {(latest?.endpoints ?? []).map((ep) => (
                <tr key={ep.id}>
                  <td>
                    <span className="mr-2 rounded bg-panel2 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accenttext">
                      {ep.method}
                    </span>
                    <span className="font-mono text-xs text-ink">{ep.name}</span>
                  </td>
                  <td className="num text-right font-mono text-xs">{ep.requests.toLocaleString()}</td>
                  <td className="num text-right font-mono text-xs">{ep.rps.toFixed(1)}</td>
                  <td className="num text-right font-mono text-xs text-warningtext">{ep.p95.toFixed(0)}ms</td>
                  <td className="num text-right font-mono text-xs text-criticaltext">{ep.p99.toFixed(0)}ms</td>
                  <td className="num text-right font-mono text-xs">
                    <span className={ep.errorRate >= 2 ? "font-semibold text-criticaltext" : ep.errorRate > 0 ? "text-warningtext" : "text-goodtext"}>
                      {ep.errorRate.toFixed(2)}%
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col gap-4">
          {/* Live Thresholds */}
          <div className="panel overflow-hidden">
            <div className="border-b border-hairline px-4 py-2.5">
              <h2 className="text-sm font-semibold text-ink">Live SLA Thresholds</h2>
            </div>
            <div className="divide-y divide-hairline">
              {(latest?.thresholds ?? []).map((t) => (
                <div key={t.id} className="flex items-center justify-between px-4 py-2 text-xs">
                  <div>
                    <div className="font-mono font-medium text-ink">{t.metric}</div>
                    <div className="font-mono text-[11px] text-ink3">{t.rule}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="num font-mono text-ink">{t.actual}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                        t.ok ? "bg-good/15 text-goodtext" : "bg-critical/15 text-criticaltext"
                      }`}
                    >
                      {t.ok ? "OK" : "BREACH"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Live Event / Error Stream */}
          <div className="panel flex flex-1 flex-col overflow-hidden">
            <div className="border-b border-hairline px-4 py-2.5">
              <h2 className="text-sm font-semibold text-ink">Live Event &amp; Error Stream</h2>
            </div>
            <div className="max-h-56 divide-y divide-hairline overflow-y-auto font-mono text-[11px]">
              {logs.length === 0 ? (
                <div className="p-4 text-center text-ink3">Waiting for live events…</div>
              ) : (
                logs.map((entry) => (
                  <div key={entry.id} className="px-3.5 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={
                          entry.level === "error"
                            ? "font-semibold text-criticaltext"
                            : entry.level === "warn"
                              ? "font-semibold text-warningtext"
                              : "text-accenttext"
                        }
                      >
                        [{entry.level.toUpperCase()}] {entry.endpoint}
                      </span>
                      <span className="num text-ink3">{entry.time}</span>
                    </div>
                    <div className="mt-0.5 text-ink2">{entry.message}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
