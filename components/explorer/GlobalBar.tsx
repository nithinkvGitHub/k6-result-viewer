"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@/lib/api";
import type { TestSuite, Workspace } from "@/lib/types";
import { Breadcrumbs, type Crumb } from "@/components/ui";
import { ThemeToggle } from "@/components/theme";
import { readLastWorkspaceId, writeLastWorkspaceId } from "@/lib/workspace-store";

export interface GlobalBarProps {
  workspaceId: number | null;
  suiteId: number | null;
  onWorkspaceChange: (id: number | null) => void;
  onSuiteChange: (id: number | null) => void;
  crumbs?: Crumb[];
  /** Sticky at the top of the viewport (default true). Session/compare pages
   *  pass false so their pinned metadata header can own the top edge. */
  sticky?: boolean;
}

/**
 * Top global context bar: workspace + load-test selectors (with the last
 * workspace remembered across visits), "View Latest Session" quick action,
 * theme toggle and breadcrumb row.
 */
export function GlobalBar({
  workspaceId,
  suiteId,
  onWorkspaceChange,
  onSuiteChange,
  crumbs,
  sticky = true,
}: GlobalBarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [suites, setSuites] = useState<TestSuite[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [latestBusy, setLatestBusy] = useState(false);
  const restored = useRef(false);

  // Fetch workspaces; on first load, restore the last selected workspace when
  // the caller has none (URL param still wins — the parent passes it in).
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
            onWorkspaceChange(last);
          }
        }
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Remember the selection for the next visit.
  useEffect(() => {
    writeLastWorkspaceId(workspaceId);
  }, [workspaceId]);

  useEffect(() => {
    let cancelled = false;
    // Defer the reset so this effect only performs async subscriptions,
    // never a synchronous setState (react-hooks/set-state-in-effect).
    const reset = setTimeout(() => setSuites([]), 0);
    api
      .suites(workspaceId)
      .then((res) => {
        if (!cancelled) setSuites(res.suites);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
      clearTimeout(reset);
    };
  }, [workspaceId]);

  const viewLatestSession = useCallback(async () => {
    if (!suiteId) return;
    setLatestBusy(true);
    try {
      const { sessions } = await api.sessions({ suiteId, limit: 1 });
      const latest = sessions[0];
      if (latest) router.push(`/sessions/${latest.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load latest session");
    } finally {
      setLatestBusy(false);
    }
  }, [suiteId, router]);

  const activeWorkspace = workspaces.find((ws) => ws.id === workspaceId) ?? null;

  return (
    <header
      className={`no-print z-30 border-b border-hairline bg-panel/90 backdrop-blur-md ${
        sticky ? "sticky top-0" : ""
      }`}
    >
      <div className="mx-auto flex w-full flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5">
        <Link href="/" className="flex items-center gap-2.5" title="Grafana Cloud k6 — home">
          <span className="flex h-7 w-7 items-center justify-center rounded bg-accent font-mono text-xs font-bold text-white">
            k6
          </span>
          <span className="text-sm font-semibold tracking-tight whitespace-nowrap text-ink">
            Grafana Cloud k6
          </span>
        </Link>

        {/* Unified primary navigation */}
        <nav className="segmented" aria-label="Primary navigation">
          {[
            { href: "/", label: "Sessions", match: (p: string) => p === "/" || p.startsWith("/sessions") },
            { href: "/live", label: "Live Monitor", live: true, match: (p: string) => p.startsWith("/live") },
            { href: "/compare", label: "Compare", match: (p: string) => p.startsWith("/compare") },
            { href: "/visualizer", label: "Local Import", match: (p: string) => p.startsWith("/visualizer") },
          ].map((item) => {
            const active = item.match(pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "bg-panel text-ink shadow-[0_1px_2px_rgba(11,11,11,0.12)] dark:bg-panel2"
                    : "text-ink2 hover:text-ink"
                }`}
              >
                {item.live ? (
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-good" aria-hidden="true" />
                ) : null}
                {item.label}
              </Link>
            );
          })}
        </nav>

        <span className="hidden h-6 w-px bg-hairline sm:block" aria-hidden="true" />

        {/* Workspace / load-test selectors */}
        <div className="flex min-w-0 items-center gap-2">
          <label className="flex min-w-0 items-center gap-1.5">
            <span className="sr-only">Workspace</span>
            <select
              className="input max-w-56"
              value={workspaceId ?? ""}
              onChange={(e) => onWorkspaceChange(e.target.value ? Number(e.target.value) : null)}
              aria-label="Workspace"
              title={activeWorkspace?.name ?? "Workspace"}
            >
              <option value="" disabled>
                {workspaces.length === 0 ? "Loading…" : "Select workspace"}
              </option>
              {workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name}
                </option>
              ))}
            </select>
          </label>

          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--ink-3)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="hidden shrink-0 sm:block">
            <path d="m9 6 6 6-6 6" />
          </svg>

          <label className="flex min-w-0 items-center gap-1.5">
            <span className="sr-only">Load test / script</span>
            <select
              className="input max-w-64"
              value={suiteId ?? ""}
              onChange={(e) => onSuiteChange(e.target.value ? Number(e.target.value) : null)}
              aria-label="Load test / script"
              disabled={!workspaceId}
            >
              <option value="" disabled>
                {workspaceId
                  ? suites.length === 0
                    ? "Loading…"
                    : "All load tests"
                  : "Select a workspace first"}
              </option>
              {suites.map((suite) => (
                <option key={suite.id} value={suite.id}>
                  {suite.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <button
          type="button"
          className="btn btn-sm btn-primary"
          onClick={viewLatestSession}
          disabled={!suiteId || latestBusy}
          title="Open the most recent session for the selected load test"
        >
          {latestBusy ? "Loading…" : "View Latest"}
        </button>

        <div className="ml-auto flex items-center gap-2">
          {error ? (
            <span className="max-w-64 truncate text-xs text-criticaltext" role="alert" title={error}>
              {error}
            </span>
          ) : null}
          <ThemeToggle />
        </div>
      </div>

      {crumbs && crumbs.length > 0 ? (
        <div className="border-t border-hairline/60">
          <div className="mx-auto max-w-[1600px] px-4 py-1.5">
            <Breadcrumbs crumbs={crumbs} />
          </div>
        </div>
      ) : null}
    </header>
  );
}