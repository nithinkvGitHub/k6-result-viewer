"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import type { CompareSessionPayload, SessionTransaction, TestSession } from "@/lib/types";
import { formatDateTime, formatDuration, formatInt, formatMs, formatNum, formatPct } from "@/lib/format";
import { ErrorBlock, LoadingBlock, StatusPill } from "@/components/ui";
import { OverlayP95Chart, OverlayThroughputChart } from "@/components/charts/CompareCharts";

// ---------------------------------------------------------------------------
// Executive delta summary definitions (shared semantics with the interactive view)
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

const REGRESSION_THRESHOLD_PCT = 5;

type RegressionStatus = "REGRESSION" | "IMPROVED" | "STABLE" | "MISSING";

function regressionStatus(candidateP95: number | null, baselineP95: number | null): RegressionStatus {
  if (candidateP95 === null || baselineP95 === null) return "MISSING";
  const pct = baselineP95 !== 0 ? ((candidateP95 - baselineP95) / Math.abs(baselineP95)) * 100 : 0;
  if (pct >= REGRESSION_THRESHOLD_PCT) return "REGRESSION";
  if (pct <= -REGRESSION_THRESHOLD_PCT) return "IMPROVED";
  return "STABLE";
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
// Report view
// ---------------------------------------------------------------------------
export function ComparisonReportView({ ids, baselineId }: { ids: number[]; baselineId: number | null }) {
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

  const matrix = useMemo(() => (sessions ? buildMatrix(sessions) : []), [sessions]);

  if (loading && !sessions) return <LoadingBlock message="Preparing comparison report…" />;
  if (error && !sessions) return <ErrorBlock message={error} onRetry={load} />;
  if (!sessions) return null;

  const baseline = sessions[0].session;
  const candidates = sessions.slice(1);

  return (
    <div className="mx-auto w-full max-w-[1200px] px-6 py-6 print:px-0 print:py-0">
      {/* Report header */}
      <header className="mb-5 border-b-2 border-ink pb-4">
        <div className="no-print mb-3 flex items-center justify-between gap-2">
          <Link href={`/compare?ids=${ids.join(",")}&baseline=${baseline.id}`} className="btn btn-sm">
            ← Back to Comparison
          </Link>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
            🖨 Print / Save as PDF
          </button>
        </div>
        <h1 className="text-xl font-bold text-ink">Regression Comparison Report</h1>
        <p className="mt-1 text-sm text-ink2">
          Baseline <span className="font-mono font-semibold text-ink">#{baseline.id} · {baseline.build_tag}</span> vs{" "}
          {candidates.length} candidate build{candidates.length === 1 ? "" : "s"} — time-series aligned by elapsed test
          time (T+0s …)
        </p>
        <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs sm:grid-cols-4">
          {sessions.map((payload, i) => (
            <div key={payload.session.id}>
              <div className="text-[10px] font-semibold tracking-wide text-ink3 uppercase">
                {i === 0 ? "Baseline" : `Candidate ${i}`} · #{payload.session.id}
              </div>
              <div className="font-mono text-xs font-medium text-ink">{payload.session.build_tag}</div>
              <div className="mt-0.5 flex items-center gap-1.5">
                <StatusPill status={payload.session.status} />
                <span className="text-[11px] text-ink2">{payload.session.suite_name}</span>
              </div>
            </div>
          ))}
        </div>
      </header>

      {/* Executive delta summary */}
      <section className="mb-6">
        <h2 className="mb-2 text-[11px] font-semibold tracking-wider text-ink2 uppercase">Executive Delta Summary</h2>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {KPIS.map((def) => (
            <div key={def.key} className="panel px-3 py-2.5">
              <div className="text-[11px] font-semibold tracking-wide text-ink2 uppercase">{def.label}</div>
              <div className="mt-1.5 border-b border-hairline pb-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[11px] text-ink3">Baseline · {baseline.build_tag}</span>
                  <span className="num text-sm font-semibold text-ink">{def.fmt(def.get(baseline))}</span>
                </div>
              </div>
              <div className="mt-1.5 space-y-1.5">
                {candidates.map((candidate) => {
                  const b = def.get(baseline);
                  const c = def.get(candidate.session);
                  const delta = c - b;
                  const pct = b !== 0 ? (delta / Math.abs(b)) * 100 : c !== 0 ? 100 : 0;
                  const neutral = def.better === "neutral" || Math.abs(delta) < 1e-9;
                  const isImprovement = def.better === "lower" ? delta < 0 : delta > 0;
                  const tone = neutral ? "text-ink2" : isImprovement ? "text-goodtext" : "text-criticaltext";
                  return (
                    <div key={candidate.session.id} className="flex items-baseline justify-between gap-2">
                      <span className="num text-sm font-medium text-ink">{def.fmt(c)}</span>
                      {neutral ? (
                        <span className="num text-[11px] text-ink2">
                          {delta === 0 ? "±0" : `${delta > 0 ? "+" : ""}${formatNum(delta, 1)}`}
                        </span>
                      ) : (
                        <span
                          className={`num flex items-center gap-1 text-[11px] font-semibold ${tone}`}
                          title={`Absolute change ${delta > 0 ? "+" : ""}${formatNum(delta, 2)} vs baseline`}
                        >
                          <span aria-hidden="true">{delta > 0 ? "▲" : "▼"}</span>
                          {delta > 0 ? "+" : ""}
                          {formatNum(delta, 2)}
                          {" · "}
                          {pct > 0 ? "+" : ""}
                          {formatNum(pct, 1)}%
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Overlaid normalized time-series */}
      <section className="mb-6 grid items-start gap-3 xl:grid-cols-2">
        <OverlayP95Chart sessions={sessions} loading={loading} />
        <OverlayThroughputChart sessions={sessions} loading={loading} />
      </section>

      {/* Transaction regression matrix */}
      <section className="mb-6">
        <h2 className="mb-2 text-[11px] font-semibold tracking-wider text-ink2 uppercase">
          Transaction Regression Matrix
        </h2>
        <div className="panel overflow-x-auto">
          <table className="data-grid min-w-[900px]">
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
                const baseTx = row.bySession.get(baseline.id);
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
                    <td className="num text-right font-medium">{baseTx ? formatMs(baseTx.p95_ms) : "—"}</td>
                    {candidates.map((candidate) => {
                      const tx = row.bySession.get(candidate.session.id);
                      const status = regressionStatus(tx?.p95_ms ?? null, baseTx?.p95_ms ?? null);
                      const diff = tx && baseTx ? tx.p95_ms - baseTx.p95_ms : null;
                      const diffPct =
                        tx && baseTx && baseTx.p95_ms !== 0
                          ? ((diff as number) / Math.abs(baseTx.p95_ms)) * 100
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
                              : `${diff > 0 ? "+" : ""}${formatNum(diff, 1)} ms · ${diffPct > 0 ? "+" : ""}${formatNum(diffPct, 1)}%`}
                          </td>
                          <td className="text-right">
                            <span
                              className={`inline-block rounded px-1.5 py-px text-[10px] font-semibold ${
                                status === "REGRESSION"
                                  ? "bg-critical/12 text-criticaltext"
                                  : status === "IMPROVED"
                                    ? "bg-good/12 text-goodtext"
                                    : status === "STABLE"
                                      ? "bg-good/12 text-goodtext"
                                      : "text-ink3"
                              }`}
                            >
                              {status}
                            </span>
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

      <footer className="border-t border-hairline pt-3 text-[11px] text-ink3">
        Generated {formatDateTime(new Date().toISOString())} · k6 Performance Portal · baseline session #{baseline.id} (
        {baseline.build_tag}), candidates: {candidates.map((c) => `#${c.session.id} (${c.session.build_tag})`).join(", ")}
      </footer>
    </div>
  );
}

