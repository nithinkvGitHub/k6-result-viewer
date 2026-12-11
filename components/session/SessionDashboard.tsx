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
import { downloadCsv, toCsv } from "@/lib/csv";
import { ErrorBlock, LoadingBlock, type Crumb } from "@/components/ui";
import { GlobalBar } from "@/components/explorer/GlobalBar";
import { MetadataHeader } from "./MetadataHeader";
import { SummaryTab } from "./SummaryTab";
import { TransactionsTab } from "./TransactionsTab";
import { SlasTab } from "./SlasTab";
import { ErrorsTab } from "./ErrorsTab";

type TabId = "summary" | "transactions" | "sla" | "errors";

const TABS: { id: TabId; label: string }[] = [
  { id: "summary", label: "Executive Summary" },
  { id: "transactions", label: "Transactions & Endpoints" },
  { id: "sla", label: "SLA Thresholds & Checks" },
  { id: "errors", label: "Error Log & Diagnostics" },
];

interface DashboardData {
  session: TestSession;
  points: TimeseriesPoint[];
  transactions: SessionTransaction[];
  slas: SessionSla[];
  checks: SessionCheck[];
  errors: SessionError[];
}

/**
 * Single Session Analytics View — pinned metadata header plus the 4-tab
 * WebLOAD-style analytical workspace, with CSV / print-ready report export.
 */
export function SessionDashboard({ sessionId }: { sessionId: number }) {
  const [tab, setTab] = useState<TabId>("summary");
  const [state, setState] = useState<{
    data: DashboardData | null;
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
      .then(([sessionRes, tsRes, txRes, slaRes, errRes]) => {
        if (cancelled) return;
        setState({
          data: {
            session: sessionRes.session,
            points: tsRes.points,
            transactions: txRes.transactions,
            slas: slaRes.slas,
            checks: slaRes.checks,
            errors: errRes.errors,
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

  // ---- CSV exports --------------------------------------------------------
  const exportSummaryCsv = () => {
    if (!data) return;
    const s = data.session;
    const rows: Record<string, unknown>[] = [
      { metric: "session_id", value: s.id },
      { metric: "suite", value: s.suite_name ?? "" },
      { metric: "workspace", value: s.workspace_name ?? "" },
      { metric: "build_tag", value: s.build_tag },
      { metric: "status", value: s.status },
      { metric: "sla_verdict", value: s.sla_verdict },
      { metric: "environment", value: s.environment },
      { metric: "target_host", value: s.target_host },
      { metric: "script_version", value: s.script_version },
      { metric: "load_generators", value: s.load_generators },
      { metric: "started_at", value: s.started_at },
      { metric: "duration_seconds", value: s.duration_seconds },
      { metric: "peak_vus", value: s.peak_vus },
      { metric: "total_requests", value: s.total_requests },
      { metric: "throughput_rps", value: s.throughput_rps },
      { metric: "avg_response_time_ms", value: s.avg_response_time_ms },
      { metric: "p90_response_time_ms", value: s.p90_response_time_ms },
      { metric: "p95_response_time_ms", value: s.p95_response_time_ms },
      { metric: "p99_response_time_ms", value: s.p99_response_time_ms },
      { metric: "error_rate_pct", value: s.error_rate_pct },
      { metric: "received_mb", value: s.received_mb },
      { metric: "sent_mb", value: s.sent_mb },
    ];
    downloadCsv(`session-${s.id}-summary.csv`, toCsv(rows, ["metric", "value"]));
  };

  const exportTransactionsCsv = () => {
    if (!data) return;
    const rows = data.transactions.map((tx) => ({
      kind: tx.kind,
      name: tx.name,
      method: tx.method ?? "",
      url: tx.url ?? "",
      pass_count: tx.pass_count,
      fail_count: tx.fail_count,
      min_ms: tx.min_ms,
      avg_ms: tx.avg_ms,
      median_ms: tx.median_ms,
      p90_ms: tx.p90_ms,
      p95_ms: tx.p95_ms,
      p99_ms: tx.p99_ms,
      max_ms: tx.max_ms,
      stddev_ms: tx.stddev_ms,
      error_pct: tx.error_pct,
    }));
    downloadCsv(`session-${data.session.id}-transactions.csv`, toCsv(rows));
  };

  const crumbs: Crumb[] | undefined = data
    ? [
        {
          label: data.session.workspace_name ?? "Workspaces",
          href: data.session.workspace_id
            ? `/?workspace=${data.session.workspace_id}${data.session.suite_id ? `&suite=${data.session.suite_id}` : ""}`
            : "/",
        },
        {
          label: data.session.suite_name ?? "Load Tests",
          href: data.session.workspace_id
            ? `/?workspace=${data.session.workspace_id}&suite=${data.session.suite_id}`
            : "/",
        },
        { label: `Session #${data.session.id} · ${data.session.build_tag}` },
      ]
    : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <GlobalBar
        sticky={false}
        workspaceId={data?.session.workspace_id ?? null}
        suiteId={data?.session.suite_id ?? null}
        onWorkspaceChange={() => {}}
        onSuiteChange={() => {}}
        crumbs={crumbs}
      />

      {loading && !data ? (
        <LoadingBlock message={`Loading session #${sessionId}…`} />
      ) : error && !data ? (
        <ErrorBlock message={error} onRetry={load} />
      ) : data ? (
        <>
          {/* Pinned header: metadata + tabs stay on screen while scrolling. */}
          <div className="no-print sticky top-0 z-30 border-b border-hairline bg-panel/95 shadow-[0_1px_3px_rgba(11,11,11,0.06)] backdrop-blur-md">
            <MetadataHeader session={data.session} />
            <div className="flex w-full flex-wrap items-center gap-1 px-4 sm:px-6">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  aria-current={tab === t.id ? "page" : undefined}
                  className="tab-underline"
                >
                  {t.label}
                  {t.id === "errors" && data.errors.length > 0 ? (
                    <span className="ml-1.5 rounded bg-critical/12 px-1 py-px text-[10px] font-semibold text-criticaltext">
                      {data.errors.length}
                    </span>
                  ) : null}
                  {t.id === "sla" && data.slas.some((s) => s.verdict === "BREACH") ? (
                    <span className="ml-1.5 rounded bg-warning/15 px-1 py-px text-[10px] font-semibold text-warningtext">
                      !
                    </span>
                  ) : null}
                </button>
              ))}

              <div className="ml-auto flex items-center gap-2 py-1.5">
                <details className="relative">
                  <summary className="btn btn-sm cursor-pointer list-none">Export ▾</summary>
                  <div className="panel absolute right-0 z-40 mt-1 w-60 overflow-hidden py-1 shadow-lg">
                    <button
                      type="button"
                      className="block w-full cursor-pointer px-3 py-1.5 text-left text-xs hover:bg-panel2"
                      onClick={exportSummaryCsv}
                    >
                      Summary KPIs (CSV)
                    </button>
                    <button
                      type="button"
                      className="block w-full cursor-pointer px-3 py-1.5 text-left text-xs hover:bg-panel2"
                      onClick={exportTransactionsCsv}
                    >
                      Transactions breakdown (CSV)
                    </button>
                    <Link
                      href={`/sessions/${data.session.id}/report`}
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
          </div>

          <main className="w-full flex-1 px-4 py-4 sm:px-6">
            {tab === "summary" ? (
              <SummaryTab session={data.session} points={data.points} loading={loading} />
            ) : null}
            {tab === "transactions" ? <TransactionsTab transactions={data.transactions} /> : null}
            {tab === "sla" ? <SlasTab slas={data.slas} checks={data.checks} /> : null}
            {tab === "errors" ? <ErrorsTab errors={data.errors} /> : null}
          </main>
        </>
      ) : null}
    </div>
  );
}