"use client";

import { useMemo, useState } from "react";
import { downloadCsv, toCsv } from "@/lib/csv";
import type { EndpointMetrics } from "@/lib/visualizer/types";

interface EndpointTableProps {
  endpoints: EndpointMetrics[];
}

type SortKey = "requests" | "rps" | "min" | "med" | "avg" | "p90" | "p95" | "p99" | "max" | "errorRate";
type Density = "compact" | "comfortable";
type QuickFilter = "all" | "failing" | "slow";

type OptionalCol = "min" | "med" | "p90" | "max" | "spread" | "statusBar";

const METHOD_BADGE: Record<string, string> = {
  GET: "bg-accent/15 text-accenttext border-accent/30",
  POST: "bg-good/15 text-goodtext border-good/30",
  PUT: "bg-warning/15 text-warningtext border-warning/30",
  PATCH: "bg-warning/15 text-warningtext border-warning/30",
  DELETE: "bg-critical/15 text-criticaltext border-critical/30",
  ALL: "bg-panel2 text-ink2 border-hairline",
};

export function EndpointTable({ endpoints }: EndpointTableProps) {
  const [query, setQuery] = useState("");
  const [methodFilter, setMethodFilter] = useState<string>("ALL");
  const [quickFilter, setQuickFilter] = useState<QuickFilter>("all");
  const [density, setDensity] = useState<Density>("comfortable");
  const [sortBy, setSortBy] = useState<SortKey>("p95");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [selected, setSelected] = useState<EndpointMetrics | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const [visibleCols, setVisibleCols] = useState<Record<OptionalCol, boolean>>({
    min: false,
    med: true,
    p90: true,
    max: false,
    spread: true,
    statusBar: true,
  });

  const methods = useMemo(() => {
    const set = new Set(endpoints.map((e) => e.method));
    return ["ALL", ...Array.from(set).filter((m) => m !== "ALL")];
  }, [endpoints]);

  const maxP99 = useMemo(
    () => Math.max(1, ...endpoints.map((e) => e.latency.p99)),
    [endpoints],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = endpoints.filter((e) => {
      if (methodFilter !== "ALL" && e.method !== methodFilter) return false;
      if (quickFilter === "failing" && e.errorRate <= 0) return false;
      if (quickFilter === "slow" && e.latency.p95 < 300) return false;
      if (
        q &&
        !e.name.toLowerCase().includes(q) &&
        !e.method.toLowerCase().includes(q) &&
        !e.url.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const getVal = (e: EndpointMetrics) => {
        if (sortBy === "requests" || sortBy === "rps" || sortBy === "errorRate") return e[sortBy];
        return e.latency[sortBy];
      };
      const diff = getVal(a) - getVal(b);
      return sortDir === "desc" ? -diff : diff;
    });
  }, [endpoints, query, methodFilter, quickFilter, sortBy, sortDir]);

  const totals = useMemo(() => {
    const reqs = filtered.reduce((s, e) => s + e.requests, 0);
    const rps = filtered.reduce((s, e) => s + e.rps, 0);
    const avgP95 =
      filtered.length > 0
        ? filtered.reduce((s, e) => s + e.latency.p95, 0) / filtered.length
        : 0;
    const avgErr =
      reqs > 0
        ? filtered.reduce((s, e) => s + e.errorRate * e.requests, 0) / reqs
        : 0;
    return { reqs, rps, avgP95, avgErr };
  }, [filtered]);

  const toggleSort = (key: SortKey) => {
    if (sortBy === key) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(key);
      setSortDir("desc");
    }
  };

  const toggleCol = (col: OptionalCol) => {
    setVisibleCols((prev) => ({ ...prev, [col]: !prev[col] }));
  };

  const exportFilteredCsv = () => {
    const rows = filtered.map((e) => ({
      method: e.method,
      name: e.name,
      url: e.url,
      requests: e.requests,
      rps: e.rps,
      min_ms: e.latency.min,
      med_ms: e.latency.med,
      avg_ms: e.latency.avg,
      p90_ms: e.latency.p90,
      p95_ms: e.latency.p95,
      p99_ms: e.latency.p99,
      max_ms: e.latency.max,
      error_rate_pct: e.errorRate,
    }));
    downloadCsv("endpoints-breakdown.csv", toCsv(rows));
  };

  const rowPy = density === "compact" ? "!py-1.5" : "!py-2.5";

  return (
    <div className="space-y-3">
      {/* Industry-Leader Table Toolbar */}
      <div className="panel flex flex-wrap items-center justify-between gap-2.5 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search endpoints, paths, URLs…"
            className="input w-56 text-xs sm:w-64"
          />

          {/* Method Filter Pills */}
          <div className="segmented" aria-label="Filter by HTTP method">
            {methods.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={methodFilter === m}
                onClick={() => setMethodFilter(m)}
              >
                {m}
              </button>
            ))}
          </div>

          {/* Quick Health Filter */}
          <div className="segmented" aria-label="Quick health filter">
            {(
              [
                ["all", "All"],
                ["failing", "Failing"],
                ["slow", "Slow (>300ms)"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={quickFilter === id}
                onClick={() => setQuickFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Density Toggle */}
          <div className="segmented" aria-label="Row density">
            <button
              type="button"
              aria-pressed={density === "compact"}
              onClick={() => setDensity("compact")}
            >
              Compact
            </button>
            <button
              type="button"
              aria-pressed={density === "comfortable"}
              onClick={() => setDensity("comfortable")}
            >
              Default
            </button>
          </div>

          {/* Column Visibility Dropdown */}
          <details className="relative">
            <summary className="btn btn-sm cursor-pointer list-none">Columns ▾</summary>
            <div className="panel absolute right-0 z-30 mt-1 w-48 space-y-1 p-2 shadow-lg">
              {(
                [
                  ["min", "Min Latency"],
                  ["med", "Median (P50)"],
                  ["p90", "P90 Latency"],
                  ["max", "Max Latency"],
                  ["spread", "Latency Box-Plot"],
                  ["statusBar", "HTTP Status Bar"],
                ] as const
              ).map(([col, label]) => (
                <label
                  key={col}
                  className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs text-ink hover:bg-panel2"
                >
                  <input
                    type="checkbox"
                    checked={visibleCols[col]}
                    onChange={() => toggleCol(col)}
                    className="accent-accent"
                  />
                  {label}
                </label>
              ))}
            </div>
          </details>

          <button type="button" onClick={exportFilteredCsv} className="btn btn-sm">
            Export CSV
          </button>
        </div>
      </div>

      {/* Main Data Table */}
      <div className="panel overflow-x-auto">
        <table className="data-grid">
          <thead>
            <tr>
              <th>Endpoint</th>
              <th className="cursor-pointer text-right" onClick={() => toggleSort("requests")}>
                Reqs {sortBy === "requests" ? (sortDir === "desc" ? "↓" : "↑") : ""}
              </th>
              <th className="cursor-pointer text-right" onClick={() => toggleSort("rps")}>
                RPS {sortBy === "rps" ? (sortDir === "desc" ? "↓" : "↑") : ""}
              </th>
              {visibleCols.min && (
                <th className="cursor-pointer text-right" onClick={() => toggleSort("min")}>
                  Min {sortBy === "min" ? (sortDir === "desc" ? "↓" : "↑") : ""}
                </th>
              )}
              {visibleCols.med && (
                <th className="cursor-pointer text-right" onClick={() => toggleSort("med")}>
                  Med {sortBy === "med" ? (sortDir === "desc" ? "↓" : "↑") : ""}
                </th>
              )}
              <th className="cursor-pointer text-right" onClick={() => toggleSort("avg")}>
                Avg {sortBy === "avg" ? (sortDir === "desc" ? "↓" : "↑") : ""}
              </th>
              {visibleCols.p90 && (
                <th className="cursor-pointer text-right" onClick={() => toggleSort("p90")}>
                  P90 {sortBy === "p90" ? (sortDir === "desc" ? "↓" : "↑") : ""}
                </th>
              )}
              <th className="cursor-pointer text-right" onClick={() => toggleSort("p95")}>
                P95 {sortBy === "p95" ? (sortDir === "desc" ? "↓" : "↑") : ""}
              </th>
              <th className="cursor-pointer text-right" onClick={() => toggleSort("p99")}>
                P99 {sortBy === "p99" ? (sortDir === "desc" ? "↓" : "↑") : ""}
              </th>
              {visibleCols.max && (
                <th className="cursor-pointer text-right" onClick={() => toggleSort("max")}>
                  Max {sortBy === "max" ? (sortDir === "desc" ? "↓" : "↑") : ""}
                </th>
              )}
              {visibleCols.spread && <th className="w-36">Latency Spread</th>}
              {visibleCols.statusBar && <th className="w-28">Status Mix</th>}
              <th className="cursor-pointer text-right" onClick={() => toggleSort("errorRate")}>
                Error % {sortBy === "errorRate" ? (sortDir === "desc" ? "↓" : "↑") : ""}
              </th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={13} className="py-8 text-center text-xs text-ink3">
                  No endpoints match the current filters.
                </td>
              </tr>
            ) : (
              filtered.map((ep) => {
                const medPct = Math.min(100, (ep.latency.med / maxP99) * 100);
                const p95Pct = Math.min(100, (ep.latency.p95 / maxP99) * 100);
                const p99Pct = Math.min(100, (ep.latency.p99 / maxP99) * 100);

                // Compute 2xx / 4xx / 5xx mix
                let s2 = 0;
                let s4 = 0;
                let s5 = 0;
                for (const [code, cnt] of Object.entries(ep.statusCounts)) {
                  if (code.startsWith("2") || code.startsWith("3")) s2 += cnt;
                  else if (code.startsWith("4")) s4 += cnt;
                  else s5 += cnt;
                }
                const sTotal = Math.max(1, s2 + s4 + s5);

                return (
                  <tr
                    key={ep.id}
                    data-selected={selected?.id === ep.id}
                    onClick={() => setSelected(ep)}
                    className="cursor-pointer"
                  >
                    <td className={rowPy}>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                            METHOD_BADGE[ep.method] ?? METHOD_BADGE.ALL
                          }`}
                        >
                          {ep.method}
                        </span>
                        <span className="font-mono text-xs font-medium text-ink">{ep.name}</span>
                      </div>
                    </td>
                    <td className={`num text-right font-mono text-xs ${rowPy}`}>
                      {ep.requests.toLocaleString()}
                    </td>
                    <td className={`num text-right font-mono text-xs ${rowPy}`}>
                      {ep.rps.toFixed(1)}
                    </td>
                    {visibleCols.min && (
                      <td className={`num text-right font-mono text-xs text-ink2 ${rowPy}`}>
                        {ep.latency.min.toFixed(1)}ms
                      </td>
                    )}
                    {visibleCols.med && (
                      <td className={`num text-right font-mono text-xs text-ink2 ${rowPy}`}>
                        {ep.latency.med.toFixed(1)}ms
                      </td>
                    )}
                    <td className={`num text-right font-mono text-xs ${rowPy}`}>
                      {ep.latency.avg.toFixed(1)}ms
                    </td>
                    {visibleCols.p90 && (
                      <td className={`num text-right font-mono text-xs text-ink2 ${rowPy}`}>
                        {ep.latency.p90.toFixed(1)}ms
                      </td>
                    )}
                    <td className={`num text-right font-mono text-xs font-semibold text-warningtext ${rowPy}`}>
                      {ep.latency.p95.toFixed(1)}ms
                    </td>
                    <td className={`num text-right font-mono text-xs text-criticaltext ${rowPy}`}>
                      {ep.latency.p99.toFixed(1)}ms
                    </td>
                    {visibleCols.max && (
                      <td className={`num text-right font-mono text-xs text-ink2 ${rowPy}`}>
                        {ep.latency.max.toFixed(1)}ms
                      </td>
                    )}
                    {visibleCols.spread && (
                      <td className={rowPy}>
                        <div
                          className="relative h-2 w-full rounded-full bg-panel2"
                          title={`Med ${ep.latency.med.toFixed(0)}ms · P95 ${ep.latency.p95.toFixed(0)}ms · P99 ${ep.latency.p99.toFixed(0)}ms`}
                        >
                          <div
                            className="absolute top-0 bottom-0 rounded-full bg-critical/45"
                            style={{ left: `${medPct}%`, width: `${Math.max(2, p99Pct - medPct)}%` }}
                          />
                          <div
                            className="absolute top-0 bottom-0 rounded-full bg-warning"
                            style={{ left: `${medPct}%`, width: `${Math.max(2, p95Pct - medPct)}%` }}
                          />
                        </div>
                      </td>
                    )}
                    {visibleCols.statusBar && (
                      <td className={rowPy}>
                        <div
                          className="flex h-2 w-full overflow-hidden rounded-full bg-panel2"
                          title={`2xx/3xx: ${s2.toLocaleString()} · 4xx: ${s4.toLocaleString()} · 5xx: ${s5.toLocaleString()}`}
                        >
                          <div className="bg-good" style={{ width: `${(s2 / sTotal) * 100}%` }} />
                          <div className="bg-warning" style={{ width: `${(s4 / sTotal) * 100}%` }} />
                          <div className="bg-critical" style={{ width: `${(s5 / sTotal) * 100}%` }} />
                        </div>
                      </td>
                    )}
                    <td className={`num text-right font-mono text-xs ${rowPy}`}>
                      <span
                        className={`inline-flex rounded px-1.5 py-0.5 font-semibold ${
                          ep.errorRate >= 3
                            ? "bg-critical/15 text-criticaltext"
                            : ep.errorRate > 0
                              ? "bg-warning/15 text-warningtext"
                              : "bg-good/10 text-goodtext"
                        }`}
                      >
                        {ep.errorRate.toFixed(2)}%
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {filtered.length > 0 && (
            <tfoot>
              <tr className="bg-panel2/60 font-mono text-xs font-semibold text-ink">
                <td className="px-3 py-2">
                  Summary ({filtered.length} endpoint{filtered.length > 1 ? "s" : ""})
                </td>
                <td className="num px-3 py-2 text-right">{totals.reqs.toLocaleString()}</td>
                <td className="num px-3 py-2 text-right">{totals.rps.toFixed(1)}</td>
                {visibleCols.min && <td className="px-3 py-2 text-right text-ink3">—</td>}
                {visibleCols.med && <td className="px-3 py-2 text-right text-ink3">—</td>}
                <td className="px-3 py-2 text-right text-ink3">—</td>
                {visibleCols.p90 && <td className="px-3 py-2 text-right text-ink3">—</td>}
                <td className="num px-3 py-2 text-right text-warningtext">
                  {totals.avgP95.toFixed(1)}ms
                </td>
                <td className="px-3 py-2 text-right text-ink3">—</td>
                {visibleCols.max && <td className="px-3 py-2 text-right text-ink3">—</td>}
                {visibleCols.spread && <td className="px-3 py-2" />}
                {visibleCols.statusBar && <td className="px-3 py-2" />}
                <td className="num px-3 py-2 text-right">{totals.avgErr.toFixed(2)}%</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Slide-Over Detail Drawer */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]"
          onClick={() => setSelected(null)}
        >
          <div
            className="h-full w-full max-w-lg overflow-y-auto border-l border-hairline bg-panel p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-hairline pb-3">
              <div>
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
                    METHOD_BADGE[selected.method] ?? METHOD_BADGE.ALL
                  }`}
                >
                  {selected.method}
                </span>
                <h3 className="mt-1.5 font-mono text-sm font-semibold text-ink">{selected.name}</h3>
                <div className="mt-1 flex items-center gap-2">
                  <p className="break-all font-mono text-[11px] text-ink3">{selected.url}</p>
                  <button
                    type="button"
                    className="btn btn-sm shrink-0"
                    onClick={async () => {
                      await navigator.clipboard.writeText(selected.url);
                      setCopiedUrl(true);
                      setTimeout(() => setCopiedUrl(false), 1500);
                    }}
                  >
                    {copiedUrl ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
              <button type="button" onClick={() => setSelected(null)} className="btn btn-sm">
                Close
              </button>
            </div>

            {/* Latency Percentiles Grid */}
            <div className="mt-4">
              <h4 className="text-xs font-semibold tracking-wide text-ink3 uppercase">
                Latency Distribution
              </h4>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {(
                  [
                    ["Min", selected.latency.min],
                    ["Med", selected.latency.med],
                    ["Avg", selected.latency.avg],
                    ["P90", selected.latency.p90],
                    ["P95", selected.latency.p95],
                    ["P99", selected.latency.p99],
                    ["Max", selected.latency.max],
                  ] as const
                ).map(([label, val]) => (
                  <div key={label} className="rounded-md border border-hairline bg-panel2/50 p-2">
                    <div className="text-[10px] text-ink3 uppercase">{label}</div>
                    <div className="num font-mono text-xs font-semibold text-ink">
                      {val.toFixed(1)}ms
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* HTTP Timing Waterfall */}
            <div className="mt-5">
              <h4 className="text-xs font-semibold tracking-wide text-ink3 uppercase">
                Average Request Timing Waterfall
              </h4>
              {(() => {
                const phases = [
                  { label: "Blocked / DNS", val: selected.timings.blocked, color: "#71717a" },
                  { label: "TCP Connecting", val: selected.timings.connecting, color: "#38bdf8" },
                  { label: "TLS Handshake", val: selected.timings.tls, color: "#818cf8" },
                  { label: "Waiting (TTFB)", val: selected.timings.waiting, color: "#f59e0b" },
                  { label: "Receiving", val: selected.timings.receiving, color: "#10b981" },
                ];
                const total = Math.max(0.01, phases.reduce((s, p) => s + p.val, 0));
                return (
                  <div className="mt-2 space-y-3">
                    {/* Stacked Summary Bar */}
                    <div className="flex h-3 w-full overflow-hidden rounded-full bg-panel2">
                      {phases.map((p) => (
                        <div
                          key={p.label}
                          style={{ width: `${(p.val / total) * 100}%`, backgroundColor: p.color }}
                          title={`${p.label}: ${p.val.toFixed(1)}ms`}
                        />
                      ))}
                    </div>
                    <div className="space-y-2">
                      {phases.map((p) => {
                        const pct = (p.val / total) * 100;
                        return (
                          <div key={p.label} className="space-y-1">
                            <div className="flex justify-between text-xs">
                              <span className="flex items-center gap-1.5 text-ink2">
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: p.color }}
                                />
                                {p.label}
                              </span>
                              <span className="num font-mono text-ink">
                                {p.val.toFixed(1)}ms ({pct.toFixed(0)}%)
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-panel2">
                              <div
                                className="h-full rounded-full"
                                style={{ width: `${pct}%`, backgroundColor: p.color }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Status Codes */}
            <div className="mt-5">
              <h4 className="text-xs font-semibold tracking-wide text-ink3 uppercase">
                Status Codes
              </h4>
              <div className="mt-2 flex flex-wrap gap-2">
                {Object.entries(selected.statusCounts).map(([code, count]) => (
                  <div
                    key={code}
                    className="flex items-center gap-2 rounded-md border border-hairline bg-panel2/50 px-2.5 py-1.5 font-mono text-xs"
                  >
                    <span className="font-semibold text-ink">{code}</span>
                    <span className="num text-ink2">{count.toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
