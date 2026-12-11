"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import type {
  SessionCheck,
  SessionError,
  SessionSla,
  SessionTransaction,
  TestSession,
  TimeseriesPoint,
} from "@/lib/types";
import { formatDateTime, formatDuration, formatInt, formatMs, formatPct } from "@/lib/format";
import { ErrorBlock, LoadingBlock, StatusPill } from "@/components/ui";
import { SummaryTab } from "./SummaryTab";
import { SlasTab } from "./SlasTab";
import { ErrorsTab } from "./ErrorsTab";

interface ReportData {
  session: TestSession;
  points: TimeseriesPoint[];
  transactions: SessionTransaction[];
  slas: SessionSla[];
  checks: SessionCheck[];
  errors: SessionError[];
}

const TX_COLUMNS: { label: string; key: keyof SessionTransaction; numeric: boolean }[] = [
  { label: "Min", key: "min_ms", numeric: true },
  { label: "Avg", key: "avg_ms", numeric: true },
  { label: "Median", key: "median_ms", numeric: true },
  { label: "P90", key: "p90_ms", numeric: true },
  { label: "P95", key: "p95_ms", numeric: true },
  { label: "P99", key: "p99_ms", numeric: true },
  { label: "Max", key: "max_ms", numeric: true },
  { label: "StdDev", key: "stddev_ms", numeric: true },
  { label: "Pass", key: "pass_count", numeric: true },
  { label: "Fail", key: "fail_count", numeric: true },
  { label: "Err %", key: "error_pct", numeric: true },
];

/**
 * Print-ready HTML report for one session: full KPI set, synchronized charts,
 * transactions/SLA/checks/errors tables. Use the browser's Print / Save as PDF.
 */
export function SessionReport({ sessionId }: { sessionId: number }) {
  const [state, setState] = useState<{
    data: ReportData | null;
    loading: boolean;
    error: string | null;
  }>({ data: null, loading: true, error: null });
  const { data, loading, error } = state;

  const load = useCallback(() => {
    let cancelled = false;
    Promise.all([
      api.session(sessionId),
      api.timeseries(sessionId),
      api.transactions(sessionId),
      api.sla(sessionId),
      api.errors(sessionId),
    ])
      .then(([sessionPayload, pointsPayload, transactionsPayload, slaPayload, errorsPayload]) => {
        if (cancelled) return;
        setState({
          data: {
            session: sessionPayload.session,
            points: pointsPayload.points,
            transactions: transactionsPayload.transactions,
            slas: slaPayload.slas,
            checks: slaPayload.checks,
            errors: errorsPayload.errors,
          },
          loading: false,
          error: null,
        });
      })
      .catch((err: Error) => {
        if (!cancelled) setState((prev) => ({ ...prev, loading: false, error: err.message }));
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId]);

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

  if (loading && !data) return <LoadingBlock message="Preparing report…" />;
  if (error && !data) return <ErrorBlock message={error} onRetry={load} />;
  if (!data) return null;

  const { session } = data;
  const orderedTransactions = [...data.transactions].sort((a, b) => b.p95_ms - a.p95_ms);

  return (
    <div className="mx-auto w-full max-w-[1200px] px-6 py-6 print:px-0 print:py-0">
      {/* Report header (pinned metadata) */}
      <header className="mb-5 border-b-2 border-ink pb-4">
        <div className="no-print mb-3 flex items-center justify-between gap-2">
          <Link href={`/sessions/${session.id}`} className="btn btn-sm">
            ← Back to Dashboard
          </Link>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
            🖨 Print / Save as PDF
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-xl font-bold text-ink">Session Performance Report</h1>
          <span className="font-mono text-sm font-semibold text-accenttext">
            #{session.id} · {session.build_tag}
          </span>
          <StatusPill status={session.status} />
        </div>
        <p className="mt-1 text-sm text-ink2">
          {session.workspace_name} / {session.suite_name} — k6 load test analysis
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs sm:grid-cols-4">
          <MetaItem label="Environment" value={session.environment} />
          <MetaItem label="Target Host" value={session.target_host} mono />
          <MetaItem label="Script Version" value={session.script_version} mono />
          <MetaItem label="Load Generators" value={formatInt(session.load_generators)} />
          <MetaItem label="Started" value={formatDateTime(session.started_at)} />
          <MetaItem label="Duration" value={formatDuration(session.duration_seconds)} />
          <MetaItem label="Peak VUs" value={formatInt(session.peak_vus)} />
          <MetaItem label="Total Requests" value={formatInt(session.total_requests)} />
        </dl>
      </header>

      {/* Executive summary: KPIs + synchronized charts */}
      <section className="mb-6">
        <h2 className="mb-2 text-[11px] font-semibold tracking-wider text-ink2 uppercase">Executive Summary</h2>
        <SummaryTab session={session} points={data.points} />
      </section>

      {/* Transactions & endpoints (before SLA so the report reads top-down) */}
      <section className="mb-6">
        <h2 className="mb-2 text-[11px] font-semibold tracking-wider text-ink2 uppercase">
          Transactions &amp; Endpoints
        </h2>
        <div className="panel overflow-x-auto">
          <table className="data-grid min-w-[900px]">
            <thead>
              <tr>
                <th>Transaction / URL</th>
                <th>Method</th>
                {TX_COLUMNS.map((col) => (
                  <th key={col.key} className="text-right">
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {orderedTransactions.map((tx) => (
                <tr key={tx.id}>
                  <td>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-block rounded px-1.5 py-px text-[10px] font-semibold ${
                          tx.kind === "GROUP" ? "bg-accent/12 text-accenttext" : "bg-panel2 text-ink2"
                        }`}
                      >
                        {tx.kind}
                      </span>
                      <span className="font-mono text-xs">{tx.name}</span>
                    </div>
                  </td>
                  <td className="font-mono text-[11px] text-ink2">{tx.method ?? "—"}</td>
                  {TX_COLUMNS.map((col) => {
                    const v = tx[col.key];
                    return (
                      <td
                        key={col.key}
                        className={`num text-right ${
                          col.key === "error_pct" && typeof v === "number" && v >= 0.5
                            ? "text-criticaltext font-semibold"
                            : ""
                        }`}
                      >
                        {typeof v === "number"
                          ? col.key === "error_pct"
                            ? formatPct(v)
                            : col.key === "pass_count" || col.key === "fail_count"
                              ? formatInt(v)
                              : formatMs(v)
                          : "—"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-1.5 text-[11px] text-ink3">
          {orderedTransactions.length} transactions · sorted by P95 descending
        </p>
      </section>

      {/* SLA thresholds & checks */}
      <section className="mb-6 break-inside-avoid">
        <h2 className="mb-2 text-[11px] font-semibold tracking-wider text-ink2 uppercase">
          SLA Thresholds &amp; Checks
        </h2>
        <SlasTab slas={data.slas} checks={data.checks} />
      </section>

      {/* Error log */}
      <section className="mb-6 break-inside-avoid">
        <h2 className="mb-2 text-[11px] font-semibold tracking-wider text-ink2 uppercase">Error Log &amp; Diagnostics</h2>
        <ErrorsTab errors={data.errors} />
      </section>

      <footer className="border-t border-hairline pt-3 text-[11px] text-ink3">
        Generated {formatDateTime(new Date().toISOString())} · k6 Performance Portal · values reflect the stored k6
        summary for session #{session.id}
      </footer>
    </div>
  );
}

function MetaItem({ label, value, mono = false }: { label: string; value: string | number; mono?: boolean }) {
  return (
    <div>
      <dt className="text-[10px] font-semibold tracking-wide text-ink3 uppercase">{label}</dt>
      <dd className={`text-xs font-medium text-ink ${mono ? "font-mono" : ""}`}>{value}</dd>
    </div>
  );
}