"use client";

import type { RunSummaryMetrics } from "@/lib/visualizer/types";

interface KpiGridProps {
  summary: RunSummaryMetrics;
}

function formatBytes(bytes: number): string {
  if (bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** idx).toFixed(1)} ${units[idx]}`;
}

export function KpiGrid({ summary }: KpiGridProps) {
  const p95BudgetPct = Math.min(100, (summary.latency.p95 / 500) * 100);
  const errBudgetPct = Math.min(100, (summary.errorRate / 5) * 100);
  const apdexPct = Math.min(100, summary.apdexScore * 100);

  const cards = [
    {
      label: "Total Requests",
      value: summary.totalRequests.toLocaleString(),
      sub: `${summary.rps.toFixed(1)} req/s avg`,
      tone: "text-ink",
      barPct: 100,
      barColor: "bg-accent",
    },
    {
      label: "P95 Latency",
      value: `${summary.latency.p95.toFixed(1)} ms`,
      sub: `Avg ${summary.latency.avg.toFixed(1)}ms · Med ${summary.latency.med.toFixed(1)}ms`,
      tone: summary.latency.p95 > 500 ? "text-warningtext" : "text-ink",
      barPct: p95BudgetPct,
      barColor: summary.latency.p95 > 500 ? "bg-warning" : "bg-good",
    },
    {
      label: "P99 Latency",
      value: `${summary.latency.p99.toFixed(1)} ms`,
      sub: `Max ${summary.latency.max.toFixed(1)}ms`,
      tone: summary.latency.p99 > 800 ? "text-criticaltext" : "text-ink",
      barPct: Math.min(100, (summary.latency.p99 / 1000) * 100),
      barColor: summary.latency.p99 > 800 ? "bg-critical" : "bg-warning",
    },
    {
      label: "Error Rate",
      value: `${summary.errorRate.toFixed(2)}%`,
      sub: `${summary.failedRequests.toLocaleString()} failed reqs`,
      tone:
        summary.errorRate >= 5
          ? "text-criticaltext"
          : summary.errorRate >= 1
            ? "text-warningtext"
            : "text-goodtext",
      barPct: Math.max(4, errBudgetPct),
      barColor:
        summary.errorRate >= 5
          ? "bg-critical"
          : summary.errorRate >= 1
            ? "bg-warning"
            : "bg-good",
    },
    {
      label: "Peak Virtual Users",
      value: summary.peakVus.toLocaleString(),
      sub: `${summary.iterations.toLocaleString()} iterations`,
      tone: "text-ink",
      barPct: 75,
      barColor: "bg-accent",
    },
    {
      label: "Apdex & Data",
      value: summary.apdexScore.toFixed(2),
      sub: `Rx ${formatBytes(summary.dataReceivedBytes)} · Tx ${formatBytes(summary.dataSentBytes)}`,
      tone: summary.apdexScore >= 0.9 ? "text-goodtext" : "text-warningtext",
      barPct: apdexPct,
      barColor: summary.apdexScore >= 0.9 ? "bg-good" : "bg-warning",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
      {cards.map((card) => (
        <div key={card.label} className="panel flex flex-col justify-between px-3.5 py-3">
          <div>
            <div className="text-[11px] font-medium tracking-wide text-ink3 uppercase">
              {card.label}
            </div>
            <div className={`num mt-1 font-mono text-xl font-semibold tracking-tight ${card.tone}`}>
              {card.value}
            </div>
            <div className="num mt-1 truncate font-mono text-[11px] text-ink2">{card.sub}</div>
          </div>
          <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-panel2">
            <div
              className={`h-full rounded-full ${card.barColor}`}
              style={{ width: `${card.barPct}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
