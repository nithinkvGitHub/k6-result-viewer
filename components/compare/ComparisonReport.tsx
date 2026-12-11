"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import type { CompareSessionPayload, SessionTransaction, TestSession } from "@/lib/types";
import {
  formatDuration,
  formatInt,
  formatMs,
  formatNum,
  formatPct,
  formatSigned,
  formatSignedPct,
} from "@/lib/format";
import { downloadCsv, toCsv } from "@/lib/csv";
import { ErrorBlock, LoadingBlock, Pill, StatusPill, type Crumb } from "@/components/ui";
import { GlobalBar } from "@/components/explorer/GlobalBar";
import { OverlayP95Chart, OverlayThroughputChart } from "@/components/charts/CompareCharts";
import { useChartPalette } from "@/components/charts/shared";

// ---------------------------------------------------------------------------
// Executive delta summary KPI definitions
// ---------------------------------------------------------------------------
type BetterDirection = "lower" | "higher" | "neutral";

interface KpiDef {
  key: string;
  label: string;
  get: (s: TestSession) => number;
  fmt: (v: number) => string;
  better: BetterDirection;
}

const KPIS: KpiDef[] = [
  { key: "p95", label: "P95 Response Time", get: (s) => s.p95_response_time_ms, fmt: formatMs, better: "lower" },
  { key: "avg", label: "Avg Response Time", get: (s) => s.avg_response_time_ms, fmt: formatMs, better: "lower" },
  { key: "p99", label: "P99 Response Time", get: (s) => s.p99_response_time_ms, fmt: formatMs, better: "lower" },
  { key: "err", label: "HTTP Error Rate", get: (s) => s.error_rate_pct, fmt: (v) => formatPct(v), better: "lower" },
  { key: "rps", label: "Throughput", get: (s) => s.throughput_rps, fmt: (v) => `${formatNum(v)} /s`, better: "higher" },
  { key: "reqs", label: "Total Requests", get: (s) => s.total_requests, fmt: formatInt, better: "neutral" },
  { key: "vus", label: "Peak VUs", get: (s) => s.peak_vus, fmt: formatInt, better: "neutral" },
  { key: "dur", label: "Duration", get: (s) => s.duration_seconds, fmt: formatDuration, better: "neutral" },
];

/** Compact delta row: candidate value + absolute delta + percentage delta with direction tone. */
function KpiDelta({
  candidate,
  baseline,
  def,
}: {
  candidate: TestSession;
  baseline: TestSession;
  def: KpiDef;
}) {
  const b = def.get(baseline);
  const c = def.get(candidate);
  const delta = c - b;
  const pct = b !== 0 ? (delta / Math.abs(b)) * 100 : c !== 0 ? 100 : 0;

  if (def.better === "neutral" || Math.abs(delta) < 1e-9) {
    return (
      <div className="flex items-baseline justify-between gap-2">
        <span className="num text-sm font-medium text-ink">{def.fmt(c)}</span>
        <span className="num text-[11px] text-ink2">
          {delta === 0 ? "±0" : `${delta > 0 ? "+" : ""}${formatNum(delta, 1)}`}
        </span>
      </div>
    );
  }
  const isImprovement = def.better === "lower" ? delta < 0 : delta > 0;
  const tone = isImprovement ? "text-goodtext" : "text-criticaltext";
  return (
    <div className="flex items-baseline justify-between gap-2">
      <span className="num text-sm font-medium text-ink">{def.fmt(c)}</span>
      <span
        className={`num flex items-center gap-1 text-[11px] font-semibold ${tone}`}
        title={`Absolute change ${formatSigned(delta, 2, def.better === "lower" ? " ms" : "")} vs baseline · relative ${formatSignedPct(pct)}`}
      >
        <span aria-hidden="true">{delta > 0 ? "▲" : "▼"}</span>
        {formatSignedPct(pct)}
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Transaction regression matrix
// ---------------------------------------------------------------------------
const REGRESSION_THRESHOLD_PCT = 5;

type RegressionStatus = "REGRESSION" | "IMPROVED" | "STABLE" | "BASELINE" | "MISSING";

function regressionStatus(candidateP95: number | null, baselineP95: number | null): RegressionStatus {
  if (candidateP95 === null || baselineP95 === null) return "MISSING";
  const pct = baselineP95 !== 0 ? ((candidateP95 - baselineP95) / Math.abs(baselineP95)) * 100 : 0;
  if (pct >= REGRESSION_THRESHOLD_PCT) return "REGRESSION";
  if (pct <= -REGRESSION_THRESHOLD_PCT) return "IMPROVED";
  return "STABLE";
}

function StatusChip({ status }: { status: RegressionStatus }) {
  switch (status) {
    case "REGRESSION":
      return <Pill tone="critical" label="REGRESSION" />;
    case "IMPROVED":
      return <Pill tone="good" label="IMPROVED" />;
    case "STABLE":
      return <Pill tone="good" label="STABLE" />;
    case "MISSING":
      return <span className="text-[11px] text-ink3">n/a</span>;
    default:
      return null;
  }
}

interface MatrixRow {
  kind: string;
  name: string;
  bySession: Map<number, SessionTransaction>;
}

function buildMatrix(sessions: CompareSessionPayload[]): MatrixRow[] {
  const baseline = sessions[0];
  const rows: MatrixRow[] = [];
  const index = new Map<string, MatrixRow>();
  // Baseline order first (sorted by P95 desc), then any candidate-only names.
  const ordered = [...baseline.transactions].sort((a, b) => b.p95_ms - a.p95_ms);
  for (const tx of ordered) {
    const row: MatrixRow = { kind: tx.kind, name: tx.name, bySession: new Map([[tx.session_id, tx]]) };
    rows.push(row);
    index.set(tx.name, row);
  }
  for (const session of sessions.slice(1)) {
    for (const tx of session.transactions) {
      const existing = index.get(tx.name);
      if (existing) {
        existing.bySession.set(tx.session_id, tx);
      } else {
        const row: MatrixRow = { kind: tx.kind, name: tx.name, bySession: new Map([[tx.session_id, tx]]) };
        rows.push(row);
        index.set(tx.name, row);
      }
    }
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Main report
// ---------------------------------------------------------------------------
export function ComparisonReport({ ids, baselineId }: { ids: number[]; baselineId: number | null }) {
  const palette = useChartPalette();
  const [state, setState] = useState<{
    sessions: CompareSessionPayload[] | null;
    loading: boolean;
    error: string | null;
  }>({ sessions: null, loading: true, error: null });
  const { sessions, loading, error } = state;

  const load = useCallback(() => {
    let cancelled = false;
    api
      .compare(ids, baselineId ?? ids[0])
      .then((res) => {
        if (!cancelled) setState({ sessions: res.sessions, loading: false, error: null });
      })
      .catch((err: Error) => {
        if (!cancelled) setState((prev) => ({ ...prev, loading: false, error: err.message }));
      });
    return () => {
      cancelled = true;
    };
  }, [ids, baselineId]);

  useEffect(() => {
    // Transition to loading state on every (re)load — deferred a tick so the
    // effect body only subscribes (react-hooks/set-state-in-effect).
    const markLoading = setTimeout(() => {
      setState((prev) => ({ ...prev, loading: true, error: null }));
    }, 0);
    const cleanup = load();
    return () => {
      clearTimeout(markLoading);
      cleanup();
    };
  }, [load]);

  const baseline = sessions?.[0] ?? null;
  const candidates = sessions?.slice(1) ?? [];

  const matrix = useMemo(() => (sessions ? buildMatrix(sessions) : []), [sessions]);

  const exportMatrixCsv = () => {
    if (!sessions) return;
    const baselineSession = sessions[0].session;
    const rows = matrix.map((row) => {
      const out: Record<string, unknown> = { kind: row.kind, transaction: row.name };
      const baseTx = row.bySession.get(baselineSession.id);
      out["baseline_p95_ms"] = baseTx?.p95_ms ?? null;
      for (const session of sessions.slice(1)) {
        const tx = row.bySession.get(session.session.id);
        const s = session.session;
        out[`${s.build_tag}_p95_ms`] = tx?.p95_ms ?? null;
        if (tx && baseTx) {
          const diff = tx.p95_ms - baseTx.p95_ms;
          out[`${s.build_tag}_diff_ms`] = Number(diff.toFixed(2));
          out[`${s.build_tag}_diff_pct`] =
            baseTx.p95_ms !== 0 ? Number(((diff / Math.abs(baseTx.p95_ms)) * 100).toFixed(2)) : null;
          out[`${s.build_tag}_status`] = regressionStatus(tx.p95_ms, baseTx.p95_ms);
        }
      }
      return out;
    });
    downloadCsv(`comparison-${ids.join("-")}-matrix.csv`, toCsv(rows));
  };

  const exportSummaryCsv = () => {
    if (!sessions) return;
    const base = sessions[0].session;
    const rows: Record<string, unknown>[] = [];
    for (const def of KPIS) {
      const row: Record<string, unknown> = { kpi: def.label, [`baseline_${base.build_tag}`]: def.get(base) };
      for (const session of sessions.slice(1)) {
        const s = session.session;
        const delta = def.get(s) - def.get(base);
        row[`${s.build_tag}_value`] = def.get(s);
        row[`${s.build_tag}_delta`] = Number(delta.toFixed(3));
        row[`${s.build_tag}_delta_pct`] =
          def.get(base) !== 0 ? Number(((delta / Math.abs(def.get(base))) * 100).toFixed(2)) : null;
      }
      rows.push(row);
    }
    downloadCsv(`comparison-${ids.join("-")}-summary.csv`, toCsv(rows));
  };

  const crumbs: Crumb[] = [
    { label: "Load Sessions", href: "/" },
    { label: `Regression Comparison (${ids.length} sessions)` },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <GlobalBar
        sticky={false}
        workspaceId={null}
        suiteId={null}
        onWorkspaceChange={() => {}}
        onSuiteChange={() => {}}
        crumbs={crumbs}
      />

      {loading && !sessions ? (
        <LoadingBlock message="Building comparison report…" />
      ) : error && !sessions ? (
        <ErrorBlock message={error} onRetry={load} />
      ) : sessions && baseline ? (
        <>
          <div className="no-print sticky top-0 z-30 border-b border-hairline bg-panel shadow-sm">
            <div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
              <div>
                <h1 className="text-lg font-semibold text-ink">Regression Comparison Report</h1>
                <p className="text-xs text-ink2">
                  Baseline <span className="font-mono font-semibold text-ink">#{baseline.session.id} · {baseline.session.build_tag}</span>{" "}
                  vs {candidates.length} candidate build{candidates.length === 1 ? "" : "s"} — normalized by elapsed test time
                </p>
              </div>
              <div className="ml-auto flex items-center gap-2">
                <details className="relative">
                  <summary className="btn btn-sm cursor-pointer list-none">Export ▾</summary>
                  <div className="panel absolute right-0 z-40 mt-1 w-64 overflow-hidden py-1 shadow-lg">
                    <button
                      type="button"
                      className="block w-full cursor-pointer px-3 py-1.5 text-left text-xs hover:bg-panel2"
                      onClick={exportSummaryCsv}
                    >
                      Executive delta summary (CSV)
                    </button>
                    <button
                      type="button"
                      className="block w-full cursor-pointer px-3 py-1.5 text-left text-xs hover:bg-panel2"
                      onClick={exportMatrixCsv}
                    >
                      Transaction regression matrix (CSV)
                    </button>
                    <Link
                      href={`/compare/report?ids=${ids.join(",")}&baseline=${baseline.session.id}`}
                      target="_blank"
                      className="block px-3 py-1.5 text-xs hover:bg-panel2"
                    >
                      Print-Ready HTML / PDF Report ↗
                    </Link>
                  </div>
                </details>
                <Link href="/" className="btn btn-sm">
                  ← Back to Sessions
                </Link>
              </div>
            </div>

            {/* Session identity strip */}
            <div className="mx-auto flex max-w-[1600px] flex-wrap gap-2 px-4 pb-3">
              {sessions.map((payload, i) => (
                <div
                  key={payload.session.id}
                  className={`flex items-center gap-2 rounded border px-2.5 py-1.5 ${
                    i === 0 ? "border-accent/40 bg-accent/6" : "border-hairline bg-panel"
                  }`}
                >
                  <span
                    className="inline-block h-2.5 w-2.5 rounded-full"
                    style={{ background: palette.series[i % palette.series.length] }}
                    aria-hidden="true"
                  />
                  <span className="font-mono text-xs font-semibold text-accenttext">#{payload.session.id}</span>
                  <span className="font-mono text-xs font-medium text-ink">{payload.session.build_tag}</span>
                  <StatusPill status={payload.session.status} />
                  {i === 0 ? (
                    <span className="rounded bg-accent/15 px-1.5 py-px text-[10px] font-semibold text-accenttext">
                      BASELINE
                    </span>
                  ) : (
                    <span className="rounded bg-panel2 px-1.5 py-px text-[10px] font-semibold text-ink2">
                      CANDIDATE
                    </span>
                  )}
                  <span className="text-[11px] text-ink2">{payload.session.suite_name}</span>
                </div>
              ))}
            </div>
          </div>

          <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-4">
            {/* Executive delta summary */}
            <section className="mb-4">
              <h2 className="mb-2 text-[11px] font-semibold tracking-wider text-ink2 uppercase">
                Executive Delta Summary
              </h2>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
                {KPIS.map((def) => (
                  <div key={def.key} className="panel px-3 py-2.5">
                    <div className="text-[11px] font-semibold tracking-wide text-ink2 uppercase">{def.label}</div>
                    <div className="mt-1.5 border-b border-hairline pb-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-[11px] text-ink3">Baseline · {baseline.session.build_tag}</span>
                        <span className="num text-sm font-semibold text-ink">{def.fmt(def.get(baseline.session))}</span>
                      </div>
                    </div>
                    <div className="mt-1.5 space-y-1.5">
                      {candidates.map((candidate) => (
                        <KpiDelta
                          key={candidate.session.id}
                          candidate={candidate.session}
                          baseline={baseline.session}
                          def={def}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Overlaid normalized time-series */}
            <section className="mb-4 grid items-start gap-3 xl:grid-cols-2">
              <OverlayP95Chart sessions={sessions} loading={loading} />
              <OverlayThroughputChart sessions={sessions} loading={loading} />
            </section>

            {/* Transaction regression matrix */}
            <section>
              <h2 className="mb-2 text-[11px] font-semibold tracking-wider text-ink2 uppercase">
                Transaction Regression Matrix
              </h2>
              <div className="panel overflow-x-auto">
                <table className="data-grid min-w-[1080px]">
                  <thead>
                    <tr>
                      <th>Transaction / Endpoint</th>
                      <th className="text-right">Baseline P95</th>
                      {candidates.map((candidate) => (
                        <th key={candidate.session.id} className="text-right" colSpan={3}>
                          {candidate.session.build_tag} — P95 / Δ / Status
                        </th>
                      ))}
                    </tr>
                    <tr>
                      <th aria-hidden="true" className="border-b-0 py-0" />
                      <th aria-hidden="true" className="border-b-0 py-0" />
                      {candidates.map((candidate) => (
                        <Fragment key={candidate.session.id}>
                          <th className="text-right text-[10px] font-medium">P95</th>
                          <th className="text-right text-[10px] font-medium">Diff (ms / %)</th>
                          <th className="text-right text-[10px] font-medium">Status</th>
                        </Fragment>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {matrix.map((row) => {
                      const baseTx = row.bySession.get(baseline.session.id);
                      return (
                        <tr key={row.name}>
                          <td>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`inline-block rounded px-1.5 py-px text-[10px] font-semibold ${
                                  row.kind === "GROUP" ? "bg-accent/12 text-accenttext" : "bg-panel2 text-ink2"
                                }`}
                              >
                                {row.kind}
                              </span>
                              <span className="font-mono text-xs">{row.name}</span>
                            </div>
                          </td>
                          <td className="num text-right font-medium">
                            {baseTx ? formatMs(baseTx.p95_ms) : "—"}
                          </td>
                          {candidates.map((candidate) => {
                            const tx = row.bySession.get(candidate.session.id);
                            const status = regressionStatus(tx?.p95_ms ?? null, baseTx?.p95_ms ?? null);
                            const diff = tx && baseTx ? tx.p95_ms - baseTx.p95_ms : null;
                            const diffPct =
                              tx && baseTx && baseTx.p95_ms !== 0
                                ? (diff as number) / Math.abs(baseTx.p95_ms) * 100
                                : null;
                            const tone =
                              status === "REGRESSION"
                                ? "text-criticaltext font-semibold"
                                : status === "IMPROVED"
                                  ? "text-goodtext"
                                  : "text-ink2";
                            return (
                              <Fragment key={candidate.session.id}>
                                <td className="num text-right">{tx ? formatMs(tx.p95_ms) : "—"}</td>
                                <td className={`num text-right ${tone}`}>
                                  {diff === null || diffPct === null
                                    ? "—"
                                    : `${formatSigned(diff, 1)} ms · ${formatSignedPct(diffPct)}`}
                                </td>
                                <td className="text-right">
                                  <StatusChip status={status} />
                                </td>
                              </Fragment>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="mt-1.5 text-[11px] text-ink3">
                Regression threshold: |Δ P95| ≥ {REGRESSION_THRESHOLD_PCT}% vs baseline. STABLE within ±
                {REGRESSION_THRESHOLD_PCT}%.
              </p>
            </section>
          </main>
        </>
      ) : null}
    </div>
  );
}

