"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { TestSession } from "@/lib/types";
import { formatMs, formatNum, formatPct } from "@/lib/format";
import { StatusPill } from "@/components/ui";

// ---------------------------------------------------------------------------
// Trend strip — NeoLoad Web-style "big trends" band: one card per load test in
// the selected workspace, each showing the latest result and a compact sparkline
// of recent P95 latency across that test's sessions. Clicking a card filters
// the results grid below to that load test.
// ---------------------------------------------------------------------------

/** Compact inline sparkline (no axis, no legend — identity comes from the card). */
function Sparkline({ points, color }: { points: number[]; color: string }) {
  if (points.length < 2) return null;
  const w = 120;
  const h = 28;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const step = w / (points.length - 1);
  const path = points
    .map((v, i) => `${i === 0 ? "M" : "L"}${(i * step).toFixed(1)},${(h - 2 - ((v - min) / span) * (h - 6)).toFixed(1)}`)
    .join(" ");
  const last = points[points.length - 1];
  const lastY = h - 2 - ((last - min) / span) * (h - 6);
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" className="shrink-0">
      <path d={path} fill="none" stroke={color} strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={w} cy={lastY} r="2.5" fill={color} />
    </svg>
  );
}

function toneForStatus(status: TestSession["status"]): string {
  if (status === "PASSED") return "var(--good)";
  if (status === "SLA_BREACH") return "var(--warning)";
  return "var(--critical)";
}

export function TrendStrip({
  workspaceId,
  activeSuiteId,
  onPickSuite,
}: {
  workspaceId: number | null;
  activeSuiteId: number | null;
  onPickSuite: (suiteId: number | null) => void;
}) {
  const [cards, setCards] = useState<{ session: TestSession; spark: number[] }[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (workspaceId === null) {
      const reset = setTimeout(() => setCards([]), 0);
      return () => {
        cancelled = true;
        clearTimeout(reset);
      };
    }
    // Defer the loading transition so the effect body never calls setState
    // synchronously (react-hooks/set-state-in-effect).
    const markLoading = setTimeout(() => setLoading(true), 0);
    Promise.all([api.suites(workspaceId), api.sessions({ suiteId: null, limit: 200 })])
      .then(async ([suitesRes, sessionsRes]) => {
        if (cancelled) return;
        // Latest session per suite belonging to this workspace.
        const latestBySuite = new Map<number, TestSession>();
        for (const s of sessionsRes.sessions) {
          if (s.suite_id && !latestBySuite.has(s.suite_id)) latestBySuite.set(s.suite_id, s);
        }
        const workspaceSuites = suitesRes.suites.filter((su) => su.workspace_id === workspaceId);
        const next = await Promise.all(
          workspaceSuites
            .filter((su) => latestBySuite.has(su.id))
            .map(async (su) => {
              const latest = latestBySuite.get(su.id) as TestSession;
              // Sparkline: P95 of up to the 10 most recent sessions of this suite.
              const { sessions: hist } = await api.sessions({ suiteId: su.id, limit: 10 });
              const spark = [...hist].reverse().map((s) => s.p95_response_time_ms);
              return { session: { ...latest, suite_name: su.name }, spark };
            }),
        );
        if (cancelled) return;
        setCards(next);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setCards([]);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
      clearTimeout(markLoading);
    };
  }, [workspaceId]);

  if (workspaceId === null) return null;

  return (
    <section className="mb-4" aria-label="Load test trends">
      <div className="mb-1.5 flex items-center justify-between">
        <h2 className="text-[10.5px] font-semibold tracking-wider text-ink3 uppercase">Latest trends</h2>
        {activeSuiteId !== null ? (
          <button
            type="button"
            className="cursor-pointer text-[11px] font-medium text-accenttext hover:underline"
            onClick={() => onPickSuite(null)}
          >
            Show all load tests
          </button>
        ) : null}
      </div>
      <div className={`grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3 ${loading ? "opacity-60" : ""} transition-opacity`}>
        {cards.length === 0 && !loading ? (
          <div className="panel col-span-full px-3 py-4 text-xs text-ink2">No sessions yet for this workspace.</div>
        ) : null}
        {cards.map(({ session, spark }) => {
          const active = activeSuiteId === session.suite_id;
          return (
            <button
              key={session.id}
              type="button"
              onClick={() => onPickSuite(active ? null : session.suite_id)}
              aria-pressed={active}
              title={`Filter results to ${session.suite_name ?? "this load test"}`}
              className={`panel cursor-pointer px-3 py-2.5 text-left transition-all hover:border-axis ${
                active ? "border-accent/60 shadow-[inset_0_0_0_1px_var(--accent)]" : ""
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold text-ink" title={session.suite_name}>
                  {session.suite_name}
                </span>
                <StatusPill status={session.status} />
              </div>
              <div className="mt-1.5 flex items-end justify-between gap-2">
                <div>
                  <div className="text-[10px] tracking-wide text-ink3 uppercase">P95 · {session.build_tag}</div>
                  <div className="num text-lg leading-tight font-semibold text-ink">
                    {formatMs(session.p95_response_time_ms)}
                  </div>
                  <div className="num mt-0.5 text-[11px] text-ink2">
                    {formatNum(session.throughput_rps)} /s · err {formatPct(session.error_rate_pct)}
                  </div>
                </div>
                <Sparkline points={spark} color={toneForStatus(session.status)} />
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}