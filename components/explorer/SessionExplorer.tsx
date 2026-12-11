"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@/lib/api";
import type { TestSession, TestSuite, Workspace } from "@/lib/types";
import { readLastWorkspaceId, writeLastWorkspaceId } from "@/lib/workspace-store";
import { EmptyState, ErrorBlock, LoadingBlock } from "@/components/ui";
import { GlobalBar } from "./GlobalBar";
import { DEFAULT_FILTERS, SessionFilters, type FilterState } from "./SessionFilters";
import { MAX_COMPARE, SessionGrid } from "./SessionGrid";
import { TrendStrip } from "./TrendStrip";

function filtersToQuery(filters: FilterState): { from: string | null; to: string | null } {
  if (filters.preset === "7d") {
    return { from: new Date(Date.now() - 7 * 86_400_000).toISOString(), to: null };
  }
  if (filters.preset === "30d") {
    return { from: new Date(Date.now() - 30 * 86_400_000).toISOString(), to: null };
  }
  if (filters.preset === "custom") {
    // Inclusive of the whole "to" day.
    const to = filters.to ? new Date(`${filters.to}T23:59:59.999Z`).toISOString() : null;
    const from = filters.from ? new Date(`${filters.from}T00:00:00.000Z`).toISOString() : null;
    return { from, to };
  }
  return { from: null, to: null };
}

/**
 * Session Explorer — the portal home: global context bar, filter row,
 * history grid (date DESC) and the multi-select comparison launcher.
 * Workspace/suite/selection state is mirrored into the URL for deep links.
 */
export function SessionExplorer() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const urlWorkspace = searchParams.get("workspace");
  const urlSuite = searchParams.get("suite");
  const urlStatus = searchParams.get("status");
  const urlTag = searchParams.get("tag");
  const urlPreset = searchParams.get("range");

  const [workspaceId, setWorkspaceId] = useState<number | null>(
    urlWorkspace ? Number(urlWorkspace) : null,
  );
  const [suiteId, setSuiteId] = useState<number | null>(urlSuite ? Number(urlSuite) : null);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [suites, setSuites] = useState<TestSuite[]>([]);
  const restored = useRef(false);
  const [filters, setFilters] = useState<FilterState>(() => ({
    ...DEFAULT_FILTERS,
    preset: urlPreset === "7d" || urlPreset === "30d" || urlPreset === "custom" || urlPreset === "all"
      ? (urlPreset as FilterState["preset"])
      : DEFAULT_FILTERS.preset,
    status: urlStatus && ["PASSED", "SLA_BREACH", "FAILED"].includes(urlStatus) ? urlStatus : "",
    buildTag: urlTag ?? "",
  }));

  const [sessions, setSessions] = useState<TestSession[]>([]);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [fetchState, setFetchState] = useState<{ loading: boolean; error: string | null }>({
    loading: true,
    error: null,
  });
  const { loading, error } = fetchState;
  const reloadToken = useRef(0);

  // Load workspaces; if no workspace came from the URL, restore the last
  // selected one (remembered across visits). The results view always shows
  // only the selected workspace's sessions.
  useEffect(() => {
    let cancelled = false;
    api
      .workspaces()
      .then((res) => {
        if (cancelled) return;
        setWorkspaces(res.workspaces);
        if (!restored.current && workspaceId === null) {
          restored.current = true;
          const last = readLastWorkspaceId();
          if (last !== null && res.workspaces.some((ws) => ws.id === last)) {
            setWorkspaceId(last);
          }
        }
      })
      .catch(() => {
        // GlobalBar surfaces workspace API errors; nothing to do here.
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Persist the selection for the next visit.
  useEffect(() => {
    writeLastWorkspaceId(workspaceId);
  }, [workspaceId]);

  // Suites for the selected workspace (drives the scope label + filters).
  useEffect(() => {
    let cancelled = false;
    if (workspaceId === null) {
      // Defer the reset so the effect body never calls setState synchronously.
      const reset = setTimeout(() => setSuites([]), 0);
      return () => {
        cancelled = true;
        clearTimeout(reset);
      };
    }
    api
      .suites(workspaceId)
      .then((res) => {
        if (!cancelled) setSuites(res.suites);
      })
      .catch(() => {
        if (!cancelled) setSuites([]);
      });
    return () => {
      cancelled = true;
    };
  }, [workspaceId]);

  // Deep-link sync: keep workspace/suite/filters in the URL (replace, no history spam).
  useEffect(() => {
    const sp = new URLSearchParams();
    if (workspaceId !== null) sp.set("workspace", String(workspaceId));
    if (suiteId !== null) sp.set("suite", String(suiteId));
    if (filters.preset !== DEFAULT_FILTERS.preset) sp.set("range", filters.preset);
    if (filters.status) sp.set("status", filters.status);
    if (filters.buildTag) sp.set("tag", filters.buildTag);
    const qs = sp.toString();
    router.replace(qs ? `/?${qs}` : "/", { scroll: false });
  }, [workspaceId, suiteId, filters, router]);

  // Fetch sessions whenever the scoping slice changes.
  const fetchSessions = useCallback(() => {
    const token = ++reloadToken.current;
    const { from, to } = filtersToQuery(filters);
    api
      .sessions({ suiteId, from, to, status: filters.status || null, buildTag: filters.buildTag || null, limit: 200 })
      .then((res) => {
        if (token !== reloadToken.current) return; // stale response
        setSessions(res.sessions);
        setSelectedIds((prev) => prev.filter((id) => res.sessions.some((s) => s.id === id)));
        setFetchState({ loading: false, error: null });
      })
      .catch((err: Error) => {
        if (token !== reloadToken.current) return;
        setFetchState({ loading: false, error: err.message });
      });
  }, [suiteId, filters]);

  useEffect(() => {
    // Transition to loading state on every (re)fetch — deferred a tick so the
    // effect body only subscribes (react-hooks/set-state-in-effect).
    const markLoading = setTimeout(() => {
      setFetchState((prev) => ({ ...prev, loading: true, error: null }));
    }, 0);
    fetchSessions();
    return () => clearTimeout(markLoading);
  }, [fetchSessions]);

  const toggleSelect = useCallback((id: number) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_COMPARE) return prev;
      return [...prev, id];
    });
  }, []);

  const openSession = useCallback((id: number) => router.push(`/sessions/${id}`), [router]);

  const canCompare = selectedIds.length >= 2;
  const compareTarget = useMemo(() => {
    if (!canCompare) return "#";
    return `/compare?ids=${selectedIds.join(",")}&baseline=${selectedIds[0]}`;
  }, [canCompare, selectedIds]);

  const scopeLabel = useMemo(() => {
    const ws = workspaces.find((w) => w.id === workspaceId);
    if (!ws) return null;
    const suite = suites.find((s) => s.id === suiteId);
    return suite ? `${ws.name} · ${suite.name}` : ws.name;
  }, [workspaces, workspaceId, suites, suiteId]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <GlobalBar
        workspaceId={workspaceId}
        suiteId={suiteId}
        onWorkspaceChange={(id) => {
          setWorkspaceId(id);
          setSuiteId(null);
        }}
        onSuiteChange={setSuiteId}
      />

      <main className="w-full flex-1 px-4 py-4 sm:px-6">
        {/* Grafana Cloud k6 Page Header + Quick Actions */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-semibold tracking-tight text-ink">Test Runs</h1>
              <span className="rounded border border-hairline bg-panel2 px-2 py-0.5 font-mono text-[10px] font-medium text-ink2">
                {sessions.length} runs
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ink2">
              {scopeLabel
                ? <>Showing runs for <span className="font-medium text-ink">{scopeLabel}</span>. Select 2–{MAX_COMPARE} runs to launch a Regression Comparison Report.</>
                : <>Select a workspace above to view saved runs, or launch a live stream / import a local k6 JSON file.</>}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Link href="/live" className="btn btn-sm btn-primary">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" aria-hidden="true" />
              Live Run Monitor
            </Link>
            <Link href="/visualizer" className="btn btn-sm">
              Import k6 JSON
            </Link>
            {selectedIds.length > 0 ? (
              <button type="button" className="btn btn-sm" onClick={() => setSelectedIds([])}>
                Clear ({selectedIds.length})
              </button>
            ) : null}
            <Link
              href={compareTarget}
              aria-disabled={!canCompare}
              className={`btn btn-sm ${canCompare ? "btn-primary" : "pointer-events-none opacity-50"}`}
              title={canCompare ? "Open Regression Comparison Report" : `Select 2–${MAX_COMPARE} sessions to compare`}
            >
              Compare Selected {canCompare ? `(${selectedIds.length})` : ""}
            </Link>
          </div>
        </div>

        {/* Trend band — NeoLoad Web-style "big trends" overview of the workspace */}
        <TrendStrip workspaceId={workspaceId} activeSuiteId={suiteId} onPickSuite={setSuiteId} />

        {/* Filter toolbar */}
        <div className="mb-4">
          <SessionFilters filters={filters} onChange={setFilters} />
        </div>

        {workspaceId === null && !loading ? (
          <div className="panel">
            <EmptyState
              title="Select a workspace to view saved results"
              hint="Pick a workspace in the bar above — your last selection is remembered for next time."
            />
          </div>
        ) : error ? (
          <ErrorBlock message={error} onRetry={fetchSessions} />
        ) : loading && sessions.length === 0 ? (
          <LoadingBlock message="Loading sessions…" />
        ) : (
          <div className={loading ? "opacity-60 transition-opacity" : "transition-opacity"}>
            <SessionGrid
              sessions={sessions}
              selectedIds={selectedIds}
              onToggleSelect={toggleSelect}
              onOpen={openSession}
            />
          </div>
        )}

        <p className="mt-2 text-[11px] text-ink3">
          {sessions.length} session{sessions.length === 1 ? "" : "s"} shown
          {selectedIds.length > 0
            ? ` · baseline = first selected (#${selectedIds[0]}), others compared as candidate builds`
            : ""}
        </p>
      </main>
    </div>
  );
}

